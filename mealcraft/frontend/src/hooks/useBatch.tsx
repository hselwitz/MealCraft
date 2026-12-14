import {createContext, useContext} from "react";
import {useMutation, useQuery, useQueryClient, type QueryClient} from "@tanstack/react-query";
import {batchesApi} from "@/api/batches";
import {recipesApi} from "@/api/recipes";
import {useLocalStorage} from "./useLocalStorage";
import type {
    BatchCadence,
    BatchPrepSession,
    BatchShoppingView,
    BatchStatus,
    PrepBatch,
    RecipeCreateOrUpdate,
    StoreSection,
} from "@/types";

interface ActiveBatchContextValue {
    selectedBatchId: string | null;
    setSelectedBatchId: (id: string | null) => void;
}

const ActiveBatchContext = createContext<ActiveBatchContextValue | null>(null);

export function ActiveBatchProvider({children}: { children: React.ReactNode }) {
    const [selectedBatchId, setSelectedBatchId] = useLocalStorage<string | null>(
        "mealcraft-active-batch-id",
        null
    );
    return (
        <ActiveBatchContext.Provider value={{selectedBatchId, setSelectedBatchId}}>
            {children}
        </ActiveBatchContext.Provider>
    );
}

export function useSelectedBatch() {
    const ctx = useContext(ActiveBatchContext);
    if (!ctx) throw new Error("ActiveBatchProvider missing");
    return ctx;
}

const invalidateBatch = (qc: QueryClient, batchId?: string) => {
    qc.invalidateQueries({queryKey: ["batches"]});
    if (batchId) {
        qc.invalidateQueries({queryKey: ["batch", batchId]});
        qc.invalidateQueries({queryKey: ["batch-prep", batchId]});
        qc.invalidateQueries({queryKey: ["batch-shop", batchId]});
    } else {
        qc.invalidateQueries({queryKey: ["batch"]});
        qc.invalidateQueries({queryKey: ["batch-prep"]});
        qc.invalidateQueries({queryKey: ["batch-shop"]});
    }
};

export function useBatches() {
    return useQuery({
        queryKey: ["batches"],
        queryFn: batchesApi.list,
    });
}

export function useActiveBatch() {
    const {selectedBatchId, setSelectedBatchId} = useSelectedBatch();
    return useQuery({
        queryKey: ["batch", selectedBatchId ?? "active"],
        queryFn: async () => {
            if (selectedBatchId) {
                try {
                    return await batchesApi.get(selectedBatchId);
                } catch {
                    setSelectedBatchId(null);
                }
            }
            const active = await batchesApi.active();
            setSelectedBatchId(active.id);
            return active;
        },
    });
}

export function useCreateBatch() {
    const qc = useQueryClient();
    const {setSelectedBatchId} = useSelectedBatch();
    return useMutation({
        mutationFn: (body: { name: string; cadence: BatchCadence; target_days: number }) =>
            batchesApi.create(body),
        onSuccess: (created) => {
            setSelectedBatchId(created.id);
            qc.setQueryData(["batch", created.id], created);
            invalidateBatch(qc, created.id);
        },
    });
}

export function useUpdateBatch() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({
            batchId,
            body,
        }: {
            batchId: string;
            body: { name?: string; cadence?: BatchCadence; target_days?: number; status?: BatchStatus };
        }) => batchesApi.update(batchId, body),
        onSuccess: (updated) => {
            qc.setQueryData(["batch", updated.id], updated);
            invalidateBatch(qc, updated.id);
        },
    });
}

export function useDeleteBatch() {
    const qc = useQueryClient();
    const {selectedBatchId, setSelectedBatchId} = useSelectedBatch();
    return useMutation({
        mutationFn: (batchId: string) => batchesApi.delete(batchId),
        onSuccess: (_data, batchId) => {
            if (selectedBatchId === batchId) {
                setSelectedBatchId(null);
            }
            invalidateBatch(qc);
        },
    });
}

export function useAddMealToBatch() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({batchId, recipe_id, servings}: { batchId: string; recipe_id: string; servings: number }) =>
            batchesApi.addMeal(batchId, {recipe_id, servings}),
        onSuccess: (updated) => {
            qc.setQueryData(["batch", updated.id], updated);
            invalidateBatch(qc, updated.id);
        },
    });
}

export function useUpdateBatchMeal() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({batchId, mealId, servings}: { batchId: string; mealId: string; servings: number }) =>
            batchesApi.updateMeal(batchId, mealId, servings),
        onMutate: async ({batchId, mealId, servings}) => {
            const key = ["batch", batchId];
            await qc.cancelQueries({queryKey: key});
            const previous = qc.getQueryData<PrepBatch>(key);
            if (previous) {
                const meals = previous.meals.map((m) => (m.id === mealId ? {...m, servings} : m));
                qc.setQueryData<PrepBatch>(key, {
                    ...previous,
                    meals,
                    total_servings: Math.round(meals.reduce((sum, m) => sum + m.servings, 0) * 10) / 10,
                });
            }
            return {key, previous};
        },
        onError: (_err, _vars, ctx) => {
            if (ctx?.previous) qc.setQueryData(ctx.key, ctx.previous);
        },
        onSettled: (_data, _err, vars) => invalidateBatch(qc, vars.batchId),
    });
}

export function useRemoveBatchMeal() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({batchId, mealId}: { batchId: string; mealId: string }) =>
            batchesApi.removeMeal(batchId, mealId),
        onSuccess: (_data, vars) => invalidateBatch(qc, vars.batchId),
    });
}

// ─── Kitchen Conductor Prep Hooks ────────────────────────────────────────────

export function useBatchPrep(batchId: string | undefined) {
    return useQuery({
        queryKey: ["batch-prep", batchId],
        queryFn: () => batchesApi.getPrep(batchId!),
        enabled: !!batchId,
        retry: false,
    });
}

export function useGenerateBatchPrep() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (batchId: string) => batchesApi.generatePrep(batchId),
        onSuccess: (data, batchId) => {
            qc.setQueryData(["batch-prep", batchId], data);
            invalidateBatch(qc, batchId);
        },
    });
}

export function usePatchBatchPrep() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({batchId, completedSteps}: { batchId: string; completedSteps: string[] }) =>
            batchesApi.patchPrep(batchId, completedSteps),
        onMutate: async ({batchId, completedSteps}) => {
            const key = ["batch-prep", batchId];
            await qc.cancelQueries({queryKey: key});
            const previous = qc.getQueryData<BatchPrepSession>(key);
            if (previous) {
                qc.setQueryData<BatchPrepSession>(key, {...previous, completed_steps: completedSteps});
            }
            return {key, previous};
        },
        onError: (_err, _vars, ctx) => {
            if (ctx?.previous) qc.setQueryData(ctx.key, ctx.previous);
        },
        onSettled: (_data, _err, vars) => {
            qc.invalidateQueries({queryKey: ["batch-prep", vars.batchId]});
            qc.invalidateQueries({queryKey: ["batch", vars.batchId]});
        },
    });
}

// ─── Instant & Consolidated Shopping Hooks ───────────────────────────────────

export function useBatchShop(batchId: string | undefined) {
    return useQuery({
        queryKey: ["batch-shop", batchId],
        queryFn: () => batchesApi.getShop(batchId!),
        enabled: !!batchId,
    });
}

export function useConsolidateShop() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (batchId: string) => batchesApi.consolidateShop(batchId),
        onSuccess: (data, batchId) => {
            qc.setQueryData(["batch-shop", batchId], data);
            invalidateBatch(qc, batchId);
        },
    });
}

export function useClearConsolidatedShop() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (batchId: string) => batchesApi.clearConsolidatedShop(batchId),
        onSuccess: (_data, batchId) => invalidateBatch(qc, batchId),
    });
}

export function usePatchShopItem() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({
            batchId,
            body,
        }: {
            batchId: string;
            body: {
                item_key: string;
                ingredient_name: string;
                quantity: number;
                unit: string;
                store_section: StoreSection;
                notes?: string | null;
                checked?: boolean;
                dismissed?: boolean;
                add_to_pantry?: boolean;
            };
        }) => batchesApi.patchShopItem(batchId, body),
        onMutate: async ({batchId, body}) => {
            const key = ["batch-shop", batchId];
            await qc.cancelQueries({queryKey: key});
            const previous = qc.getQueryData<BatchShoppingView>(key);
            if (previous && body.checked !== undefined && body.dismissed === undefined) {
                const items = previous.items.map((item) =>
                    item.item_key === body.item_key ? {...item, checked: body.checked!} : item
                );
                qc.setQueryData<BatchShoppingView>(key, {
                    ...previous,
                    items,
                    checked_count: items.filter((i) => i.checked).length,
                });
            }
            return {key, previous};
        },
        onError: (_err, _vars, ctx) => {
            if (ctx?.previous) qc.setQueryData(ctx.key, ctx.previous);
        },
        onSuccess: (updated, vars) => {
            qc.setQueryData(["batch-shop", vars.batchId], updated);
            qc.invalidateQueries({queryKey: ["batch", vars.batchId]});
            if (vars.body.add_to_pantry) {
                qc.invalidateQueries({queryKey: ["settings"]});
            }
        },
    });
}

export function useAddCustomShopItem() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({
            batchId,
            body,
        }: {
            batchId: string;
            body: {
                ingredient_name: string;
                quantity: number;
                unit: string;
                store_section: StoreSection;
                notes?: string;
            };
        }) => batchesApi.addCustomShopItem(batchId, body),
        onSuccess: (updated, vars) => {
            qc.setQueryData(["batch-shop", vars.batchId], updated);
            qc.invalidateQueries({queryKey: ["batch", vars.batchId]});
        },
    });
}

export function useDeleteCustomShopItem() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({batchId, itemId}: { batchId: string; itemId: string }) =>
            batchesApi.deleteCustomShopItem(batchId, itemId),
        onSuccess: (_data, vars) => invalidateBatch(qc, vars.batchId),
    });
}

// ─── Manual Recipe Create & Edit ─────────────────────────────────────────────

export function useCreateRecipe() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: RecipeCreateOrUpdate) => recipesApi.create(body),
        onSuccess: () => qc.invalidateQueries({queryKey: ["recipes"]}),
    });
}

export function useUpdateRecipe() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({id, body}: { id: string; body: RecipeCreateOrUpdate }) =>
            recipesApi.update(id, body),
        onSuccess: (updated) => {
            qc.setQueryData(["recipes", updated.id], updated);
            qc.invalidateQueries({queryKey: ["recipes"]});
            qc.invalidateQueries({queryKey: ["repertoire"]});
            invalidateBatch(qc);
        },
    });
}
