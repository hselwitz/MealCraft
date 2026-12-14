"""One selection of meals drives planning, shopping, and coordinated prep."""
import hashlib
import json
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db import get_db
from app.llm.client import LLMClient, get_llm_client
from app.models.grocery import GroceryList
from app.models.ingredient import RecipeIngredient
from app.models.meal_plan import MealPlan, MealSlot
from app.models.prep_plan import PrepPlanRecord
from app.models.recipe import Recipe
from app.routers.discovery import user_settings
from app.routers.grocery import _grocery_list_to_out, _load_grocery_list
from app.schemas.workflow import PlanningWindow, PrepProgressPatch, ScheduleRecipe
from app.services.grocery import GroceryService

router = APIRouter(prefix="/workflow", tags=["workflow"])


def planning_window(start_date, end_date):
    try:
        return PlanningWindow(start_date=start_date, end_date=end_date)
    except ValueError as error:
        raise HTTPException(422, "Choose an ordered planning window of at most 31 days.") from error


async def selected_meals(db, plan_id, window):
    if not await db.get(MealPlan, plan_id):
        raise HTTPException(404, "Plan not found.")
    result = await db.execute(
        select(MealSlot)
        .where(
            MealSlot.meal_plan_id == plan_id,
            MealSlot.status == "planned",
            MealSlot.date >= window.start_date,
            MealSlot.date <= window.end_date,
            MealSlot.recipe_id.is_not(None),
        )
        .order_by(MealSlot.date, MealSlot.meal_type)
        .options(
            selectinload(MealSlot.recipe).selectinload(Recipe.steps),
            selectinload(MealSlot.recipe)
            .selectinload(Recipe.recipe_ingredients)
            .selectinload(RecipeIngredient.ingredient),
        )
    )
    return result.scalars().all()


def scope_for(slots, window, prefs: dict | None = None):
    source = [(s.id, str(s.date), s.meal_type, s.recipe_id, float(s.servings)) for s in slots]
    settings_key = None
    if prefs is not None:
        settings_key = {
            "pantryStaples": sorted(s.strip().lower() for s in prefs.get("pantryStaples", [])),
            "ingredientOverlap": prefs.get("ingredientOverlap", "medium"),
            "dietaryRestrictions": sorted(s.strip().lower() for s in prefs.get("dietaryRestrictions", [])),
        }
    payload = {"slots": source, "settings": settings_key}
    return {
        **window.model_dump(mode="json"),
        "fingerprint": hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest(),
    }


def meals_for_prep(slots):
    result = []
    for s in slots:
        recipe_servings = float(s.recipe.servings) if s.recipe.servings else 1.0
        scale = float(s.servings) / recipe_servings
        result.append(
            {
                "slot_id": s.id,
                "recipe_id": s.recipe_id,
                "date": str(s.date),
                "meal_type": s.meal_type,
                "title": s.recipe.title,
                "servings": float(s.servings),
                "tags": s.recipe.tags,
                "ingredients": [
                    {
                        "ingredient_name": i.ingredient.canonical_name,
                        "quantity": float(i.quantity) * scale,
                        "unit": i.unit,
                        "prep_note": i.prep_note,
                        "optional": i.is_optional,
                    }
                    for i in s.recipe.recipe_ingredients
                ],
                "steps": [
                    {"instruction": step.instruction, "duration_min": step.duration_min, "active": step.is_active}
                    for step in s.recipe.steps
                ],
            }
        )
    return result


async def records(db, plan_id):
    prep = await db.scalar(
        select(PrepPlanRecord)
        .where(PrepPlanRecord.meal_plan_id == plan_id)
        .order_by(desc(PrepPlanRecord.created_at))
        .limit(1)
    )
    grocery = await db.scalar(
        select(GroceryList)
        .where(GroceryList.meal_plan_id == plan_id)
        .order_by(desc(GroceryList.generated_at))
        .limit(1)
    )
    return prep, grocery


@router.post("/meals")
async def schedule_recipe(body: ScheduleRecipe, db: AsyncSession = Depends(get_db)):
    if not await db.get(Recipe, body.recipe_id):
        raise HTTPException(404, "Recipe not found.")
    plan = await db.scalar(
        select(MealPlan)
        .where(MealPlan.status.in_(["active", "draft"]))
        .order_by(desc(MealPlan.created_at))
        .limit(1)
    )
    if not plan:
        plan = MealPlan(
            name="My Meal Plan",
            start_date=body.date,
            end_date=body.date + timedelta(days=3650),
            status="active",
        )
        db.add(plan)
        await db.flush()
    slot = await db.scalar(
        select(MealSlot)
        .where(
            MealSlot.meal_plan_id == plan.id,
            MealSlot.date == body.date,
            MealSlot.meal_type == body.meal_type,
        )
        .limit(1)
    )
    if slot and (slot.status != "planned" or slot.recipe_id not in (None, body.recipe_id)):
        raise HTTPException(
            409, "That meal slot is occupied. Choose another date or remove it in the calendar first."
        )
    if not slot:
        slot = MealSlot(meal_plan_id=plan.id, date=body.date, meal_type=body.meal_type, status="planned")
        db.add(slot)
    slot.recipe_id, slot.servings = body.recipe_id, body.servings
    plan.start_date = min(plan.start_date, body.date)
    plan.end_date = max(plan.end_date, body.date)
    await db.flush()
    return {"plan_id": plan.id, "slot_id": slot.id}


@router.get("/{plan_id}/summary")
async def summary(plan_id: str, start_date: date, end_date: date, db: AsyncSession = Depends(get_db)):
    window = planning_window(start_date, end_date)
    slots = await selected_meals(db, plan_id, window)
    prefs = await user_settings(db)
    scope = scope_for(slots, window, prefs)
    prep, grocery = await records(db, plan_id)
    shared: dict[str, int] = {}
    for s in slots:
        for name in {i.ingredient.canonical_name for i in s.recipe.recipe_ingredients if not i.is_optional}:
            shared[name] = shared.get(name, 0) + 1
    return {
        "scope": scope,
        "meal_count": len(slots),
        "servings": sum(float(s.servings) for s in slots),
        "shared_ingredients": [name for name, count in shared.items() if count > 1],
        "prep_ready": bool(prep and prep.data.get("scope") == scope),
        "shop_ready": bool(grocery and grocery.scope == scope),
        "prep": prep.data if prep and prep.data.get("scope") == scope else None,
    }


@router.post("/{plan_id}/prep")
async def generate_prep(
    plan_id: str,
    body: PlanningWindow,
    db: AsyncSession = Depends(get_db),
    llm: LLMClient = Depends(get_llm_client),
):
    slots = await selected_meals(db, plan_id, body)
    if not slots:
        raise HTTPException(400, "Add recipes to this planning window before generating prep.")
    prefs = await user_settings(db)
    try:
        output = await llm.coordinate_meals(meals_for_prep(slots), prefs, body)
    except ValueError as error:
        raise HTTPException(502, str(error)) from error

    # Prune superseded prep records for this plan
    old_preps = (
        await db.execute(select(PrepPlanRecord).where(PrepPlanRecord.meal_plan_id == plan_id))
    ).scalars().all()
    for old in old_preps:
        await db.delete(old)

    data = output.model_dump()
    data.update(scope=scope_for(slots, body, prefs), completed_tasks=[])
    db.add(PrepPlanRecord(meal_plan_id=plan_id, data=data))
    await db.flush()
    # Assembly groceries depend on the raw ingredients in this exact prep session.
    if any("batch-assembly" in (s.recipe.tags or []) for s in slots):
        _, grocery = await records(db, plan_id)
        if grocery:
            grocery.scope = None
    return data


@router.get("/{plan_id}/prep")
async def current_prep(plan_id: str, start_date: date, end_date: date, db: AsyncSession = Depends(get_db)):
    window = planning_window(start_date, end_date)
    slots = await selected_meals(db, plan_id, window)
    prefs = await user_settings(db)
    prep, _ = await records(db, plan_id)
    if not prep:
        raise HTTPException(404, "No prep session yet.")
    return {**prep.data, "stale": prep.data.get("scope") != scope_for(slots, window, prefs)}


@router.patch("/{plan_id}/prep")
async def update_prep_progress(
    plan_id: str,
    body: PrepProgressPatch,
    db: AsyncSession = Depends(get_db),
):
    prep, _ = await records(db, plan_id)
    if not prep:
        raise HTTPException(404, "No prep session yet.")
    updated = dict(prep.data)
    updated["completed_tasks"] = body.completed_tasks
    prep.data = updated
    await db.flush()
    return prep.data


@router.post("/{plan_id}/shop")
async def generate_shop(
    plan_id: str,
    body: PlanningWindow,
    db: AsyncSession = Depends(get_db),
    llm: LLMClient = Depends(get_llm_client),
):
    slots = await selected_meals(db, plan_id, body)
    if not slots:
        raise HTTPException(400, "Add recipes to this planning window before generating groceries.")
    prefs = await user_settings(db)
    scope = scope_for(slots, body, prefs)
    raw = None
    selected = slots
    if any("batch-assembly" in (s.recipe.tags or []) for s in slots):
        prep, _ = await records(db, plan_id)
        if not prep or prep.data.get("scope") != scope:
            raise HTTPException(
                400,
                "These meals use batch components. Generate the prep session first so the shopping list includes their raw ingredients.",
            )
        raw = prep.data.get("grocery_ingredients")
        if not raw:
            raise HTTPException(
                400,
                "The current prep session has no raw grocery ingredients. Regenerate the prep session first.",
            )
        selected = []  # Complete prep requirements replace assembly ingredients, not add to them.
    try:
        grocery = await GroceryService(db, llm).generate_for_plan(
            plan_id,
            prefs["pantryStaples"],
            prefs["ingredientOverlap"],
            raw,
            selected_slots=selected,
            scope=scope,
        )
    except ValueError as error:
        raise HTTPException(502, str(error)) from error
    return {"grocery_list_id": grocery.id, "status": "generated"}


@router.get("/{plan_id}/shop")
async def current_shop(plan_id: str, start_date: date, end_date: date, db: AsyncSession = Depends(get_db)):
    window = planning_window(start_date, end_date)
    slots = await selected_meals(db, plan_id, window)
    prefs = await user_settings(db)
    _, grocery = await records(db, plan_id)
    if not grocery:
        raise HTTPException(404, "No shopping list yet.")
    out = _grocery_list_to_out(await _load_grocery_list(grocery.id, db))
    out["stale"] = grocery.scope != scope_for(slots, window, prefs)
    return out
