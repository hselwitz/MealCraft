"""Tests for batch-first meal prep, instant/consolidated shopping, Kitchen Conductor, Menu Studio, and manual recipes."""

import json
import unittest

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db import Base, get_db
from app.llm.client import get_llm_client
from app.llm.schemas import GroceryListOutput, RecipeOutput
from app.models.ingredient import Ingredient, RecipeIngredient
from app.models.recipe import Recipe, RecipeStep
from app.routers.batches import router as batches_router
from app.routers.discovery import router as discovery_router
from app.routers.recipes import router as recipes_router
from app.routers.settings import router as settings_router
from app.schemas.batch import BatchPrepSession, PrepMenuIdeas
from app.schemas.discovery import DinnerIdeas
from app.services.batch_shopping import split_dry_unit


class FakeBatchLLM:
    def __init__(self):
        self.last_discovery_context = None
        self.constraints = []

    async def conduct_batch_prep(self, batch, meals, prefs, target_days):
        return BatchPrepSession.model_validate(
            {
                "equipment": ["1 large sheet pan", "1 medium pot"],
                "mise_en_place": ["Chicken breast", "Jasmine rice", "Olive oil"],
                "shared_components": ["Jasmine rice", "Roasted chicken"],
                "timeline": [
                    {
                        "id": "preheat",
                        "start_min": 0,
                        "duration_min": 10,
                        "is_active": False,
                        "station": "oven",
                        "task": "Preheat oven to 400°F.",
                        "depends_on": [],
                        "for_dishes": [m["title"] for m in meals],
                        "timer_label": "Preheat oven",
                    },
                    {
                        "id": "cook-rice",
                        "start_min": 5,
                        "duration_min": 20,
                        "is_active": False,
                        "station": "stove",
                        "task": "Simmer jasmine rice covered.",
                        "depends_on": [],
                        "for_dishes": [m["title"] for m in meals],
                        "timer_label": "Simmer rice",
                    },
                    {
                        "id": "roast-chicken",
                        "start_min": 10,
                        "duration_min": 35,
                        "is_active": False,
                        "station": "oven",
                        "task": "Roast chicken until 165°F internal.",
                        "depends_on": ["preheat"],
                        "for_dishes": [meals[0]["title"]],
                        "timer_label": "Roast chicken",
                    },
                ],
                "portioning": [
                    {
                        "recipe_id": m["recipe_id"],
                        "title": m["title"],
                        "total_servings": m["servings"],
                        "storage_plan": "Fridge 3 days, freeze extra portions.",
                        "reheat_and_finish": "Microwave 2 min covered and top with fresh herbs.",
                        "mealtime_active_min": 3,
                    }
                    for m in meals
                ],
                "grocery_ingredients": [],
            }
        )

    async def generate_grocery_list(self, ingredients, **kwargs):
        return GroceryListOutput.model_validate(
            {
                "items": [
                    {
                        "ingredient_name": i["ingredient_name"],
                        "quantity": round(i["quantity"]),
                        "unit": i["unit"],
                        "store_section": i.get("store_section", "other"),
                        "notes": i.get("notes") or "1 standard pack",
                    }
                    for i in ingredients
                ]
            }
        )

    async def suggest_prep_menus(self, request, repertoire, user_settings, selected=None):
        def _menu(idx):
            return {
                "menu_title": f"Sheet-Pan Efficiency Menu {idx}",
                "why_it_works": "Shares 400°F oven and one pot of rice.",
                "estimated_session_active_min": 30,
                "estimated_session_elapsed_min": 55,
                "shared_prep": ["Roasted chicken", "Jasmine rice"],
                "cookware": "1 sheet pan + 1 pot",
                "dishes": [
                    {
                        "title": f"Chili Lime Chicken Bowl {idx}-{d}",
                        "description": "Bright roasted chicken over rice.",
                        "suggested_servings": 4,
                        "flavor_profile": "Bright & spicy",
                        "mealtime_finish_min": 3,
                        "familiar_connection": "Riff on chicken and rice.",
                        "key_ingredients": ["chicken breast", "rice", "lime"],
                    }
                    for d in range(request.dish_count)
                ],
            }

        return PrepMenuIdeas.model_validate({"menus": [_menu(1), _menu(2)]})

    async def suggest_dinners(self, request, repertoire, user_settings, selected=None):
        self.last_discovery_context = repertoire
        return DinnerIdeas.model_validate(
            {
                "ideas": [
                    {
                        "title": f"Garlic Herb Rice Bowl {i}",
                        "description": "Fast complementary bowl.",
                        "familiar_connection": "Pairs with existing rice pot.",
                        "synergy_note": "Shares rice pot and oven with your current batch.",
                        "active_time_min": 10,
                        "total_time_min": 30,
                        "cleanup": "1 sheet pan",
                        "extra_ingredients": ["lemon"],
                        "convenience_tip": "Use frozen broccoli.",
                    }
                    for i in range(3)
                ]
            }
        )

    async def generate_recipe(self, concept, constraints):
        self.constraints.append(constraints)
        return RecipeOutput.model_validate(
            {
                "title": concept.split(":")[0].strip(),
                "description": "Generated recipe for batch.",
                "prep_time_min": 10,
                "cook_time_min": 25,
                "total_time_min": 35,
                "difficulty": "easy",
                "servings": constraints.get("target_servings", 4),
                "calories_per_serving": 520,
                "protein_g": 42,
                "tags": ["meal-prep"],
                "ingredients": [
                    {"ingredient_name": "chicken breast", "quantity": 2, "unit": "lb", "is_optional": False},
                    {"ingredient_name": "jasmine rice", "quantity": 2, "unit": "cups", "is_optional": False},
                ],
                "steps": [
                    {"step_number": 1, "instruction": "Season chicken.", "duration_min": 5, "is_active": True},
                    {"step_number": 2, "instruction": "Roast at 400°F.", "duration_min": 25, "is_active": False},
                ],
            }
        )

    async def canonicalize_ingredient(self, name, existing):
        return name.strip().lower()


class PrepSessionTotalsTests(unittest.TestCase):
    def test_totals_come_from_the_timeline_not_the_model(self):
        def step(id, start, minutes, active):
            return {"id": id, "start_min": start, "duration_min": minutes,
                    "is_active": active, "station": "prep", "task": id}
        session = BatchPrepSession.model_validate({
            "equipment": ["pot"], "session_active_min": 99, "session_elapsed_min": 99,
            "timeline": [step("roast", 0, 40, False), step("chop", 0, 10, True), step("pack", 40, 5, True)],
            "portioning": [{"recipe_id": "r1", "title": "Bowl", "total_servings": 4,
                            "storage_plan": "Fridge", "reheat_and_finish": "Microwave",
                            "mealtime_active_min": 2}],
        })
        data = session.model_dump()
        self.assertEqual(
            (data["session_active_min"], data["session_elapsed_min"], data["passive_min"]), (15, 45, 30))
        self.assertNotIn("session_active_min", BatchPrepSession.model_json_schema()["properties"])


class BatchStudioTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.engine = create_async_engine("sqlite+aiosqlite:///:memory:")
        async with self.engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)
        async with self.sessions() as session:
            rice = Ingredient(id="rice", canonical_name="jasmine rice", category="grain")
            chicken = Ingredient(id="chicken", canonical_name="chicken breast", category="protein")
            peppers = Ingredient(id="peppers", canonical_name="bell pepper", category="produce")
            session.add_all([rice, chicken, peppers])

            r1 = Recipe(
                id="r1", title="Chili Chicken", description="Spicy chicken",
                prep_time_min=10, cook_time_min=35, total_time_min=45,
                difficulty="easy", servings=2, tags=["meal-prep"],
            )
            r2 = Recipe(
                id="r2", title="Pepper Rice Skillet", description="Veggie rice",
                prep_time_min=10, cook_time_min=20, total_time_min=30,
                difficulty="easy", servings=2, tags=["meal-prep"],
            )
            session.add_all([r1, r2])
            session.add_all([
                RecipeIngredient(recipe_id="r1", ingredient_id="rice", quantity=1, unit="cup", is_optional=False),
                RecipeIngredient(recipe_id="r1", ingredient_id="chicken", quantity=1, unit="lb", prep_note="skin-on, bone-in", is_optional=False),
                RecipeIngredient(recipe_id="r2", ingredient_id="rice", quantity=1.5, unit="cups", is_optional=False),
                RecipeIngredient(recipe_id="r2", ingredient_id="peppers", quantity=2, unit="pieces", is_optional=False),
                RecipeStep(recipe_id="r1", step_number=1, instruction="Roast chicken", duration_min=35, is_active=False),
                RecipeStep(recipe_id="r2", step_number=1, instruction="Cook rice and peppers", duration_min=20, is_active=True),
            ])
            await session.commit()

        async def override_db():
            async with self.sessions() as session:
                yield session
                await session.commit()

        self.llm = FakeBatchLLM()

        async def override_llm():
            yield self.llm

        app = FastAPI()
        app.include_router(batches_router, prefix="/api")
        app.include_router(discovery_router, prefix="/api")
        app.include_router(recipes_router, prefix="/api")
        app.include_router(settings_router, prefix="/api")
        app.dependency_overrides[get_db] = override_db
        app.dependency_overrides[get_llm_client] = override_llm
        self.http = TestClient(app)

    async def asyncTearDown(self):
        self.http.close()
        await self.engine.dispose()

    async def test_instant_shopping_scaling_attribution_dismiss_and_custom_items(self):
        batch = self.http.get("/api/batches/active").json()
        bid = batch["id"]

        # Add 4 servings of r1 (2x) and 2 servings of r2 (1x)
        self.assertEqual(self.http.post(f"/api/batches/{bid}/meals", json={"recipe_id": "r1", "servings": 4}).status_code, 201)
        res = self.http.post(f"/api/batches/{bid}/meals", json={"recipe_id": "r2", "servings": 2})
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertEqual(data["dish_count"], 2)
        self.assertEqual(data["total_servings"], 6.0)
        self.assertEqual(data["shared_ingredients"], ["jasmine rice"])

        # Instant deterministic shopping list (no LLM needed!)
        shop = self.http.get(f"/api/batches/{bid}/shop").json()
        self.assertFalse(shop["consolidated"])
        rice = next(i for i in shop["items"] if i["ingredient_name"] == "jasmine rice")
        chicken = next(i for i in shop["items"] if i["ingredient_name"] == "chicken breast")
        # 1*2 + 1.5*1 = 3.5 cups (normalized from "cup" + "cups")
        self.assertEqual(rice["quantity"], 3.5)
        self.assertEqual(len(rice["source_recipes"]), 2)
        self.assertEqual(chicken["notes"], "skin-on, bone-in")
        self.assertEqual(chicken["store_section"], "meat")

        # Check chicken & rice
        for item in (chicken, rice):
            self.http.patch(
                f"/api/batches/{bid}/shop/item",
                json={
                    "item_key": item["item_key"],
                    "ingredient_name": item["ingredient_name"],
                    "quantity": item["quantity"],
                    "unit": item["unit"],
                    "store_section": item["store_section"],
                    "checked": True,
                },
            )

        # Scale up r2 servings -> rice requirement increases so rice unchecks, chicken stays checked!
        r2_meal_id = next(m["id"] for m in data["meals"] if m["recipe_id"] == "r2")
        self.http.patch(f"/api/batches/{bid}/meals/{r2_meal_id}", json={"servings": 4})
        shop2 = self.http.get(f"/api/batches/{bid}/shop").json()
        self.assertFalse(next(i for i in shop2["items"] if i["ingredient_name"] == "jasmine rice")["checked"])
        self.assertTrue(next(i for i in shop2["items"] if i["ingredient_name"] == "chicken breast")["checked"])

        # Dismiss bell pepper and save to pantry
        pepper = next(i for i in shop2["items"] if i["ingredient_name"] == "bell pepper")
        self.http.patch(
            f"/api/batches/{bid}/shop/item",
            json={
                "item_key": pepper["item_key"],
                "ingredient_name": pepper["ingredient_name"],
                "quantity": pepper["quantity"],
                "unit": pepper["unit"],
                "store_section": pepper["store_section"],
                "dismissed": True,
                "add_to_pantry": True,
            },
        )
        self.assertIn("bell pepper", self.http.get("/api/settings").json()["pantryStaples"])

        # Add custom ad-hoc item & consolidate with AI
        shop3 = self.http.post(
            f"/api/batches/{bid}/shop/custom",
            json={"ingredient_name": "whole milk", "quantity": 1, "unit": "gallon", "store_section": "dairy"},
        ).json()
        self.assertTrue(any(i["ingredient_name"] == "whole milk" and i["is_custom"] for i in shop3["items"]))

        consolidated = self.http.post(f"/api/batches/{bid}/shop/consolidate").json()
        self.assertTrue(consolidated["consolidated"])
        self.assertTrue(any(i["ingredient_name"] == "whole milk" for i in consolidated["items"]))

    async def _rice_items(self, unit, r2_note=None):
        async with self.sessions() as session:
            rows = (await session.scalars(select(RecipeIngredient).where(RecipeIngredient.ingredient_id == "rice"))).all()
            for row in rows:
                if row.recipe_id == "r1":
                    row.unit = unit
                else:
                    row.prep_note = r2_note
            await session.commit()
        bid = self.http.get("/api/batches/active").json()["id"]
        for rid in ("r1", "r2"):
            self.http.post(f"/api/batches/{bid}/meals", json={"recipe_id": rid, "servings": 2})
        items = self.http.get(f"/api/batches/{bid}/shop").json()["items"]
        return [i for i in items if i["ingredient_name"] == "jasmine rice"]

    async def test_dry_units_merge_with_plain_units(self):
        rice = await self._rice_items("cups dry", "rinsed")
        self.assertEqual([(i["quantity"], i["unit"], i["notes"]) for i in rice], [(2.5, "cup", "dry; rinsed")])

    async def test_dry_units_stay_separate_from_cooked_amounts(self):
        rice = await self._rice_items("cups dry", "cooked and cooled")
        self.assertEqual(sorted((i["quantity"], i["unit"]) for i in rice), [(1.0, "cups dry"), (1.5, "cup")])

    def test_split_dry_unit(self):
        for unit in ("cups dry", "dry cups", "cups (dry)", "cup, uncooked"):
            self.assertEqual(split_dry_unit(unit), ("cup", True), unit)
        self.assertEqual(split_dry_unit("cups"), ("cup", False))
        self.assertEqual(split_dry_unit("dry"), ("dry", False))
        self.assertEqual(split_dry_unit("medium (about 8 oz)"), ("medium (about 8 oz)", False))

    async def test_kitchen_conductor_prep_and_progress(self):
        bid = self.http.get("/api/batches/active").json()["id"]
        self.http.post(f"/api/batches/{bid}/meals", json={"recipe_id": "r1", "servings": 4})
        self.http.post(f"/api/batches/{bid}/meals", json={"recipe_id": "r2", "servings": 4})

        prep = self.http.post(f"/api/batches/{bid}/prep")
        self.assertEqual(prep.status_code, 200, prep.text)
        body = prep.json()
        self.assertFalse(body["stale"])
        self.assertEqual(len(body["timeline"]), 3)
        self.assertEqual(len(body["portioning"]), 2)

        patched = self.http.patch(f"/api/batches/{bid}/prep", json={"completed_steps": ["preheat"]})
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.json()["completed_steps"], ["preheat"])

        # Changing batch marks prep stale
        meals = self.http.get(f"/api/batches/{bid}").json()["meals"]
        self.http.patch(f"/api/batches/{bid}/meals/{meals[0]['id']}", json={"servings": 6})
        self.assertTrue(self.http.get(f"/api/batches/{bid}/prep").json()["stale"])

    async def test_menu_discovery_materialization_and_batch_aware_ideas(self):
        bid = self.http.get("/api/batches/active").json()["id"]
        menus = self.http.post("/api/discover/menu", json={"dish_count": 2, "total_servings": 8})
        self.assertEqual(menus.status_code, 200, menus.text)
        chosen = menus.json()["menus"][0]

        stream = self.http.post(
            f"/api/batches/{bid}/materialize-menu",
            json={"menu": chosen, "replace_existing": True},
        )
        self.assertEqual(stream.status_code, 200)
        self.assertIn('"status": "complete"', stream.text)
        batch = self.http.get(f"/api/batches/{bid}").json()
        self.assertEqual(batch["dish_count"], 2)
        self.assertEqual([c["calorie_target"] for c in self.llm.constraints], [825, 825])

        # Single-dish discovery receives active batch dishes in context
        ideas = self.http.post("/api/discover/ideas", json={"batch_id": bid})
        self.assertEqual(ideas.status_code, 200)
        self.assertTrue(any(item.get("in_current_batch") for item in self.llm.last_discovery_context))

        # One-click add idea directly to batch
        add_res = self.http.post(
            "/api/discover/recipe",
            json={"idea": ideas.json()["ideas"][0], "max_active_min": 20, "batch_id": bid, "servings": 3},
        )
        self.assertEqual(add_res.status_code, 200, add_res.text)
        self.assertEqual(self.http.get(f"/api/batches/{bid}").json()["dish_count"], 3)

    async def test_manual_recipe_create_and_edit(self):
        created = self.http.post(
            "/api/recipes",
            json={
                "title": "My Beef & Potato Skillet",
                "description": "Fast weeknight staple.",
                "prep_time_min": 8,
                "cook_time_min": 18,
                "difficulty": "easy",
                "servings": 4,
                "tags": ["high-protein"],
                "ingredients": [
                    {"ingredient_name": "ground beef", "quantity": 1.5, "unit": "lb", "prep_note": "90% lean"},
                    {"ingredient_name": "russet potato", "quantity": 3, "unit": "pieces"},
                ],
                "steps": [
                    {"step_number": 1, "instruction": "Brown beef in skillet.", "duration_min": 10, "is_active": True},
                ],
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        rid = created.json()["id"]

        updated = self.http.put(
            f"/api/recipes/{rid}",
            json={
                "title": "My Updated Beef & Potato Skillet",
                "description": "With sauerkraut on the side.",
                "prep_time_min": 8,
                "cook_time_min": 20,
                "difficulty": "easy",
                "servings": 4,
                "tags": ["high-protein", "quick"],
                "ingredients": [
                    {"ingredient_name": "ground beef", "quantity": 2, "unit": "lb", "prep_note": "85% lean"},
                ],
                "steps": [
                    {"step_number": 1, "instruction": "Brown beef.", "duration_min": 10, "is_active": True},
                ],
            },
        )
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["title"], "My Updated Beef & Potato Skillet")
        self.assertEqual(len(updated.json()["recipe_ingredients"]), 1)
