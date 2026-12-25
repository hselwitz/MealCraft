"""Settings router — single-user app settings persisted in DB."""

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_db
from app.models.settings import AppSettings
from app.services.grocery import DEFAULT_PANTRY_STAPLES

router = APIRouter(prefix="/settings", tags=["settings"])

DEFAULT_SETTINGS = {
    "openRouterModel": settings.openrouter_model,
    "imageModel": settings.openrouter_image_model,
    "autoGenerateArt": True,
    "maxDifficulty": settings.max_difficulty,
    "ingredientOverlap": "medium",
    "defaultServings": 2,
    "calorieTarget": settings.calorie_target,
    "cuisinePreferences": [],
    "dietaryRestrictions": [],
    "pantryStaples": list(DEFAULT_PANTRY_STAPLES),
    "preferStoreBought": True,
}

SETTINGS_ID = "default"


class SettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    openRouterApiKey: str | None = None
    openRouterModel: str | None = None
    imageModel: str | None = None
    autoGenerateArt: bool | None = None
    maxDifficulty: Literal["easy", "medium", "hard"] | None = None
    ingredientOverlap: Literal["low", "medium", "high"] | None = None
    defaultServings: int | None = Field(default=None, ge=1, le=12)
    calorieTarget: int | None = Field(default=None, ge=800, le=6000)
    cuisinePreferences: list[str] | None = Field(default=None, max_length=50)
    dietaryRestrictions: list[str] | None = Field(default=None, max_length=50)
    pantryStaples: list[str] | None = Field(default=None, max_length=100)
    preferStoreBought: bool | None = None

    @field_validator("openRouterModel", "imageModel")
    @classmethod
    def validate_model(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned or "/" not in cleaned:
            raise ValueError("Use an OpenRouter model ID such as anthropic/claude-sonnet-5.6.")
        return cleaned


def public_settings(data: dict) -> dict:
    public = {**DEFAULT_SETTINGS, **data}
    key = public.pop("openRouterApiKey", "")
    public["hasOpenRouterKey"] = bool(key or settings.openrouter_api_key)
    public["openRouterKeySource"] = "settings" if key else "environment" if settings.openrouter_api_key else None
    return public


@router.get("")
async def get_settings(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(AppSettings).where(AppSettings.id == SETTINGS_ID))
    row = result.scalar_one_or_none()
    return public_settings(row.data if row else {})


@router.put("")
async def update_settings(body: SettingsUpdate, db: AsyncSession = Depends(get_db)):
    updates = body.model_dump(include=body.model_fields_set)
    if "openRouterApiKey" in updates:
        key = updates["openRouterApiKey"]
        # Null explicitly removes the saved key; blank text leaves it unchanged.
        if key is None:
            updates["openRouterApiKey"] = ""
        elif not key.strip():
            updates.pop("openRouterApiKey")
        else:
            updates["openRouterApiKey"] = key.strip()
    if "openRouterModel" in updates and updates["openRouterModel"] is None:
        raise HTTPException(
            status_code=422,
            detail="Use an OpenRouter model ID such as anthropic/claude-sonnet-5.6.",
        )

    result = await db.execute(select(AppSettings).where(AppSettings.id == SETTINGS_ID))
    row = result.scalar_one_or_none()
    if row:
        row.data = {**row.data, **updates}
        row.updated_at = datetime.now(timezone.utc)
    else:
        row = AppSettings(id=SETTINGS_ID, data=updates)
        db.add(row)
    await db.flush()
    return public_settings(row.data)
