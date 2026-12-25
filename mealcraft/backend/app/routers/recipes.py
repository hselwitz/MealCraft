"""Recipes router."""

import json
import logging
from typing import Optional

from app.db import get_db
from app.llm.client import LLMClient, _normalize_ingredient_name, get_llm_client
from app.models.ingredient import Ingredient, RecipeIngredient
from app.models.recipe import Recipe, RecipeStep
from app.models.repertoire import RepertoireMeal
from app.schemas.recipe import (
    RecipeCreateOrUpdate,
    RecipeGenerateRequest,
    RecipeIngredientOut,
    RecipeListItem,
    RecipeOut,
)
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

router = APIRouter(prefix="/recipes", tags=["recipes"])
logger = logging.getLogger(__name__)


async def _load_recipe(recipe_id: str, db: AsyncSession) -> Recipe:
    result = await db.execute(
        select(Recipe)
        .where(Recipe.id == recipe_id)
        .execution_options(populate_existing=True)
        .options(
            selectinload(Recipe.steps),
            selectinload(Recipe.recipe_ingredients).selectinload(RecipeIngredient.ingredient),
        )
    )
    recipe = result.scalar_one_or_none()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")
    return recipe


def _recipe_to_out(recipe: Recipe) -> dict:
    out = {
        "id": recipe.id,
        "title": recipe.title,
        "description": recipe.description,
        "prep_time_min": recipe.prep_time_min,
        "cook_time_min": recipe.cook_time_min,
        "total_time_min": recipe.total_time_min,
        "active_time_min": sum(s.duration_min for s in recipe.steps if s.is_active)
            if all(s.duration_min is not None for s in recipe.steps if s.is_active) and recipe.steps else None,
        "difficulty": recipe.difficulty,
        "servings": float(recipe.servings),
        "calories_per_serving": recipe.calories_per_serving,
        "protein_g": float(recipe.protein_g) if recipe.protein_g else None,
        "carbs_g": float(recipe.carbs_g) if recipe.carbs_g else None,
        "fat_g": float(recipe.fat_g) if recipe.fat_g else None,
        "tags": recipe.tags or [],
        "image_url": recipe.image_url,
        "steps": [
            {
                "id": s.id,
                "step_number": s.step_number,
                "instruction": s.instruction,
                "duration_min": s.duration_min,
                "is_active": s.is_active,
            }
            for s in sorted(recipe.steps, key=lambda x: x.step_number)
        ],
        "recipe_ingredients": [
            {
                "id": ri.id,
                "ingredient_id": ri.ingredient_id,
                "ingredient_name": ri.ingredient.canonical_name,
                "quantity": float(ri.quantity),
                "unit": ri.unit,
                "prep_note": ri.prep_note,
                "is_optional": ri.is_optional,
            }
            for ri in recipe.recipe_ingredients
        ],
    }
    return out


@router.get("", response_model=list[RecipeListItem])
async def list_recipes(
    cursor: Optional[str] = Query(None),
    limit: int = Query(20, le=100),
    db: AsyncSession = Depends(get_db),
):
    query = select(Recipe).order_by(desc(Recipe.created_at)).limit(limit)
    if cursor:
        cursor_result = await db.execute(select(Recipe).where(Recipe.id == cursor))
        cursor_recipe = cursor_result.scalar_one_or_none()
        if cursor_recipe:
            query = query.where(Recipe.created_at < cursor_recipe.created_at)
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/{recipe_id}")
async def get_recipe(recipe_id: str, db: AsyncSession = Depends(get_db)):
    recipe = await _load_recipe(recipe_id, db)
    return _recipe_to_out(recipe)


async def _get_or_create_ingredient(db: AsyncSession, raw_name: str) -> Ingredient:
    canonical = _normalize_ingredient_name(raw_name) or raw_name.strip().lower()
    existing = await db.scalar(select(Ingredient).where(Ingredient.canonical_name == canonical))
    if existing:
        return existing
    ing = Ingredient(canonical_name=canonical)
    db.add(ing)
    await db.flush()
    return ing


@router.post("", status_code=201)
async def create_recipe(body: RecipeCreateOrUpdate, db: AsyncSession = Depends(get_db)):
    difficulty = body.difficulty if body.difficulty in ("easy", "medium", "hard") else "easy"
    total_time = (
        body.total_time_min
        if body.total_time_min is not None
        else body.prep_time_min + body.cook_time_min
    )
    recipe = Recipe(
        title=body.title.strip(),
        description=body.description.strip(),
        prep_time_min=body.prep_time_min,
        cook_time_min=body.cook_time_min,
        total_time_min=total_time,
        difficulty=difficulty,
        servings=body.servings,
        calories_per_serving=body.calories_per_serving,
        protein_g=body.protein_g,
        carbs_g=body.carbs_g,
        fat_g=body.fat_g,
        tags=body.tags,
        source_prompt="manual",
    )
    db.add(recipe)
    await db.flush()

    for idx, step in enumerate(body.steps, 1):
        db.add(
            RecipeStep(
                recipe_id=recipe.id,
                step_number=step.step_number or idx,
                instruction=step.instruction.strip(),
                duration_min=step.duration_min,
                is_active=step.is_active,
            )
        )

    for ing in body.ingredients:
        ingredient = await _get_or_create_ingredient(db, ing.ingredient_name)
        db.add(
            RecipeIngredient(
                recipe_id=recipe.id,
                ingredient_id=ingredient.id,
                quantity=ing.quantity,
                unit=ing.unit.strip(),
                prep_note=ing.prep_note.strip() if ing.prep_note else None,
                is_optional=ing.is_optional,
            )
        )

    await db.flush()
    return _recipe_to_out(await _load_recipe(recipe.id, db))


@router.put("/{recipe_id}")
async def update_recipe(
    recipe_id: str, body: RecipeCreateOrUpdate, db: AsyncSession = Depends(get_db)
):
    recipe = await _load_recipe(recipe_id, db)
    recipe.title = body.title.strip()
    recipe.description = body.description.strip()
    recipe.prep_time_min = body.prep_time_min
    recipe.cook_time_min = body.cook_time_min
    recipe.total_time_min = (
        body.total_time_min
        if body.total_time_min is not None
        else body.prep_time_min + body.cook_time_min
    )
    if body.difficulty in ("easy", "medium", "hard"):
        recipe.difficulty = body.difficulty
    recipe.servings = body.servings
    recipe.calories_per_serving = body.calories_per_serving
    recipe.protein_g = body.protein_g
    recipe.carbs_g = body.carbs_g
    recipe.fat_g = body.fat_g
    recipe.tags = body.tags

    # Replace steps & ingredients cleanly
    await db.execute(delete(RecipeStep).where(RecipeStep.recipe_id == recipe.id))
    await db.execute(delete(RecipeIngredient).where(RecipeIngredient.recipe_id == recipe.id))
    await db.flush()

    for idx, step in enumerate(body.steps, 1):
        db.add(
            RecipeStep(
                recipe_id=recipe.id,
                step_number=step.step_number or idx,
                instruction=step.instruction.strip(),
                duration_min=step.duration_min,
                is_active=step.is_active,
            )
        )

    for ing in body.ingredients:
        ingredient = await _get_or_create_ingredient(db, ing.ingredient_name)
        db.add(
            RecipeIngredient(
                recipe_id=recipe.id,
                ingredient_id=ingredient.id,
                quantity=ing.quantity,
                unit=ing.unit.strip(),
                prep_note=ing.prep_note.strip() if ing.prep_note else None,
                is_optional=ing.is_optional,
            )
        )

    # Keep linked repertoire title in sync
    rep = await db.scalar(select(RepertoireMeal).where(RepertoireMeal.recipe_id == recipe.id))
    if rep:
        rep.title = recipe.title

    await db.flush()
    return _recipe_to_out(await _load_recipe(recipe.id, db))


@router.delete("/{recipe_id}", status_code=204)
async def delete_recipe(recipe_id: str, db: AsyncSession = Depends(get_db)):
    from app.models.leftover import Leftover
    from app.models.meal_plan import MealSlot

    # Refuse if any slot or leftover still references this recipe
    linked = await db.execute(select(MealSlot).where(MealSlot.recipe_id == recipe_id).limit(1))
    if linked.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Recipe is linked to a meal plan slot")
    linked_leftover = await db.execute(select(Leftover).where(Leftover.recipe_id == recipe_id).limit(1))
    if linked_leftover.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Recipe is linked to tracked leftovers")
    recipe = await db.execute(select(Recipe).where(Recipe.id == recipe_id))
    recipe = recipe.scalar_one_or_none()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")
    from app.services.recipe_art import _delete_old_art_file

    old_image_url = recipe.image_url
    await db.execute(delete(RepertoireMeal).where(RepertoireMeal.recipe_id == recipe_id))
    await db.delete(recipe)
    _delete_old_art_file(old_image_url)


@router.post("/generate")
async def generate_recipe(
    body: RecipeGenerateRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    llm: LLMClient = Depends(get_llm_client),
):
    """Generate a new recipe. Supports SSE streaming via Accept: text/event-stream."""
    from app.services.planner import PlannerService, meal_calorie_target

    accept = request.headers.get("accept", "")
    constraints = {
        "target_servings": body.target_servings,
        "max_difficulty": body.max_difficulty,
        "dietary_restrictions": body.dietary_restrictions,
        "calorie_target": meal_calorie_target(body.daily_calorie_target),
    }

    if "text/event-stream" in accept:

        async def _stream():
            try:
                async for chunk in llm.generate_recipe_stream(body.concept, constraints):
                    yield chunk
            except Exception as error:
                logger.exception("Recipe stream failed")
                yield f"data: {json.dumps({'error': str(error)})}\n\n"
            finally:
                yield "data: [DONE]\n\n"

        return StreamingResponse(
            _stream(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    # Non-streaming: generate and save
    planner = PlannerService(db, llm)
    recipe = await planner._generate_and_save_recipe(body.concept, constraints)

    loaded = _recipe_to_out(await _load_recipe(recipe.id, db))
    await db.commit()
    from app.services.recipe_art import schedule_recipe_art_background

    schedule_recipe_art_background([recipe.id], getattr(request.app.state, "http_client", None))
    return loaded


@router.post("/{recipe_id}/art")
async def generate_recipe_art_endpoint(
    recipe_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Generate or regenerate custom gouache food artwork for a recipe on demand."""
    from app.services.recipe_art import generate_recipe_art

    recipe = await _load_recipe(recipe_id, db)
    http_client = getattr(request.app.state, "http_client", None)
    if http_client is None:
        raise HTTPException(status_code=500, detail="HTTP client not initialized.")
    image_url = await generate_recipe_art(recipe, db, http_client)
    return {"recipe_id": recipe.id, "image_url": image_url}
