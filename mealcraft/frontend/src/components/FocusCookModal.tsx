import {useEffect, useRef, useState} from "react";
import {AnimatePresence, motion} from "framer-motion";
import {
    Check,
    ChevronLeft,
    ChevronRight,
    PartyPopper,
    Play,
    Sparkles,
    Timer,
    X,
} from "lucide-react";
import {ConfettiBurst} from "@/components/ConfettiBurst";
import {Button} from "@/components/ui/button";
import {formatCountdown, useKitchenTimers} from "@/hooks/useTimers";
import type {PrepStation, PrepTimelineStep} from "@/types";

const STATION_BADGES: Record<PrepStation, { emoji: string; label: string; cls: string }> = {
    oven: {emoji: "🔥", label: "Oven", cls: "bg-flame-100 text-flame-700 border-flame-300"},
    stove: {emoji: "🍳", label: "Stove", cls: "bg-butter-100 text-amber-900 border-butter-300"},
    prep: {emoji: "🔪", label: "Counter Prep", cls: "bg-primary-100 text-primary-800 border-primary-300"},
    microwave: {emoji: "⚡", label: "Microwave", cls: "bg-violet-100 text-violet-800 border-violet-300"},
    pack: {emoji: "📦", label: "Portion & Pack", cls: "bg-sky-100 text-sky-800 border-sky-300"},
};

function formatOffset(minutes: number): string {
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hrs}:${String(mins).padStart(2, "0")}`;
}

interface FocusCookModalProps {
    batchName: string;
    timeline: PrepTimelineStep[];
    completedSteps: Set<string>;
    initialIndex?: number;
    onToggleStep: (stepId: string) => void;
    onClose: () => void;
}

export function FocusCookModal({
    batchName,
    timeline,
    completedSteps,
    initialIndex,
    onToggleStep,
    onClose,
}: FocusCookModalProps) {
    const firstIncomplete = timeline.findIndex((s) => !completedSteps.has(s.id));
    const [index, setIndex] = useState(
        initialIndex !== undefined && initialIndex >= 0
            ? initialIndex
            : firstIncomplete >= 0
                ? firstIncomplete
                : 0
    );
    const [direction, setDirection] = useState<1 | -1>(1);
    const [confettiTick, setConfettiTick] = useState(0);
    const prevAllDoneRef = useRef(false);

    const {timers, startTimer, toggleTimer, addMinute, dismissTimer} = useKitchenTimers();

    const goTo = (nextIdx: number) => {
        setDirection(nextIdx >= index ? 1 : -1);
        setIndex(nextIdx);
    };

    const allDone = timeline.length > 0 && timeline.every((s) => completedSteps.has(s.id));

    useEffect(() => {
        if (allDone && !prevAllDoneRef.current) {
            setConfettiTick((t) => t + 1);
        }
        prevAllDoneRef.current = allDone;
    }, [allDone]);

    // Keyboard navigation (ArrowLeft / ArrowRight / Escape)
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowRight" && index < timeline.length - 1) {
                setDirection(1);
                setIndex((i) => i + 1);
            } else if (e.key === "ArrowLeft" && index > 0) {
                setDirection(-1);
                setIndex((i) => i - 1);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [index, timeline.length, onClose]);

    const step = timeline[index];
    const nextStep = timeline[index + 1];

    if (!step) return null;

    const isDone = completedSteps.has(step.id);
    const station = STATION_BADGES[step.station] ?? STATION_BADGES.prep;
    const stepTimer = timers.find((t) => t.id === `step-${step.id}`);
    const completedCount = timeline.filter((s) => completedSteps.has(s.id)).length;

    const handleCompleteAndAdvance = () => {
        if (!isDone) {
            onToggleStep(step.id);
        }
        if (index < timeline.length - 1) {
            setDirection(1);
            setIndex(index + 1);
        }
    };

    return (
        <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            role="dialog"
            aria-modal="true"
            aria-label="Focus Cook Mode"
            className="fixed inset-0 !mt-0 z-[70] flex flex-col bg-[#fffdf7] overflow-y-auto"
        >
            <ConfettiBurst trigger={confettiTick}/>

            {/* Top Bar */}
            <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b-2 border-[#ebe6d8] px-4 sm:px-6 py-3">
                <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
                    <div>
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-flame-600">
                            🔥 Focus Cook Mode · {batchName}
                        </p>
                        <p className="font-display text-lg font-bold text-gray-900">
                            Step {index + 1} of {timeline.length}{" "}
                            <span className="text-sm font-sans font-semibold text-gray-400">
                                ({completedCount} done)
                            </span>
                        </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={onClose}>
                        <X size={15}/> Exit Focus
                    </Button>
                </div>

                {/* Clickable Step Progress Pills */}
                <div className="max-w-3xl mx-auto mt-2.5 flex gap-1.5">
                    {timeline.map((s, i) => {
                        const done = completedSteps.has(s.id);
                        const current = i === index;
                        return (
                            <button
                                key={s.id}
                                type="button"
                                onClick={() => goTo(i)}
                                title={`Step ${i + 1}: ${s.task.slice(0, 40)}`}
                                className={[
                                    "h-2.5 flex-1 rounded-full transition-all",
                                    current
                                        ? "bg-flame-500 scale-y-125 shadow-sm"
                                        : done
                                            ? "bg-primary-500"
                                            : "bg-[#e7e2d3] hover:bg-gray-300",
                                ].join(" ")}
                            />
                        );
                    })}
                </div>

                {/* Live Running Timers inside Focus Mode */}
                {timers.length > 0 && (
                    <div className="max-w-3xl mx-auto mt-2.5 flex flex-wrap gap-2">
                        {timers.map((t) => (
                            <div
                                key={t.id}
                                className={`inline-flex items-center gap-2 rounded-full border-2 px-3 py-1 text-xs font-bold ${
                                    t.done
                                        ? "bg-butter-200 border-amber-500 text-amber-950 animate-pulse"
                                        : "bg-sky-50 border-sky-200 text-sky-900"
                                }`}
                            >
                                <Timer size={13}/>
                                <span className="max-w-[120px] truncate">{t.label}</span>
                                <span className="font-display text-sm tabular-nums">
                                    {t.done ? "DONE!" : formatCountdown(t.remainingSeconds)}
                                </span>
                                {!t.done && (
                                    <button
                                        type="button"
                                        onClick={() => toggleTimer(t.id)}
                                        className="underline text-[11px]"
                                    >
                                        {t.running ? "Pause" : "Go"}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => addMinute(t.id)}
                                    className="text-[11px] font-bold"
                                >
                                    +1m
                                </button>
                                <button
                                    type="button"
                                    onClick={() => dismissTimer(t.id)}
                                    className="text-gray-400 hover:text-red-600"
                                >
                                    <X size={12}/>
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Center Stage: Giant Messy-Hand-Friendly Current Step Card */}
            <div className="flex-1 flex flex-col justify-center px-4 sm:px-6 py-6 overflow-x-hidden">
                <div className="max-w-2xl w-full mx-auto space-y-5">
                    {allDone ? (
                        <motion.div
                            initial={{scale: 0.92, opacity: 0}}
                            animate={{scale: 1, opacity: 1}}
                            transition={{type: "spring", stiffness: 320, damping: 24}}
                            className="tactile-panel p-8 sm:p-10 text-center space-y-4 bg-gradient-to-br from-primary-50 via-white to-butter-50 border-primary-300"
                        >
                            <div className="inline-flex h-16 w-16 items-center justify-center rounded-3xl bg-primary-500 text-white shadow-[0_4px_0_#137b3b] mx-auto">
                                <PartyPopper size={34}/>
                            </div>
                            <h2 className="font-display text-3xl font-bold text-gray-900">
                                Prep session crushed!
                            </h2>
                            <p className="text-gray-600 max-w-md mx-auto">
                                Every single step is done. Pack your containers and enjoy effortless meals all week!
                            </p>
                            <Button size="lg" onClick={onClose}>
                                <Sparkles size={18}/> See Portioning &amp; Storage
                            </Button>
                        </motion.div>
                    ) : (
                        <AnimatePresence mode="wait" custom={direction}>
                            <motion.div
                                key={step.id}
                                custom={direction}
                                initial={{x: direction * 48, opacity: 0}}
                                animate={{x: 0, opacity: 1}}
                                exit={{x: direction * -48, opacity: 0}}
                                transition={{type: "spring", stiffness: 420, damping: 32}}
                                className="tactile-panel p-6 sm:p-8 space-y-6"
                            >
                                {/* Station + Time Row */}
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span
                                            className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3.5 py-1 text-sm font-bold ${station.cls}`}
                                        >
                                            <span>{station.emoji}</span>
                                            {station.label}
                                        </span>
                                        <span className="font-mono text-sm font-extrabold bg-[#f4f1e8] text-gray-700 rounded-xl px-3 py-1">
                                            {formatOffset(step.start_min)}
                                        </span>
                                        <span
                                            className={`rounded-full px-3 py-1 text-xs font-bold ${
                                                step.is_active
                                                    ? "bg-butter-100 text-amber-900"
                                                    : "bg-sky-100 text-sky-800"
                                            }`}
                                        >
                                            {step.is_active ? "Hands-on" : "Passive"} · {step.duration_min} min
                                        </span>
                                    </div>
                                    {isDone && (
                                        <span className="inline-flex items-center gap-1 text-sm font-bold text-primary-700">
                                            <Check size={16}/> Completed
                                        </span>
                                    )}
                                </div>

                                {/* Big Readable Instruction */}
                                <p className="text-xl sm:text-2xl font-bold text-gray-900 leading-snug">
                                    {step.task}
                                </p>

                                {step.tip && (
                                    <div className="rounded-2xl bg-sky-50 border-2 border-sky-200 px-4 py-3 text-sm text-sky-950">
                                        <span className="font-bold">Chef tip: </span>
                                        {step.tip}
                                    </div>
                                )}

                                {step.for_dishes.length > 0 && (
                                    <p className="text-xs font-semibold text-gray-500">
                                        Feeds into: {step.for_dishes.join(" · ")}
                                    </p>
                                )}

                                {/* Big 1-Tap Timer Button for Passive/Timed Steps */}
                                {(!step.is_active || step.timer_label) && (
                                    <motion.button
                                        whileTap={{scale: 0.97}}
                                        type="button"
                                        onClick={() =>
                                            startTimer(
                                                `step-${step.id}`,
                                                step.timer_label || step.task.slice(0, 26),
                                                step.duration_min
                                            )
                                        }
                                        className={`w-full rounded-2xl border-2 px-5 py-4 flex items-center justify-center gap-3 font-display text-lg font-bold transition-all ${
                                            stepTimer
                                                ? "bg-sky-500 border-sky-700 text-white shadow-[0_3px_0_#0369a1]"
                                                : "bg-butter-100 border-butter-400 text-amber-950 shadow-[0_3px_0_#eab308] hover:bg-butter-200"
                                        }`}
                                    >
                                        {stepTimer ? (
                                            <>
                                                <Timer size={22}/>
                                                {stepTimer.done
                                                    ? "TIMER DONE!"
                                                    : `Running: ${formatCountdown(stepTimer.remainingSeconds)}`}
                                            </>
                                        ) : (
                                            <>
                                                <Play size={20}/>
                                                Start {step.duration_min}-min Timer
                                                {step.timer_label ? ` (${step.timer_label})` : ""}
                                            </>
                                        )}
                                    </motion.button>
                                )}

                                {/* Giant Primary Action Row */}
                                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                                    <Button
                                        size="lg"
                                        variant={isDone ? "secondary" : "primary"}
                                        onClick={handleCompleteAndAdvance}
                                        className="flex-1 py-4 text-lg"
                                    >
                                        <Check size={22}/>
                                        {index === timeline.length - 1
                                            ? isDone
                                                ? "All Done!"
                                                : "Finish Prep Session!"
                                            : isDone
                                                ? "Next Step →"
                                                : "Done — Next Step"}
                                    </Button>
                                </div>
                            </motion.div>
                        </AnimatePresence>
                    )}

                    {/* Bottom Controls + Up Next Preview */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={index === 0}
                            onClick={() => goTo(Math.max(0, index - 1))}
                        >
                            <ChevronLeft size={16}/> Previous
                        </Button>

                        {nextStep && (
                            <div className="flex-1 text-center text-xs text-gray-500 truncate px-2">
                                <span className="font-bold text-gray-700">
                                    Up next ({formatOffset(nextStep.start_min)}):{" "}
                                </span>
                                {nextStep.task}
                            </div>
                        )}

                        <Button
                            variant="outline"
                            size="sm"
                            disabled={index >= timeline.length - 1}
                            onClick={() => goTo(Math.min(timeline.length - 1, index + 1))}
                        >
                            Skip <ChevronRight size={16}/>
                        </Button>
                    </div>
                </div>
            </div>
        </motion.div>
    );
}
