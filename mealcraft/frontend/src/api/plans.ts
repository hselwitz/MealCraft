import {apiDelete, apiGet, apiPatch, apiPost, apiPut} from "./client";
import type {
    CreatePlanRequest,
    MealPlan,
    MealPlanListItem,
    MealSlot,
    UpdateSlotRequest,
} from "@/types";

export const plansApi = {
    list: (cursor?: string) =>
        apiGet<MealPlanListItem[]>("/plans", cursor ? {cursor} : undefined),

    get: (id: string) => apiGet<MealPlan>(`/plans/${id}`),

    create: (body: CreatePlanRequest) => apiPost<MealPlan>("/plans", body),

    update: (id: string, body: { name?: string; status?: string; calorie_target?: number }) =>
        apiPatch<MealPlan>(`/plans/${id}`, body),

    updateSlot: (planId: string, slotId: string, body: UpdateSlotRequest) =>
        apiPut<MealSlot>(`/plans/${planId}/slots/${slotId}`, body),

    regenerateSlot: (planId: string, slotId: string) =>
        apiPost<MealSlot>(`/plans/${planId}/slots/${slotId}/regenerate`),

    createSlot: (planId: string, date: string, mealType: string) =>
        apiPost(`/plans/${planId}/slots`, {date, meal_type: mealType}),

    deleteSlot: (planId: string, slotId: string) =>
        apiDelete(`/plans/${planId}/slots/${slotId}`),
};
