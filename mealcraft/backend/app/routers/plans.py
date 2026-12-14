"""Plans router."""

import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db import get_db
from app.llm.client import LLMClient, get_llm_client
from app.models.meal_plan import MealPlan, MealSlot
from app.routers.discovery import user_settings
from app.schemas.plan import (
    MealPlanCreate,
    MealPlanListItem,
    MealPlanOut,
    MealPlanUpdate,
    MealSlotOut,
    MealSlotUpdate,
    SlotConfig,
)
from app.services.planner import PlannerService

router = APIRouter(prefix="/plans", tags=["plans"])
logger = logging.getLogger(__name__)


async def _load_plan_with_slots(plan_id: str, db: AsyncSession) -> MealPlan:
    result = await db.execute(
        select(MealPlan)
        .where(MealPlan.id == plan_id)
        .options(selectinload(MealPlan.slots).selectinload(MealSlot.recipe))
    )
    plan = result.scalar_one_or_none()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    return plan


@router.post("", response_model=MealPlanOut, status_code=201)
async def create_plan(
    body: MealPlanCreate,
    db: AsyncSession = Depends(get_db),
):
    plan = MealPlan(
        name=body.name,
        start_date=body.start_date,
        end_date=body.end_date,
        calorie_target=body.calorie_target,
        status="draft",
    )
    db.add(plan)
    await db.flush()

    for slot_cfg in body.slots_config:
        slot = MealSlot(
            meal_plan_id=plan.id,
            date=slot_cfg.date,
            meal_type=slot_cfg.meal_type,
            status=slot_cfg.status,
            servings=2.0,
        )
        db.add(slot)

    await db.flush()
    return await _load_plan_with_slots(plan.id, db)


@router.get("", response_model=list[MealPlanListItem])
async def list_plans(
    cursor: Optional[str] = Query(None),
    limit: int = Query(20, le=100),
    db: AsyncSession = Depends(get_db),
):
    query = select(MealPlan).order_by(desc(MealPlan.created_at)).limit(limit)
    if cursor:
        # cursor is a plan id; get its created_at for comparison
        cursor_result = await db.execute(select(MealPlan).where(MealPlan.id == cursor))
        cursor_plan = cursor_result.scalar_one_or_none()
        if cursor_plan:
            query = query.where(MealPlan.created_at < cursor_plan.created_at)
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/{plan_id}", response_model=MealPlanOut)
async def get_plan(plan_id: str, db: AsyncSession = Depends(get_db)):
    return await _load_plan_with_slots(plan_id, db)


@router.patch("/{plan_id}", response_model=MealPlanOut)
async def update_plan(
    plan_id: str,
    body: MealPlanUpdate,
    db: AsyncSession = Depends(get_db),
):
    plan = await _load_plan_with_slots(plan_id, db)
    if body.name is not None:
        plan.name = body.name
    if body.status is not None:
        plan.status = body.status
    if body.calorie_target is not None:
        plan.calorie_target = body.calorie_target
    db.add(plan)
    await db.flush()
    return await _load_plan_with_slots(plan_id, db)


@router.post("/{plan_id}/slots", status_code=201)
async def create_slot(
    plan_id: str,
    body: SlotConfig,
    db: AsyncSession = Depends(get_db),
):
    plan_result = await db.execute(select(MealPlan).where(MealPlan.id == plan_id))
    if not plan_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Plan not found")
    slot = MealSlot(
        meal_plan_id=plan_id,
        date=body.date,
        meal_type=body.meal_type,
        status="planned",
        servings=2.0,
    )
    db.add(slot)
    await db.flush()
    return {
        "id": slot.id,
        "date": str(slot.date),
        "meal_type": slot.meal_type,
        "status": slot.status,
        "recipe_id": None,
        "servings": float(slot.servings),
        "recipe": None,
    }


@router.delete("/{plan_id}/slots/{slot_id}", status_code=204)
async def delete_slot(
    plan_id: str,
    slot_id: str,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(MealSlot).where(MealSlot.id == slot_id, MealSlot.meal_plan_id == plan_id)
    )
    slot = result.scalar_one_or_none()
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")
    await db.delete(slot)


@router.put("/{plan_id}/slots/{slot_id}", response_model=MealSlotOut)
async def update_slot(
    plan_id: str,
    slot_id: str,
    body: MealSlotUpdate,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(MealSlot)
        .where(MealSlot.id == slot_id, MealSlot.meal_plan_id == plan_id)
        .options(selectinload(MealSlot.recipe))
    )
    slot = result.scalar_one_or_none()
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")

    if "status" in body.model_fields_set and body.status is not None:
        slot.status = body.status
    if "recipe_id" in body.model_fields_set:
        slot.recipe_id = body.recipe_id
    if "servings" in body.model_fields_set and body.servings is not None:
        slot.servings = body.servings
    if "notes" in body.model_fields_set:
        slot.notes = body.notes

    db.add(slot)
    await db.flush()

    # Reload with recipe
    result = await db.execute(
        select(MealSlot).where(MealSlot.id == slot_id).options(selectinload(MealSlot.recipe))
    )
    return result.scalar_one()


@router.post("/{plan_id}/slots/{slot_id}/regenerate", response_model=MealSlotOut)
async def regenerate_slot(
    plan_id: str,
    slot_id: str,
    db: AsyncSession = Depends(get_db),
    llm: LLMClient = Depends(get_llm_client),
):
    result = await db.execute(
        select(MealSlot)
        .where(MealSlot.id == slot_id, MealSlot.meal_plan_id == plan_id)
        .options(selectinload(MealSlot.recipe))
    )
    slot = result.scalar_one_or_none()
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")

    plan_result = await db.execute(select(MealPlan).where(MealPlan.id == plan_id))
    plan = plan_result.scalar_one_or_none()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")

    prefs = await user_settings(db)
    planner = PlannerService(db, llm)
    await planner.regenerate_slot_recipe(
        slot,
        plan,
        {
            "max_difficulty": prefs.get("maxDifficulty", "medium"),
            "dietary_restrictions": prefs.get("dietaryRestrictions", []),
        },
    )

    result = await db.execute(
        select(MealSlot).where(MealSlot.id == slot_id).options(selectinload(MealSlot.recipe))
    )
    return result.scalar_one()


@router.post("/{plan_id}/generate")
async def generate_plan(
    plan_id: str,
    request: Request,
    body: dict = {},
    db: AsyncSession = Depends(get_db),
    llm: LLMClient = Depends(get_llm_client),
):
    plan = await _load_plan_with_slots(plan_id, db)
    planner = PlannerService(db, llm)
    preferences = body.get("preferences", {})

    async def event_stream():
        try:
            async for msg in planner.generate_plan(
                plan=plan,
                preferences=preferences,
                schedule=body.get("schedule", {}),
                leftovers=body.get("leftovers", []),
                pantry=body.get("pantry", []),
            ):
                if msg == "__DONE__":
                    yield f"data: {json.dumps({'status': 'complete', 'plan_id': plan_id})}\n\n"
                else:
                    yield f"data: {json.dumps({'message': msg})}\n\n"
        except Exception as e:
            logger.exception("Plan generation failed")
            await db.rollback()
            yield f"data: {json.dumps({'error': str(e)})}\n\n"
        finally:
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
