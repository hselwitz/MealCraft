import {createContext, useCallback, useContext, useEffect, useRef, useState} from "react";

export interface KitchenTimer {
    id: string;
    label: string;
    totalSeconds: number;
    remainingSeconds: number;
    running: boolean;
    done: boolean;
}

interface KitchenTimersContextValue {
    timers: KitchenTimer[];
    startTimer: (id: string, label: string, minutes: number) => void;
    toggleTimer: (id: string) => void;
    addMinute: (id: string) => void;
    resetTimer: (id: string) => void;
    dismissTimer: (id: string) => void;
}

const KitchenTimersContext = createContext<KitchenTimersContextValue | null>(null);

function playChime() {
    try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const notes = [587.33, 880]; // D5 -> A5 pleasant kitchen bell
        notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.value = freq;
            const start = ctx.currentTime + idx * 0.22;
            gain.gain.setValueAtTime(0.001, start);
            gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + 0.6);
        });
    } catch {
        // Audio playback may be blocked in background tabs — ignore gracefully
    }
}

export function formatCountdown(seconds: number): string {
    const clamped = Math.max(0, Math.floor(seconds));
    const hrs = Math.floor(clamped / 3600);
    const mins = Math.floor((clamped % 3600) / 60);
    const secs = clamped % 60;
    if (hrs > 0) {
        return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function KitchenTimersProvider({children}: { children: React.ReactNode }) {
    const [timers, setTimers] = useState<KitchenTimer[]>([]);
    const chimePlayedRef = useRef<Set<string>>(new Set());

    useEffect(() => {
        const hasRunning = timers.some((t) => t.running && !t.done);
        if (!hasRunning) return;
        const interval = window.setInterval(() => {
            setTimers((prev) =>
                prev.map((timer) => {
                    if (!timer.running || timer.done) return timer;
                    const next = timer.remainingSeconds - 1;
                    if (next <= 0) {
                        if (!chimePlayedRef.current.has(timer.id)) {
                            chimePlayedRef.current.add(timer.id);
                            playChime();
                        }
                        return {...timer, remainingSeconds: 0, running: false, done: true};
                    }
                    return {...timer, remainingSeconds: next};
                })
            );
        }, 1000);
        return () => window.clearInterval(interval);
    }, [timers]);

    const startTimer = useCallback((id: string, label: string, minutes: number) => {
        const totalSeconds = Math.max(60, Math.round(minutes * 60));
        chimePlayedRef.current.delete(id);
        setTimers((prev) => {
            const exists = prev.find((t) => t.id === id);
            if (exists) {
                return prev.map((t) =>
                    t.id === id ? {...t, running: true, done: false} : t
                );
            }
            return [
                ...prev,
                {
                    id,
                    label,
                    totalSeconds,
                    remainingSeconds: totalSeconds,
                    running: true,
                    done: false,
                },
            ];
        });
    }, []);

    const toggleTimer = useCallback((id: string) => {
        setTimers((prev) =>
            prev.map((t) => (t.id === id && !t.done ? {...t, running: !t.running} : t))
        );
    }, []);

    const addMinute = useCallback((id: string) => {
        chimePlayedRef.current.delete(id);
        setTimers((prev) =>
            prev.map((t) =>
                t.id === id
                    ? {
                        ...t,
                        totalSeconds: t.totalSeconds + 60,
                        remainingSeconds: t.remainingSeconds + 60,
                        done: false,
                        running: true,
                    }
                    : t
            )
        );
    }, []);

    const resetTimer = useCallback((id: string) => {
        chimePlayedRef.current.delete(id);
        setTimers((prev) =>
            prev.map((t) =>
                t.id === id
                    ? {...t, remainingSeconds: t.totalSeconds, running: false, done: false}
                    : t
            )
        );
    }, []);

    const dismissTimer = useCallback((id: string) => {
        chimePlayedRef.current.delete(id);
        setTimers((prev) => prev.filter((t) => t.id !== id));
    }, []);

    return (
        <KitchenTimersContext.Provider
            value={{timers, startTimer, toggleTimer, addMinute, resetTimer, dismissTimer}}
        >
            {children}
        </KitchenTimersContext.Provider>
    );
}

export function useKitchenTimers() {
    const ctx = useContext(KitchenTimersContext);
    if (!ctx) throw new Error("KitchenTimersProvider missing");
    return ctx;
}
