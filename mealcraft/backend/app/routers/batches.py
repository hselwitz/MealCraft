"""Batch-first meal prep router: PrepBatch, Menu Materialization, Instant Shop, Kitchen Conductor."""

import asyncio
import json
import logging
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db import get_db
from app.llm.client import LLMClient, _normalize_ingredient_name, get_llm_client
from app.models.batch import BatchMeal, BatchShoppingItem, PrepBatch
from app.models.ingredient import RecipeIngredient
from app.models.recipe import Recipe
from app.models.settings import AppSettings
from app.routers.discovery import user_settings
from app.routers.settings import SETTINGS_ID
from app.schemas.batch import (
    BatchCreate,
    BatchMealAdd,
    BatchMealUpdate,
    BatchUpdate,
    CustomShoppingItemCreate,
    MaterializeMenuRequest,
    PrepProgressUpdate,
    ShoppingItemPatch,
)
from app.services.batch_shopping import (
    batch_fingerprint,
    build_batch_shopping_view,
    consolidate_batch_shopping,
)
from app.services.planner import PlannerService, meal_calorie_target

router = APIRouter(prefix="/batches", tags=["batches"])
logger = logging.getLogger(__name__)


async def load_batch(batch_id: str, db: AsyncSession) -> PrepBatch:
    result = await db.execute(
        select(PrepBatch)
        .where(PrepBatch.id == batch_id)
        .execution_options(populate_existing=True)
        .options(
            selectinload(PrepBatch.meals)
            .selectinload(BatchMeal.recipe)
            .selectinload(Recipe.steps),
            selectinload(PrepBatch.meals)
            .selectinload(BatchMeal.recipe)
            .selectinload(Recipe.recipe_ingredients)
            .selectinload(RecipeIngredient.ingredient),
            selectinload(PrepBatch.shopping_items),
        )
    )
    batch = result.scalar_one_or_none()
    if not batch:
        raise HTTPException(status_code=404, detail="Prep batch not found.")
    return batch


def _batch_meals_for_prep(batch: PrepBatch) -> list[dict]:
    meals = []
    for bm in batch.meals:
        if not bm.recipe:
            continue
        recipe = bm.recipe
        scale = float(bm.servings) / float(recipe.servings) if recipe.servings else 1.0
        meals.append(
            {
                "batch_meal_id": bm.id,
                "recipe_id": bm.recipe_id,
                "title": recipe.title,
                "servings": float(bm.servings),
                "tags": recipe.tags or [],
                "ingredients": [
                    {
                        "ingredient_name": ri.ingredient.canonical_name,
                        "quantity": round(float(ri.quantity) * scale, 3),
                        "unit": ri.unit,
                        "prep_note": ri.prep_note,
                        "optional": ri.is_optional,
                    }
                    for ri in recipe.recipe_ingredients
                ],
                "steps": [
                    {
                        "instruction": step.instruction,
                        "duration_min": step.duration_min,
                        "active": step.is_active,
                    }
                    for step in recipe.steps
                ],
            }
        )
    return meals


def _serialize_batch(batch: PrepBatch, prefs: dict) -> dict:
    fp = batch_fingerprint(batch, prefs)
    shared: dict[str, int] = {}
    for bm in batch.meals:
        if not bm.recipe:
            continue
        names = {
            ri.ingredient.canonical_name
            for ri in bm.recipe.recipe_ingredients
            if not ri.is_optional
        }
        for name in names:
            shared[name] = shared.get(name, 0) + 1

    prep_ready = bool(batch.prep_data and batch.prep_data.get("scope") == fp)
    prep_stale = bool(batch.prep_data and batch.prep_data.get("scope") != fp)
    shop_view = build_batch_shopping_view(batch, prefs)

    return {
        "id": batch.id,
        "name": batch.name,
        "cadence": batch.cadence,
        "target_days": batch.target_days,
        "status": batch.status,
        "created_at": batch.created_at.isoformat(),
        "updated_at": batch.updated_at.isoformat(),
        "dish_count": len(batch.meals),
        "total_servings": round(sum(float(bm.servings) for bm in batch.meals), 1),
        "shared_ingredients": sorted(name for name, count in shared.items() if count > 1),
        "prep_ready": prep_ready,
        "prep_stale": prep_stale,
        "prep_summary": (
            {
                "session_active_min": batch.prep_data.get("session_active_min"),
                "session_elapsed_min": batch.prep_data.get("session_elapsed_min"),
                "shared_components": batch.prep_data.get("shared_components", []),
                "completed_count": len(batch.prep_data.get("completed_steps", [])),
                "total_steps": len(batch.prep_data.get("timeline", [])),
            }
            if batch.prep_data
            else None
        ),
        "shop_summary": {
            "total_count": shop_view["total_count"],
            "checked_count": shop_view["checked_count"],
            "consolidated": shop_view["consolidated"],
        },
        "meals": [
            {
                "id": bm.id,
                "recipe_id": bm.recipe_id,
                "servings": float(bm.servings),
                "position": bm.position,
                "recipe": {
                    "id": bm.recipe.id,
                    "title": bm.recipe.title,
                    "description": bm.recipe.description,
                    "prep_time_min": bm.recipe.prep_time_min,
                    "cook_time_min": bm.recipe.cook_time_min,
                    "total_time_min": bm.recipe.total_time_min,
                    "difficulty": bm.recipe.difficulty,
                    "servings": float(bm.recipe.servings),
                    "calories_per_serving": bm.recipe.calories_per_serving,
                    "protein_g": float(bm.recipe.protein_g) if bm.recipe.protein_g else None,
                    "tags": bm.recipe.tags or [],
                    "image_url": bm.recipe.image_url,
                },
            }
            for bm in batch.meals
            if bm.recipe
        ],
    }


@router.get("")
async def list_batches(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(PrepBatch)
        .options(selectinload(PrepBatch.meals))
        .order_by(PrepBatch.status.asc(), desc(PrepBatch.updated_at))
        .limit(50)
    )
    batches = result.scalars().all()
    return [
        {
            "id": b.id,
            "name": b.name,
            "cadence": b.cadence,
            "target_days": b.target_days,
            "status": b.status,
            "dish_count": len(b.meals),
            "total_servings": round(sum(float(m.servings) for m in b.meals), 1),
            "created_at": b.created_at.isoformat(),
            "updated_at": b.updated_at.isoformat(),
        }
        for b in batches
    ]


@router.get("/active")
async def get_active_batch(db: AsyncSession = Depends(get_db)):
    row = await db.scalar(
        select(PrepBatch)
        .where(PrepBatch.status == "active")
        .order_by(desc(PrepBatch.updated_at))
        .limit(1)
    )
    if not row:
        row = PrepBatch(name="This Week's Prep", cadence="big", target_days=4, status="active")
        db.add(row)
        await db.flush()
    batch = await load_batch(row.id, db)
    prefs = await user_settings(db)
    return _serialize_batch(batch, prefs)


@router.post("", status_code=201)
async def create_batch(body: BatchCreate, db: AsyncSession = Depends(get_db)):
    batch = PrepBatch(
        name=body.name.strip(),
        cadence=body.cadence,
        target_days=body.target_days,
        status="active",
    )
    db.add(batch)
    await db.flush()
    loaded = await load_batch(batch.id, db)
    prefs = await user_settings(db)
    return _serialize_batch(loaded, prefs)


@router.get("/{batch_id}")
async def get_batch(batch_id: str, db: AsyncSession = Depends(get_db)):
    batch = await load_batch(batch_id, db)
    prefs = await user_settings(db)
    return _serialize_batch(batch, prefs)


@router.patch("/{batch_id}")
async def update_batch(batch_id: str, body: BatchUpdate, db: AsyncSession = Depends(get_db)):
    batch = await load_batch(batch_id, db)
    if body.name is not None:
        batch.name = body.name.strip()
    if body.cadence is not None:
        batch.cadence = body.cadence
    if body.target_days is not None:
        batch.target_days = body.target_days
    if body.status is not None:
        batch.status = body.status
    batch.updated_at = datetime.now(timezone.utc)
    await db.flush()
    prefs = await user_settings(db)
    return _serialize_batch(await load_batch(batch_id, db), prefs)


@router.delete("/{batch_id}", status_code=204)
async def delete_batch(batch_id: str, db: AsyncSession = Depends(get_db)):
    batch = await db.get(PrepBatch, batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Prep batch not found.")
    await db.delete(batch)


@router.post("/{batch_id}/meals", status_code=201)
async def add_meal_to_batch(
    batch_id: str, body: BatchMealAdd, db: AsyncSession = Depends(get_db)
):
    batch = await load_batch(batch_id, db)
    recipe = await db.get(Recipe, body.recipe_id)
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found.")

    existing = next((bm for bm in batch.meals if bm.recipe_id == body.recipe_id), None)
    if existing:
        existing.servings = min(float(existing.servings) + body.servings, 24.0)
    else:
        bm = BatchMeal(
            batch_id=batch.id,
            recipe_id=body.recipe_id,
            servings=body.servings,
            position=len(batch.meals),
        )
        db.add(bm)
    batch.updated_at = datetime.now(timezone.utc)
    await db.flush()
    prefs = await user_settings(db)
    return _serialize_batch(await load_batch(batch_id, db), prefs)


@router.patch("/{batch_id}/meals/{meal_id}")
async def update_batch_meal(
    batch_id: str, meal_id: str, body: BatchMealUpdate, db: AsyncSession = Depends(get_db)
):
    meal = await db.scalar(
        select(BatchMeal).where(BatchMeal.id == meal_id, BatchMeal.batch_id == batch_id)
    )
    if not meal:
        raise HTTPException(status_code=404, detail="Batch meal not found.")
    meal.servings = body.servings
    batch = await db.get(PrepBatch, batch_id)
    if batch:
        batch.updated_at = datetime.now(timezone.utc)
    await db.flush()
    prefs = await user_settings(db)
    return _serialize_batch(await load_batch(batch_id, db), prefs)


@router.delete("/{batch_id}/meals/{meal_id}", status_code=204)
async def remove_batch_meal(
    batch_id: str, meal_id: str, db: AsyncSession = Depends(get_db)
):
    meal = await db.scalar(
        select(BatchMeal).where(BatchMeal.id == meal_id, BatchMeal.batch_id == batch_id)
    )
    if not meal:
        raise HTTPException(status_code=404, detail="Batch meal not found.")
    await db.delete(meal)
    batch = await db.get(PrepBatch, batch_id)
    if batch:
        batch.updated_at = datetime.now(timezone.utc)
    await db.flush()


@router.post("/{batch_id}/materialize-menu")
async def materialize_menu(
    batch_id: str,
    body: MaterializeMenuRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    llm: LLMClient = Depends(get_llm_client),
):
    """Generate full recipes for every dish in a chosen PrepMenu (concurrently) and add them to the batch via SSE."""
    batch = await load_batch(batch_id, db)
    prefs = await user_settings(db)
    planner = PlannerService(db, llm)

    async def event_stream():
        try:
            if body.replace_existing:
                for old in list(batch.meals):
                    await db.delete(old)
                await db.flush()

            total = len(body.menu.dishes)
            yield f"data: {json.dumps({'message': f'Building {total} coordinated recipes for {body.menu.menu_title}...'})}\n\n"

            sem = asyncio.Semaphore(3)

            async def _gen_dish(index: int, dish):
                constraints = {
                    "target_servings": dish.suggested_servings,
                    "max_difficulty": prefs.get("maxDifficulty", "medium"),
                    "dietary_restrictions": prefs.get("dietaryRestrictions", []),
                    "calorie_target": meal_calorie_target(prefs.get("calorieTarget")),
                    "shared_menu_context": (
                        f"Part of coordinated prep menu '{body.menu.menu_title}'. "
                        f"Shared prep strategy: {', '.join(body.menu.shared_prep)}. "
                        f"Flavor profile: {dish.flavor_profile}. "
                        f"Cookware target: {body.menu.cookware}. "
                        f"Prefer store-bought sauces/condiments: {prefs.get('preferStoreBought', True)}."
                    ),
                    "key_ingredients": dish.key_ingredients,
                    **({"user_notes": body.request} if body.request.strip() else {}),
                }
                concept = f"{dish.title}: {dish.description}"
                async with sem:
                    recipe_out = await llm.generate_recipe(concept, constraints)
                return index, dish, concept, recipe_out

            tasks = [
                asyncio.create_task(_gen_dish(idx, dish))
                for idx, dish in enumerate(body.menu.dishes)
            ]
            completed_results = []
            try:
                for count, coro in enumerate(asyncio.as_completed(tasks), 1):
                    idx, dish, concept, recipe_out = await coro
                    yield f"data: {json.dumps({'message': f'Ready ({count}/{total}): {dish.title}'})}\n\n"
                    completed_results.append((idx, dish, concept, recipe_out))
            except Exception:
                for t in tasks:
                    if not t.done():
                        t.cancel()
                await asyncio.gather(*tasks, return_exceptions=True)
                raise

            # Persist in original menu order on the single AsyncSession
            completed_results.sort(key=lambda r: r[0])
            start_pos = 0 if body.replace_existing else len(batch.meals)
            created_recipe_ids: list[str] = []
            for offset, (_idx, dish, concept, recipe_out) in enumerate(completed_results):
                recipe = await planner._save_recipe_output(recipe_out, concept)
                created_recipe_ids.append(recipe.id)
                db.add(
                    BatchMeal(
                        batch_id=batch.id,
                        recipe_id=recipe.id,
                        servings=float(dish.suggested_servings),
                        position=start_pos + offset,
                    )
                )

            if batch.name in ("This Week's Prep", "New Prep Batch", "Big Prep", "Small Refresh"):
                batch.name = body.menu.menu_title
            batch.updated_at = datetime.now(timezone.utc)
            await db.commit()
            from app.services.recipe_art import schedule_recipe_art_background

            schedule_recipe_art_background(
                created_recipe_ids, getattr(request.app.state, "http_client", None)
            )
            yield f"data: {json.dumps({'status': 'complete', 'batch_id': batch.id})}\n\n"
        except Exception as exc:
            logger.exception("Menu materialization failed")
            await db.rollback()
            yield f"data: {json.dumps({'error': str(exc)})}\n\n"
        finally:
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ─── Kitchen Conductor Prep ──────────────────────────────────────────────────


@router.get("/{batch_id}/prep")
async def get_batch_prep(batch_id: str, db: AsyncSession = Depends(get_db)):
    batch = await load_batch(batch_id, db)
    if not batch.prep_data:
        raise HTTPException(status_code=404, detail="No prep session generated yet.")
    prefs = await user_settings(db)
    fp = batch_fingerprint(batch, prefs)
    return {
        **batch.prep_data,
        "stale": batch.prep_data.get("scope") != fp,
    }


@router.post("/{batch_id}/prep")
async def generate_batch_prep(
    batch_id: str,
    db: AsyncSession = Depends(get_db),
    llm: LLMClient = Depends(get_llm_client),
):
    batch = await load_batch(batch_id, db)
    if not batch.meals:
        raise HTTPException(status_code=400, detail="Add at least one dish to your batch before generating a prep session.")
    prefs = await user_settings(db)
    meals_payload = _batch_meals_for_prep(batch)
    try:
        session = await llm.conduct_batch_prep(batch, meals_payload, prefs, batch.target_days)
    except ValueError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error

    fp = batch_fingerprint(batch, prefs)
    data = session.model_dump()
    data["scope"] = fp
    data["completed_steps"] = []
    batch.prep_data = data
    batch.updated_at = datetime.now(timezone.utc)
    await db.flush()
    return {**data, "stale": False}


@router.patch("/{batch_id}/prep")
async def patch_batch_prep_progress(
    batch_id: str,
    body: PrepProgressUpdate,
    db: AsyncSession = Depends(get_db),
):
    batch = await load_batch(batch_id, db)
    if not batch.prep_data:
        raise HTTPException(status_code=404, detail="No prep session generated yet.")
    updated = dict(batch.prep_data)
    updated["completed_steps"] = body.completed_steps
    batch.prep_data = updated
    await db.flush()
    prefs = await user_settings(db)
    return {**updated, "stale": updated.get("scope") != batch_fingerprint(batch, prefs)}


# ─── Instant & Consolidated Shopping ─────────────────────────────────────────


@router.get("/{batch_id}/shop")
async def get_batch_shop(batch_id: str, db: AsyncSession = Depends(get_db)):
    batch = await load_batch(batch_id, db)
    prefs = await user_settings(db)
    return build_batch_shopping_view(batch, prefs)


@router.post("/{batch_id}/shop/consolidate")
async def consolidate_shop(
    batch_id: str,
    db: AsyncSession = Depends(get_db),
    llm: LLMClient = Depends(get_llm_client),
):
    batch = await load_batch(batch_id, db)
    if not batch.meals:
        raise HTTPException(status_code=400, detail="Add at least one dish before consolidating groceries.")
    prefs = await user_settings(db)
    try:
        return await consolidate_batch_shopping(db, llm, batch, prefs)
    except ValueError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error


@router.delete("/{batch_id}/shop/consolidate")
async def clear_consolidated_shop(batch_id: str, db: AsyncSession = Depends(get_db)):
    batch = await load_batch(batch_id, db)
    batch.shopping_overlay = None
    await db.flush()
    prefs = await user_settings(db)
    return build_batch_shopping_view(batch, prefs)


@router.patch("/{batch_id}/shop/item")
async def patch_batch_shop_item(
    batch_id: str,
    body: ShoppingItemPatch,
    db: AsyncSession = Depends(get_db),
):
    batch = await load_batch(batch_id, db)
    row = next((r for r in batch.shopping_items if r.item_key == body.item_key), None)
    if not row:
        row = BatchShoppingItem(
            batch_id=batch.id,
            item_key=body.item_key,
            ingredient_name=body.ingredient_name,
            quantity=body.quantity,
            unit=body.unit,
            store_section=body.store_section,
            notes=body.notes,
            checked=bool(body.checked),
            dismissed=bool(body.dismissed),
            is_custom=False,
            checked_quantity=body.quantity if body.checked else None,
        )
        db.add(row)
    else:
        if body.checked is not None:
            row.checked = body.checked
            row.checked_quantity = body.quantity if body.checked else None
        if body.dismissed is not None:
            row.dismissed = body.dismissed

    if body.add_to_pantry:
        norm = _normalize_ingredient_name(body.ingredient_name)
        if norm:
            settings_row = await db.get(AppSettings, SETTINGS_ID)
            current_data = dict(settings_row.data) if settings_row else {}
            staples = list(current_data.get("pantryStaples") or [])
            if norm not in {_normalize_ingredient_name(s) for s in staples}:
                staples.append(norm)
                current_data["pantryStaples"] = staples
                if settings_row:
                    settings_row.data = current_data
                    settings_row.updated_at = datetime.now(timezone.utc)
                else:
                    db.add(AppSettings(id=SETTINGS_ID, data=current_data))

    await db.flush()
    prefs = await user_settings(db)
    return build_batch_shopping_view(await load_batch(batch_id, db), prefs)


@router.post("/{batch_id}/shop/custom", status_code=201)
async def add_custom_shop_item(
    batch_id: str,
    body: CustomShoppingItemCreate,
    db: AsyncSession = Depends(get_db),
):
    batch = await load_batch(batch_id, db)
    item = BatchShoppingItem(
        batch_id=batch.id,
        item_key=f"custom::{uuid.uuid4()}",
        ingredient_name=body.ingredient_name.strip(),
        quantity=body.quantity,
        unit=body.unit.strip(),
        store_section=body.store_section,
        notes=body.notes.strip() if body.notes else None,
        checked=False,
        dismissed=False,
        is_custom=True,
    )
    db.add(item)
    await db.flush()
    prefs = await user_settings(db)
    return build_batch_shopping_view(await load_batch(batch_id, db), prefs)


@router.delete("/{batch_id}/shop/custom/{item_id}", status_code=204)
async def delete_custom_shop_item(
    batch_id: str, item_id: str, db: AsyncSession = Depends(get_db)
):
    item = await db.scalar(
        select(BatchShoppingItem).where(
            BatchShoppingItem.id == item_id,
            BatchShoppingItem.batch_id == batch_id,
            BatchShoppingItem.is_custom.is_(True),
        )
    )
    if not item:
        raise HTTPException(status_code=404, detail="Custom item not found.")
    await db.delete(item)
