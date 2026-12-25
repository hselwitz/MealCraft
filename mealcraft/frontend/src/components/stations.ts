import {CookingPot, Flame, Microwave, Package, Slice, type LucideIcon} from "lucide-react";
import type {PrepStation} from "@/types";

export const STATIONS: Record<PrepStation, { label: string; icon: LucideIcon; pill: string; bar: string }> = {
    oven: {
        label: "Oven",
        icon: Flame,
        pill: "bg-flame-100 text-flame-700",
        bar: "bg-flame-500 border-flame-700 text-white",
    },
    stove: {
        label: "Stove",
        icon: CookingPot,
        pill: "bg-butter-100 text-amber-900",
        bar: "bg-butter-400 border-amber-600 text-amber-950",
    },
    prep: {
        label: "Prep",
        icon: Slice,
        pill: "bg-primary-100 text-primary-800",
        bar: "bg-primary-500 border-primary-700 text-white",
    },
    microwave: {
        label: "Microwave",
        icon: Microwave,
        pill: "bg-violet-100 text-violet-800",
        bar: "bg-violet-600 border-violet-800 text-white",
    },
    pack: {
        label: "Pack",
        icon: Package,
        pill: "bg-sky-100 text-sky-800",
        bar: "bg-sky-700 border-sky-900 text-white",
    },
};

export function formatOffset(minutes: number): string {
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hrs}:${String(mins).padStart(2, "0")}`;
}
