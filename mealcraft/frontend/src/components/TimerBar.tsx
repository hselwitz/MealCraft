import {BellRing, Pause, Play, Plus, RotateCcw, Timer, X} from "lucide-react";
import {formatCountdown, useKitchenTimers} from "@/hooks/useTimers";

export function TimerBar() {
    const {timers, toggleTimer, addMinute, resetTimer, dismissTimer} = useKitchenTimers();

    if (timers.length === 0) return null;

    return (
        <div
            aria-label="Active kitchen timers"
            className="sticky top-14 lg:top-16 z-40 border-b-2 border-butter-300 bg-butter-50/95 backdrop-blur px-4 py-2"
        >
            <div className="max-w-6xl mx-auto flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-amber-900 mr-1">
                    <Timer size={14} className="text-flame-500"/>
                    Timers
                </span>
                {timers.map((timer) => {
                    const pct =
                        timer.totalSeconds > 0
                            ? ((timer.totalSeconds - timer.remainingSeconds) / timer.totalSeconds) * 100
                            : 100;
                    return (
                        <div
                            key={timer.id}
                            className={[
                                "relative overflow-hidden inline-flex items-center gap-2 rounded-full border-2 px-3 py-1 text-xs shadow-sm transition-all",
                                timer.done
                                    ? "bg-flame-500 border-flame-700 text-white animate-bounce"
                                    : "bg-white border-butter-300 text-gray-900",
                            ].join(" ")}
                        >
                            {!timer.done && (
                                <div
                                    className="pointer-events-none absolute inset-y-0 left-0 bg-primary-100/70 transition-all"
                                    style={{width: `${pct}%`}}
                                />
                            )}
                            <span className="relative flex items-center gap-1.5">
                                {timer.done && <BellRing size={13}/>}
                                <span className="font-bold max-w-[140px] truncate">{timer.label}</span>
                                <span className="font-display font-bold text-sm tabular-nums">
                                    {timer.done ? "DONE!" : formatCountdown(timer.remainingSeconds)}
                                </span>
                                {!timer.done && (
                                    <button
                                        onClick={() => toggleTimer(timer.id)}
                                        className="p-1 rounded-full hover:bg-gray-100 text-gray-700"
                                        title={timer.running ? "Pause" : "Resume"}
                                    >
                                        {timer.running ? <Pause size={12}/> : <Play size={12}/>}
                                    </button>
                                )}
                                <button
                                    onClick={() => addMinute(timer.id)}
                                    className={`inline-flex items-center px-1.5 py-0.5 rounded-full font-bold ${
                                        timer.done ? "hover:bg-flame-600" : "hover:bg-gray-100 text-gray-700"
                                    }`}
                                    title="Add 1 minute"
                                >
                                    <Plus size={10}/>1m
                                </button>
                                <button
                                    onClick={() => resetTimer(timer.id)}
                                    className={`p-1 rounded-full ${
                                        timer.done ? "hover:bg-flame-600" : "hover:bg-gray-100 text-gray-500"
                                    }`}
                                    title="Reset timer"
                                >
                                    <RotateCcw size={11}/>
                                </button>
                                <button
                                    onClick={() => dismissTimer(timer.id)}
                                    className={`p-1 rounded-full ${
                                        timer.done
                                            ? "hover:bg-flame-600 text-white"
                                            : "hover:bg-red-50 text-gray-400 hover:text-red-600"
                                    }`}
                                    title="Dismiss timer"
                                >
                                    <X size={12}/>
                                </button>
                            </span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
