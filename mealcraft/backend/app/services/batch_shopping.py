"""Instant deterministic shopping aggregation + optional AI consolidation for PrepBatches."""

import hashlib
import json
import re
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.llm.client import LLMClient, _normalize_ingredient_name, _singularize_phrase
from app.models.batch import PrepBatch
from app.services.grocery import DEFAULT_PANTRY_STAPLES, normalize_unit

_CATEGORY_TO_SECTION = {
    "produce": "produce",
    "protein": "meat",
    "dairy": "dairy",
    "grain": "pantry",
    "pantry": "pantry",
    "spice": "pantry",
    "other": "other",
}

_SECTION_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    ("frozen", ("frozen ",)),
    (
        "meat",
        (
            "chicken", "beef", "pork", "turkey", "salmon", "shrimp", "fish", "tuna",
            "steak", "sausage", "bacon", "ham", "lamb", "cod", "tilapia", "ground ",
            "thigh", "breast", "tofu", "tempeh",
        ),
    ),
    (
        "dairy",
        (
            "milk", "cheese", "butter", "yogurt", "cream", "egg", "cheddar", "parmesan",
            "mozzarella", "feta", "ricotta", "sour cream", "cottage cheese", "ghee",
        ),
    ),
    (
        "bakery",
        ("bread", "tortilla", "bun", "pita", "naan", "bagel", "roll", "croissant", "wrap"),
    ),
    (
        "produce",
        (
            "onion", "garlic", "pepper", "tomato", "lettuce", "spinach", "kale", "broccoli",
            "carrot", "celery", "cucumber", "zucchini", "avocado", "lemon", "lime", "apple",
            "banana", "berry", "cilantro", "parsley", "basil", "scallion", "green onion",
            "ginger", "potato", "sweet potato", "mushroom", "cabbage", "cauliflower",
            "asparagus", "green bean", "corn", "jalapeno", "herb", "arugula", "shallot",
            "squash", "eggplant", "bok choy", "edamame",
        ),
    ),
    (
        "pantry",
        (
            "rice", "pasta", "quinoa", "oat", "bean", "lentil", "chickpea", "broth", "stock",
            "sauce", "marinara", "paste", "oil", "vinegar", "honey", "maple", "soy", "tamari",
            "spice", "cumin", "paprika", "oregano", "thyme", "chili", "curry", "flour", "sugar",
            "salt", "canned", "jar", "hummus", "tahini", "pesto", "salsa", "peanut", "almond",
            "walnut", "cashew", "sesame", "noodle", "couscous", "farro", "sauerkraut", "pickle",
            "olive", "caper", "mustard", "ketchup", "mayo", "sriracha", "coconut milk",
        ),
    ),
]


_DRY_WORD_RE = re.compile(r"\b(?:dry|uncooked)\b", re.IGNORECASE)
_PREPARED_RE = re.compile(r"\b(?:canned|cooked|drained)\b", re.IGNORECASE)


def split_dry_unit(unit: str) -> tuple[str, bool]:
    """Separate a dry/uncooked qualifier from a unit: "cups dry" -> ("cup", True)."""
    base = _DRY_WORD_RE.sub(" ", unit or "")
    if base == (unit or ""):
        return normalize_unit(unit), False
    base = " ".join(re.sub(r"[(),]", " ", base).split())
    return (normalize_unit(base), True) if base else (normalize_unit(unit), False)


def infer_store_section(ingredient_name: str, category: str = "other") -> str:
    if category and category != "other":
        return _CATEGORY_TO_SECTION.get(category, "other")
    low = ingredient_name.lower()
    for section, keywords in _SECTION_KEYWORDS:
        if any(kw in low for kw in keywords):
            return section
    return "other"


def batch_fingerprint(batch: PrepBatch, prefs: dict) -> str:
    meals_sig = [
        (m.id, m.recipe_id, float(m.servings), m.recipe.title if m.recipe else "")
        for m in batch.meals
    ]
    settings_sig = {
        "pantryStaples": sorted(_normalize_ingredient_name(s) for s in prefs.get("pantryStaples", [])),
        "ingredientOverlap": prefs.get("ingredientOverlap", "medium"),
        "dietaryRestrictions": sorted(s.strip().lower() for s in prefs.get("dietaryRestrictions", [])),
    }
    payload = {
        "meals": meals_sig,
        "target_days": batch.target_days,
        "settings": settings_sig,
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def compute_deterministic_items(batch: PrepBatch, prefs: dict) -> list[dict[str, Any]]:
    """Aggregate scaled ingredients across all meals in the batch with dish attribution."""
    pantry_staples = prefs.get("pantryStaples")
    if pantry_staples is None:
        pantry_staples = DEFAULT_PANTRY_STAPLES
    pantry_set = {
        norm
        for s in pantry_staples
        for norm in (_normalize_ingredient_name(s), _singularize_phrase(_normalize_ingredient_name(s)))
        if norm
    }

    has_assembly = any(
        "batch-assembly" in (m.recipe.tags or []) for m in batch.meals if m.recipe
    )
    use_prep_raw = (
        has_assembly
        and batch.prep_data
        and batch.prep_data.get("scope") == batch_fingerprint(batch, prefs)
        and batch.prep_data.get("grocery_ingredients")
    )

    aggregated: dict[tuple[str, str], dict[str, Any]] = {}

    if use_prep_raw:
        for ing in batch.prep_data["grocery_ingredients"]:
            name = _normalize_ingredient_name(ing["ingredient_name"])
            if not name or name in pantry_set or _singularize_phrase(name) in pantry_set:
                continue
            unit = normalize_unit(ing.get("unit", ""))
            key = (name, unit)
            if key in aggregated:
                aggregated[key]["quantity"] += float(ing["quantity"])
            else:
                aggregated[key] = {
                    "item_key": f"{name}::{unit}",
                    "ingredient_name": name,
                    "quantity": float(ing["quantity"]),
                    "unit": unit or ing.get("unit", ""),
                    "store_section": infer_store_section(name),
                    "_notes": [],
                    "source_recipes": ["Prep session"],
                }
    else:
        # Dry and canned/cooked amounts aren't interchangeable, so keep those separate.
        prepared_names = {
            _normalize_ingredient_name(ri.ingredient.canonical_name)
            for meal in batch.meals
            if meal.recipe
            for ri in meal.recipe.recipe_ingredients
            if not ri.is_optional and _PREPARED_RE.search(f"{ri.unit or ''} {ri.prep_note or ''}")
        }
        for meal in batch.meals:
            if not meal.recipe:
                continue
            recipe = meal.recipe
            scale = float(meal.servings) / float(recipe.servings) if recipe.servings else 1.0
            servings_label = f"{recipe.title} ({int(meal.servings) if float(meal.servings).is_integer() else float(meal.servings)})"

            for ri in recipe.recipe_ingredients:
                if ri.is_optional:
                    continue
                name = _normalize_ingredient_name(ri.ingredient.canonical_name)
                if not name or name in pantry_set or _singularize_phrase(name) in pantry_set:
                    continue
                note = (ri.prep_note or "").strip()
                unit, is_dry = split_dry_unit(ri.unit)
                if is_dry and name in prepared_names:
                    unit = normalize_unit(ri.unit)
                elif is_dry and not _DRY_WORD_RE.search(note):
                    note = f"dry, {note}" if note else "dry"
                key = (name, unit)
                qty = float(ri.quantity) * scale

                if key in aggregated:
                    aggregated[key]["quantity"] += qty
                    if note and note not in aggregated[key]["_notes"]:
                        aggregated[key]["_notes"].append(note)
                    if servings_label not in aggregated[key]["source_recipes"]:
                        aggregated[key]["source_recipes"].append(servings_label)
                else:
                    aggregated[key] = {
                        "item_key": f"{name}::{unit}",
                        "ingredient_name": name,
                        "quantity": qty,
                        "unit": unit or ri.unit,
                        "store_section": infer_store_section(name, ri.ingredient.category),
                        "_notes": [note] if note else [],
                        "source_recipes": [servings_label],
                    }

    items: list[dict[str, Any]] = []
    for entry in aggregated.values():
        notes = entry.pop("_notes")
        entry["notes"] = "; ".join(notes) if notes else None
        entry["quantity"] = round(entry["quantity"], 2)
        items.append(entry)

    items.sort(key=lambda x: (x["store_section"], x["ingredient_name"]))
    return items


def build_batch_shopping_view(batch: PrepBatch, prefs: dict) -> dict[str, Any]:
    """Combine deterministic items (or fresh AI overlay) with persisted check/dismiss/custom state."""
    fp = batch_fingerprint(batch, prefs)
    overlay = batch.shopping_overlay or {}
    overlay_fresh = bool(overlay.get("items") and overlay.get("scope") == fp)
    overlay_stale = bool(overlay.get("items") and overlay.get("scope") != fp)

    deterministic = compute_deterministic_items(batch, prefs)
    sources_by_name: dict[str, list[str]] = {}
    for d in deterministic:
        sources_by_name[d["ingredient_name"]] = list(
            dict.fromkeys(sources_by_name.get(d["ingredient_name"], []) + d["source_recipes"])
        )

    if overlay_fresh:
        base_items = []
        for raw in overlay["items"]:
            name = _normalize_ingredient_name(raw["ingredient_name"])
            unit = normalize_unit(raw.get("unit", ""))
            base_items.append(
                {
                    "item_key": f"{name}::{unit}",
                    "ingredient_name": name,
                    "quantity": round(float(raw["quantity"]), 2),
                    "unit": raw.get("unit", ""),
                    "store_section": raw.get("store_section") or infer_store_section(name),
                    "notes": raw.get("notes"),
                    "source_recipes": sources_by_name.get(name, []),
                }
            )
    else:
        base_items = deterministic

    # Map persisted state records by item_key
    state_by_key = {row.item_key: row for row in batch.shopping_items if not row.is_custom}
    custom_rows = [row for row in batch.shopping_items if row.is_custom]

    active_items = []
    dismissed_items = []

    for item in base_items:
        state = state_by_key.get(item["item_key"])
        checked = False
        dismissed = False
        if state:
            dismissed = state.dismissed
            if state.checked:
                # Only keep checked if previously checked quantity still covers new requirement
                prev_qty = float(state.checked_quantity) if state.checked_quantity is not None else float(state.quantity)
                checked = prev_qty >= float(item["quantity"])
        hydrated = {
            "id": state.id if state else item["item_key"],
            **item,
            "checked": checked,
            "dismissed": dismissed,
            "is_custom": False,
        }
        if dismissed:
            dismissed_items.append(hydrated)
        else:
            active_items.append(hydrated)

    for row in custom_rows:
        hydrated = {
            "id": row.id,
            "item_key": row.item_key,
            "ingredient_name": row.ingredient_name,
            "quantity": round(float(row.quantity), 2),
            "unit": row.unit,
            "store_section": row.store_section,
            "notes": row.notes,
            "source_recipes": ["Added manually"],
            "checked": row.checked,
            "dismissed": row.dismissed,
            "is_custom": True,
        }
        if row.dismissed:
            dismissed_items.append(hydrated)
        else:
            active_items.append(hydrated)

    checked_count = sum(1 for i in active_items if i["checked"])
    return {
        "batch_id": batch.id,
        "scope": fp,
        "consolidated": overlay_fresh,
        "consolidated_stale": overlay_stale,
        "items": active_items,
        "dismissed_items": dismissed_items,
        "checked_count": checked_count,
        "total_count": len(active_items),
    }


async def consolidate_batch_shopping(
    db: AsyncSession, llm: LLMClient, batch: PrepBatch, prefs: dict
) -> dict[str, Any]:
    """Run LLM smart consolidation & package rounding on top of the batch's raw ingredients."""
    fp = batch_fingerprint(batch, prefs)
    raw_items = compute_deterministic_items(batch, prefs)
    if not raw_items:
        batch.shopping_overlay = {"scope": fp, "items": []}
        await db.flush()
        return build_batch_shopping_view(batch, prefs)

    result = await llm.generate_grocery_list(
        ingredients=raw_items,
        pantry=prefs.get("pantryStaples", DEFAULT_PANTRY_STAPLES),
        leftovers=[],
        ingredient_overlap=prefs.get("ingredientOverlap", "medium"),
    )
    batch.shopping_overlay = {
        "scope": fp,
        "items": [item.model_dump() for item in result.items],
    }
    await db.flush()
    return build_batch_shopping_view(batch, prefs)
