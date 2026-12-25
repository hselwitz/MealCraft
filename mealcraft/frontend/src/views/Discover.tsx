import {useState} from "react";
import {Link, useNavigate, useSearchParams} from "react-router-dom";
import {useMutation, useQueryClient} from "@tanstack/react-query";
import {AnimatePresence, motion} from "framer-motion";
import {ArrowRight, Clock, Layers, Plus, SlidersHorizontal, Sparkles, Utensils} from "lucide-react";
import {apiPostStream} from "@/api/client";
import {
    discoveryApi,
    type DinnerIdea,
    type Direction,
    type DiscoveryRequest,
    type MenuDiscoveryRequest,
} from "@/api/discovery";
import {DishThumb} from "@/components/DishArt";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {useActiveBatch} from "@/hooks/useBatch";
import {useLocalStorage} from "@/hooks/useLocalStorage";
import {useRepertoire} from "@/hooks/useRepertoire";
import {useSettings} from "@/hooks/useSettings";
import type {PrepMenuOption} from "@/types";

const CRAVING_CHIPS: { emoji: string; label: string; promptText: string }[] = [
    {emoji: "💪", label: "High Protein", promptText: "high-protein"},
    {emoji: "🍳", label: "Sheet-Pan", promptText: "sheet-pan or one-pot"},
    {emoji: "🌶️", label: "Spicy", promptText: "bold spicy flavors"},
    {emoji: "🥢", label: "Bowl Night", promptText: "grain bowls that reheat great"},
    {emoji: "🧼", label: "Low Cleanup", promptText: "minimal dishes and chopping"},
    {emoji: "🍋", label: "Bright & Fresh", promptText: "bright citrus and herbs"},
    {emoji: "🧄", label: "Garlic Savory", promptText: "garlicky savory comfort"},
    {emoji: "⚡", label: "Ultra Fast", promptText: "ultra fast shortcuts"},
];

const DIRECTIONS: { value: Direction; emoji: string; label: string }[] = [
    {value: "usual", emoji: "🏡", label: "Usual groove"},
    {value: "twist", emoji: "✨", label: "Easy upgrade"},
    {value: "new", emoji: "🚀", label: "Something new"},
];

const MENU_PRESETS = [
    {emoji: "🥘", label: "Big Prep", dishCount: 3, servings: 10, activeMin: 45, hint: "3 dishes · 10 serv"},
    {emoji: "🍱", label: "2-Dish Batch", dishCount: 2, servings: 8, activeMin: 35, hint: "2 dishes · 8 serv"},
    {emoji: "⚡", label: "Small Refresh", dishCount: 2, servings: 5, activeMin: 25, hint: "2 dishes · 5 serv"},
];

export function Discover() {
    const navigate = useNavigate();
    const qc = useQueryClient();
    const [params] = useSearchParams();
    const [settings] = useSettings();
    const {data: batch} = useActiveBatch();
    const {data: repertoire} = useRepertoire();

    const initialMode = params.get("meal")
        ? "single"
        : batch && batch.dish_count > 0
            ? "single"
            : "menu";
    const [mode, setMode] = useState<"menu" | "single">(initialMode);
    const [showTuning, setShowTuning] = useState(false);

    // Core playful inputs
    const [request, setRequest] = useState("");
    const [selectedChips, setSelectedChips] = useState<string[]>([]);
    const [direction, setDirection] = useState<Direction>("twist");
    const [mealId, setMealId] = useState(params.get("meal") ?? "");

    // Menu Studio parameters
    const [dishCount, setDishCount] = useState(2);
    const [totalServings, setTotalServings] = useState(8);
    const [sessionBudget, setSessionBudget] = useState(35);
    const [replaceBatch, setReplaceBatch] = useState(false);

    // Single complementary dish parameters
    const [singleBudget, setSingleBudget] = useState(20);
    const [addServings, setAddServings] = useState(settings.defaultServings * 2);

    // Persisted results
    const [menuResults, setMenuResults] = useLocalStorage<{
        menus: PrepMenuOption[];
        request: MenuDiscoveryRequest;
    } | null>("mealcraft-menu-discovery-v1", null);
    const [singleResults, setSingleResults] = useLocalStorage<{
        ideas: DinnerIdea[];
        request: DiscoveryRequest;
    } | null>("mealcraft-discovery-v2", null);

    // SSE materialization state
    const [materializing, setMaterializing] = useState(false);
    const [matStatus, setMatStatus] = useState("");
    const [matError, setMatError] = useState<string | null>(null);

    const toggleChip = (label: string) => {
        setSelectedChips((prev) =>
            prev.includes(label) ? prev.filter((c) => c !== label) : [...prev, label]
        );
    };

    const composedRequest = (() => {
        const chipPhrases = CRAVING_CHIPS.filter((c) => selectedChips.includes(c.label)).map(
            (c) => c.promptText
        );
        return [chipPhrases.length ? `Vibe: ${chipPhrases.join(", ")}.` : "", request.trim()]
            .filter(Boolean)
            .join(" ");
    })();

    const menusMutation = useMutation({
        mutationFn: discoveryApi.menus,
        onSuccess: (data, body) => setMenuResults({menus: data.menus, request: body}),
    });

    const ideasMutation = useMutation({
        mutationFn: discoveryApi.ideas,
        onSuccess: (data, body) => setSingleResults({ideas: data.ideas, request: body}),
    });

    const addDishMutation = useMutation({
        mutationFn: discoveryApi.recipe,
        onSuccess: (data, vars) => {
            qc.invalidateQueries({queryKey: ["recipes"]});
            if (vars.batch_id) {
                qc.invalidateQueries({queryKey: ["batches"]});
                qc.invalidateQueries({queryKey: ["batch", vars.batch_id]});
                qc.invalidateQueries({queryKey: ["batch-shop", vars.batch_id]});
                qc.invalidateQueries({queryKey: ["batch-prep", vars.batch_id]});
                navigate("/");
            } else {
                navigate(`/recipes/${data.id}`);
            }
        },
    });

    const familiar = repertoire?.filter((meal) => meal.familiar || meal.saved) ?? [];
    const busy =
        menusMutation.isPending ||
        ideasMutation.isPending ||
        addDishMutation.isPending ||
        materializing;
    const error = menusMutation.error || ideasMutation.error || addDishMutation.error;

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setMatError(null);
        if (mode === "menu") {
            menusMutation.mutate({
                request: composedRequest,
                dish_count: dishCount,
                total_servings: totalServings,
                max_session_active_min: sessionBudget,
                direction,
                familiar_meal_id: mealId || undefined,
                avoid_titles: menuResults?.menus.map((m) => m.menu_title),
            });
        } else {
            addDishMutation.reset();
            ideasMutation.mutate({
                request: composedRequest,
                direction,
                max_active_min: singleBudget,
                familiar_meal_id: mealId || undefined,
                batch_id: batch?.id,
                avoid_titles: singleResults?.ideas.map((idea) => idea.title),
            });
        }
    };

    const handleMaterializeMenu = async (menu: PrepMenuOption) => {
        if (!batch) return;
        setMatError(null);
        setMaterializing(true);
        setMatStatus(`Starting ${menu.menu_title}…`);
        try {
            await new Promise<void>((resolve, reject) => {
                apiPostStream(
                    `/batches/${batch.id}/materialize-menu`,
                    {
                        menu,
                        request: menuResults?.request.request ?? composedRequest,
                        replace_existing: replaceBatch,
                    },
                    (raw) => {
                        try {
                            const evt = JSON.parse(raw);
                            if (evt.error) reject(new Error(evt.error));
                            else if (evt.message) setMatStatus(evt.message);
                        } catch {
                            // ignore non-JSON chunks
                        }
                    },
                    resolve,
                    reject
                );
            });
            await Promise.all([
                qc.invalidateQueries({queryKey: ["batches"]}),
                qc.invalidateQueries({queryKey: ["batch", batch.id]}),
                qc.invalidateQueries({queryKey: ["batch-shop", batch.id]}),
                qc.invalidateQueries({queryKey: ["batch-prep", batch.id]}),
                qc.invalidateQueries({queryKey: ["recipes"]}),
            ]);
            navigate("/");
        } catch (err) {
            setMatError(err instanceof Error ? err.message : "Failed to build menu recipes.");
        } finally {
            setMaterializing(false);
            setMatStatus("");
        }
    };

    return (
        <div className="max-w-5xl mx-auto space-y-6">
            {!settings.hasOpenRouterKey && (
                <div className="rounded-2xl border-2 border-butter-300 bg-butter-50 p-4 text-sm text-amber-950 font-medium">
                    Add your OpenRouter key in{" "}
                    <Link to="/settings" className="font-bold underline">
                        Settings
                    </Link>{" "}
                    to generate menus and recipes.
                </div>
            )}

            {/* Streamlined Visual Food Studio Header + Prompt Bar */}
            <section className="tactile-panel overflow-hidden">
                <div className="grid md:grid-cols-12">
                    <form onSubmit={handleSubmit} className="md:col-span-8 p-5 sm:p-7 space-y-5">
                        {/* Mode Toggle Pill with Spring Indicator */}
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="inline-flex rounded-2xl bg-[#f4f1e8] p-1">
                                {([
                                    ["menu", "🥘 Prep Menu"],
                                    ["single", `✨ Add a Dish${batch?.dish_count ? ` (${batch.dish_count})` : ""}`],
                                ] as const).map(([key, label]) => (
                                    <button
                                        key={key}
                                        type="button"
                                        onClick={() => setMode(key)}
                                        className="relative px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-colors"
                                    >
                                        {mode === key && (
                                            <motion.span
                                                layoutId="discover-mode-pill"
                                                transition={{type: "spring", stiffness: 450, damping: 32}}
                                                className="absolute inset-0 rounded-xl bg-white shadow-sm border border-[#e5dfd0]"
                                            />
                                        )}
                                        <span className={`relative ${mode === key ? "text-gray-900" : "text-gray-500"}`}>
                                            {label}
                                        </span>
                                    </button>
                                ))}
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowTuning((v) => !v)}
                                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border-2 transition-all ${
                                    showTuning
                                        ? "bg-primary-50 border-primary-300 text-primary-800"
                                        : "bg-white border-[#ebe6d8] text-gray-600 hover:border-gray-300"
                                }`}
                            >
                                <SlidersHorizontal size={13}/>
                                {showTuning ? "Hide options" : "Fine-tune"}
                            </button>
                        </div>

                        <div>
                            <h1 className="text-2xl sm:text-3xl kitchen-title text-gray-900">
                                {mode === "menu"
                                    ? "What sounds good this week?"
                                    : "What should pair with your batch?"}
                            </h1>
                            {mode === "single" && batch && batch.meals.length > 0 && (
                                <p className="text-xs font-semibold text-primary-700 mt-1 flex items-center gap-1.5">
                                    <Layers size={13}/>
                                    Pairing with: {batch.meals.map((m) => m.recipe.title).join(" · ")}
                                </p>
                            )}
                        </div>

                        {/* Quick Menu Cadence Presets */}
                        {mode === "menu" && (
                            <div className="grid grid-cols-3 gap-2">
                                {MENU_PRESETS.map((p) => {
                                    const active =
                                        dishCount === p.dishCount &&
                                        totalServings === p.servings &&
                                        sessionBudget === p.activeMin;
                                    return (
                                        <motion.button
                                            key={p.label}
                                            type="button"
                                            whileTap={{scale: 0.96}}
                                            onClick={() => {
                                                setDishCount(p.dishCount);
                                                setTotalServings(p.servings);
                                                setSessionBudget(p.activeMin);
                                            }}
                                            className={`rounded-2xl border-2 p-2.5 sm:p-3 text-left transition-all ${
                                                active
                                                    ? "bg-primary-50 border-primary-400 shadow-[0_2px_0_#7eeba5]"
                                                    : "bg-white border-[#ebe6d8] hover:border-primary-200"
                                            }`}
                                        >
                                            <div className="text-xs sm:text-sm font-bold text-gray-900">
                                                <span className="mr-1">{p.emoji}</span>
                                                {p.label}
                                            </div>
                                            <div className="text-[11px] text-gray-500 font-medium mt-0.5">{p.hint}</div>
                                        </motion.button>
                                    );
                                })}
                            </div>
                        )}

                        {/* 1-Tap Craving & Mood Chips */}
                        <div className="flex flex-wrap gap-1.5">
                            {CRAVING_CHIPS.map((chip) => {
                                const active = selectedChips.includes(chip.label);
                                return (
                                    <motion.button
                                        key={chip.label}
                                        type="button"
                                        whileTap={{scale: 0.92}}
                                        disabled={busy}
                                        onClick={() => toggleChip(chip.label)}
                                        className={`chip-pill ${
                                            active
                                                ? "bg-flame-500 text-white border-flame-600 shadow-[0_2px_0_#ba290c]"
                                                : "bg-[#faf7ee] text-gray-700 border-[#e5dfd0] hover:border-flame-300 hover:bg-flame-50"
                                        }`}
                                    >
                                        <span>{chip.emoji}</span>
                                        {chip.label}
                                    </motion.button>
                                );
                            })}
                        </div>

                        {/* Clean Single-Row Prompt + Action */}
                        <div className="flex flex-col sm:flex-row gap-2.5">
                            <input
                                value={request}
                                maxLength={2000}
                                disabled={busy}
                                onChange={(e) => setRequest(e.target.value)}
                                placeholder="Ingredients on hand or craving (optional)…"
                                className="flex-1 rounded-2xl border-2 border-[#e5dfd0] bg-[#fffdf7] px-4 py-3 text-sm font-medium focus:border-primary-400 focus:bg-white focus:outline-none"
                            />
                            <Button
                                type="submit"
                                size="lg"
                                loading={mode === "menu" ? menusMutation.isPending : ideasMutation.isPending}
                                disabled={busy || !settings.hasOpenRouterKey}
                                className="shrink-0"
                            >
                                <Sparkles size={17}/>
                                {mode === "menu"
                                    ? menuResults
                                        ? "Fresh Menus"
                                        : "Build Menus"
                                    : singleResults
                                        ? "3 New Ideas"
                                        : "Find Ideas"}
                            </Button>
                        </div>

                        {/* Collapsible Fine-Tune Drawer */}
                        <AnimatePresence>
                            {showTuning && (
                                <motion.div
                                    initial={{opacity: 0, height: 0}}
                                    animate={{opacity: 1, height: "auto"}}
                                    exit={{opacity: 0, height: 0}}
                                    className="overflow-hidden"
                                >
                                    <div className="rounded-2xl bg-[#faf7ee] border-2 border-[#ebe6d8] p-4 space-y-4">
                                        {/* Adventurousness */}
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-xs font-bold text-gray-600">Adventure level</span>
                                            <div className="flex flex-wrap gap-1.5">
                                                {DIRECTIONS.map((d) => (
                                                    <button
                                                        key={d.value}
                                                        type="button"
                                                        onClick={() => setDirection(d.value)}
                                                        className={`px-3 py-1 rounded-xl text-xs font-bold border-2 transition-all ${
                                                            direction === d.value
                                                                ? "bg-primary-500 border-primary-600 text-white"
                                                                : "bg-white border-[#e5dfd0] text-gray-700"
                                                        }`}
                                                    >
                                                        {d.emoji} {d.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        {mode === "menu" ? (
                                            <div className="grid grid-cols-3 gap-3">
                                                <div className="space-y-1">
                                                    <span className="text-xs font-bold text-gray-600">Dishes</span>
                                                    <div className="flex gap-1">
                                                        {[2, 3, 4].map((n) => (
                                                            <button
                                                                key={n}
                                                                type="button"
                                                                onClick={() => setDishCount(n)}
                                                                className={`flex-1 py-1 rounded-lg text-xs font-bold border ${
                                                                    dishCount === n
                                                                        ? "bg-primary-500 text-white border-primary-600"
                                                                        : "bg-white text-gray-700 border-[#e5dfd0]"
                                                                }`}
                                                            >
                                                                {n}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                                <div className="space-y-1">
                                                    <span className="text-xs font-bold text-gray-600">Portions</span>
                                                    <input
                                                        type="number"
                                                        min={2}
                                                        max={24}
                                                        value={totalServings}
                                                        onChange={(e) => setTotalServings(Number(e.target.value))}
                                                        className="w-full rounded-lg border border-[#e5dfd0] bg-white px-2.5 py-1 text-xs font-bold"
                                                    />
                                                </div>
                                                <div className="space-y-1">
                                                    <span className="text-xs font-bold text-gray-600">Hands-on</span>
                                                    <div className="flex gap-1">
                                                        {[25, 35, 45, 60].map((m) => (
                                                            <button
                                                                key={m}
                                                                type="button"
                                                                onClick={() => setSessionBudget(m)}
                                                                className={`flex-1 py-1 rounded-lg text-[11px] font-bold border ${
                                                                    sessionBudget === m
                                                                        ? "bg-primary-500 text-white border-primary-600"
                                                                        : "bg-white text-gray-700 border-[#e5dfd0]"
                                                                }`}
                                                            >
                                                                {m}m
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="space-y-1">
                                                    <span className="text-xs font-bold text-gray-600">Hands-on max</span>
                                                    <div className="flex gap-1">
                                                        {[10, 15, 20, 30].map((m) => (
                                                            <button
                                                                key={m}
                                                                type="button"
                                                                onClick={() => setSingleBudget(m)}
                                                                className={`flex-1 py-1 rounded-lg text-xs font-bold border ${
                                                                    singleBudget === m
                                                                        ? "bg-primary-500 text-white border-primary-600"
                                                                        : "bg-white text-gray-700 border-[#e5dfd0]"
                                                                }`}
                                                            >
                                                                {m}m
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                                <div className="space-y-1">
                                                    <span className="text-xs font-bold text-gray-600">Portions to add</span>
                                                    <div className="flex gap-1">
                                                        {[2, 3, 4, 6].map((s) => (
                                                            <button
                                                                key={s}
                                                                type="button"
                                                                onClick={() => setAddServings(s)}
                                                                className={`flex-1 py-1 rounded-lg text-xs font-bold border ${
                                                                    addServings === s
                                                                        ? "bg-primary-500 text-white border-primary-600"
                                                                        : "bg-white text-gray-700 border-[#e5dfd0]"
                                                                }`}
                                                            >
                                                                {s}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {familiar.length > 0 && (
                                            <div className="space-y-1.5">
                                                <span className="text-xs font-bold text-gray-600">
                                                    Anchor around a familiar meal
                                                </span>
                                                <div className="flex flex-wrap gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => setMealId("")}
                                                        className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                                                            !mealId
                                                                ? "bg-gray-900 text-white border-gray-900"
                                                                : "bg-white text-gray-600 border-[#e5dfd0]"
                                                        }`}
                                                    >
                                                        Any
                                                    </button>
                                                    {familiar.slice(0, 6).map((m) => (
                                                        <button
                                                            key={m.id}
                                                            type="button"
                                                            onClick={() => setMealId(m.id)}
                                                            className={`px-2.5 py-1 rounded-full text-xs font-bold border truncate max-w-[200px] ${
                                                                mealId === m.id
                                                                    ? "bg-primary-500 text-white border-primary-600"
                                                                    : "bg-white text-gray-700 border-[#e5dfd0]"
                                                            }`}
                                                        >
                                                            {m.title}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </form>

                    {/* Side Gouache Food Spread */}
                    <div className="hidden md:block md:col-span-4 bg-[#fff8ec] border-l-2 border-[#ebe6d8] relative">
                        <img
                            src="/art/hero-kitchen.jpg"
                            alt=""
                            aria-hidden="true"
                            className="h-full w-full object-cover"
                        />
                    </div>
                </div>
            </section>

            {(error || matError) && (
                <div role="alert" className="rounded-2xl bg-red-50 border-2 border-red-200 p-4 text-sm text-red-700 font-medium">
                    {matError || error?.message}
                </div>
            )}

            {/* Menu Studio Results — Visual Gouache Dish Tiles! */}
            {mode === "menu" && menuResults && (
                <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-xl font-display font-bold text-gray-900">
                                Pick a coordinated menu
                            </h2>
                            <p className="text-xs text-gray-500">
                                One click builds every recipe in parallel and adds them to{" "}
                                <strong className="text-gray-700">{batch?.name ?? "your batch"}</strong>.
                            </p>
                        </div>
                        {batch && batch.dish_count > 0 && (
                            <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-600 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={replaceBatch}
                                    onChange={(e) => setReplaceBatch(e.target.checked)}
                                    className="rounded accent-green-600"
                                />
                                Replace existing dishes in {batch.name}
                            </label>
                        )}
                    </div>

                    <div className="grid lg:grid-cols-2 gap-5">
                        {menuResults.menus.map((menu, idx) => (
                            <motion.article
                                key={`${menu.menu_title}-${idx}`}
                                initial={{opacity: 0, y: 12}}
                                animate={{opacity: 1, y: 0}}
                                transition={{delay: idx * 0.08}}
                                className="tactile-panel p-5 flex flex-col gap-4"
                            >
                                <div>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-extrabold uppercase tracking-wider text-primary-700">
                                            Menu Option {idx + 1}
                                        </span>
                                        <Badge variant="green">
                                            <Clock size={11} className="mr-1"/>
                                            ~{menu.estimated_session_active_min}m hands-on ·{" "}
                                            {menu.estimated_session_elapsed_min}m total
                                        </Badge>
                                    </div>
                                    <h3 className="font-display text-xl font-bold text-gray-900 mt-1">
                                        {menu.menu_title}
                                    </h3>
                                    <p className="text-sm text-gray-600 mt-1">{menu.why_it_works}</p>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="inline-flex items-center gap-1 rounded-full bg-[#f4f1e8] px-2.5 py-1 text-xs font-bold text-gray-700">
                                        <Utensils size={11}/> {menu.cookware}
                                    </span>
                                    {menu.shared_prep.map((sp) => (
                                        <Badge key={sp} variant="yellow">
                                            🤝 {sp}
                                        </Badge>
                                    ))}
                                </div>

                                {/* Appetizing Illustrated Dish Rows */}
                                <div className="space-y-2.5 flex-1">
                                    {menu.dishes.map((dish, dIdx) => (
                                        <div
                                            key={`${dish.title}-${dIdx}`}
                                            className="group rounded-2xl border-2 border-[#f4f1e8] bg-[#fffdf7] p-2.5 flex items-center gap-3"
                                        >
                                            <DishThumb
                                                title={dish.title}
                                                description={dish.description}
                                                className="h-16 w-20 rounded-xl"
                                            />
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-start justify-between gap-2">
                                                    <h4 className="font-bold text-sm text-gray-900 leading-snug">
                                                        {dish.title}
                                                    </h4>
                                                    <Badge variant="gray" className="shrink-0">
                                                        {dish.suggested_servings} serv
                                                    </Badge>
                                                </div>
                                                <p className="text-xs text-gray-500 line-clamp-2 mt-0.5">
                                                    {dish.description}
                                                </p>
                                                <p className="text-[11px] font-semibold text-primary-700 mt-1">
                                                    {dish.flavor_profile} · ~{dish.mealtime_finish_min}m finish
                                                </p>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <Button
                                    onClick={() => handleMaterializeMenu(menu)}
                                    disabled={busy || !batch || !settings.hasOpenRouterKey}
                                    className="w-full"
                                >
                                    Build &amp; Add All {menu.dishes.length} Dishes
                                    <ArrowRight size={15}/>
                                </Button>
                            </motion.article>
                        ))}
                    </div>
                </section>
            )}

            {/* Single Complementary Dish Results — Illustrated Cards */}
            {mode === "single" && singleResults && (
                <section className="space-y-4">
                    <div>
                        <h2 className="text-xl font-display font-bold text-gray-900">
                            Three ideas tailored for your batch
                        </h2>
                        <p className="text-xs text-gray-500">
                            Up to {singleResults.request.max_active_min}m hands-on · click once to add directly to{" "}
                            <strong className="text-gray-700">{batch?.name ?? "your batch"}</strong>.
                        </p>
                    </div>

                    <div className="grid md:grid-cols-3 gap-4">
                        {singleResults.ideas.map((idea, idx) => {
                            const isGeneratingThis =
                                addDishMutation.isPending &&
                                addDishMutation.variables?.idea.title === idea.title;
                            return (
                                <motion.article
                                    key={`${idea.title}-${idx}`}
                                    initial={{opacity: 0, y: 12}}
                                    animate={{opacity: 1, y: 0}}
                                    transition={{delay: idx * 0.06}}
                                    className="group tactile-panel overflow-hidden flex flex-col"
                                >
                                    <div className="relative aspect-[16/10] bg-[#fff8ec] overflow-hidden">
                                        <DishThumb
                                            title={idea.title}
                                            description={idea.description}
                                            className="h-full w-full rounded-none"
                                        />
                                        <div className="absolute bottom-2 left-2.5 flex gap-1.5">
                                            <span className="rounded-full bg-white/95 backdrop-blur px-2.5 py-0.5 text-[11px] font-bold text-gray-900 shadow-sm">
                                                {idea.active_time_min}m active · {idea.total_time_min}m total
                                            </span>
                                        </div>
                                    </div>

                                    <div className="p-4 flex-1 flex flex-col gap-3">
                                        <div>
                                            <h3 className="font-display text-lg font-bold leading-snug text-gray-900">
                                                {idea.title}
                                            </h3>
                                            <p className="text-xs text-gray-500 mt-1">{idea.description}</p>
                                        </div>

                                        {idea.synergy_note && (
                                            <div className="rounded-xl bg-primary-50 border border-primary-200 p-2.5 text-xs text-primary-900">
                                                <span className="font-bold">🤝 Batch synergy: </span>
                                                {idea.synergy_note}
                                            </div>
                                        )}

                                        <p className="text-xs text-gray-600 flex items-center gap-1.5">
                                            <Utensils size={12} className="shrink-0 text-gray-400"/>
                                            {idea.cleanup}
                                        </p>

                                        <div className="rounded-xl bg-[#faf7ee] p-2.5 text-xs text-gray-600">
                                            <span className="font-bold text-gray-800">Shortcut: </span>
                                            {idea.convenience_tip}
                                        </div>

                                        <div className="mt-auto space-y-1.5 pt-2">
                                            <Button
                                                onClick={() =>
                                                    addDishMutation.mutate({
                                                        idea,
                                                        max_active_min: singleResults.request.max_active_min,
                                                        request: singleResults.request.request,
                                                        batch_id: batch?.id,
                                                        servings: addServings,
                                                    })
                                                }
                                                disabled={busy || !batch || !settings.hasOpenRouterKey}
                                                loading={isGeneratingThis && !!addDishMutation.variables?.batch_id}
                                                className="w-full"
                                            >
                                                <Plus size={15}/> Add to Batch ({addServings} serv)
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() =>
                                                    addDishMutation.mutate({
                                                        idea,
                                                        max_active_min: singleResults.request.max_active_min,
                                                        request: singleResults.request.request,
                                                    })
                                                }
                                                disabled={busy || !settings.hasOpenRouterKey}
                                                loading={isGeneratingThis && !addDishMutation.variables?.batch_id}
                                                className="w-full"
                                            >
                                                Preview recipe only
                                            </Button>
                                        </div>
                                    </div>
                                </motion.article>
                            );
                        })}
                    </div>
                </section>
            )}

            {/* Live SSE Modal while building menu recipes */}
            {materializing && (
                <div className="fixed inset-0 !mt-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
                    <motion.div
                        initial={{scale: 0.92, opacity: 0}}
                        animate={{scale: 1, opacity: 1}}
                        className="tactile-panel p-7 text-center max-w-sm w-full mx-4 space-y-4"
                    >
                        <div className="mx-auto h-24 w-32 overflow-hidden rounded-2xl border-2 border-[#ebe6d8]">
                            <img src="/art/hero-cook.jpg" alt="" className="h-full w-full object-cover animate-pulse"/>
                        </div>
                        <p className="font-display text-xl font-bold text-gray-900">
                            Cooking up your recipes…
                        </p>
                        <p className="text-sm text-gray-500 min-h-[20px]">{matStatus}</p>
                    </motion.div>
                </div>
            )}
        </div>
    );
}
