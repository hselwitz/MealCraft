import {Check, Zap} from "lucide-react";
import {STATIONS} from "@/components/stations";
import type {PrepStation, PrepTimelineStep} from "@/types";

const LANE_ORDER: PrepStation[] = ["oven", "stove", "prep", "microwave", "pack"];
const DONE_BAR = "bg-primary-200 border-primary-400 text-primary-900";

interface PrepSwimlanesProps {
    timeline: PrepTimelineStep[];
    elapsedMin: number;
    completedSteps: Set<string>;
    highlightedId?: string | null;
    onSelectStep: (stepId: string) => void;
}

export function PrepSwimlanes({
    timeline,
    elapsedMin,
    completedSteps,
    highlightedId,
    onSelectStep,
}: PrepSwimlanesProps) {
    if (timeline.length === 0) return null;

    const maxEnd = Math.max(
        elapsedMin,
        ...timeline.map((s) => s.start_min + s.duration_min),
        15
    );
    const sequentialTotal = timeline.reduce((sum, s) => sum + s.duration_min, 0);
    const savedMin = Math.max(0, sequentialTotal - elapsedMin);

    const activeLanes = LANE_ORDER.filter((station) =>
        timeline.some((step) => step.station === station)
    );

    // Nice 10m or 15m tick marks
    const tickInterval = maxEnd > 75 ? 15 : 10;
    const ticks: number[] = [];
    for (let m = 0; m <= maxEnd; m += tickInterval) {
        ticks.push(m);
    }

    return (
        <div className="p-4 sm:p-5 space-y-3">
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
                Pick any block to jump to that step.
                {savedMin >= 5 && (
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                        <Zap size={13} aria-hidden="true"/>
                        Cooking in parallel saves about {savedMin} min
                    </span>
                )}
            </p>

            <div className="overflow-x-auto pb-1">
                <div className="min-w-[560px] space-y-2.5">
                    {/* Time axis */}
                    <div className="flex items-center">
                        <div className="w-24 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                            Station
                        </div>
                        <div className="relative flex-1 h-5">
                            {ticks.map((m) => (
                                <span
                                    key={m}
                                    style={{left: `${(m / maxEnd) * 100}%`}}
                                    className="absolute -translate-x-1/2 text-[11px] font-mono font-semibold text-gray-500"
                                >
                                    {m}m
                                </span>
                            ))}
                        </div>
                    </div>

                    {/* Station Swimlanes */}
                    {activeLanes.map((station) => {
                        const meta = STATIONS[station];
                        const Icon = meta.icon;
                        const steps = timeline.filter((s) => s.station === station);

                        // Pack overlapping steps in the same station onto separate sub-rows cleanly
                        const rows: PrepTimelineStep[][] = [];
                        for (const step of steps) {
                            let placed = false;
                            for (const row of rows) {
                                const last = row[row.length - 1];
                                if (last.start_min + last.duration_min <= step.start_min) {
                                    row.push(step);
                                    placed = true;
                                    break;
                                }
                            }
                            if (!placed) rows.push([step]);
                        }

                        return (
                            <div key={station} className="flex items-stretch gap-2">
                                <div className="w-24 shrink-0 flex items-center">
                                    <span
                                        className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold ${meta.pill}`}
                                    >
                                        <Icon size={12} aria-hidden="true"/>
                                        {meta.label}
                                    </span>
                                </div>
                                <div className="relative flex-1 rounded-xl bg-cream-100 border border-cream-300 py-1.5 px-0.5 space-y-1.5">
                                    {/* Subtle vertical grid lines */}
                                    {ticks.map((m) => (
                                        <div
                                            key={m}
                                            style={{left: `${(m / maxEnd) * 100}%`}}
                                            className="pointer-events-none absolute top-0 bottom-0 w-px bg-cream-300/70"
                                        />
                                    ))}

                                    {rows.map((row, rIdx) => (
                                        <div key={rIdx} className="relative h-8">
                                            {row.map((step) => {
                                                const leftPct = (step.start_min / maxEnd) * 100;
                                                const widthPct = Math.max(
                                                    (step.duration_min / maxEnd) * 100,
                                                    6
                                                );
                                                const isDone = completedSteps.has(step.id);
                                                const isHighlighted = highlightedId === step.id;
                                                return (
                                                    <button
                                                        key={step.id}
                                                        type="button"
                                                        onClick={() => onSelectStep(step.id)}
                                                        style={{
                                                            left: `${leftPct}%`,
                                                            width: `${Math.min(widthPct, 100 - leftPct)}%`,
                                                        }}
                                                        title={`${step.start_min}m–${step.start_min + step.duration_min}m: ${step.task}`}
                                                        className={[
                                                            "absolute top-0 h-8 rounded-lg px-2 flex items-center gap-1 text-[11px] font-semibold truncate transition-all hover:brightness-105 hover:z-10",
                                                            isDone ? DONE_BAR : meta.bar,
                                                            isHighlighted
                                                                ? "ring-2 ring-gray-900 ring-offset-1 z-20 scale-[1.02]"
                                                                : "",
                                                        ].join(" ")}
                                                    >
                                                        {isDone && <Check size={11} className="shrink-0"/>}
                                                        <span className="truncate">
                                                            {step.timer_label || step.task}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
