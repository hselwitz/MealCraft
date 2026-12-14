import {useState} from "react";
import {Link, useNavigate, useParams} from "react-router-dom";
import {motion} from "framer-motion";
import {Check, ChevronLeft, Clock, Flame, Loader2, Minus, Palette, Pencil, Plus, Sparkles, Users} from "lucide-react";
import {CookingFeedback} from "@/components/CookingFeedback";
import {DishThumb} from "@/components/DishArt";
import {RecipeEditor} from "@/components/RecipeEditor";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {SlideDrawer} from "@/components/ui/SlideDrawer";
import {SpringCheck} from "@/components/ui/SpringCheck";
import {useGenerateRecipeArt, useRecipe} from "@/hooks/useApi";
import {useActiveBatch, useAddMealToBatch, useUpdateRecipe} from "@/hooks/useBatch";
import {useRepertoire} from "@/hooks/useRepertoire";
import {useSettings} from "@/hooks/useSettings";

const difficultyMeta = {
    easy: {label: "Easy", cls: "bg-primary-500 text-white"},
    medium: {label: "Medium", cls: "bg-butter-400 text-amber-950"},
    hard: {label: "Hard", cls: "bg-flame-500 text-white"},
};

export function RecipeDetail() {
    const {id} = useParams<{ id: string }>();
    const navigate = useNavigate();
    const {data: recipe, isLoading, error} = useRecipe(id);
    const {data: batch} = useActiveBatch();
    const [settings] = useSettings();
    const addMeal = useAddMealToBatch();
    const updateRecipe = useUpdateRecipe();
    const generateArt = useGenerateRecipeArt();

    const [scaleFactor, setScaleFactor] = useState(1);
    const [checkedIngs, setCheckedIngs] = useState<Set<string>>(new Set());
    const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set());
    const [editing, setEditing] = useState(false);
    const [batchPortions, setBatchPortions] = useState<number>(settings.defaultServings * 2);
    const [addedToBatch, setAddedToBatch] = useState(false);

    const {data: repertoire} = useRepertoire();
    const memory = repertoire?.find((meal) => meal.recipe_id === id);

    if (isLoading) {
        return (
            <div className="flex items-center justify-center min-h-64">
                <div className="animate-spin text-4xl">⏳</div>
            </div>
        );
    }

    if (error || !recipe) {
        return (
            <div className="text-center py-16 space-y-3">
                <p className="font-display text-xl font-bold text-gray-700">Recipe not found</p>
                <Button variant="outline" onClick={() => navigate(-1)}>
                    Go back
                </Button>
            </div>
        );
    }

    const diff = difficultyMeta[recipe.difficulty] ?? difficultyMeta.easy;

    const toggleIng = (ingId: string) => {
        const next = new Set(checkedIngs);
        if (next.has(ingId)) next.delete(ingId);
        else next.add(ingId);
        setCheckedIngs(next);
    };

    const toggleStep = (stepNumber: number) => {
        const next = new Set(completedSteps);
        if (next.has(stepNumber)) next.delete(stepNumber);
        else next.add(stepNumber);
        setCompletedSteps(next);
    };

    const scaledQty = (qty: number) => {
        const scaled = qty * scaleFactor;
        return scaled % 1 === 0 ? scaled.toString() : scaled.toFixed(2).replace(/\.?0+$/, "");
    };

    const steps = recipe.steps ?? [];
    const totalTime = steps.reduce((sum, s) => sum + (s.duration_min ?? 1), 0);
    const doneTime = steps
        .filter((s) => completedSteps.has(s.step_number))
        .reduce((sum, s) => sum + (s.duration_min ?? 1), 0);
    const stepPct = totalTime > 0 ? Math.round((doneTime / totalTime) * 100) : 0;

    return (
        <div className="max-w-4xl mx-auto space-y-6">
            {/* Top Nav Row */}
            <div className="flex items-center justify-between">
                <button
                    type="button"
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-gray-500 hover:text-gray-900 px-3 py-1.5 rounded-xl hover:bg-[#f4f1e8] transition-colors"
                    onClick={() => navigate(-1)}
                >
                    <ChevronLeft size={16}/>
                    Back
                </button>
                <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                    <Pencil size={14}/> Edit recipe
                </Button>
            </div>

            {/* ── FULL-BLEED ILLUSTRATED RECIPE HERO ── */}
            <section className="rounded-3xl bg-white border-2 border-[#ebe6d8] shadow-[0_5px_0_#ebe6d8] overflow-hidden">
                <div className="relative">
                    <DishThumb
                        title={recipe.title}
                        tags={recipe.tags}
                        description={recipe.description}
                        imageUrl={recipe.image_url}
                        className="h-56 sm:h-64 w-full rounded-none"
                    >
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent"/>
                        <div className="absolute top-4 left-4 right-4 flex items-start justify-between gap-2">
                            <div className="flex flex-wrap gap-2">
                                <span
                                    className={`rounded-full px-3 py-1 text-xs font-extrabold shadow-sm ${diff.cls}`}
                                >
                                    {diff.label}
                                </span>
                                {recipe.active_time_min != null && (
                                    <span className="rounded-full bg-white/95 backdrop-blur px-3 py-1 text-xs font-bold text-primary-800 shadow-sm">
                                        ⚡ {recipe.active_time_min}m hands-on
                                    </span>
                                )}
                            </div>
                            <motion.button
                                whileTap={{scale: 0.94}}
                                type="button"
                                disabled={!settings.hasOpenRouterKey || generateArt.isPending}
                                onClick={() => generateArt.mutate(recipe.id)}
                                title={
                                    settings.hasOpenRouterKey
                                        ? "Generate custom gouache food art for this recipe"
                                        : "Add an OpenRouter API key in Settings to paint custom art"
                                }
                                className="inline-flex items-center gap-1.5 rounded-full bg-white/95 hover:bg-white backdrop-blur px-3.5 py-1.5 text-xs font-bold text-gray-800 shadow-md border border-white/80 disabled:opacity-60 transition-all shrink-0"
                            >
                                {generateArt.isPending ? (
                                    <>
                                        <Loader2 size={13} className="animate-spin text-flame-500"/>
                                        Painting…
                                    </>
                                ) : recipe.image_url ? (
                                    <>
                                        <Palette size={13} className="text-flame-500"/>
                                        Repaint art
                                    </>
                                ) : (
                                    <>
                                        <Sparkles size={13} className="text-flame-500"/>
                                        Paint custom art
                                    </>
                                )}
                            </motion.button>
                        </div>
                        <div className="absolute bottom-4 left-5 right-5 space-y-2">
                            <h1 className="font-display text-2xl sm:text-4xl font-bold text-white drop-shadow leading-tight">
                                {recipe.title}
                            </h1>
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1 rounded-full bg-white/95 backdrop-blur px-3 py-1 text-xs font-bold text-gray-800">
                                    <Clock size={13} className="text-primary-600"/>
                                    {recipe.total_time_min}m total (prep {recipe.prep_time_min}m · cook{" "}
                                    {recipe.cook_time_min}m)
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-white/95 backdrop-blur px-3 py-1 text-xs font-bold text-gray-800">
                                    <Users size={13} className="text-sky-600"/>
                                    {Number((recipe.servings * scaleFactor).toFixed(1))} servings
                                </span>
                                {recipe.calories_per_serving && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-white/95 backdrop-blur px-3 py-1 text-xs font-bold text-flame-700">
                                        <Flame size={13}/>
                                        {recipe.calories_per_serving} cal
                                    </span>
                                )}
                            </div>
                        </div>
                    </DishThumb>
                </div>

                <div className="p-5 sm:p-6 space-y-4">
                    {generateArt.error && (
                        <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                            {generateArt.error.message}
                        </p>
                    )}
                    {recipe.description && (
                        <p className="text-gray-700 leading-relaxed">{recipe.description}</p>
                    )}

                    {recipe.tags && recipe.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                            {recipe.tags.map((tag) => (
                                <Badge key={tag} variant="blue">
                                    {tag}
                                </Badge>
                            ))}
                        </div>
                    )}

                    {/* Compact Nutrition Strip */}
                    {(recipe.protein_g || recipe.carbs_g || recipe.fat_g) && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
                            {recipe.calories_per_serving && (
                                <div className="rounded-2xl bg-[#fbf8f1] border border-[#ebe6d8] px-3.5 py-2.5 text-center">
                                    <div className="font-display text-xl font-bold text-gray-900">
                                        {recipe.calories_per_serving}
                                    </div>
                                    <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                                        Calories
                                    </div>
                                </div>
                            )}
                            {recipe.protein_g && (
                                <div className="rounded-2xl bg-sky-50/70 border border-sky-200 px-3.5 py-2.5 text-center">
                                    <div className="font-display text-xl font-bold text-sky-700">
                                        {recipe.protein_g}g
                                    </div>
                                    <div className="text-[11px] font-bold uppercase tracking-wider text-sky-600/80">
                                        Protein
                                    </div>
                                </div>
                            )}
                            {recipe.carbs_g && (
                                <div className="rounded-2xl bg-butter-50 border border-butter-200 px-3.5 py-2.5 text-center">
                                    <div className="font-display text-xl font-bold text-amber-800">
                                        {recipe.carbs_g}g
                                    </div>
                                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700/80">
                                        Carbs
                                    </div>
                                </div>
                            )}
                            {recipe.fat_g && (
                                <div className="rounded-2xl bg-flame-50/70 border border-flame-200 px-3.5 py-2.5 text-center">
                                    <div className="font-display text-xl font-bold text-flame-700">
                                        {recipe.fat_g}g
                                    </div>
                                    <div className="text-[11px] font-bold uppercase tracking-wider text-flame-600/80">
                                        Fat
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </section>

            {/* ── ADD TO ACTIVE PREP BATCH BAR ── */}
            <section className="rounded-3xl bg-gradient-to-r from-primary-50/80 via-white to-butter-50/70 border-2 border-primary-200 shadow-[0_4px_0_#d5e8da] p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h2 className="font-display text-lg font-bold text-gray-900">
                        Add to {batch?.name ?? "your active prep batch"}
                    </h2>
                    <p className="text-xs text-gray-600 mt-0.5">
                        Shopping and Kitchen Conductor automatically scale to your chosen portions.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    {/* Tactile Stepper */}
                    <div className="inline-flex items-center rounded-2xl bg-white border-2 border-[#e5dfd0] p-1">
                        <button
                            type="button"
                            onClick={() => {
                                setBatchPortions((p) => Math.max(1, p - 1));
                                setAddedToBatch(false);
                            }}
                            className="h-8 w-8 rounded-xl flex items-center justify-center text-gray-600 hover:bg-[#f4f1e8]"
                            aria-label="Decrease portions"
                        >
                            <Minus size={14}/>
                        </button>
                        <span className="px-3 font-display font-bold text-sm text-gray-900 tabular-nums">
                            {batchPortions} portions
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                setBatchPortions((p) => Math.min(24, p + 1));
                                setAddedToBatch(false);
                            }}
                            className="h-8 w-8 rounded-xl flex items-center justify-center text-gray-600 hover:bg-[#f4f1e8]"
                            aria-label="Increase portions"
                        >
                            <Plus size={14}/>
                        </button>
                    </div>

                    <Button
                        variant={addedToBatch ? "secondary" : "primary"}
                        disabled={!batch}
                        loading={addMeal.isPending}
                        onClick={() => {
                            if (!batch) return;
                            addMeal.mutate(
                                {batchId: batch.id, recipe_id: recipe.id, servings: batchPortions},
                                {onSuccess: () => setAddedToBatch(true)}
                            );
                        }}
                    >
                        {addedToBatch ? (
                            <>
                                <Check size={15}/> Added to batch
                            </>
                        ) : (
                            <>
                                <Plus size={15}/> Add to batch
                            </>
                        )}
                    </Button>

                    {addedToBatch && (
                        <Link to="/" className="text-sm font-bold text-primary-700 hover:underline">
                            View batch →
                        </Link>
                    )}
                </div>

                {addMeal.error && (
                    <p role="alert" className="w-full text-sm text-red-600">
                        {addMeal.error.message}
                    </p>
                )}
            </section>

            {/* ── TWO-COLUMN INGREDIENTS + INSTRUCTIONS ── */}
            <div className="grid lg:grid-cols-[320px_1fr] gap-6 items-start">
                {/* Ingredients Column */}
                <section className="rounded-3xl bg-white border-2 border-[#ebe6d8] shadow-[0_4px_0_#ebe6d8] p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-xl font-bold text-gray-900">
                            Ingredients
                        </h2>
                        <span className="text-xs font-bold text-gray-400">
                            {recipe.recipe_ingredients?.length ?? 0} items
                        </span>
                    </div>

                    {/* Scale Pills */}
                    <div className="flex flex-wrap items-center gap-1.5">
                        {[0.5, 1, 1.5, 2, 3].map((factor) => (
                            <button
                                key={factor}
                                type="button"
                                onClick={() => setScaleFactor(factor)}
                                className={`px-2.5 py-1 rounded-xl text-xs font-bold border-2 transition-all ${
                                    scaleFactor === factor
                                        ? "bg-primary-500 border-primary-600 text-white shadow-[0_2px_0_#137b3b]"
                                        : "bg-[#fbf8f1] border-[#ebe6d8] text-gray-600 hover:border-primary-300"
                                }`}
                            >
                                {factor}×
                            </button>
                        ))}
                    </div>

                    <ul className="space-y-2 divide-y divide-[#f4efe3]">
                        {recipe.recipe_ingredients?.map((ri) => {
                            const checked = checkedIngs.has(ri.id);
                            return (
                                <li
                                    key={ri.id}
                                    onClick={() => toggleIng(ri.id)}
                                    className="pt-2 first:pt-0 flex items-start gap-2.5 text-sm cursor-pointer"
                                >
                                    <div className="pt-0.5">
                                        <SpringCheck
                                            checked={checked}
                                            onChange={() => toggleIng(ri.id)}
                                            size="sm"
                                            accent="sky"
                                            label={ri.ingredient_name}
                                        />
                                    </div>
                                    <span className={checked ? "line-through text-gray-400" : "text-gray-800"}>
                                        <span className="font-bold">
                                            {scaledQty(ri.quantity)} {ri.unit}
                                        </span>{" "}
                                        <span>{ri.ingredient_name}</span>
                                        {ri.prep_note && (
                                            <span className="text-gray-400">, {ri.prep_note}</span>
                                        )}
                                        {ri.is_optional && (
                                            <span className="ml-1 text-xs text-gray-400">(optional)</span>
                                        )}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                </section>

                {/* Instructions Column */}
                <section className="space-y-3">
                    <div className="flex items-center justify-between">
                        <h2 className="font-display text-2xl font-bold text-gray-900">
                            Instructions
                        </h2>
                        {steps.length > 0 && (
                            <span className="text-xs font-bold text-gray-500">
                                {completedSteps.size}/{steps.length} done
                            </span>
                        )}
                    </div>

                    {steps.length > 0 && completedSteps.size > 0 && (
                        <div className="h-2.5 bg-[#e8e2d2] rounded-full overflow-hidden">
                            <motion.div
                                className="h-full bg-gradient-to-r from-primary-400 to-primary-600 rounded-full"
                                initial={false}
                                animate={{width: `${stepPct}%`}}
                                transition={{type: "spring", stiffness: 260, damping: 28}}
                            />
                        </div>
                    )}

                    <div className="space-y-3">
                        {steps.map((step) => {
                            const done = completedSteps.has(step.step_number);
                            return (
                                <div
                                    key={step.id}
                                    onClick={() => toggleStep(step.step_number)}
                                    className={[
                                        "flex gap-3.5 p-4 rounded-3xl border-2 cursor-pointer transition-all",
                                        done
                                            ? "bg-primary-50/50 border-primary-200 opacity-75"
                                            : "bg-white border-[#ebe6d8] shadow-[0_3px_0_#ebe6d8] hover:border-primary-300",
                                    ].join(" ")}
                                >
                                    <div className="pt-0.5">
                                        <SpringCheck
                                            checked={done}
                                            onChange={() => toggleStep(step.step_number)}
                                            size="md"
                                            accent="primary"
                                            label={`Step ${step.step_number}`}
                                        />
                                    </div>
                                    <div className="flex-1 space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-display text-sm font-bold text-gray-800">
                                                Step {step.step_number}
                                            </span>
                                            {step.duration_min != null && step.duration_min > 0 && (
                                                <span className="text-xs font-bold text-gray-500 bg-[#f4f1e8] px-2 py-0.5 rounded-lg">
                                                    {step.duration_min}m
                                                </span>
                                            )}
                                            <Badge variant={step.is_active ? "yellow" : "blue"}>
                                                {step.is_active ? "hands-on" : "passive"}
                                            </Badge>
                                        </div>
                                        <p
                                            className={`text-[15px] leading-relaxed ${
                                                done ? "text-gray-400 line-through" : "text-gray-800"
                                            }`}
                                        >
                                            {step.instruction}
                                        </p>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Cooking Memory / Feedback */}
                    <div className="rounded-3xl bg-white border-2 border-[#ebe6d8] shadow-[0_3px_0_#ebe6d8] p-5 mt-4">
                        <CookingFeedback key={recipe.id} meal={memory} recipeId={recipe.id}/>
                    </div>
                </section>
            </div>

            {/* ── EDIT RECIPE SLIDE DRAWER ── */}
            <SlideDrawer
                open={editing}
                onClose={() => setEditing(false)}
                title="Edit recipe"
                subtitle="Tweak ingredients, steps, or notes — updates everywhere in your library."
                wide
            >
                <RecipeEditor
                    initial={recipe}
                    submitLabel="Save changes"
                    isPending={updateRecipe.isPending}
                    error={updateRecipe.error}
                    onCancel={() => setEditing(false)}
                    onSubmit={(payload) =>
                        updateRecipe.mutate(
                            {id: recipe.id, body: payload},
                            {onSuccess: () => setEditing(false)}
                        )
                    }
                />
            </SlideDrawer>
        </div>
    );
}
