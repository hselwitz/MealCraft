import {useMutation, useQuery, useQueryClient, type QueryClient} from "@tanstack/react-query";
import {groceryApi} from "@/api/grocery";
import {leftoversApi} from "@/api/leftovers";
import {plansApi} from "@/api/plans";
import {recipesApi} from "@/api/recipes";
import {workflowApi} from "@/api/workflow";
import type {PlanningWindow} from "@/hooks/usePlanningWindow";
import type {
    CreatePlanRequest,
    GenerateRecipeRequest,
    GroceryList,
    PrepPlan,
    UpdateSlotRequest,
} from "@/types";

const invalidateWorkflow = (qc: QueryClient) => {
    qc.invalidateQueries({queryKey: ["workflow"]});
    qc.invalidateQueries({queryKey: ["prep-plan"]});
    qc.invalidateQueries({queryKey: ["grocery"]});
};

// ─── Plans ───────────────────────────────────────────────────────────────────

export function usePlans() {
    return useQuery({
        queryKey: ["plans"],
        queryFn: () => plansApi.list(),
    });
}

export function usePlan(id: string | undefined) {
    return useQuery({
        queryKey: ["plans", id],
        queryFn: () => plansApi.get(id!),
        enabled: !!id,
    });
}

export function useCreatePlan() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: CreatePlanRequest) => plansApi.create(body),
        onSuccess: () => qc.invalidateQueries({queryKey: ["plans"]}),
    });
}

export function useUpdateSlot() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({
                         planId,
                         slotId,
                         body,
                     }: {
            planId: string;
            slotId: string;
            body: UpdateSlotRequest;
        }) => plansApi.updateSlot(planId, slotId, body),
        onSuccess: (_data, vars) => {
            invalidateWorkflow(qc);
            qc.invalidateQueries({queryKey: ["plans", vars.planId]});
        },
    });
}

export function useRegenerateSlot() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({planId, slotId}: { planId: string; slotId: string }) =>
            plansApi.regenerateSlot(planId, slotId),
        onSuccess: (_data, vars) => {
            invalidateWorkflow(qc);
            qc.invalidateQueries({queryKey: ["plans", vars.planId]});
        },
    });
}

export function useCreateSlot() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({planId, date, mealType}: { planId: string; date: string; mealType: string }) =>
            plansApi.createSlot(planId, date, mealType),
        onSuccess: (_data, vars) => {
            invalidateWorkflow(qc);
            qc.invalidateQueries({queryKey: ["plans", vars.planId]});
        },
    });
}

export function useDeleteSlot() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({planId, slotId}: { planId: string; slotId: string }) =>
            plansApi.deleteSlot(planId, slotId),
        onSuccess: (_data, vars) => {
            invalidateWorkflow(qc);
            qc.invalidateQueries({queryKey: ["plans", vars.planId]});
        },
    });
}

export function useCurrentPrepPlan(planId: string | undefined, window: PlanningWindow) {
    return useQuery({
        queryKey: ["prep-plan", planId, window],
        queryFn: () => workflowApi.currentPrep(planId!, window),
        enabled: !!planId,
        retry: false, // 404 means no plan yet — don't retry
    });
}

export function usePatchPrepPlan() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({planId, completedTasks}: {
            planId: string;
            window: PlanningWindow;
            completedTasks: string[];
        }) => workflowApi.patchPrep(planId, {completed_tasks: completedTasks}),
        onMutate: async ({planId, window, completedTasks}) => {
            const key = ["prep-plan", planId, window];
            await qc.cancelQueries({queryKey: key});
            const previous = qc.getQueryData<PrepPlan>(key);
            if (previous) {
                qc.setQueryData<PrepPlan>(key, {...previous, completed_tasks: completedTasks});
            }
            return {key, previous};
        },
        onError: (_err, _vars, ctx) => {
            if (ctx?.previous) {
                qc.setQueryData(ctx.key, ctx.previous);
            }
        },
        onSettled: (_data, _err, vars) => {
            qc.invalidateQueries({queryKey: ["workflow"]});
            qc.invalidateQueries({queryKey: ["prep-plan", vars.planId]});
        },
    });
}

export function useGeneratePrepPlan() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({planId, window}: { planId: string; window: PlanningWindow }) =>
            workflowApi.prep(planId, window),
        onSuccess: (_data, vars) => {
            invalidateWorkflow(qc);
            qc.invalidateQueries({queryKey: ["prep-plan", vars.planId]});
        },
    });
}

export function useCurrentGroceryList(planId: string | undefined, window: PlanningWindow) {
    return useQuery({
        queryKey: ["grocery", "current", planId, window],
        queryFn: () => workflowApi.currentShop(planId!, window),
        enabled: !!planId,
        retry: false,
    });
}

export function useGenerateGroceryList() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({planId, window}: {
            window: PlanningWindow;
            planId: string;
        }) => workflowApi.shop(planId, window),
        onSuccess: (_data, vars) => {
            qc.invalidateQueries({queryKey: ["workflow"]});
            qc.invalidateQueries({queryKey: ["grocery", "current", vars.planId]});
        },
    });
}

// ─── Recipes ─────────────────────────────────────────────────────────────────

export function useRecipe(id: string | undefined) {
    return useQuery({
        queryKey: ["recipes", id],
        queryFn: () => recipesApi.get(id!),
        enabled: !!id,
    });
}

export function useRecipes() {
    return useQuery({
        queryKey: ["recipes"],
        queryFn: () => recipesApi.list(),
    });
}

export function useGenerateRecipe() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: GenerateRecipeRequest) => recipesApi.generate(body),
        onSuccess: () => qc.invalidateQueries({queryKey: ["recipes"]}),
    });
}

export function useDeleteRecipe() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => recipesApi.delete(id),
        onSuccess: () => qc.invalidateQueries({queryKey: ["recipes"]}),
    });
}

// ─── Leftovers ───────────────────────────────────────────────────────────────

export function useLeftovers(status?: string) {
    return useQuery({
        queryKey: ["leftovers", status ?? "available"],
        queryFn: () => leftoversApi.list(status ?? "available"),
    });
}

export function useUpdateLeftover() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({
                         id,
                         body,
                     }: {
            id: string;
            body: { status?: string; remaining_servings?: number; used_in_slot_id?: string };
        }) => leftoversApi.update(id, body),
        onSuccess: () => qc.invalidateQueries({queryKey: ["leftovers"]}),
    });
}

export function useLeftoverSuggestions() {
    return useMutation({
        mutationFn: (emptySlots?: string[]) => leftoversApi.getSuggestions(emptySlots),
    });
}

// ─── Grocery ─────────────────────────────────────────────────────────────────

export function useToggleGroceryItem() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({
                         listId,
                         itemId,
                         checked,
                     }: {
            listId: string;
            itemId: string;
            checked: boolean;
            planId: string;
            window: PlanningWindow;
        }) => groceryApi.updateItem(listId, itemId, {checked}),
        onMutate: async ({planId, window, itemId, checked}) => {
            const key = ["grocery", "current", planId, window];
            await qc.cancelQueries({queryKey: key});
            const previous = qc.getQueryData<GroceryList>(key);
            if (previous) {
                qc.setQueryData<GroceryList>(key, {
                    ...previous,
                    items: previous.items.map((item) =>
                        item.id === itemId ? {...item, checked} : item
                    ),
                });
            }
            return {key, previous};
        },
        onError: (_err, _vars, ctx) => {
            if (ctx?.previous) {
                qc.setQueryData(ctx.key, ctx.previous);
            }
        },
        onSettled: (_data, _err, vars) => {
            qc.invalidateQueries({queryKey: ["workflow"]});
            qc.invalidateQueries({queryKey: ["grocery", "current", vars.planId]});
        },
    });
}
