// ─── Plan & Slots ────────────────────────────────────────────────────────────

export type PlanStatus = "draft" | "active" | "archived";
export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export type SlotStatus = "planned" | "cooked" | "skipped" | "eating_out";

export interface RecipeSummary {
    id: string;
    title: string;
    description: string;
    prep_time_min: number;
    cook_time_min: number;
    total_time_min: number;
    difficulty: "easy" | "medium" | "hard";
    servings: number;
    calories_per_serving: number | null;
    protein_g?: number | null;
    tags: string[];
    image_url?: string | null;
}

export interface MealSlot {
    id: string;
    meal_plan_id: string;
    date: string;
    meal_type: MealType;
    status: SlotStatus;
    recipe_id: string | null;
    servings: number;
    notes: string | null;
    recipe: RecipeSummary | null;
}

export interface MealPlan {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    calorie_target: number | null;
    status: PlanStatus;
    created_at: string;
    slots: MealSlot[];
}

export interface MealPlanListItem {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    status: PlanStatus;
    created_at: string;
}

export interface SlotConfig {
    date: string;
    meal_type: MealType;
    status?: SlotStatus;
}

export interface CreatePlanRequest {
    name: string;
    start_date: string;
    end_date: string;
    calorie_target?: number;
    slots_config: SlotConfig[];
}

export interface UpdateSlotRequest {
    status?: SlotStatus;
    recipe_id?: string | null;
    servings?: number;
    notes?: string | null;
}

// ─── Recipes ─────────────────────────────────────────────────────────────────

export interface RecipeStep {
    id: string;
    step_number: number;
    instruction: string;
    duration_min: number | null;
    is_active: boolean;
}

export interface RecipeIngredient {
    id: string;
    ingredient_id: string;
    ingredient_name: string;
    quantity: number;
    unit: string;
    prep_note: string | null;
    is_optional: boolean;
}

export interface Recipe {
    active_time_min?: number | null;
    id: string;
    title: string;
    description: string;
    prep_time_min: number;
    cook_time_min: number;
    total_time_min: number;
    difficulty: "easy" | "medium" | "hard";
    servings: number;
    calories_per_serving: number | null;
    protein_g: number | null;
    carbs_g: number | null;
    fat_g: number | null;
    tags: string[];
    image_url?: string | null;
    steps: RecipeStep[];
    recipe_ingredients: RecipeIngredient[];
}

export interface GenerateRecipeRequest {
    concept: string;
    dietary_restrictions?: string[];
    max_difficulty?: "easy" | "medium" | "hard";
    target_servings?: number;
    daily_calorie_target?: number;
}

export interface RecipeIngredientInput {
    ingredient_name: string;
    quantity: number;
    unit: string;
    prep_note?: string | null;
    is_optional?: boolean;
}

export interface RecipeStepInput {
    step_number: number;
    instruction: string;
    duration_min?: number | null;
    is_active: boolean;
}

export interface RecipeCreateOrUpdate {
    title: string;
    description: string;
    prep_time_min: number;
    cook_time_min: number;
    total_time_min?: number;
    difficulty: "easy" | "medium" | "hard";
    servings: number;
    calories_per_serving?: number | null;
    protein_g?: number | null;
    carbs_g?: number | null;
    fat_g?: number | null;
    tags: string[];
    ingredients: RecipeIngredientInput[];
    steps: RecipeStepInput[];
}

// ─── Prep Batches ────────────────────────────────────────────────────────────

export type BatchCadence = "big" | "small" | "custom";
export type BatchStatus = "active" | "archived";
export type PrepStation = "oven" | "stove" | "microwave" | "prep" | "pack";

export interface BatchMeal {
    id: string;
    recipe_id: string;
    servings: number;
    position: number;
    recipe: RecipeSummary;
}

export interface PrepBatchListItem {
    id: string;
    name: string;
    cadence: BatchCadence;
    target_days: number;
    status: BatchStatus;
    dish_count: number;
    total_servings: number;
    created_at: string;
    updated_at: string;
}

export interface PrepBatch {
    id: string;
    name: string;
    cadence: BatchCadence;
    target_days: number;
    status: BatchStatus;
    created_at: string;
    updated_at: string;
    dish_count: number;
    total_servings: number;
    shared_ingredients: string[];
    prep_ready: boolean;
    prep_stale: boolean;
    prep_summary: {
        session_active_min: number | null;
        session_elapsed_min: number | null;
        shared_components: string[];
        completed_count: number;
        total_steps: number;
    } | null;
    shop_summary: {
        total_count: number;
        checked_count: number;
        consolidated: boolean;
    };
    meals: BatchMeal[];
}

export interface PrepTimelineStep {
    id: string;
    start_min: number;
    duration_min: number;
    is_active: boolean;
    station: PrepStation;
    task: string;
    tip?: string | null;
    depends_on: string[];
    for_dishes: string[];
    timer_label?: string | null;
}

export interface PortionGuide {
    recipe_id: string;
    title: string;
    total_servings: number;
    storage_plan: string;
    reheat_and_finish: string;
    mealtime_active_min: number;
}

export interface BatchPrepSession {
    stale?: boolean;
    equipment: string[];
    mise_en_place: string[];
    shared_components: string[];
    session_active_min: number;
    session_elapsed_min: number;
    passive_min: number;
    timeline: PrepTimelineStep[];
    portioning: PortionGuide[];
    completed_steps: string[];
}

export interface BatchShoppingItem {
    id: string;
    item_key: string;
    ingredient_name: string;
    quantity: number;
    unit: string;
    store_section: StoreSection;
    notes?: string | null;
    source_recipes: string[];
    checked: boolean;
    dismissed: boolean;
    is_custom: boolean;
}

export interface BatchShoppingView {
    batch_id: string;
    scope: string;
    consolidated: boolean;
    consolidated_stale: boolean;
    items: BatchShoppingItem[];
    dismissed_items: BatchShoppingItem[];
    checked_count: number;
    total_count: number;
}

export interface MenuDishIdea {
    title: string;
    description: string;
    suggested_servings: number;
    flavor_profile: string;
    mealtime_finish_min: number;
    familiar_connection: string;
    key_ingredients: string[];
}

export interface PrepMenuOption {
    menu_title: string;
    why_it_works: string;
    estimated_session_active_min: number;
    estimated_session_elapsed_min: number;
    shared_prep: string[];
    cookware: string;
    dishes: MenuDishIdea[];
}

// ─── Leftovers ───────────────────────────────────────────────────────────────

export type LeftoverStatus = "available" | "used" | "discarded";

export interface Leftover {
    id: string;
    meal_slot_id: string;
    recipe_id: string;
    remaining_servings: number;
    stored_date: string;
    expiry_date: string;
    status: LeftoverStatus;
    used_in_slot_id: string | null;
    recipe: { id: string; title: string } | null;
}

export interface CreateLeftoverRequest {
    meal_slot_id: string;
    recipe_id: string;
    remaining_servings: number;
    stored_date: string;
    expiry_date?: string;
}

// ─── Grocery ─────────────────────────────────────────────────────────────────

export type StoreSection = "produce" | "meat" | "dairy" | "bakery" | "pantry" | "frozen" | "other";
export type GroceryStatus = "draft" | "finalized" | "ordered";

export interface GroceryItem {
    id: string;
    grocery_list_id: string;
    ingredient_id: string;
    ingredient_name: string;
    quantity: number;
    unit: string;
    store_section: StoreSection;
    checked: boolean;
    notes?: string | null;
}

export interface GroceryList {
    stale?: boolean;
    id: string;
    meal_plan_id: string;
    generated_at: string;
    status: GroceryStatus;
    items: GroceryItem[];
}

// ─── Prep Plan ───────────────────────────────────────────────────────────────

export interface PrepTask {
    task_name: string;
    duration_min: number;
    is_active: boolean;
    batch_group: string | null;
    depends_on: string[];
    tip?: string | null;
}

export interface PrepPlan {
    stale?: boolean;
    session_elapsed_min?: number;
    shared_components?: string[];
    meal_finishes?: {recipe_id: string; title: string; instructions: string; active_min: number}[];
    tasks: PrepTask[];
    total_active_min: number;
    total_passive_min: number;
    recommended_sessions: string[];
    completed_tasks?: string[];
}
