import {useEffect, useRef, useState, type ReactNode} from "react";
import {Link} from "react-router-dom";
import {AnimatePresence, motion} from "framer-motion";
import {
    Check,
    ChevronDown,
    Flame,
    Map as MapIcon,
    Maximize2,
    Package,
    PartyPopper,
    Play,
    RefreshCw,
    Sparkles,
    Timer,
    Utensils,
} from "lucide-react";
import {ConfettiBurst} from "@/components/ConfettiBurst";
import {CookingFeedback} from "@/components/CookingFeedback";
import {DishThumb} from "@/components/DishArt";
import {FocusCookModal} from "@/components/FocusCookModal";
import {PrepSwimlanes} from "@/components/PrepSwimlanes";
import {formatOffset, STATIONS} from "@/components/stations";
import {ActionMenu} from "@/components/ui/ActionMenu";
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
import type {PrepTimelineStep} from "@/types";

function StationPill({step}: { step: PrepTimelineStep }) {
    const station = STATIONS[step.station] ?? STATIONS.prep;
    const Icon = station.icon;
    return (
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${station.pill}`}>
            <Icon size={12} aria-hidden="true"/> {station.label}
        </span>
    );
}

function Disclosure({
    title,
    summary,
    icon,
    open,
    onToggle,
    children,
}: {
    title: string;
    summary: string;
    icon: ReactNode;
    open: boolean;
    onToggle: () => void;
    children: ReactNode;
}) {
    return (
        <section className="tactile-panel overflow-hidden">
            <button
                type="button"
                aria-expanded={open}
                onClick={onToggle}
                className="w-full min-h-14 px-4 py-2.5 flex items-center gap-3 text-left hover:bg-cream-100 transition-colors"
            >
                <span className="shrink-0 text-gray-500">{icon}</span>
                <span className="flex-1 min-w-0">
                    <span className="block font-display text-base font-semibold text-gray-900">{title}</span>
                    <span className="block text-xs text-gray-500">{summary}</span>
                </span>
                <ChevronDown
                    size={18}
                    className={`shrink-0 text-gray-500 transition-transform ${open ? "rotate-180" : ""}`}
                />
            </button>
            <AnimatePresence initial={false}>
                {open && (
                    <motion.div
                        initial={{height: 0, opacity: 0}}
                        animate={{height: "auto", opacity: 1}}
                        exit={{height: 0, opacity: 0}}
                        transition={{duration: 0.2}}
                        className="overflow-hidden border-t border-cream-300"
                    >
                        {children}
                    </motion.div>
                )}
            </AnimatePresence>
        </section>
    );
}

export function CookView() {
    const [tab, setTab] = useState<"prep" | "mealtime">("prep");
    const [checkedMise, setCheckedMise] = useState<Set<string>>(new Set());
    const [setupOpen, setSetupOpen] = useState(false);
    // The map needs width to be readable, so phones start with it folded away.
    const [mapOpen, setMapOpen] = useState(() => window.matchMedia("(min-width: 768px)").matches);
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

    const stepNumberById = new Map(timeline.map((s, i) => [s.id, i + 1]));
    const timerFor = (step: PrepTimelineStep) => timers.find((t) => t.id === `step-${step.id}`);
    const unmetDepsOf = (step: PrepTimelineStep) => step.depends_on.filter((dep) => !completedSteps.has(dep));

    // What to do now: the first step that can start, passing over hands-off steps already on a timer.
    const readySteps = timeline.filter((s) => !completedSteps.has(s.id) && unmetDepsOf(s).length === 0);
    const isCookingUnattended = (s: PrepTimelineStep) => {
        const timer = timerFor(s);
        return !s.is_active && !!timer && !timer.done;
    };
    const currentStep =
        readySteps.find((s) => !isCookingUnattended(s)) ??
        readySteps[0] ??
        timeline.find((s) => !completedSteps.has(s.id));

    const openFocus = (step?: PrepTimelineStep) => {
        setFocusStartIdx(step ? timeline.indexOf(step) : undefined);
        setFocusMode(true);
    };

    const renderTimerButton = (step: PrepTimelineStep, className = "") => {
        if (step.is_active && !step.timer_label) return null;
        const timer = timerFor(step);
        return (
            <Button
                variant={timer ? "outline" : "secondary"}
                className={className}
                onClick={(e) => {
                    e.stopPropagation();
                    startTimer(`step-${step.id}`, step.timer_label || step.task.slice(0, 28), step.duration_min);
                }}
            >
                {timer ? <Timer size={16}/> : <Play size={15}/>}
                <span className="tabular-nums">
                    {!timer
                        ? `Start ${step.duration_min} min timer`
                        : timer.done
                            ? "Timer done"
                            : `${formatCountdown(timer.remainingSeconds)} left`}
                </span>
            </Button>
        );
    };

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
        <div className="max-w-5xl mx-auto space-y-4">
            <ConfettiBurst trigger={confettiTick}/>

            {/* ── HEADER ── */}
            <section className="!mt-0 md:grid md:grid-cols-[1fr_200px] md:rounded-2xl md:border md:border-cream-300 md:bg-white md:shadow-card">
                <div className="space-y-3 md:p-5">
                    <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <h1 className="text-2xl sm:text-3xl kitchen-title text-gray-900">
                                Kitchen Conductor
                            </h1>
                            <p className="text-sm text-gray-500 truncate">
                                {batch?.name ?? "Active Batch"}
                                {batch ? ` · ${batch.total_servings} portions` : ""}
                            </p>
                        </div>
                        {batch && prep && totalSteps > 0 && (
                            <div className="flex items-center gap-2 shrink-0">
                                <Button
                                    variant="outline"
                                    className="hidden sm:inline-flex"
                                    onClick={() => openFocus(currentStep)}
                                >
                                    <Maximize2 size={15}/> Focus Cook
                                </Button>
                                <ActionMenu
                                    label="More cooking actions"
                                    actions={[
                                        {
                                            key: "regenerate",
                                            label: "Regenerate timeline",
                                            hint: settings.hasOpenRouterKey
                                                ? "Builds a new plan for this batch"
                                                : "Needs an OpenRouter key in Settings",
                                            icon: <RefreshCw size={16}/>,
                                            disabled: !settings.hasOpenRouterKey || generatePrep.isPending,
                                            onSelect: () => generatePrep.mutate(batch.id),
                                        },
                                    ]}
                                />
                            </div>
                        )}
                    </div>

                    {prep && totalSteps > 0 && (
                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs font-semibold text-gray-600">
                                <span>
                                    {allDone ? "Session complete" : `${completedCount} of ${totalSteps} steps done`}
                                </span>
                                <span className="font-normal text-gray-500">
                                    {prep.session_elapsed_min} min total, {prep.session_active_min} hands-on
                                </span>
                            </div>
                            <div className="h-2 bg-cream-300 rounded-full overflow-hidden">
                                <motion.div
                                    className="h-full bg-primary-500 rounded-full"
                                    initial={false}
                                    animate={{width: `${progressPct}%`}}
                                    transition={{type: "spring", stiffness: 260, damping: 28}}
                                />
                            </div>
                        </div>
                    )}
                </div>

                <div className="hidden md:block relative overflow-hidden rounded-r-2xl border-l border-cream-300">
                    <img
                        src="/art/hero-cook.jpg"
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 w-full h-full object-cover"
                    />
                </div>
            </section>

            {/* ── MODE TABS ── */}
            <div className="grid grid-cols-2 sm:inline-grid rounded-2xl bg-cream-200 p-1">
                {(
                    [
                        {id: "prep", label: "Prep Session"},
                        {id: "mealtime", label: "Mealtime & Reheat"},
                    ] as const
                ).map((item) => {
                    const active = tab === item.id;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setTab(item.id)}
                            className={`relative min-h-11 px-3 sm:px-5 rounded-xl text-sm font-semibold transition-colors ${
                                active ? "text-gray-900" : "text-gray-500 hover:text-gray-900"
                            }`}
                        >
                            {active && (
                                <motion.span
                                    layoutId="cook-mode-pill"
                                    transition={{type: "spring", stiffness: 460, damping: 32}}
                                    className="absolute inset-0 rounded-xl bg-white shadow-sm border border-cream-300"
                                />
                            )}
                            <span className="relative z-10">{item.label}</span>
                        </button>
                    );
                })}
            </div>

            {generatePrep.isPending && prep && (
                <p role="status" className="text-sm text-amber-950 bg-butter-50 border border-butter-300 rounded-2xl p-3.5">
                    Building a new timeline…
                </p>
            )}

            {generatePrep.error && (
                <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-2xl p-4">
                    {generatePrep.error.message}
                </p>
            )}

            {batch && batch.dish_count === 0 && (
                <div className="rounded-3xl border border-dashed border-cream-400 bg-white/70 p-10 text-center space-y-3">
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
                        <div className="rounded-2xl bg-butter-50 border border-butter-300 p-4 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2">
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

                    {!isLoading && !prep && (
                        <div className="rounded-3xl bg-white border border-cream-300 shadow-card p-8 text-center space-y-4">
                            <img
                                src="/art/hero-cook.jpg"
                                alt="Kitchen conductor illustration"
                                className="w-44 h-28 object-cover rounded-2xl mx-auto border border-cream-300"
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
                                loading={generatePrep.isPending}
                                disabled={!settings.hasOpenRouterKey}
                                onClick={() => generatePrep.mutate(batch.id)}
                            >
                                <Sparkles size={17}/> Generate Kitchen Conductor
                            </Button>
                        </div>
                    )}

                    {prep && (
                        <div className="space-y-4">
                            {/* What to do right now */}
                            {currentStep && !allDone && (
                                <section
                                    aria-label="Current step"
                                    className="rounded-2xl bg-white border border-primary-300 shadow-md p-4 sm:p-6 space-y-4"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                            <h2 className="font-display text-base font-semibold text-primary-700">
                                                Now: step {stepNumberById.get(currentStep.id)}
                                            </h2>
                                            <StationPill step={currentStep}/>
                                            <span className="text-xs text-gray-500">
                                                {currentStep.duration_min} min {currentStep.is_active ? "hands-on" : "hands-off"}
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => openFocus(currentStep)}
                                            aria-label="Open Focus Cook"
                                            title="Open Focus Cook"
                                            className="sm:hidden -m-2 h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-xl text-gray-600 hover:bg-cream-200"
                                        >
                                            <Maximize2 size={18}/>
                                        </button>
                                    </div>
                                    <p className="text-lg sm:text-xl font-semibold text-gray-900 leading-snug">
                                        {currentStep.task}
                                    </p>
                                    {currentStep.tip && (
                                        <p className="text-sm text-gray-600">
                                            <span className="font-semibold text-gray-800">Tip: </span>
                                            {currentStep.tip}
                                        </p>
                                    )}
                                    <div className="flex flex-col sm:flex-row gap-2.5">
                                        {renderTimerButton(currentStep, "sm:flex-1 min-h-12")}
                                        <Button className="sm:flex-1 min-h-12" onClick={() => toggleStep(currentStep.id)}>
                                            <Check size={18}/> Done
                                        </Button>
                                    </div>
                                </section>
                            )}

                            {allDone && (
                                <motion.div
                                    initial={{scale: 0.95, opacity: 0}}
                                    animate={{scale: 1, opacity: 1}}
                                    className="tactile-panel p-5 bg-gradient-to-r from-primary-50 via-white to-butter-50 border-primary-300 flex flex-wrap items-center justify-between gap-4"
                                >
                                    <div className="flex items-center gap-3">
                                        <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-500 text-white">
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
                                    <Button onClick={() => setTab("mealtime")}>
                                        View Mealtime &amp; Reheat
                                    </Button>
                                </motion.div>
                            )}

                            {(prep.equipment.length > 0 || miseTotal > 0 || prep.shared_components.length > 0) && (
                                <Disclosure
                                    title="Before you start"
                                    summary={`${prep.equipment.length} tools${
                                        miseTotal > 0 ? `, ${miseDoneCount} of ${miseTotal} counter items ready` : ""
                                    }`}
                                    icon={<Utensils size={18}/>}
                                    open={setupOpen}
                                    onToggle={() => setSetupOpen((o) => !o)}
                                >
                                    <div className="p-5 grid md:grid-cols-2 gap-5 bg-cream-50">
                                        <div className="space-y-3">
                                            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                                                Pull out equipment
                                            </p>
                                            <div className="flex flex-wrap gap-1.5">
                                                {prep.equipment.map((eq) => (
                                                    <span
                                                        key={eq}
                                                        className="rounded-full bg-cream-200 border border-cream-300 px-3 py-1 text-xs font-semibold text-gray-800"
                                                    >
                                                        {eq}
                                                    </span>
                                                ))}
                                            </div>
                                            {prep.shared_components.length > 0 && (
                                                <div className="rounded-2xl bg-primary-50 border border-primary-200 p-3 text-xs text-primary-900">
                                                    <span className="font-bold">Shared batch work: </span>
                                                    {prep.shared_components.join(" · ")}
                                                </div>
                                            )}
                                        </div>

                                        {miseTotal > 0 && (
                                            <div className="space-y-2.5">
                                                <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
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
                                                                            ? "line-through text-gray-500"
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
                                </Disclosure>
                            )}

                            <Disclosure
                                title="Kitchen map"
                                summary="How your oven, stove, and prep overlap"
                                icon={<MapIcon size={18}/>}
                                open={mapOpen}
                                onToggle={() => setMapOpen((o) => !o)}
                            >
                                <PrepSwimlanes
                                    timeline={timeline}
                                    elapsedMin={prep.session_elapsed_min}
                                    completedSteps={completedSteps}
                                    highlightedId={highlightedId}
                                    onSelectStep={handleSelectFromSwimlane}
                                />
                            </Disclosure>

                            {/* Full plan, in order */}
                            <section className="space-y-2.5">
                                <h2 className="font-display text-xl font-semibold text-gray-900">All steps</h2>
                                <ol className="space-y-2">
                                    {timeline.map((step, idx) => {
                                        const isDone = completedSteps.has(step.id);
                                        const isCurrent = !allDone && step.id === currentStep?.id;
                                        const waitingOn = unmetDepsOf(step)
                                            .map((dep) => stepNumberById.get(dep))
                                            .filter((n): n is number => n !== undefined)
                                            .sort((a, b) => a - b);
                                        const isHighlighted = highlightedId === step.id;

                                        return (
                                            <motion.li
                                                id={`prep-step-${step.id}`}
                                                key={step.id}
                                                layout="position"
                                                onClick={() => toggleStep(step.id)}
                                                className={[
                                                    "rounded-2xl border px-4 py-3 flex items-start gap-3.5 cursor-pointer transition-colors",
                                                    isHighlighted
                                                        ? "ring-2 ring-flame-400 border-flame-400 bg-flame-50"
                                                        : isDone
                                                            ? "bg-cream-100 border-cream-300"
                                                            : isCurrent
                                                                ? "bg-white border-primary-300"
                                                                : "bg-white border-cream-300 hover:border-primary-300",
                                                ].join(" ")}
                                            >
                                                <SpringCheck
                                                    checked={isDone}
                                                    onChange={() => toggleStep(step.id)}
                                                    label={`Mark step ${idx + 1} done`}
                                                />

                                                <div className="flex-1 min-w-0">
                                                    {isDone ? (
                                                        <p className="text-sm text-gray-500 line-through truncate">
                                                            {step.task}
                                                        </p>
                                                    ) : (
                                                        <div className="space-y-1.5">
                                                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-gray-500">
                                                                <span className="font-semibold text-gray-800">
                                                                    Step {idx + 1}
                                                                </span>
                                                                <StationPill step={step}/>
                                                                <span className="tabular-nums">
                                                                    at {formatOffset(step.start_min)}, {step.duration_min} min{" "}
                                                                    {step.is_active ? "hands-on" : "hands-off"}
                                                                </span>
                                                            </div>
                                                            <p className="text-[15px] leading-relaxed text-gray-900 font-medium">
                                                                {step.task}
                                                            </p>
                                                            {step.tip && (
                                                                <p className="text-xs text-gray-600">
                                                                    <span className="font-semibold">Tip: </span>
                                                                    {step.tip}
                                                                </p>
                                                            )}
                                                            {waitingOn.length > 0 ? (
                                                                <p className="text-xs font-medium text-amber-800">
                                                                    After step{waitingOn.length > 1 ? "s" : ""}{" "}
                                                                    {waitingOn.join(", ")}
                                                                </p>
                                                            ) : (
                                                                !isCurrent && renderTimerButton(step, "mt-1")
                                                            )}
                                                        </div>
                                                    )}
                                                </div>

                                                {!isDone && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            openFocus(step);
                                                        }}
                                                        aria-label={`Open step ${idx + 1} in Focus Cook`}
                                                        title="Open in Focus Cook"
                                                        className="-m-2 h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-xl text-gray-500 hover:bg-cream-200 hover:text-gray-900 transition-colors"
                                                    >
                                                        <Maximize2 size={15}/>
                                                    </button>
                                                )}
                                            </motion.li>
                                        );
                                    })}
                                </ol>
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
                                                className="rounded-3xl bg-white border border-cream-300 shadow-card p-4 flex items-start gap-3.5"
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
                                    className="rounded-3xl bg-white border border-cream-300 shadow-card overflow-hidden flex flex-col"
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
                                                <span className="rounded-full bg-white/95 backdrop-blur px-2.5 py-1 text-[11px] font-semibold text-gray-800 shadow-sm">
                                                    {meal.servings} portions
                                                </span>
                                                {guide && (
                                                    <span className="rounded-full bg-flame-500 text-white px-2.5 py-1 text-[11px] font-semibold shadow-sm">
                                                        ~{guide.mealtime_active_min}m finish
                                                    </span>
                                                )}
                                            </div>
                                        </DishThumb>
                                    </div>

                                    <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                                        {guide ? (
                                            <div className="space-y-3">
                                                <div className="rounded-2xl bg-primary-50/80 border border-primary-200 p-3.5 text-sm text-gray-800 whitespace-pre-wrap">
                                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-800 mb-1">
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

                                        <div className="border-t border-cream-200 pt-3 flex flex-col gap-2">
                                            <div className="flex items-center justify-between">
                                                <Link
                                                    to={`/recipes/${meal.recipe_id}`}
                                                    className="text-xs font-semibold text-primary-700 hover:underline"
                                                >
                                                    View full recipe →
                                                </Link>
                                            </div>
                                            <details>
                                                <summary className="text-xs font-semibold text-gray-600 cursor-pointer hover:text-gray-900">
                                                    How did it turn out? Log feedback &amp; notes
                                                    {memory?.verdict === "again"
                                                        ? " · Make again"
                                                        : memory?.verdict === "adjust"
                                                            ? " · Needs tweaks"
                                                            : memory?.verdict === "no"
                                                                ? " · Not for me"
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
