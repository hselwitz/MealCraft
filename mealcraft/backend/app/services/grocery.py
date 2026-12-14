"""Grocery list generation pipeline."""

import logging

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.llm.client import LLMClient, _normalize_ingredient_name, _singularize_phrase
from app.models.grocery import GroceryItem, GroceryList
from app.models.ingredient import Ingredient, RecipeIngredient
from app.models.leftover import Leftover
from app.models.meal_plan import MealSlot
from app.models.recipe import Recipe

logger = logging.getLogger(__name__)

# Common pantry staples assumed to always be on hand
DEFAULT_PANTRY_STAPLES = [
    "salt",
    "black pepper",
    "olive oil",
    "vegetable oil",
    "sugar",
    "all-purpose flour",
    "baking soda",
    "baking powder",
    "water",
]

_UNIT_ALIASES: dict[str, str] = {
    "cups": "cup",
    "c": "cup",
    "tablespoons": "tbsp",
    "tablespoon": "tbsp",
    "tbsps": "tbsp",
    "tbs": "tbsp",
    "teaspoons": "tsp",
    "teaspoon": "tsp",
    "tsps": "tsp",
    "pounds": "lb",
    "pound": "lb",
    "lbs": "lb",
    "ounces": "oz",
    "ounce": "oz",
    "ozs": "oz",
    "grams": "g",
    "gram": "g",
    "kilograms": "kg",
    "kilogram": "kg",
    "kgs": "kg",
    "milliliters": "ml",
    "milliliter": "ml",
    "liters": "l",
    "liter": "l",
    "pieces": "piece",
    "pcs": "piece",
    "cloves": "clove",
    "cans": "can",
    "bunches": "bunch",
    "slices": "slice",
    "heads": "head",
    "stalks": "stalk",
    "sprigs": "sprig",
    "packages": "package",
    "pkgs": "package",
    "bags": "bag",
    "jars": "jar",
    "bottles": "bottle",
    "boxes": "box",
    "pinches": "pinch",
}


def normalize_unit(unit: str) -> str:
    cleaned = (unit or "").strip().lower().rstrip(".")
    return _UNIT_ALIASES.get(cleaned, cleaned)


class GroceryService:
    def __init__(self, db: AsyncSession, llm: LLMClient):
        self.db = db
        self.llm = llm

    async def generate_for_plan(
        self,
        plan_id: str,
        pantry_staples: list[str] | None = None,
        ingredient_overlap: str = "medium",
        prep_plan_ingredients: list[dict] | None = None,
        selected_slots: list | None = None,
        scope: dict | None = None,
    ) -> GroceryList:
        """Run the grocery generation pipeline."""
        if pantry_staples is None:
            pantry_staples = DEFAULT_PANTRY_STAPLES

        # Step 1: Collect RecipeIngredients from active slots (single eager query when loading)
        if selected_slots is not None:
            slots = selected_slots
        else:
            slots_result = await self.db.execute(
                select(MealSlot)
                .where(MealSlot.meal_plan_id == plan_id, MealSlot.status == "planned")
                .options(
                    selectinload(MealSlot.recipe)
                    .selectinload(Recipe.recipe_ingredients)
                    .selectinload(RecipeIngredient.ingredient)
                )
            )
            slots = slots_result.scalars().all()

        raw_ingredients: list[dict] = []
        for slot in slots:
            if not slot.recipe:
                continue
            recipe = slot.recipe
            scale = float(slot.servings) / float(recipe.servings) if recipe.servings else 1.0
            for ri in recipe.recipe_ingredients:
                if ri.is_optional:
                    continue
                raw_ingredients.append(
                    {
                        "ingredient_id": ri.ingredient_id,
                        "ingredient_name": ri.ingredient.canonical_name,
                        "quantity": float(ri.quantity) * scale,
                        "unit": ri.unit,
                        "category": ri.ingredient.category,
                        "prep_note": ri.prep_note,
                    }
                )

        # Step 2: Add prep plan ingredients (source of truth for batch cooking)
        if prep_plan_ingredients:
            for ing in prep_plan_ingredients:
                raw_ingredients.append(
                    {
                        "ingredient_id": None,
                        "ingredient_name": ing["ingredient_name"],
                        "quantity": float(ing["quantity"]),
                        "unit": ing["unit"],
                        "category": "other",
                        "prep_note": ing.get("prep_note") or ing.get("notes"),
                    }
                )

        # Step 3: Subtract leftover inventory (only for full-plan lists without explicit slot selection)
        leftover_inventory = []
        if selected_slots is None:
            leftovers_result = await self.db.execute(
                select(Leftover)
                .join(MealSlot, Leftover.meal_slot_id == MealSlot.id)
                .where(MealSlot.meal_plan_id == plan_id, Leftover.status == "available")
                .options(selectinload(Leftover.recipe))
            )
            for lv in leftovers_result.scalars().all():
                if lv.recipe:
                    leftover_inventory.append(
                        {
                            "ingredient_name": lv.recipe.title,
                            "quantity": float(lv.remaining_servings),
                            "unit": "servings",
                        }
                    )

        # Step 4 & 5: Subtract pantry staples and aggregate by normalized (ingredient, unit)
        pantry_set = {
            norm
            for s in pantry_staples
            for norm in (_normalize_ingredient_name(s), _singularize_phrase(_normalize_ingredient_name(s)))
            if norm
        }

        aggregated: dict[tuple[str, str], dict] = {}
        for item in raw_ingredients:
            name = _normalize_ingredient_name(item["ingredient_name"])
            if not name or name in pantry_set or _singularize_phrase(name) in pantry_set:
                continue
            unit = normalize_unit(item["unit"])
            key = (name, unit)
            note = (item.get("prep_note") or "").strip()
            if key in aggregated:
                aggregated[key]["quantity"] += item["quantity"]
                if note and note not in aggregated[key]["_notes"]:
                    aggregated[key]["_notes"].append(note)
            else:
                aggregated[key] = {
                    "ingredient_name": name,
                    "quantity": item["quantity"],
                    "unit": unit or item["unit"],
                    "ingredient_id": item["ingredient_id"],
                    "category": item.get("category", "other"),
                    "_notes": [note] if note else [],
                }

        # Step 6: Organize by store section & format merged prep/cut notes
        category_to_section = {
            "produce": "produce",
            "protein": "meat",
            "dairy": "dairy",
            "grain": "pantry",
            "pantry": "pantry",
            "spice": "pantry",
            "other": "other",
        }

        for item in aggregated.values():
            item["store_section"] = category_to_section.get(item.get("category", "other"), "other")
            notes = item.pop("_notes")
            if notes:
                item["notes"] = "; ".join(notes)

        # Step 7: LLM post-processing for purchasable quantities
        if aggregated:
            grocery_out = await self.llm.generate_grocery_list(
                ingredients=list(aggregated.values()),
                pantry=pantry_staples,
                leftovers=leftover_inventory,
                ingredient_overlap=ingredient_overlap,
            )
        else:
            from app.llm.schemas import GroceryListOutput

            grocery_out = GroceryListOutput(items=[])

        # Carry over checked status where previous checked quantity still covers the new requirement
        previous_lists = (
            (
                await self.db.execute(
                    select(GroceryList)
                    .where(GroceryList.meal_plan_id == plan_id)
                    .order_by(GroceryList.generated_at.desc())
                )
            )
            .scalars()
            .all()
        )
        previous = previous_lists[0] if previous_lists else None
        checked: dict[tuple[str, str], float] = {}
        if (
            scope
            and previous
            and previous.scope
            and all(previous.scope.get(k) == scope.get(k) for k in ("start_date", "end_date"))
        ):
            previous_items = await self.db.execute(
                select(GroceryItem)
                .where(GroceryItem.grocery_list_id == previous.id)
                .options(selectinload(GroceryItem.ingredient))
            )
            checked = {
                (_normalize_ingredient_name(i.ingredient.canonical_name), normalize_unit(i.unit)): float(i.quantity)
                for i in previous_items.scalars()
                if i.checked and i.ingredient
            }

        # Prune superseded grocery lists for this plan to avoid unbounded table growth
        for old_list in previous_lists:
            await self.db.delete(old_list)
        if previous_lists:
            await self.db.flush()

        grocery_list = GroceryList(meal_plan_id=plan_id, scope=scope)
        self.db.add(grocery_list)
        await self.db.flush()

        for item in grocery_out.items:
            canonical = _normalize_ingredient_name(item.ingredient_name)
            ing_result = await self.db.execute(
                select(Ingredient).where(Ingredient.canonical_name == canonical)
            )
            ingredient = ing_result.scalar_one_or_none()
            if not ingredient:
                ingredient = Ingredient(canonical_name=canonical)
                self.db.add(ingredient)
                await self.db.flush()

            norm_key = (canonical, normalize_unit(item.unit))
            grocery_item = GroceryItem(
                grocery_list_id=grocery_list.id,
                ingredient_id=ingredient.id,
                quantity=item.quantity,
                unit=item.unit,
                store_section=item.store_section,
                checked=checked.get(norm_key, -1) >= item.quantity,
                notes=item.notes,
            )
            self.db.add(grocery_item)

        await self.db.flush()
        return grocery_list
