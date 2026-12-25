"""Schemas for batch-first meal prep, multi-meal menu ideation, and Kitchen Conductor prep."""

from typing import Literal
from pydantic import BaseModel, Field, computed_field, model_validator

from app.llm.schemas import PrepIngredientOutput


class BatchCreate(BaseModel):
    name: str = Field(default="This Week's Prep", min_length=1, max_length=255)
    cadence: Literal["big", "small", "custom"] = "big"
    target_days: int = Field(default=4, ge=1, le=10)


class BatchUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    cadence: Literal["big", "small", "custom"] | None = None
    target_days: int | None = Field(default=None, ge=1, le=10)
    status: Literal["active", "archived"] | None = None


class BatchMealAdd(BaseModel):
    recipe_id: str
    servings: float = Field(default=4.0, ge=0.5, le=24)


class BatchMealUpdate(BaseModel):
    servings: float = Field(ge=0.5, le=24)


class ShoppingItemPatch(BaseModel):
    item_key: str = Field(min_length=1, max_length=255)
    ingredient_name: str = Field(min_length=1, max_length=255)
    quantity: float = Field(default=1.0, ge=0)
    unit: str = ""
    store_section: Literal["produce", "meat", "dairy", "bakery", "pantry", "frozen", "other"] = "other"
    notes: str | None = None
    checked: bool | None = None
    dismissed: bool | None = None
    add_to_pantry: bool = False


class CustomShoppingItemCreate(BaseModel):
    ingredient_name: str = Field(min_length=1, max_length=255)
    quantity: float = Field(default=1.0, gt=0)
    unit: str = ""
    store_section: Literal["produce", "meat", "dairy", "bakery", "pantry", "frozen", "other"] = "other"
    notes: str | None = None


class PrepProgressUpdate(BaseModel):
    completed_steps: list[str]


# ─── Multi-Meal Menu Ideation ────────────────────────────────────────────────


class MenuDiscoveryRequest(BaseModel):
    request: str = Field(default="", max_length=2000)
    dish_count: int = Field(default=2, ge=2, le=4)
    total_servings: int = Field(default=8, ge=2, le=24)
    max_session_active_min: int = Field(default=45, ge=15, le=120)
    direction: Literal["usual", "twist", "new"] = "twist"
    familiar_meal_id: str | None = None
    avoid_titles: list[str] = Field(default_factory=list, max_length=12)


class MenuDishIdea(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: str = Field(min_length=1, max_length=500)
    suggested_servings: int = Field(ge=1, le=12)
    flavor_profile: str = Field(min_length=1, max_length=120)
    mealtime_finish_min: int = Field(ge=0, le=25)
    familiar_connection: str = Field(default="", max_length=300)
    key_ingredients: list[str] = Field(default_factory=list, max_length=10)


class PrepMenuOption(BaseModel):
    menu_title: str = Field(min_length=1, max_length=200)
    why_it_works: str = Field(min_length=1, max_length=500)
    estimated_session_active_min: int = Field(ge=5, le=180)
    estimated_session_elapsed_min: int = Field(ge=10, le=240)
    shared_prep: list[str] = Field(min_length=1, max_length=8)
    cookware: str = Field(min_length=1, max_length=200)
    dishes: list[MenuDishIdea] = Field(min_length=2, max_length=4)

    @model_validator(mode="after")
    def validate_times(self):
        if self.estimated_session_elapsed_min < self.estimated_session_active_min:
            raise ValueError("Elapsed session time cannot be shorter than active hands-on time.")
        return self


class PrepMenuIdeas(BaseModel):
    menus: list[PrepMenuOption] = Field(min_length=2, max_length=2)

    @model_validator(mode="after")
    def distinct_menus(self):
        if len({m.menu_title.strip().casefold() for m in self.menus}) != 2:
            raise ValueError("Menus must have two distinct titles.")
        return self


class MaterializeMenuRequest(BaseModel):
    menu: PrepMenuOption
    request: str = Field(default="", max_length=2000)
    replace_existing: bool = False


# ─── Kitchen Conductor Prep Session ──────────────────────────────────────────


class PrepTimelineStep(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    start_min: int = Field(ge=0)
    duration_min: int = Field(ge=1)
    is_active: bool
    station: Literal["oven", "stove", "microwave", "prep", "pack"]
    task: str = Field(min_length=1, max_length=600)
    tip: str | None = None
    depends_on: list[str] = Field(default_factory=list)
    for_dishes: list[str] = Field(default_factory=list)
    timer_label: str | None = None


class PortionGuide(BaseModel):
    recipe_id: str
    title: str
    total_servings: float
    storage_plan: str = Field(min_length=1, max_length=400)
    reheat_and_finish: str = Field(min_length=1, max_length=600)
    mealtime_active_min: int = Field(ge=0)


class BatchPrepSession(BaseModel):
    equipment: list[str] = Field(min_length=1)
    mise_en_place: list[str] = Field(default_factory=list)
    shared_components: list[str] = Field(default_factory=list)
    timeline: list[PrepTimelineStep] = Field(min_length=1)
    portioning: list[PortionGuide] = Field(min_length=1)
    grocery_ingredients: list[PrepIngredientOutput] = Field(default_factory=list)

    # Totals come from the timeline: models often add them up wrong.
    @computed_field
    @property
    def session_active_min(self) -> int:
        return sum(step.duration_min for step in self.timeline if step.is_active)

    @computed_field
    @property
    def session_elapsed_min(self) -> int:
        return max(step.start_min + step.duration_min for step in self.timeline)

    @computed_field
    @property
    def passive_min(self) -> int:
        return max(0, self.session_elapsed_min - self.session_active_min)
