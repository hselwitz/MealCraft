import {useState} from "react";
import {Link, useNavigate} from "react-router-dom";
import {useMutation, useQueryClient} from "@tanstack/react-query";
import {motion} from "framer-motion";
import {ArrowRight, BookOpen, Check, Dices, Plus, Search, Trash2, Wand2} from "lucide-react";
import {discoveryApi} from "@/api/discovery";
import {CookingFeedback} from "@/components/CookingFeedback";
import {DishThumb} from "@/components/DishArt";
import {RecipeCard} from "@/components/RecipeCard";
import {RecipeEditor} from "@/components/RecipeEditor";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {SlideDrawer} from "@/components/ui/SlideDrawer";
import {RecipeCardSkeleton} from "@/components/ui/skeleton";
import {useDeleteRecipe, useGenerateRecipe, useRecipes} from "@/hooks/useApi";
import {useActiveBatch, useAddMealToBatch, useCreateRecipe} from "@/hooks/useBatch";
import {useRepertoire} from "@/hooks/useRepertoire";
import {useSettings} from "@/hooks/useSettings";
import type {RecipeSummary} from "@/types";

export function LibraryView() {
    const navigate = useNavigate();
    const qc = useQueryClient();
    const [tab, setTab] = useState<"recipes" | "saved" | "usuals">("recipes");
    const [query, setQuery] = useState("");
    const [difficultyFilter, setDifficultyFilter] = useState<string>("all");

    const [drawer, setDrawer] = useState<"none" | "new" | "generate" | "usual">("none");

    // Quick AI generate state
    const [concept, setConcept] = useState("");
    const [extraRestrictions, setExtraRestrictions] = useState("");

    // Add usual meal state
    const [usualTitle, setUsualTitle] = useState("");
    const [usualNotes, setUsualNotes] = useState("");

    const [addedRecipeId, setAddedRecipeId] = useState<string | null>(null);

    const {data: recipes, isLoading: recipesLoading} = useRecipes();
    const {data: repertoire, isLoading: repLoading} = useRepertoire();
    const {data: batch} = useActiveBatch();
    const [settings] = useSettings();

    const createRecipe = useCreateRecipe();
    const generateRecipe = useGenerateRecipe();
    const deleteRecipe = useDeleteRecipe();
    const addToBatch = useAddMealToBatch();

    const addUsual = useMutation({
        mutationFn: discoveryApi.addMeal,
        onSuccess: () => {
            qc.invalidateQueries({queryKey: ["repertoire"]});
            setUsualTitle("");
            setUsualNotes("");
            setDrawer("none");
            setTab("usuals");
        },
    });

    const deleteUsual = useMutation({
        mutationFn: discoveryApi.deleteMeal,
        onSuccess: () => qc.invalidateQueries({queryKey: ["repertoire"]}),
    });

    const savedRecipeIds = new Set(
        (repertoire ?? []).filter((m) => m.saved && m.recipe_id).map((m) => m.recipe_id!)
    );
    const batchRecipeIds = new Set((batch?.meals ?? []).map((m) => m.recipe_id));

    const normQuery = query.trim().toLowerCase();

    const filteredRecipes = (recipes ?? []).filter((r) => {
        if (tab === "saved" && !savedRecipeIds.has(r.id)) return false;
        if (difficultyFilter !== "all" && r.difficulty !== difficultyFilter) return false;
        if (normQuery) {
            const hay = `${r.title} ${r.description} ${(r.tags ?? []).join(" ")}`.toLowerCase();
            if (!hay.includes(normQuery)) return false;
        }
        return true;
    });

    const usualMeals = (repertoire ?? []).filter((m) => {
        if (!m.familiar) return false;
        if (normQuery) {
            const hay = `${m.title} ${m.notes}`.toLowerCase();
            if (!hay.includes(normQuery)) return false;
        }
        return true;
    });

    const openRandomRecipe = () => {
        const recipe = filteredRecipes[Math.floor(Math.random() * filteredRecipes.length)];
        if (recipe) navigate(`/recipes/${recipe.id}`);
    };

    const handleQuickAddToBatch = (recipeId: string, e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (!batch) return;
        addToBatch.mutate(
            {batchId: batch.id, recipe_id: recipeId, servings: settings.defaultServings * 2},
            {
                onSuccess: () => {
                    setAddedRecipeId(recipeId);
                    setTimeout(() => setAddedRecipeId((cur) => (cur === recipeId ? null : cur)), 1800);
                },
            }
        );
    };

    const handleGenerate = async () => {
        if (!concept.trim()) return;
        const custom = extraRestrictions
            ? extraRestrictions.split(",").map((s) => s.trim()).filter(Boolean)
            : [];
        const created = await generateRecipe.mutateAsync({
            concept: concept.trim(),
            dietary_restrictions: Array.from(new Set([...settings.dietaryRestrictions, ...custom])),
            max_difficulty: settings.maxDifficulty,
            target_servings: settings.defaultServings * 2,
            daily_calorie_target: settings.calorieTarget,
        });
        setConcept("");
        setExtraRestrictions("");
        setDrawer("none");
        navigate(`/recipes/${created.id}`);
    };

    return (
        <div className="max-w-5xl mx-auto space-y-6">
            {/* Header */}
            <header className="flex flex-wrap gap-4 items-end justify-between">
                <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-butter-100 text-amber-900 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider mb-1">
                        📖 Your Cookbook
                    </span>
                    <h1 className="text-3xl sm:text-4xl kitchen-title text-gray-900">
                        Recipe Library
                    </h1>
                    <p className="text-sm text-gray-500 mt-1">
                        Generated dishes, saved favorites, manual recipes, and familiar usuals in one place.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setDrawer("usual")}>
                        <Plus size={14}/> Add usual
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setDrawer("new")}>
                        <Plus size={14}/> Write recipe
                    </Button>
                    <Button size="sm" variant="flame" onClick={() => setDrawer("generate")}>
                        <Wand2 size={14}/> Generate recipe
                    </Button>
                </div>
            </header>

            {/* Tabs + Search + Difficulty Pills */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-2xl bg-white border-2 border-[#ebe6d8] p-1.5 shadow-[0_3px_0_#ebe6d8]">
                    {([
                        ["recipes", `📚 All (${recipes?.length ?? 0})`],
                        ["saved", `⭐ Saved (${savedRecipeIds.size})`],
                        ["usuals", `🏡 Usuals (${(repertoire ?? []).filter((m) => m.familiar).length})`],
                    ] as const).map(([key, label]) => {
                        const active = tab === key;
                        return (
                            <button
                                key={key}
                                type="button"
                                onClick={() => setTab(key)}
                                className={`relative px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
                                    active ? "text-white" : "text-gray-600 hover:text-gray-900"
                                }`}
                            >
                                {active && (
                                    <motion.span
                                        layoutId="library-tab-pill"
                                        transition={{type: "spring", stiffness: 460, damping: 32}}
                                        className="absolute inset-0 rounded-xl bg-primary-500 shadow-[0_2px_0_#137b3b]"
                                    />
                                )}
                                <span className="relative z-10">{label}</span>
                            </button>
                        );
                    })}
                </div>

                <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial">
                    <div className="relative flex-1 sm:w-60">
                        <Search
                            size={15}
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
                        />
                        <input
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Search dishes, tags…"
                            className="w-full rounded-2xl border-2 border-[#e5dfd0] bg-white pl-9 pr-3 py-2 text-sm font-medium focus:border-primary-500 focus:outline-none"
                        />
                    </div>
                    {tab !== "usuals" && (
                        <div className="inline-flex rounded-2xl bg-white border-2 border-[#ebe6d8] p-1">
                            {(["all", "easy", "medium", "hard"] as const).map((lvl) => (
                                <button
                                    key={lvl}
                                    type="button"
                                    onClick={() => setDifficultyFilter(lvl)}
                                    className={`px-2.5 py-1 rounded-xl text-xs font-bold capitalize transition-colors ${
                                        difficultyFilter === lvl
                                            ? "bg-gray-900 text-white"
                                            : "text-gray-500 hover:text-gray-900"
                                    }`}
                                >
                                    {lvl === "all" ? "Any" : lvl}
                                </button>
                            ))}
                        </div>
                    )}
                    {tab !== "usuals" && (
                        <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={filteredRecipes.length === 0}
                            onClick={openRandomRecipe}
                            title="Open a random recipe from these results"
                        >
                            <Dices size={15} aria-hidden="true"/> Surprise me
                        </Button>
                    )}
                </div>
            </div>

            {/* Recipes Grid (All / Saved) */}
            {tab !== "usuals" && (
                <>
                    {recipesLoading ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                            {Array.from({length: 6}).map((_, i) => (
                                <RecipeCardSkeleton key={i}/>
                            ))}
                        </div>
                    ) : filteredRecipes.length === 0 ? (
                        <div className="rounded-3xl border-2 border-dashed border-[#ded7c5] bg-white/70 p-10 text-center text-gray-500 space-y-2.5">
                            <BookOpen size={36} className="mx-auto opacity-30"/>
                            <p className="font-display text-lg font-bold text-gray-700">
                                {tab === "saved"
                                    ? "No saved favorites yet"
                                    : "No matching recipes found"}
                            </p>
                            <p className="text-sm text-gray-500">
                                {tab === "saved"
                                    ? "Open any recipe and mark it as saved to keep it here."
                                    : "Try clearing your search or cook up something fresh in Discover."}
                            </p>
                            <Link
                                to="/discover"
                                className="inline-block text-sm font-bold text-primary-700 hover:underline pt-1"
                            >
                                Discover prep ideas →
                            </Link>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                            {filteredRecipes.map((recipe) => {
                                const inBatch = batchRecipeIds.has(recipe.id);
                                const justAdded = addedRecipeId === recipe.id;
                                return (
                                    <RecipeCard
                                        key={recipe.id}
                                        recipe={recipe as unknown as RecipeSummary}
                                        footer={
                                            <>
                                                <motion.button
                                                    whileTap={{scale: 0.94}}
                                                    type="button"
                                                    disabled={!batch || addToBatch.isPending}
                                                    onClick={(e) => handleQuickAddToBatch(recipe.id, e)}
                                                    className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border-2 transition-all ${
                                                        justAdded
                                                            ? "bg-primary-500 border-primary-600 text-white shadow-[0_2px_0_#137b3b]"
                                                            : inBatch
                                                                ? "bg-primary-50 border-primary-200 text-primary-800 hover:bg-primary-100"
                                                                : "bg-white border-[#e2dbc9] text-gray-800 hover:border-primary-400 hover:text-primary-700"
                                                    }`}
                                                >
                                                    {justAdded ? (
                                                        <>
                                                            <Check size={13}/> Added!
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Plus size={13}/>
                                                            {inBatch ? "Add more" : "Add to Batch"}
                                                        </>
                                                    )}
                                                </motion.button>

                                                {!inBatch && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.preventDefault();
                                                            e.stopPropagation();
                                                            deleteRecipe.mutate(recipe.id);
                                                        }}
                                                        className="p-1.5 rounded-xl text-gray-300 hover:text-flame-600 hover:bg-flame-50 transition-colors"
                                                        title="Delete recipe"
                                                    >
                                                        <Trash2 size={14}/>
                                                    </button>
                                                )}
                                            </>
                                        }
                                    />
                                );
                            })}
                        </div>
                    )}
                </>
            )}

            {/* Familiar Usual Meals Tab */}
            {tab === "usuals" && (
                <>
                    {repLoading ? (
                        <p className="text-sm text-gray-500">Loading your usual meals…</p>
                    ) : usualMeals.length === 0 ? (
                        <div className="rounded-3xl border-2 border-dashed border-[#ded7c5] bg-white/70 p-10 text-center text-gray-500 space-y-3">
                            <p className="font-display text-lg font-bold text-gray-700">
                                No usual meals listed yet
                            </p>
                            <p className="text-sm text-gray-500 max-w-md mx-auto">
                                Add dishes you already cook on autopilot so Discover can suggest easy, adjacent twists.
                            </p>
                            <Button size="sm" variant="primary" onClick={() => setDrawer("usual")}>
                                <Plus size={14}/> Add your first usual meal
                            </Button>
                        </div>
                    ) : (
                        <div className="grid md:grid-cols-2 gap-4">
                            {usualMeals.map((meal) => (
                                <article
                                    key={meal.id}
                                    className="rounded-3xl bg-white border-2 border-[#ebe6d8] shadow-[0_4px_0_#ebe6d8] p-5 space-y-3"
                                >
                                    <div className="flex items-start gap-3.5">
                                        <DishThumb
                                            title={meal.title}
                                            description={meal.notes}
                                            className="w-16 h-16 rounded-2xl shrink-0"
                                        />
                                        <div className="flex-1 min-w-0">
                                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-primary-700">
                                                🏡 Familiar anchor
                                            </p>
                                            <h2 className="font-display text-lg font-bold text-gray-900 mt-0.5 leading-snug">
                                                {meal.title}
                                            </h2>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => deleteUsual.mutate(meal.id)}
                                            className="p-1.5 rounded-xl text-gray-300 hover:text-flame-600 hover:bg-flame-50 transition-colors"
                                            title="Remove usual meal"
                                        >
                                            <Trash2 size={15}/>
                                        </button>
                                    </div>
                                    {meal.notes && (
                                        <p className="text-sm text-gray-600 whitespace-pre-wrap leading-relaxed">
                                            {meal.notes}
                                        </p>
                                    )}
                                    <div className="flex flex-wrap gap-4 text-sm font-bold text-primary-700">
                                        <Link
                                            to={`/discover?meal=${encodeURIComponent(meal.id)}`}
                                            className="inline-flex items-center gap-1 hover:underline"
                                        >
                                            Riff on this in Discover <ArrowRight size={14}/>
                                        </Link>
                                    </div>
                                    <details className="border-t-2 border-[#f2ede0] pt-3">
                                        <summary className="text-xs font-bold text-gray-500 cursor-pointer hover:text-gray-800">
                                            Notes &amp; feedback
                                        </summary>
                                        <div className="pt-3">
                                            <CookingFeedback meal={meal}/>
                                        </div>
                                    </details>
                                </article>
                            ))}
                        </div>
                    )}
                </>
            )}

            {/* ── SLIDE DRAWER: GENERATE SINGLE RECIPE ── */}
            <SlideDrawer
                open={drawer === "generate"}
                onClose={() => setDrawer("none")}
                title="Generate a recipe"
                subtitle="Describe any dish and MealCraft will write a prep-ready recipe scaled for your kitchen."
            >
                <div className="space-y-4">
                    <Input
                        label="Dish concept"
                        placeholder="e.g. Spicy Thai peanut noodles with shredded chicken"
                        value={concept}
                        onChange={(e) => setConcept(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleGenerate()}
                    />
                    <Input
                        label="Extra dietary notes (optional)"
                        placeholder="e.g. dairy-free, extra protein"
                        value={extraRestrictions}
                        onChange={(e) => setExtraRestrictions(e.target.value)}
                    />
                    {generateRecipe.error && (
                        <p role="alert" className="text-sm text-red-600">
                            {generateRecipe.error.message}
                        </p>
                    )}
                    <Button
                        variant="flame"
                        size="lg"
                        className="w-full"
                        onClick={handleGenerate}
                        loading={generateRecipe.isPending}
                        disabled={!concept.trim() || !settings.hasOpenRouterKey}
                    >
                        <Wand2 size={16}/> Generate Recipe
                    </Button>
                </div>
            </SlideDrawer>

            {/* ── SLIDE DRAWER: ADD USUAL MEAL ── */}
            <SlideDrawer
                open={drawer === "usual"}
                onClose={() => setDrawer("none")}
                title="Add a usual meal"
                subtitle="Discover uses your familiar meals as anchors to suggest easy, convenient twists."
            >
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        addUsual.mutate({title: usualTitle.trim(), notes: usualNotes});
                    }}
                    className="space-y-4"
                >
                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                            Meal name
                        </label>
                        <input
                            required
                            maxLength={255}
                            value={usualTitle}
                            onChange={(e) => setUsualTitle(e.target.value)}
                            className="w-full rounded-2xl border-2 border-[#e5dfd0] bg-white px-4 py-2.5 text-sm font-medium focus:border-primary-500 focus:outline-none"
                            placeholder="e.g. Weeknight chicken & rice bowl"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                            Your usual ingredients / method
                        </label>
                        <textarea
                            maxLength={2000}
                            rows={4}
                            value={usualNotes}
                            onChange={(e) => setUsualNotes(e.target.value)}
                            className="w-full rounded-2xl border-2 border-[#e5dfd0] bg-white px-4 py-2.5 text-sm font-medium focus:border-primary-500 focus:outline-none"
                            placeholder="Quick description is enough — cuts, shortcuts, favorite sauces."
                        />
                    </div>
                    <Button
                        type="submit"
                        size="lg"
                        className="w-full"
                        loading={addUsual.isPending}
                        disabled={!usualTitle.trim()}
                    >
                        <Plus size={16}/> Add usual meal
                    </Button>
                </form>
            </SlideDrawer>

            {/* ── SLIDE DRAWER: WRITE MANUAL RECIPE ── */}
            <SlideDrawer
                open={drawer === "new"}
                onClose={() => setDrawer("none")}
                title="Write a recipe"
                subtitle="Add your own family favorite or meal-prep staple to your library."
                wide
            >
                <RecipeEditor
                    submitLabel="Save Recipe"
                    isPending={createRecipe.isPending}
                    error={createRecipe.error}
                    onCancel={() => setDrawer("none")}
                    onSubmit={(payload) =>
                        createRecipe.mutate(payload, {
                            onSuccess: (created) => {
                                setDrawer("none");
                                navigate(`/recipes/${created.id}`);
                            },
                        })
                    }
                />
            </SlideDrawer>
        </div>
    );
}
