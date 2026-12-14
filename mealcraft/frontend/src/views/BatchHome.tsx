import {useState} from "react";
import {Link} from "react-router-dom";
import {AnimatePresence, motion} from "framer-motion";
import {
    Archive,
    ArrowRight,
    BookOpen,
    Check,
    Clock,
    Flame,
    Layers,
    Loader2,
    Minus,
    Palette,
    Pencil,
    Plus,
    Search,
    ShoppingCart,
    Sparkles,
    Trash2,
} from "lucide-react";
import {DishThumb} from "@/components/DishArt";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {SlideDrawer} from "@/components/ui/SlideDrawer";
import {useGenerateRecipeArt, useRecipes} from "@/hooks/useApi";
import {
    useActiveBatch,
    useAddMealToBatch,
    useBatches,
    useCreateBatch,
    useRemoveBatchMeal,
    useSelectedBatch,
    useUpdateBatch,
    useUpdateBatchMeal,
} from "@/hooks/useBatch";
import {useSettings} from "@/hooks/useSettings";
import type {BatchCadence} from "@/types";

const CADENCE_PRESETS: {
    cadence: BatchCadence;
    emoji: string;
    label: string;
    defaultName: string;
    targetDays: number;
    hint: string;
}[] = [
    {
        cadence: "big",
        emoji: "🥘",
        label: "Big Prep",
        defaultName: "Main Prep (Sun–Wed)",
        targetDays: 4,
        hint: "2–3 dishes · ~8–10 portions",
    },
    {
        cadence: "small",
        emoji: "⚡",
        label: "Small Refresh",
        defaultName: "Mid-Week Refresh",
        targetDays: 3,
        hint: "1–2 dishes · ~4–6 portions",
    },
    {
        cadence: "custom",
        emoji: "✨",
        label: "Custom",
        defaultName: "Prep Batch",
        targetDays: 4,
        hint: "Your own rhythm",
    },
];

export function BatchHome() {
    const {data: batch, isLoading, error} = useActiveBatch();
    const {data: batches} = useBatches();
    const {setSelectedBatchId} = useSelectedBatch();
    const {data: recipes} = useRecipes();
    const [settings] = useSettings();

    const createBatch = useCreateBatch();
    const updateBatch = useUpdateBatch();
    const addMeal = useAddMealToBatch();
    const updateMeal = useUpdateBatchMeal();
    const removeMeal = useRemoveBatchMeal();
    const generateArt = useGenerateRecipeArt();
    const [paintingRecipeId, setPaintingRecipeId] = useState<string | null>(null);

    const [batchDrawerOpen, setBatchDrawerOpen] = useState(false);
    const [libraryDrawerOpen, setLibraryDrawerOpen] = useState(false);
    const [librarySearch, setLibrarySearch] = useState("");
    const [pickerServings, setPickerServings] = useState<number>(settings.defaultServings * 2);

    const [newName, setNewName] = useState("Mid-Week Refresh");
    const [newCadence, setNewCadence] = useState<BatchCadence>("small");
    const [newDays, setNewDays] = useState(3);

    const [editingName, setEditingName] = useState(false);
    const [draftName, setDraftName] = useState("");

    const activeBatches = (batches ?? []).filter((b) => b.status === "active");
    const archivedBatches = (batches ?? []).filter((b) => b.status === "archived");

    const startRename = () => {
        if (!batch) return;
        setDraftName(batch.name);
        setEditingName(true);
    };

    const commitRename = () => {
        if (!batch || !draftName.trim()) {
            setEditingName(false);
            return;
        }
        updateBatch.mutate({batchId: batch.id, body: {name: draftName.trim()}});
        setEditingName(false);
    };

    const handleCreateBatch = (e: React.FormEvent) => {
        e.preventDefault();
        if (!newName.trim()) return;
        createBatch.mutate(
            {name: newName.trim(), cadence: newCadence, target_days: newDays},
            {onSuccess: () => setBatchDrawerOpen(false)}
        );
    };

    const filteredLibrary = (recipes ?? []).filter((r) => {
        if (!librarySearch.trim()) return true;
        return `${r.title} ${r.description} ${(r.tags ?? []).join(" ")}`
            .toLowerCase()
            .includes(librarySearch.trim().toLowerCase());
    });

    const hasDishes = (batch?.meals.length ?? 0) > 0;
    const shopTotal = batch?.shop_summary.total_count ?? 0;
    const shopChecked = batch?.shop_summary.checked_count ?? 0;
    const shopPct = shopTotal > 0 ? Math.round((shopChecked / shopTotal) * 100) : 0;

    const prepStepsTotal = batch?.prep_summary?.total_steps ?? 0;
    const prepStepsDone = batch?.prep_summary?.completed_count ?? 0;
    const prepPct = prepStepsTotal > 0 ? Math.round((prepStepsDone / prepStepsTotal) * 100) : 0;

    return (
        <div className="max-w-5xl mx-auto space-y-6">
            {/* Compact, Calm Batch Header */}
            <header className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 space-y-1">
                    {editingName ? (
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                commitRename();
                            }}
                            className="flex flex-wrap items-center gap-2"
                        >
                            <input
                                autoFocus
                                value={draftName}
                                onChange={(e) => setDraftName(e.target.value)}
                                className="rounded-xl border-2 border-primary-400 bg-white px-3 py-1.5 text-xl font-bold text-gray-900 focus:outline-none"
                            />
                            <Button size="sm" type="submit">
                                <Check size={14}/> Save
                            </Button>
                            <Button size="sm" variant="ghost" type="button" onClick={() => setEditingName(false)}>
                                Cancel
                            </Button>
                        </form>
                    ) : (
                        <div className="flex items-center gap-2">
                            <h1 className="text-3xl sm:text-4xl kitchen-title text-gray-900 truncate">
                                {batch?.name ?? "Prep Batch"}
                            </h1>
                            {batch && (
                                <button
                                    type="button"
                                    onClick={startRename}
                                    className="p-1.5 rounded-xl text-gray-400 hover:text-primary-700 hover:bg-white transition-colors"
                                    title="Rename batch"
                                >
                                    <Pencil size={15}/>
                                </button>
                            )}
                            {batch?.status === "archived" && <Badge variant="gray">Archived</Badge>}
                        </div>
                    )}

                    {batch && (
                        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600 font-medium">
                            <span>
                                <strong className="text-gray-900">{batch.dish_count}</strong>{" "}
                                {batch.dish_count === 1 ? "dish" : "dishes"}
                            </span>
                            <span className="text-gray-300">•</span>
                            <span>
                                <strong className="text-gray-900">{batch.total_servings}</strong>{" "}
                                {batch.total_servings === 1 ? "portion" : "portions"}
                            </span>
                            <span className="text-gray-300">•</span>
                            <div className="inline-flex items-center gap-1 rounded-full bg-white border border-[#e5dfd0] px-2.5 py-0.5 text-xs font-bold text-gray-700">
                                {[3, 4, 5, 7].map((d) => (
                                    <button
                                        key={d}
                                        type="button"
                                        onClick={() =>
                                            updateBatch.mutate({
                                                batchId: batch.id,
                                                body: {target_days: d},
                                            })
                                        }
                                        className={`px-1.5 py-0.5 rounded-full transition-colors ${
                                            batch.target_days === d
                                                ? "bg-primary-500 text-white"
                                                : "text-gray-500 hover:text-gray-900"
                                        }`}
                                        title={`Plan storage for ${d} days`}
                                    >
                                        {d}d
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Single Clean Batch Switcher / New Trigger */}
                <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => setBatchDrawerOpen(true)}>
                        <Layers size={14}/>
                        Batches{batches && batches.length > 1 ? ` (${activeBatches.length})` : ""}
                    </Button>
                    {batch && hasDishes && (
                        <button
                            type="button"
                            onClick={() =>
                                updateBatch.mutate({
                                    batchId: batch.id,
                                    body: {status: batch.status === "active" ? "archived" : "active"},
                                })
                            }
                            className="p-2 rounded-xl border-2 border-transparent text-gray-400 hover:border-[#ebe6d8] hover:bg-white hover:text-gray-800 transition-all"
                            title={batch.status === "active" ? "Archive finished batch" : "Restore batch"}
                        >
                            <Archive size={16}/>
                        </button>
                    )}
                </div>
            </header>

            {error && (
                <p role="alert" className="text-sm text-red-600 bg-red-50 border-2 border-red-200 rounded-2xl p-4">
                    {error.message}
                </p>
            )}

            {isLoading && (
                <div className="grid sm:grid-cols-2 gap-4 animate-pulse">
                    <div className="h-64 rounded-3xl bg-white border-2 border-[#ebe6d8]"/>
                    <div className="h-64 rounded-3xl bg-white border-2 border-[#ebe6d8]"/>
                </div>
            )}

            {/* Empty Batch: Magazine Welcome Spread */}
            {!isLoading && batch && !hasDishes && (
                <motion.section
                    initial={{opacity: 0, y: 12}}
                    animate={{opacity: 1, y: 0}}
                    className="tactile-panel overflow-hidden grid md:grid-cols-12"
                >
                    <div className="md:col-span-6 p-7 sm:p-9 flex flex-col justify-center space-y-4">
                        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary-100 text-primary-800 px-3 py-1 text-xs font-bold">
                            ✨ Fresh Prep Batch
                        </span>
                        <h2 className="text-3xl sm:text-4xl kitchen-title text-gray-900 leading-tight">
                            Let’s cook once &amp; eat great all week.
                        </h2>
                        <p className="text-sm sm:text-base text-gray-600">
                            Build a 2–3 dish menu that shares your oven, grains, and chopping—or pick favorites from your Library.
                        </p>
                        <div className="flex flex-wrap gap-3 pt-2">
                            <Link to="/discover">
                                <Button size="lg">
                                    <Sparkles size={17}/> Build a Prep Menu
                                </Button>
                            </Link>
                            <Button
                                size="lg"
                                variant="outline"
                                onClick={() => setLibraryDrawerOpen(true)}
                            >
                                <BookOpen size={17}/> Pick from Library
                            </Button>
                        </div>
                    </div>
                    <div className="md:col-span-6 min-h-[240px] bg-[#fff8ec]">
                        <img
                            src="/art/hero-kitchen.jpg"
                            alt="Meal prep containers illustration"
                            className="h-full w-full object-cover"
                        />
                    </div>
                </motion.section>
            )}

            {/* Visual Magazine-Grade Dish Grid */}
            {!isLoading && batch && hasDishes && (
                <section className="space-y-4">
                    <div
                        className={`grid gap-4 ${
                            batch.meals.length === 1
                                ? "grid-cols-1"
                                : batch.meals.length === 2
                                    ? "sm:grid-cols-2"
                                    : "sm:grid-cols-2 lg:grid-cols-3"
                        }`}
                    >
                        <AnimatePresence mode="popLayout">
                            {batch.meals.map((meal) => (
                                <motion.article
                                    key={meal.id}
                                    layout
                                    initial={{opacity: 0, scale: 0.96}}
                                    animate={{opacity: 1, scale: 1}}
                                    exit={{opacity: 0, scale: 0.92}}
                                    transition={{type: "spring", stiffness: 380, damping: 28}}
                                    className="group tactile-panel overflow-hidden flex flex-col hover:border-primary-300 transition-colors"
                                >
                                    {/* Appetizing Gouache Food Cover */}
                                    <Link
                                        to={`/recipes/${meal.recipe_id}`}
                                        className="relative block aspect-[16/10] overflow-hidden bg-[#fff8ec]"
                                    >
                                        <DishThumb
                                            title={meal.recipe.title}
                                            tags={meal.recipe.tags}
                                            description={meal.recipe.description}
                                            imageUrl={meal.recipe.image_url}
                                            className="h-full w-full rounded-none"
                                        />
                                        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 via-black/15 to-transparent"/>
                                        <div className="absolute bottom-2.5 left-3 right-3 flex flex-wrap items-center gap-1.5">
                                            <span className="inline-flex items-center gap-1 rounded-full bg-white/95 backdrop-blur px-2.5 py-0.5 text-xs font-bold text-gray-800 shadow-sm">
                                                <Clock size={11} className="text-flame-500"/>
                                                {meal.recipe.total_time_min}m
                                            </span>
                                            {meal.recipe.protein_g && (
                                                <span className="rounded-full bg-primary-500/95 backdrop-blur px-2.5 py-0.5 text-xs font-bold text-white shadow-sm">
                                                    {Math.round(meal.recipe.protein_g)}g protein
                                                </span>
                                            )}
                                            {meal.recipe.calories_per_serving && (
                                                <span className="rounded-full bg-white/90 backdrop-blur px-2.5 py-0.5 text-xs font-bold text-gray-700 shadow-sm">
                                                    {meal.recipe.calories_per_serving} cal
                                                </span>
                                            )}
                                        </div>
                                        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                                            {settings.hasOpenRouterKey && (
                                                <button
                                                    type="button"
                                                    disabled={paintingRecipeId === meal.recipe_id}
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        setPaintingRecipeId(meal.recipe_id);
                                                        generateArt.mutate(meal.recipe_id, {
                                                            onSettled: () =>
                                                                setPaintingRecipeId((cur) =>
                                                                    cur === meal.recipe_id ? null : cur
                                                                ),
                                                        });
                                                    }}
                                                    className={`inline-flex items-center gap-1 rounded-full bg-white/95 backdrop-blur px-2.5 py-1.5 text-[11px] font-bold text-gray-700 hover:text-flame-600 shadow-sm transition-all ${
                                                        paintingRecipeId === meal.recipe_id || !meal.recipe.image_url
                                                            ? "opacity-100"
                                                            : "opacity-0 group-hover:opacity-100 focus:opacity-100"
                                                    }`}
                                                    title={meal.recipe.image_url ? "Repaint custom art" : "Paint custom art for this dish"}
                                                >
                                                    {paintingRecipeId === meal.recipe_id ? (
                                                        <>
                                                            <Loader2 size={12} className="animate-spin text-flame-500"/>
                                                            Painting…
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Palette size={12} className="text-flame-500"/>
                                                            {meal.recipe.image_url ? "Repaint" : "Paint art"}
                                                        </>
                                                    )}
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                aria-label={`Remove ${meal.recipe.title}`}
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    removeMeal.mutate({batchId: batch.id, mealId: meal.id});
                                                }}
                                                className="p-2 rounded-full bg-white/90 backdrop-blur text-gray-500 hover:bg-red-500 hover:text-white shadow-sm opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all"
                                                title="Remove from batch"
                                            >
                                                <Trash2 size={14}/>
                                            </button>
                                        </div>
                                    </Link>

                                    {/* Card Body + Tactile Portion Stepper */}
                                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                                        <div>
                                            <Link
                                                to={`/recipes/${meal.recipe_id}`}
                                                className="font-display text-lg font-bold text-gray-900 group-hover:text-primary-700 transition-colors leading-snug block"
                                            >
                                                {meal.recipe.title}
                                            </Link>
                                            <p className="text-xs text-gray-500 line-clamp-2 mt-1">
                                                {meal.recipe.description}
                                            </p>
                                        </div>

                                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f4f1e8]">
                                            <span className="text-xs font-bold uppercase tracking-wide text-gray-400">
                                                Prepping
                                            </span>
                                            <div className="inline-flex items-center rounded-xl border-2 border-[#e5dfd0] bg-[#faf7ee] shadow-[0_2px_0_#e5dfd0]">
                                                <motion.button
                                                    type="button"
                                                    whileTap={{scale: 0.85}}
                                                    aria-label={`Decrease portions for ${meal.recipe.title}`}
                                                    disabled={meal.servings <= 1}
                                                    onClick={() =>
                                                        updateMeal.mutate({
                                                            batchId: batch.id,
                                                            mealId: meal.id,
                                                            servings: Math.max(0.5, meal.servings - 1),
                                                        })
                                                    }
                                                    className="p-1.5 text-gray-700 hover:bg-white rounded-l-lg disabled:opacity-30"
                                                >
                                                    <Minus size={14}/>
                                                </motion.button>
                                                <span className="px-2.5 font-display text-sm font-bold text-gray-900 tabular-nums min-w-[78px] text-center">
                                                    {meal.servings} {meal.servings === 1 ? "portion" : "portions"}
                                                </span>
                                                <motion.button
                                                    type="button"
                                                    whileTap={{scale: 0.85}}
                                                    aria-label={`Increase portions for ${meal.recipe.title}`}
                                                    disabled={meal.servings >= 24}
                                                    onClick={() =>
                                                        updateMeal.mutate({
                                                            batchId: batch.id,
                                                            mealId: meal.id,
                                                            servings: Math.min(24, meal.servings + 1),
                                                        })
                                                    }
                                                    className="p-1.5 text-gray-700 hover:bg-white rounded-r-lg disabled:opacity-30"
                                                >
                                                    <Plus size={14}/>
                                                </motion.button>
                                            </div>
                                        </div>
                                    </div>
                                </motion.article>
                            ))}
                        </AnimatePresence>
                    </div>

                    {/* Shared Prep Strip + Add More Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#faf7ee] border-2 border-[#ebe6d8] px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            {batch.shared_ingredients.length > 0 ? (
                                <>
                                    <span className="font-bold text-primary-800 mr-0.5">
                                        🤝 Shared ingredients:
                                    </span>
                                    {batch.shared_ingredients.map((ing) => (
                                        <span
                                            key={ing}
                                            className="rounded-full bg-primary-100 border border-primary-200 px-2.5 py-0.5 font-bold text-primary-800"
                                        >
                                            {ing}
                                        </span>
                                    ))}
                                </>
                            ) : (
                                <span className="text-gray-500 font-medium">
                                    Add a second dish to unlock shared cooking &amp; oven overlap!
                                </span>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setLibraryDrawerOpen(true)}
                            >
                                <Plus size={13}/> From Library
                            </Button>
                            <Link to="/discover">
                                <Button type="button" size="sm" variant="secondary">
                                    <Sparkles size={13}/> Find complementary dish
                                </Button>
                            </Link>
                        </div>
                    </div>
                </section>
            )}

            {/* Illustrated Shop & Cook Launch Cards */}
            {!isLoading && batch && hasDishes && (
                <section className="grid sm:grid-cols-2 gap-4">
                    {/* Shop Card */}
                    <Link
                        to="/shop"
                        className="workflow-card p-0 overflow-hidden flex items-stretch group bg-gradient-to-br from-white via-white to-sky-50/80"
                    >
                        <div className="w-28 sm:w-32 shrink-0 bg-[#fff8ec] overflow-hidden border-r-2 border-[#ebe6d8]">
                            <img
                                src="/art/hero-shop.jpg"
                                alt=""
                                aria-hidden="true"
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                        </div>
                        <div className="p-4 flex-1 flex flex-col justify-between gap-2.5 min-w-0">
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-display text-lg font-bold text-gray-900 inline-flex items-center gap-1.5">
                                        <ShoppingCart size={17} className="text-sky-600"/>
                                        Shop
                                    </span>
                                    <Badge variant={shopTotal > 0 && shopChecked === shopTotal ? "green" : "blue"}>
                                        {shopChecked}/{shopTotal}
                                    </Badge>
                                </div>
                                <p className="text-xs text-gray-600">
                                    Scaled for <strong>{batch.total_servings} portions</strong>
                                    {batch.shop_summary.consolidated ? " · smart rounded" : ""}.
                                </p>
                                {shopTotal > 0 && (
                                    <div className="h-2 bg-[#ebe6d8] rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-sky-500 rounded-full transition-all"
                                            style={{width: `${shopPct}%`}}
                                        />
                                    </div>
                                )}
                            </div>
                            <span className="inline-flex items-center gap-1 text-xs font-extrabold text-sky-700">
                                {shopChecked === shopTotal && shopTotal > 0 ? "List complete!" : "Open shopping list"}
                                <ArrowRight size={14} className="transition-transform group-hover:translate-x-1"/>
                            </span>
                        </div>
                    </Link>

                    {/* Cook Card */}
                    <Link
                        to="/cook"
                        className="workflow-card p-0 overflow-hidden flex items-stretch group bg-gradient-to-br from-white via-white to-flame-50/80"
                    >
                        <div className="w-28 sm:w-32 shrink-0 bg-[#fff8ec] overflow-hidden border-r-2 border-[#ebe6d8]">
                            <img
                                src="/art/hero-cook.jpg"
                                alt=""
                                aria-hidden="true"
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                        </div>
                        <div className="p-4 flex-1 flex flex-col justify-between gap-2.5 min-w-0">
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-display text-lg font-bold text-gray-900 inline-flex items-center gap-1.5">
                                        <Flame size={17} className="text-flame-500"/>
                                        Cook
                                    </span>
                                    {batch.prep_ready && batch.prep_summary ? (
                                        <Badge variant="green">
                                            {batch.prep_summary.session_active_min}m active
                                        </Badge>
                                    ) : batch.prep_stale ? (
                                        <Badge variant="yellow">Refresh</Badge>
                                    ) : (
                                        <Badge variant="gray">Build</Badge>
                                    )}
                                </div>
                                <p className="text-xs text-gray-600">
                                    {batch.prep_ready && batch.prep_summary
                                        ? `${prepStepsDone}/${prepStepsTotal} steps · ${batch.prep_summary.session_elapsed_min}m total with timers`
                                        : batch.prep_stale
                                            ? "Dishes changed — refresh timeline."
                                            : "Parallel oven + stove guide with timers."}
                                </p>
                                {batch.prep_ready && prepStepsTotal > 0 && (
                                    <div className="h-2 bg-[#ebe6d8] rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-flame-500 rounded-full transition-all"
                                            style={{width: `${prepPct}%`}}
                                        />
                                    </div>
                                )}
                            </div>
                            <span className="inline-flex items-center gap-1 text-xs font-extrabold text-flame-600">
                                {batch.prep_ready
                                    ? "Start Focus Cook"
                                    : batch.prep_stale
                                        ? "Refresh timeline"
                                        : "Build timeline"}
                                <ArrowRight size={14} className="transition-transform group-hover:translate-x-1"/>
                            </span>
                        </div>
                    </Link>
                </section>
            )}

            {/* Slide-Over Drawer: Switch or Create Batch */}
            <SlideDrawer
                open={batchDrawerOpen}
                onClose={() => setBatchDrawerOpen(false)}
                title="Prep Batches"
                subtitle="Switch between batches or start a new shopping + cooking session."
            >
                <div className="space-y-6">
                    {/* Existing Batches */}
                    <div className="space-y-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-gray-400">
                            Active Batches
                        </p>
                        {activeBatches.map((b) => {
                            const selected = b.id === batch?.id;
                            return (
                                <button
                                    key={b.id}
                                    type="button"
                                    onClick={() => {
                                        setSelectedBatchId(b.id);
                                        setBatchDrawerOpen(false);
                                    }}
                                    className={`w-full text-left rounded-2xl border-2 p-3.5 transition-all flex items-center justify-between gap-2 ${
                                        selected
                                            ? "bg-primary-50 border-primary-400 shadow-[0_2px_0_#7eeba5]"
                                            : "bg-white border-[#ebe6d8] hover:border-primary-300"
                                    }`}
                                >
                                    <div>
                                        <p className="font-bold text-sm text-gray-900">{b.name}</p>
                                        <p className="text-xs text-gray-500">
                                            {b.dish_count} dishes · {b.total_servings} portions · {b.target_days}d
                                        </p>
                                    </div>
                                    {selected && <Badge variant="green">Current</Badge>}
                                </button>
                            );
                        })}

                        {archivedBatches.length > 0 && (
                            <div className="pt-2 space-y-2">
                                <p className="text-xs font-bold uppercase tracking-wider text-gray-400">
                                    Archived
                                </p>
                                {archivedBatches.map((b) => (
                                    <button
                                        key={b.id}
                                        type="button"
                                        onClick={() => {
                                            setSelectedBatchId(b.id);
                                            setBatchDrawerOpen(false);
                                        }}
                                        className="w-full text-left rounded-2xl border-2 border-[#ebe6d8] bg-white/70 p-3 hover:border-gray-300 flex items-center justify-between"
                                    >
                                        <div>
                                            <p className="font-semibold text-sm text-gray-700">{b.name}</p>
                                            <p className="text-xs text-gray-400">
                                                {b.dish_count} dishes · {b.total_servings} portions
                                            </p>
                                        </div>
                                        <Badge variant="gray">Archived</Badge>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* New Batch Form */}
                    <form onSubmit={handleCreateBatch} className="space-y-3 pt-4 border-t-2 border-[#ebe6d8]">
                        <p className="text-xs font-bold uppercase tracking-wider text-primary-700">
                            Start a New Batch
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                            {CADENCE_PRESETS.map((preset) => (
                                <button
                                    key={preset.cadence}
                                    type="button"
                                    onClick={() => {
                                        setNewCadence(preset.cadence);
                                        setNewName(preset.defaultName);
                                        setNewDays(preset.targetDays);
                                    }}
                                    className={`rounded-xl border-2 p-2.5 text-left transition-all ${
                                        newCadence === preset.cadence
                                            ? "bg-primary-50 border-primary-400"
                                            : "bg-white border-[#ebe6d8] hover:border-primary-200"
                                    }`}
                                >
                                    <div className="text-base">{preset.emoji}</div>
                                    <div className="text-xs font-bold text-gray-900 mt-0.5">{preset.label}</div>
                                </button>
                            ))}
                        </div>
                        <input
                            required
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            placeholder="Batch name"
                            className="w-full rounded-xl border-2 border-[#e5dfd0] bg-white px-3 py-2 text-sm font-medium focus:border-primary-400 focus:outline-none"
                        />
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-gray-600">Days covered</span>
                            <div className="flex gap-1.5">
                                {[2, 3, 4, 5, 7].map((d) => (
                                    <button
                                        key={d}
                                        type="button"
                                        onClick={() => setNewDays(d)}
                                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border-2 ${
                                            newDays === d
                                                ? "bg-primary-500 border-primary-600 text-white"
                                                : "bg-white border-[#ebe6d8] text-gray-600"
                                        }`}
                                    >
                                        {d}d
                                    </button>
                                ))}
                            </div>
                        </div>
                        <Button type="submit" loading={createBatch.isPending} className="w-full">
                            <Plus size={15}/> Create Batch
                        </Button>
                    </form>
                </div>
            </SlideDrawer>

            {/* Slide-Over Drawer: Visual Library Picker */}
            <SlideDrawer
                open={libraryDrawerOpen}
                onClose={() => setLibraryDrawerOpen(false)}
                title="Add from Library"
                subtitle="Tap any dish to drop it straight into this batch."
            >
                <div className="space-y-4">
                    <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
                            <input
                                value={librarySearch}
                                onChange={(e) => setLibrarySearch(e.target.value)}
                                placeholder="Search your recipes…"
                                className="w-full rounded-xl border-2 border-[#e5dfd0] bg-white pl-9 pr-3 py-2 text-sm font-medium focus:border-primary-400 focus:outline-none"
                            />
                        </div>
                    </div>

                    <div className="flex items-center justify-between rounded-xl bg-[#faf7ee] border border-[#ebe6d8] px-3 py-2">
                        <span className="text-xs font-bold text-gray-600">Portions to add</span>
                        <div className="flex gap-1">
                            {[2, 3, 4, 6].map((n) => (
                                <button
                                    key={n}
                                    type="button"
                                    onClick={() => setPickerServings(n)}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                                        pickerServings === n
                                            ? "bg-primary-500 text-white"
                                            : "bg-white text-gray-600 border border-[#e5dfd0]"
                                    }`}
                                >
                                    {n}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="space-y-2.5">
                        {filteredLibrary.length === 0 ? (
                            <p className="text-sm text-gray-500 text-center py-8">No matching recipes yet.</p>
                        ) : (
                            filteredLibrary.map((recipe) => (
                                <button
                                    key={recipe.id}
                                    type="button"
                                    disabled={!batch || addMeal.isPending}
                                    onClick={() =>
                                        batch &&
                                        addMeal.mutate(
                                            {
                                                batchId: batch.id,
                                                recipe_id: recipe.id,
                                                servings: pickerServings,
                                            },
                                            {onSuccess: () => setLibraryDrawerOpen(false)}
                                        )
                                    }
                                    className="group w-full text-left rounded-2xl border-2 border-[#ebe6d8] bg-white p-2.5 hover:border-primary-400 hover:shadow-[0_3px_0_#b7f5cc] transition-all flex items-center gap-3"
                                >
                                    <DishThumb
                                        title={recipe.title}
                                        tags={recipe.tags}
                                        imageUrl={recipe.image_url}
                                        className="h-14 w-16 rounded-xl"
                                    />
                                    <div className="flex-1 min-w-0">
                                        <p className="font-bold text-sm text-gray-900 truncate">
                                            {recipe.title}
                                        </p>
                                        <p className="text-xs text-gray-500 mt-0.5">
                                            {recipe.total_time_min}m · {recipe.difficulty}
                                        </p>
                                    </div>
                                    <span className="shrink-0 rounded-xl bg-primary-100 text-primary-800 px-2.5 py-1 text-xs font-bold">
                                        + Add
                                    </span>
                                </button>
                            ))
                        )}
                    </div>
                </div>
            </SlideDrawer>
        </div>
    );
}
