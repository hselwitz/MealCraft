import {useMutation, useQuery, useQueryClient} from "@tanstack/react-query";
import {settingsApi} from "@/api/settings";

export interface AppSettings {
    openRouterModel: string;
    imageModel: string;
    autoGenerateArt: boolean;
    hasOpenRouterKey: boolean;
    openRouterKeySource: "settings" | "environment" | null;
    maxDifficulty: "easy" | "medium" | "hard";
    ingredientOverlap: "low" | "medium" | "high";
    defaultServings: number;
    calorieTarget: number;
    cuisinePreferences: string[];
    dietaryRestrictions: string[];
    pantryStaples: string[];
    preferStoreBought: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
    openRouterModel: "anthropic/claude-sonnet-5.6",
    imageModel: "openai/gpt-image-2.5-sunburst",
    autoGenerateArt: true,
    hasOpenRouterKey: false,
    openRouterKeySource: null,
    maxDifficulty: "medium",
    ingredientOverlap: "medium",
    defaultServings: 2,
    calorieTarget: 2500,
    cuisinePreferences: [],
    dietaryRestrictions: [],
    pantryStaples: [
        "salt", "black pepper", "olive oil", "vegetable oil",
        "sugar", "all-purpose flour", "baking soda", "baking powder", "water",
    ],
    preferStoreBought: true,
};

export function useSettings() {
    const qc = useQueryClient();

    const {data} = useQuery({
        queryKey: ["settings"],
        queryFn: settingsApi.get,
        staleTime: Infinity,
    });

    const mutation = useMutation({
        mutationFn: settingsApi.update,
        onSuccess: (updated) => {
            qc.setQueryData(["settings"], updated);
            qc.invalidateQueries({queryKey: ["batches"]});
            qc.invalidateQueries({queryKey: ["batch"]});
            qc.invalidateQueries({queryKey: ["batch-prep"]});
            qc.invalidateQueries({queryKey: ["batch-shop"]});
        },
    });

    const settings: AppSettings = data ? {...DEFAULT_SETTINGS, ...data} : DEFAULT_SETTINGS;

    const setSettings = (updater: Partial<AppSettings> | ((prev: AppSettings) => AppSettings)) => {
        const next = typeof updater === "function" ? updater(settings) : updater;
        mutation.mutate(next);
    };

    return [settings, setSettings, mutation] as const;
}
