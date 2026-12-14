import {useEffect, useRef, useState} from "react";
import {Link} from "react-router-dom";
import {AnimatePresence, motion} from "framer-motion";
import {
    CheckCircle2,
    ChevronDown,
    Clock,
    Coffee,
    Flame,
    Maximize2,
    Package,
    PartyPopper,
    Play,
    Sparkles,
    Timer,
    Utensils,
    Zap,
} from "lucide-react";
import {ConfettiBurst} from "@/components/ConfettiBurst";
import {CookingFeedback} from "@/components/CookingFeedback";
import {DishThumb} from "@/components/DishArt";
import {FocusCookModal} from "@/components/FocusCookModal";
import {PrepSwimlanes} from "@/components/PrepSwimlanes";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {SpringCheck} from "@/components/ui/SpringCheck";
import {
    useActiveBatch,
    useBatchPrep,
    useGenerateBatchPrep,
    usePatchBatchPrep,
} from "@/hooks/useBatch";
import {useRepertoire} from "@/hooks/useRepertoire";
import {useSettings} from "@/hooks/useSettings";
import {formatCountdown, useKitchenTimers} from "@/hooks/useTimers";
import type {PrepStation} from "@/types";

const STATION_META: Record<PrepStation, { emoji: string; label: string; color: string }> = {
    oven: {emoji: "🔥", label: "Oven", color: "bg-flame-100 text-flame-700 border-flame-300"},
    stove: {emoji: "🍳", label: "Stove", color: "bg-butter-100 text-amber-900 border-butter-300"},
    microwave: {emoji: "⚡", label: "Microwave", color: "bg-violet-100 text-violet-800 border-violet-300"},
    prep: {emoji: "🔪", label: "Prep", color: "bg-primary-100 text-primary-800 border-primary-300"},
    pack: {emoji: "📦", label: "Pack", color: "bg-sky-100 text-sky-800 border-sky-300"},
};

function formatOffset(minutes: number): string {
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hrs}:${String(mins).padStart(2, "0")}`;
}

export function CookView() {
    const [tab, setTab] = useState<"prep" | "mealtime">("prep");
    const [checkedMise, setCheckedMise] = useState<Set<string>>(new Set());
    const [setupOpen, setSetupOpen] = useState(false);
    const [focusMode, setFocusMode] = useState(false);
    const [focusStartIdx, setFocusStartIdx] = useState<number | undefined>(undefined);
    const [highlightedId, setHighlightedId] = useState<string | null>(null);
    const [confettiTick, setConfettiTick] = useState(0);
    const prevAllDoneRef = useRef(false);

    const {data: batch} = useActiveBatch();
    const {data: prep, isLoading} = useBatchPrep(batch?.id);
    const {data: repertoire} = useRepertoire();
    const [settings] = useSettings();

    const generatePrep = useGenerateBatchPrep();
    const patchPrep = usePatchBatchPrep();
    const {timers, startTimer} = useKitchenTimers();

    const completedSteps = new Set(prep?.completed_steps ?? []);
    const timeline = prep?.timeline ?? [];
    const totalSteps = timeline.length;
    const completedCount = timeline.filter((s) => completedSteps.has(s.id)).length;
    const progressPct = totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0;
    const allDone = totalSteps > 0 && completedCount === totalSteps;
    const miseTotal = prep?.mise_en_place.length ?? 0;
    const miseDoneCount = prep?.mise_en_place.filter((m) => checkedMise.has(m)).length ?? 0;

    useEffect(() => {
        if (allDone && !prevAllDoneRef.current) {
            setConfettiTick((t) => t + 1);
        }
        prevAllDoneRef.current = allDone;
    }, [allDone]);

    const stepTitleById = Object.fromEntries(timeline.map((s) => [s.id, s.task.slice(0, 48)]));

    const toggleStep = (stepId: string) => {
        if (!batch) return;
        const next = new Set(completedSteps);
        if (next.has(stepId)) next.delete(stepId);
        else next.add(stepId);
        patchPrep.mutate({batchId: batch.id, completedSteps: [...next]});
    };

    const toggleMise = (item: string) => {
        const next = new Set(checkedMise);
        if (next.has(item)) next.delete(item);
        else next.add(item);
        setCheckedMise(next);
    };

    const handleSelectFromSwimlane = (stepId: string) => {
        setHighlightedId(stepId);
        const el = document.getElementById(`prep-step-${stepId}`);
        if (el) {
            el.scrollIntoView({behavior: "smooth", block: "center"});
        }
        window.setTimeout(() => setHighlightedId((cur) => (cur === stepId ? null : cur)), 2400);
    };

    return (
        <div className="max-w-5xl mx-auto space-y-6">
            <ConfettiBurst trigger={confettiTick}/>

            {/* ── ILLUSTRATED KITCHEN CONDUCTOR HEADER ── */}
            <section className="rounded-3xl bg-white border-2 border-[#ebe6d8] shadow-[0_5px_0_#ebe6d8] overflow-hidden">
                <div className="grid md:grid-cols-[1fr_240px] items-stretch">
                    <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
                        <div className="space-y-1">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-flame-100 text-flame-700 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                                🔥 {batch?.name ?? "Active Batch"}
                                {batch ? ` · ${batch.total_servings} portions` : ""}
                            </span>
                            <h1 className="text-3xl sm:text-4xl kitchen-title text-gray-900">
                                Kitchen Conductor
                            </h1>
                            <p className="text-sm text-gray-500">
                                {prep
                                    ? `${prep.session_elapsed_min} min wall-clock (${prep.session_active_min}m hands-on) across all ${batch?.dish_count ?? 0} dishes.`
                                    : "Sequences your oven, burners, and counter prep in parallel so you finish fast."}
                            </p>
                        </div>

                        {batch && batch.dish_count > 0 && (
                            <div className="flex flex-wrap items-center gap-2.5">
                                {prep && totalSteps > 0 && (
                                    <Button
                                        variant="flame"
                                        onClick={() => {
                                            setFocusStartIdx(undefined);
                                            setFocusMode(true);
                                        }}
                                    >
                                        <Maximize2 size={15}/>
                                        Launch Focus Cook Mode
                                    </Button>
                                )}
                                <Button
                                    variant={prep ? "outline" : "primary"}
                                    onClick={() => generatePrep.mutate(batch.id)}
                                    loading={generatePrep.isPending}
                                    disabled={!settings.hasOpenRouterKey}
                                >
                                    <Sparkles size={15}/>
                                    {prep ? "Regenerate" : "Generate Prep Timeline"}
                                </Button>
                            </div>
                        )}
                    </div>

                    <div className="hidden md:block relative bg-[#fbf8f1] border-l-2 border-[#ebe6d8]">
                        <img
                            src="/art/hero-cook.jpg"
                            alt="Sheet pan roasting chicken, steaming rice pot, chopped herbs, and kitchen timer"
                            className="w-full h-full object-cover"
                        />
                    </div>
                </div>

                {/* Progress Strip inside Header */}
                {prep && totalSteps > 0 && tab === "prep" && (
                    <div className="px-5 sm:px-6 py-3 bg-[#fbf8f1] border-t-2 border-[#ebe6d8] flex items-center gap-4">
                        <span className="text-xs font-bold text-gray-600 shrink-0">
                            {allDone
                                ? "🎉 Session complete!"
                                : progressPct >= 50
                                    ? "Halfway home!"
                                    : "Prep progress"}
                        </span>
                        <div className="flex-1 h-3 bg-[#e8e2d2] rounded-full overflow-hidden">
                            <motion.div
                                className="h-full bg-gradient-to-r from-flame-400 to-primary-500 rounded-full"
                                initial={false}
                                animate={{width: `${progressPct}%`}}
                                transition={{type: "spring", stiffness: 260, damping: 28}}
                            />
                        </div>
                        <span className="font-display text-sm font-bold text-primary-700 tabular-nums shrink-0">
                            {completedCount}/{totalSteps}
                        </span>
                    </div>
                )}
            </section>

            {/* ── SEGMENTED MODE PILL (FRAMER MOTION layoutId) ── */}
            <div className="inline-flex rounded-2xl bg-white border-2 border-[#ebe6d8] p-1.5 shadow-[0_3px_0_#ebe6d8]">
                {(
                    [
                        {
                            id: "prep",
                            label: `🔥 Prep Session${totalSteps > 0 ? ` (${completedCount}/${totalSteps})` : ""}`,
                        },
                        {
                            id: "mealtime",
                            label: `🍽️ Mealtime & Reheat${batch ? ` (${batch.dish_count})` : ""}`,
                        },
                    ] as const
                ).map((item) => {
                    const active = tab === item.id;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => setTab(item.id)}
                            className={`relative px-4 py-2 rounded-xl text-sm font-bold transition-colors ${
                                active ? "text-white" : "text-gray-600 hover:text-gray-900"
                            }`}
                        >
                            {active && (
                                <motion.span
                                    layoutId="cook-mode-pill"
                                    transition={{type: "spring", stiffness: 460, damping: 32}}
                                    className="absolute inset-0 rounded-xl bg-primary-500 shadow-[0_2px_0_#137b3b]"
                                />
                            )}
                            <span className="relative z-10">{item.label}</span>
                        </button>
                    );
                })}
            </div>

            {generatePrep.error && (
                <p role="alert" className="text-sm text-red-700 bg-red-50 border-2 border-red-200 rounded-2xl p-4">
                    {generatePrep.error.message}
                </p>
            )}

            {batch && batch.dish_count === 0 && (
                <div className="rounded-3xl border-2 border-dashed border-[#ded7c5] bg-white/70 p-10 text-center space-y-3">
                    <Flame size={36} className="mx-auto text-flame-300"/>
                    <p className="font-display text-xl font-bold text-gray-800">
                        No dishes in your active batch yet
                    </p>
                    <p className="text-sm text-gray-500">
                        Add 2–3 dishes in{" "}
                        <Link to="/" className="font-bold text-primary-700 hover:underline">
                            Batch
                        </Link>{" "}
                        or{" "}
                        <Link to="/discover" className="font-bold text-primary-700 hover:underline">
                            Discover
                        </Link>{" "}
                        to generate a parallelized cooking timeline.
                    </p>
                </div>
            )}

            {/* ── TAB 1: PREP SESSION RUN-OF-SHOW ── */}
            {tab === "prep" && batch && batch.dish_count > 0 && (
                <>
                    {prep?.stale && (
                        <div className="rounded-2xl bg-butter-50 border-2 border-butter-300 p-4 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2">
                            <span>
                                Dishes, portions, or settings changed since this prep timeline was generated.
                            </span>
                            <Button
                                size="sm"
                                loading={generatePrep.isPending}
                                onClick={() => generatePrep.mutate(batch.id)}
                            >
                                Refresh timeline
                            </Button>
                        </div>
                    )}

                    {!isLoading && !prep && !generatePrep.isPending && (
                        <div className="rounded-3xl bg-white border-2 border-[#ebe6d8] shadow-[0_4px_0_#ebe6d8] p-8 text-center space-y-4">
                            <img
                                src="/art/hero-cook.jpg"
                                alt="Kitchen conductor illustration"
                                className="w-44 h-28 object-cover rounded-2xl mx-auto border-2 border-[#ebe6d8]"
                            />
                            <div className="space-y-1.5">
                                <p className="font-display text-2xl font-bold text-gray-900">
                                    Ready to cook {batch.dish_count}{" "}
                                    {batch.dish_count === 1 ? "dish" : "dishes"} ({batch.total_servings} portions)
                                </p>
                                <p className="text-sm text-gray-500 max-w-lg mx-auto">
                                    MealCraft coordinates your oven, burners, microwave, and counter prep in parallel so you finish in the shortest wall-clock time.
                                </p>
                            </div>
                            <Button
                                size="lg"
                                variant="flame"
                                disabled={!settings.hasOpenRouterKey}
                                onClick={() => generatePrep.mutate(batch.id)}
                            >
                                <Sparkles size={17}/> Generate Kitchen Conductor
                            </Button>
                        </div>
                    )}

                    {prep && (
                        <div className="space-y-6">
                            {/* Summary Metrics */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div className="rounded-2xl bg-white border-2 border-[#ebe6d8] shadow-[0_3px_0_#ebe6d8] px-4 py-3.5 flex items-center gap-3">
                                    <span className="h-10 w-10 rounded-xl bg-butter-100 text-amber-700 flex items-center justify-center shrink-0">
                                        <Zap size={20}/>
                                    </span>
                                    <div>
                                        <div className="font-display text-2xl font-bold text-gray-900 leading-none">
                                            {prep.session_active_min}m
                                        </div>
                                        <div className="text-xs font-semibold text-gray-500 mt-0.5">
                                            Hands-on
                                        </div>
                                    </div>
                                </div>
                                <div className="rounded-2xl bg-white border-2 border-[#ebe6d8] shadow-[0_3px_0_#ebe6d8] px-4 py-3.5 flex items-center gap-3">
                                    <span className="h-10 w-10 rounded-xl bg-flame-100 text-flame-600 flex items-center justify-center shrink-0">
                                        <Clock size={20}/>
                                    </span>
                                    <div>
                                        <div className="font-display text-2xl font-bold text-gray-900 leading-none">
                                            {prep.session_elapsed_min}m
                                        </div>
                                        <div className="text-xs font-semibold text-gray-500 mt-0.5">
                                            Wall-clock
                                        </div>
                                    </div>
                                </div>
                                <div className="rounded-2xl bg-white border-2 border-[#ebe6d8] shadow-[0_3px_0_#ebe6d8] px-4 py-3.5 flex items-center gap-3">
                                    <span className="h-10 w-10 rounded-xl bg-sky-100 text-sky-600 flex items-center justify-center shrink-0">
                                        <Coffee size={20}/>
                                    </span>
                                    <div>
                                        <div className="font-display text-2xl font-bold text-gray-900 leading-none">
                                            {prep.passive_min}m
                                        </div>
                                        <div className="text-xs font-semibold text-gray-500 mt-0.5">
                                            Passive cook
                                        </div>
                                    </div>
                                </div>
                                <div className="rounded-2xl bg-white border-2 border-[#ebe6d8] shadow-[0_3px_0_#ebe6d8] px-4 py-3.5 flex items-center gap-3">
                                    <span className="h-10 w-10 rounded-xl bg-primary-100 text-primary-600 flex items-center justify-center shrink-0">
                                        <CheckCircle2 size={20}/>
                                    </span>
                                    <div>
                                        <div className="font-display text-2xl font-bold text-gray-900 leading-none">
                                            {completedCount}/{totalSteps}
                                        </div>
                                        <div className="text-xs font-semibold text-gray-500 mt-0.5">
                                            Steps done
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {allDone && (
                                <motion.div
                                    initial={{scale: 0.95, opacity: 0}}
                                    animate={{scale: 1, opacity: 1}}
                                    className="tactile-panel p-5 bg-gradient-to-r from-primary-50 via-white to-butter-50 border-primary-300 flex flex-wrap items-center justify-between gap-4"
                                >
                                    <div className="flex items-center gap-3">
                                        <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-500 text-white shadow-[0_3px_0_#137b3b]">
                                            <PartyPopper size={24}/>
                                        </span>
                                        <div>
                                            <p className="font-display text-xl font-bold text-gray-900">
                                                All {totalSteps} steps done!
                                            </p>
                                            <p className="text-xs text-gray-600">
                                                {batch.total_servings} portions ready to eat. Switch to Mealtime when you’re hungry!
                                            </p>
                                        </div>
                                    </div>
                                    <Button size="sm" onClick={() => setTab("mealtime")}>
                                        View Mealtime &amp; Reheat →
                                    </Button>
                                </motion.div>
                            )}

                            {/* Visual Parallel Swimlane Timeline — Front and Center */}
                            <PrepSwimlanes
                                timeline={timeline}
                                elapsedMin={prep.session_elapsed_min}
                                completedSteps={completedSteps}
                                highlightedId={highlightedId}
                                onSelectStep={handleSelectFromSwimlane}
                            />

                            {/* Compact Collapsible "Before you start" Drawer (Equipment + Mise en Place) */}
                            {(prep.equipment.length > 0 || miseTotal > 0 || prep.shared_components.length > 0) && (
                                <div className="rounded-3xl bg-white border-2 border-[#ebe6d8] shadow-[0_3px_0_#ebe6d8] overflow-hidden">
                                    <button
                                        type="button"
                                        onClick={() => setSetupOpen((o) => !o)}
                                        className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#fbf8f1] transition-colors text-left"
                                    >
                                        <div className="flex flex-wrap items-center gap-2.5">
                                            <span className="h-8 w-8 rounded-xl bg-primary-100 text-primary-700 flex items-center justify-center">
                                                <Utensils size={15}/>
                                            </span>
                                            <div>
                                                <span className="font-display text-base font-bold text-gray-900">
                                                    Before you start
                                                </span>
                                                <span className="text-xs text-gray-500 ml-2">
                                                    {prep.equipment.length} tools
                                                    {miseTotal > 0
                                                        ? ` · ${miseDoneCount}/${miseTotal} counter prep items checked`
                                                        : ""}
                                                </span>
                                            </div>
                                        </div>
                                        <ChevronDown
                                            size={18}
                                            className={`text-gray-400 transition-transform ${
                                                setupOpen ? "rotate-180" : ""
                                            }`}
                                        />
                                    </button>

                                    <AnimatePresence initial={false}>
                                        {setupOpen && (
                                            <motion.div
                                                initial={{height: 0, opacity: 0}}
                                                animate={{height: "auto", opacity: 1}}
                                                exit={{height: 0, opacity: 0}}
                                                transition={{duration: 0.2}}
                                                className="overflow-hidden border-t-2 border-[#ebe6d8]"
                                            >
                                                <div className="p-5 grid md:grid-cols-2 gap-5 bg-[#fffdf9]">
                                                    <div className="space-y-3">
                                                        <p className="text-xs font-bold uppercase tracking-wider text-gray-400">
                                                            Pull out equipment
                                                        </p>
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {prep.equipment.map((eq) => (
                                                                <span
                                                                    key={eq}
                                                                    className="rounded-full bg-[#f4f1e8] border border-[#e3dccb] px-3 py-1 text-xs font-semibold text-gray-800"
                                                                >
                                                                    {eq}
                                                                </span>
                                                            ))}
                                                        </div>
                                                        {prep.shared_components.length > 0 && (
                                                            <div className="rounded-2xl bg-primary-50 border-2 border-primary-200 p-3 text-xs text-primary-900">
                                                                <span className="font-bold">Shared batch work: </span>
                                                                {prep.shared_components.join(" · ")}
                                                            </div>
                                                        )}
                                                    </div>

                                                    {miseTotal > 0 && (
                                                        <div className="space-y-2.5">
                                                            <p className="text-xs font-bold uppercase tracking-wider text-gray-400">
                                                                Mise en place (set on counter)
                                                            </p>
                                                            <ul className="space-y-2">
                                                                {prep.mise_en_place.map((item) => {
                                                                    const done = checkedMise.has(item);
                                                                    return (
                                                                        <li
                                                                            key={item}
                                                                            onClick={() => toggleMise(item)}
                                                                            className="flex items-center gap-2.5 text-sm cursor-pointer"
                                                                        >
                                                                            <SpringCheck
                                                                                checked={done}
                                                                                onChange={() => toggleMise(item)}
                                                                                size="sm"
                                                                                accent="primary"
                                                                                label={item}
                                                                            />
                                                                            <span
                                                                                className={
                                                                                    done
                                                                                        ? "line-through text-gray-400"
                                                                                        : "text-gray-800 font-medium"
                                                                                }
                                                                            >
                                                                                {item}
                                                                            </span>
                                                                        </li>
                                                                    );
                                                                })}
                                                            </ul>
                                                        </div>
                                                    )}
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            )}

                            {/* Chronological Run-of-Show */}
                            <section className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h2 className="font-display text-2xl font-bold text-gray-900">
                                        Run-of-show
                                    </h2>
                                    <span className="text-xs font-semibold text-gray-500">
                                        Tap any step to check off · tap Focus for full-screen mode
                                    </span>
                                </div>

                                <div className="space-y-3">
                                    {timeline.map((step, idx) => {
                                        const isDone = completedSteps.has(step.id);
                                        const unmetDeps = step.depends_on.filter(
                                            (dep) => !completedSteps.has(dep)
                                        );
                                        const isReady = !isDone && unmetDeps.length === 0;
                                        const station = STATION_META[step.station] ?? STATION_META.prep;
                                        const activeTimer = timers.find((t) => t.id === `step-${step.id}`);
                                        const isHighlighted = highlightedId === step.id;

                                        return (
                                            <motion.div
                                                id={`prep-step-${step.id}`}
                                                key={step.id}
                                                layout
                                                onClick={() => toggleStep(step.id)}
                                                className={[
                                                    "rounded-3xl border-2 p-4 sm:p-5 cursor-pointer transition-all",
                                                    isHighlighted
                                                        ? "ring-4 ring-flame-300 border-flame-500 bg-flame-50/40 shadow-[0_4px_0_#f4431e]"
                                                        : isDone
                                                            ? "bg-primary-50/45 border-primary-200/80 opacity-70"
                                                            : isReady
                                                                ? "bg-white border-[#ebe6d8] shadow-[0_4px_0_#ebe6d8] hover:border-primary-400"
                                                                : "bg-[#faf7ee]/85 border-[#ebe6d8]",
                                                ].join(" ")}
                                            >
                                                <div className="flex items-start gap-3.5">
                                                    <div className="pt-0.5">
                                                        <SpringCheck
                                                            checked={isDone}
                                                            onChange={() => toggleStep(step.id)}
                                                            size="lg"
                                                            accent="primary"
                                                            label={`Mark step ${idx + 1} done`}
                                                        />
                                                    </div>

                                                    <div className="flex-1 min-w-0 space-y-2">
                                                        {/* Meta Row */}
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <span className="font-mono text-xs font-extrabold text-gray-800 bg-[#f4f1e8] rounded-lg px-2.5 py-0.5">
                                                                    {formatOffset(step.start_min)}
                                                                </span>
                                                                <span
                                                                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${station.color}`}
                                                                >
                                                                    {station.emoji} {station.label}
                                                                </span>
                                                                <Badge variant={step.is_active ? "yellow" : "blue"}>
                                                                    {step.is_active ? "hands-on" : "passive"} ·{" "}
                                                                    {step.duration_min}m
                                                                </Badge>
                                                                {isReady && (
                                                                    <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-primary-700">
                                                                        <span className="h-2 w-2 rounded-full bg-primary-500 animate-pulse"/>
                                                                        Ready now
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setFocusStartIdx(idx);
                                                                    setFocusMode(true);
                                                                }}
                                                                className="text-xs font-bold text-gray-400 hover:text-flame-600 inline-flex items-center gap-1 px-2 py-1 rounded-xl hover:bg-flame-50 transition-colors"
                                                                title="Open this step in Focus Cook Mode"
                                                            >
                                                                <Maximize2 size={12}/> Focus
                                                            </button>
                                                        </div>

                                                        {/* Instruction */}
                                                        <p
                                                            className={`text-[15px] sm:text-base leading-relaxed ${
                                                                isDone
                                                                    ? "line-through text-gray-400"
                                                                    : "text-gray-900 font-semibold"
                                                            }`}
                                                        >
                                                            {step.task}
                                                        </p>

                                                        {step.tip && (
                                                            <p className="text-xs text-sky-900 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">
                                                                <span className="font-bold">Chef tip: </span>
                                                                {step.tip}
                                                            </p>
                                                        )}

                                                        {/* Dishes + Dependencies + Timer Action */}
                                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                                            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                                                                {step.for_dishes.length > 0 && (
                                                                    <span className="font-medium">
                                                                        {step.for_dishes.join(" · ")}
                                                                    </span>
                                                                )}
                                                                {unmetDeps.length > 0 && !isDone && (
                                                                    <span className="text-amber-700 font-medium">
                                                                        ⏳ Waiting on:{" "}
                                                                        {unmetDeps
                                                                            .map((d) => stepTitleById[d] ?? d)
                                                                            .join(" · ")}
                                                                    </span>
                                                                )}
                                                            </div>

                                                            {(!step.is_active || step.timer_label) && !isDone && (
                                                                <motion.button
                                                                    whileTap={{scale: 0.94}}
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        startTimer(
                                                                            `step-${step.id}`,
                                                                            step.timer_label ||
                                                                                step.task.slice(0, 28),
                                                                            step.duration_min
                                                                        );
                                                                    }}
                                                                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold border-2 transition-all ${
                                                                        activeTimer
                                                                            ? "bg-sky-500 border-sky-600 text-white shadow-[0_2px_0_#0369a1]"
                                                                            : "bg-butter-100 border-butter-400 text-amber-950 shadow-[0_2px_0_#eab308] hover:bg-butter-200"
                                                                    }`}
                                                                >
                                                                    {activeTimer ? (
                                                                        <>
                                                                            <Timer size={13}/>
                                                                            {activeTimer.done
                                                                                ? "DONE!"
                                                                                : formatCountdown(
                                                                                    activeTimer.remainingSeconds
                                                                                )}
                                                                        </>
                                                                    ) : (
                                                                        <>
                                                                            <Play size={12}/>
                                                                            Start {step.duration_min}m timer
                                                                        </>
                                                                    )}
                                                                </motion.button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </motion.div>
                                        );
                                    })}
                                </div>
                            </section>

                            {/* Container & Storage Wrap-up */}
                            {prep.portioning.length > 0 && (
                                <section className="space-y-3">
                                    <h2 className="font-display text-2xl font-bold text-gray-900 flex items-center gap-2">
                                        <Package size={20} className="text-primary-600"/>
                                        Portion &amp; store
                                    </h2>
                                    <div className="grid md:grid-cols-2 gap-3.5">
                                        {prep.portioning.map((guide) => {
                                            const matchedMeal = batch.meals.find((m) => m.recipe_id === guide.recipe_id);
                                            return (
                                            <div
                                                key={guide.recipe_id}
                                                className="rounded-3xl bg-white border-2 border-[#ebe6d8] shadow-[0_3px_0_#ebe6d8] p-4 flex items-start gap-3.5"
                                            >
                                                <DishThumb
                                                    title={guide.title}
                                                    imageUrl={matchedMeal?.recipe.image_url}
                                                    className="w-16 h-16 rounded-2xl shrink-0"
                                                />
                                                <div className="min-w-0 flex-1 space-y-1">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <Link
                                                            to={`/recipes/${guide.recipe_id}`}
                                                            className="font-display font-bold text-gray-900 hover:text-primary-700 leading-snug"
                                                        >
                                                            {guide.title}
                                                        </Link>
                                                        <Badge variant="green" className="shrink-0">
                                                            {guide.total_servings}×
                                                        </Badge>
                                                    </div>
                                                    <p className="text-xs text-gray-600 leading-relaxed">
                                                        {guide.storage_plan}
                                                    </p>
                                                </div>
                                            </div>
                                            );
                                        })}
                                    </div>
                                </section>
                            )}
                        </div>
                    )}
                </>
            )}

            {/* ── TAB 2: MEALTIME REHEAT, FINISH & QUICK FEEDBACK ── */}
            {tab === "mealtime" && batch && batch.dish_count > 0 && (
                <section className="space-y-4">
                    <p className="text-sm text-gray-500">
                        Hungry later in the week? Skip the prep timeline — just follow the reheat &amp; finish guide and log how it turned out.
                    </p>
                    <div className="grid md:grid-cols-2 gap-5">
                        {batch.meals.map((meal) => {
                            const guide = prep?.portioning.find((p) => p.recipe_id === meal.recipe_id);
                            const memory = repertoire?.find((r) => r.recipe_id === meal.recipe_id);
                            return (
                                <article
                                    key={meal.id}
                                    className="rounded-3xl bg-white border-2 border-[#ebe6d8] shadow-[0_5px_0_#ebe6d8] overflow-hidden flex flex-col"
                                >
                                    <div className="relative">
                                        <DishThumb
                                            title={meal.recipe.title}
                                            tags={meal.recipe.tags}
                                            description={meal.recipe.description}
                                            imageUrl={meal.recipe.image_url}
                                            className="h-40 w-full rounded-none"
                                        >
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent"/>
                                            <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                                                <Link
                                                    to={`/recipes/${meal.recipe_id}`}
                                                    className="font-display text-xl font-bold text-white drop-shadow hover:underline leading-tight"
                                                >
                                                    {meal.recipe.title}
                                                </Link>
                                            </div>
                                            <div className="absolute top-3 right-3 flex gap-1.5">
                                                <span className="rounded-full bg-white/95 backdrop-blur px-2.5 py-1 text-[11px] font-bold text-gray-800 shadow-sm">
                                                    {meal.servings} portions
                                                </span>
                                                {guide && (
                                                    <span className="rounded-full bg-flame-500 text-white px-2.5 py-1 text-[11px] font-bold shadow-sm">
                                                        ~{guide.mealtime_active_min}m finish
                                                    </span>
                                                )}
                                            </div>
                                        </DishThumb>
                                    </div>

                                    <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                                        {guide ? (
                                            <div className="space-y-3">
                                                <div className="rounded-2xl bg-primary-50/80 border-2 border-primary-200 p-3.5 text-sm text-gray-800 whitespace-pre-wrap">
                                                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-primary-800 mb-1">
                                                        Reheat &amp; finish
                                                    </p>
                                                    {guide.reheat_and_finish}
                                                </div>
                                                <p className="text-xs text-gray-500">
                                                    <span className="font-bold text-gray-700">Storage: </span>
                                                    {guide.storage_plan}
                                                </p>
                                            </div>
                                        ) : (
                                            <p className="text-sm text-gray-500">
                                                Generate a Prep Timeline in the Prep Session tab to get tailored reheat &amp; finish instructions.
                                            </p>
                                        )}

                                        <div className="border-t-2 border-[#f2ede0] pt-3 flex flex-col gap-2">
                                            <div className="flex items-center justify-between">
                                                <Link
                                                    to={`/recipes/${meal.recipe_id}`}
                                                    className="text-xs font-bold text-primary-700 hover:underline"
                                                >
                                                    View full recipe →
                                                </Link>
                                            </div>
                                            <details>
                                                <summary className="text-xs font-bold text-gray-600 cursor-pointer hover:text-gray-900">
                                                    How did it turn out? Log feedback &amp; notes
                                                    {memory?.verdict === "again"
                                                        ? " · ⭐ Make again"
                                                        : memory?.verdict === "adjust"
                                                            ? " · 🔧 Needs tweaks"
                                                            : memory?.verdict === "no"
                                                                ? " · ✕ Not for me"
                                                                : ""}
                                                </summary>
                                                <div className="pt-3">
                                                    <CookingFeedback meal={memory} recipeId={meal.recipe_id}/>
                                                </div>
                                            </details>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </section>
            )}

            {focusMode && prep && batch && (
                <FocusCookModal
                    batchName={batch.name}
                    timeline={timeline}
                    completedSteps={completedSteps}
                    initialIndex={focusStartIdx}
                    onToggleStep={toggleStep}
                    onClose={() => setFocusMode(false)}
                />
            )}
        </div>
    );
}
