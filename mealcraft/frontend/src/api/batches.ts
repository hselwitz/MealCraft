import {apiDelete, apiGet, apiPatch, apiPost} from "./client";
import type {
    BatchCadence,
    BatchPrepSession,
    BatchShoppingView,
    BatchStatus,
    PrepBatch,
    PrepBatchListItem,
    StoreSection,
} from "@/types";

export const batchesApi = {
    list: () => apiGet<PrepBatchListItem[]>("/batches"),

    active: () => apiGet<PrepBatch>("/batches/active"),

    get: (id: string) => apiGet<PrepBatch>(`/batches/${id}`),

    create: (body: { name: string; cadence: BatchCadence; target_days: number }) =>
        apiPost<PrepBatch>("/batches", body),

    update: (
        id: string,
        body: { name?: string; cadence?: BatchCadence; target_days?: number; status?: BatchStatus }
    ) => apiPatch<PrepBatch>(`/batches/${id}`, body),

    delete: (id: string) => apiDelete(`/batches/${id}`),

    addMeal: (batchId: string, body: { recipe_id: string; servings: number }) =>
        apiPost<PrepBatch>(`/batches/${batchId}/meals`, body),

    updateMeal: (batchId: string, mealId: string, servings: number) =>
        apiPatch<PrepBatch>(`/batches/${batchId}/meals/${mealId}`, {servings}),

    removeMeal: (batchId: string, mealId: string) =>
        apiDelete(`/batches/${batchId}/meals/${mealId}`),

    // Kitchen Conductor Prep
    getPrep: (batchId: string) => apiGet<BatchPrepSession>(`/batches/${batchId}/prep`),

    generatePrep: (batchId: string) => apiPost<BatchPrepSession>(`/batches/${batchId}/prep`, {}),

    patchPrep: (batchId: string, completed_steps: string[]) =>
        apiPatch<BatchPrepSession>(`/batches/${batchId}/prep`, {completed_steps}),

    // Instant & Consolidated Shop
    getShop: (batchId: string) => apiGet<BatchShoppingView>(`/batches/${batchId}/shop`),

    consolidateShop: (batchId: string) =>
        apiPost<BatchShoppingView>(`/batches/${batchId}/shop/consolidate`, {}),

    clearConsolidatedShop: (batchId: string) =>
        apiDelete(`/batches/${batchId}/shop/consolidate`),

    patchShopItem: (
        batchId: string,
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
        }
    ) => apiPatch<BatchShoppingView>(`/batches/${batchId}/shop/item`, body),

    addCustomShopItem: (
        batchId: string,
        body: {
            ingredient_name: string;
            quantity: number;
            unit: string;
            store_section: StoreSection;
            notes?: string;
        }
    ) => apiPost<BatchShoppingView>(`/batches/${batchId}/shop/custom`, body),

    deleteCustomShopItem: (batchId: string, itemId: string) =>
        apiDelete(`/batches/${batchId}/shop/custom/${itemId}`),
};
