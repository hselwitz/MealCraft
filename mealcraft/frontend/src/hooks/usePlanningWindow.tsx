import {createContext, useContext} from "react";
import {useLocalStorage} from "./useLocalStorage";

export interface PlanningWindow {
    start_date: string;
    end_date: string;
}

export function localDate(date = new Date()): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

interface PlanningWindowContextValue {
    window: PlanningWindow;
    setWindow: (window: PlanningWindow) => void;
    valid: boolean;
}

const Context = createContext<PlanningWindowContextValue | null>(null);

export function PlanningWindowProvider({children}: { children: React.ReactNode }) {
    const end = new Date();
    end.setDate(end.getDate() + 6);
    const [window, setWindow] = useLocalStorage<PlanningWindow>("mealcraft-planning-window", {
        start_date: localDate(),
        end_date: localDate(end),
    });
    const days =
        (new Date(window.end_date).getTime() - new Date(window.start_date).getTime()) / 86400000;
    const valid = !Number.isNaN(days) && days >= 0 && days <= 30;

    return (
        <Context.Provider value={{window, setWindow, valid}}>
            {children}
        </Context.Provider>
    );
}

export function usePlanningWindow(): PlanningWindowContextValue {
    const context = useContext(Context);
    if (!context) {
        throw new Error("Planning window provider missing");
    }
    return context;
}
