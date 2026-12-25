from typing import Optional, List

from pydantic import BaseModel, Field


class RecipeStepOut(BaseModel):
    id: str
    step_number: int
    instruction: str
    duration_min: Optional[int] = None
    is_active: bool

    model_config = {"from_attributes": True}


class RecipeIngredientOut(BaseModel):
    id: str
    ingredient_id: str
    ingredient_name: str
    quantity: float
    unit: str
    prep_note: Optional[str] = None
    is_optional: bool

    model_config = {"from_attributes": True}


class RecipeOut(BaseModel):
    id: str
    title: str
    description: str
    prep_time_min: int
    cook_time_min: int
    total_time_min: int
    difficulty: str
    servings: float
    calories_per_serving: Optional[int] = None
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None
    tags: list = Field(default_factory=list)
    image_url: Optional[str] = None
    steps: List[RecipeStepOut] = Field(default_factory=list)
    recipe_ingredients: List[RecipeIngredientOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class RecipeListItem(BaseModel):
    id: str
    title: str
    description: str
    prep_time_min: int
    cook_time_min: int
    total_time_min: int
    difficulty: str
    servings: float
    calories_per_serving: Optional[int] = None
    tags: list = Field(default_factory=list)
    image_url: Optional[str] = None

    model_config = {"from_attributes": True}


class RecipeGenerateRequest(BaseModel):
    concept: str
    dietary_restrictions: List[str] = Field(default_factory=list)
    max_difficulty: str = "medium"
    target_servings: float = 4.0
    daily_calorie_target: Optional[int] = Field(default=None, ge=800, le=6000)


class RecipeIngredientInput(BaseModel):
    ingredient_name: str = Field(min_length=1, max_length=255)
    quantity: float = Field(gt=0)
    unit: str = Field(default="", max_length=50)
    prep_note: Optional[str] = Field(default=None, max_length=255)
    is_optional: bool = False


class RecipeStepInput(BaseModel):
    step_number: int = Field(ge=1)
    instruction: str = Field(min_length=1)
    duration_min: Optional[int] = Field(default=None, ge=0)
    is_active: bool = True


class RecipeCreateOrUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: str = Field(default="")
    prep_time_min: int = Field(default=10, ge=0)
    cook_time_min: int = Field(default=20, ge=0)
    total_time_min: Optional[int] = Field(default=None, ge=0)
    difficulty: str = Field(default="easy")
    servings: float = Field(default=4.0, gt=0, le=24)
    calories_per_serving: Optional[int] = Field(default=None, ge=0)
    protein_g: Optional[float] = Field(default=None, ge=0)
    carbs_g: Optional[float] = Field(default=None, ge=0)
    fat_g: Optional[float] = Field(default=None, ge=0)
    tags: List[str] = Field(default_factory=list)
    ingredients: List[RecipeIngredientInput] = Field(default_factory=list)
    steps: List[RecipeStepInput] = Field(default_factory=list)
