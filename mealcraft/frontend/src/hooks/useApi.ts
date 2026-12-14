import {useMutation, useQuery, useQueryClient} from "@tanstack/react-query";
import {recipesApi} from "@/api/recipes";
import type {GenerateRecipeRequest} from "@/types";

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

export function useGenerateRecipeArt() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (recipeId: string) => recipesApi.generateArt(recipeId),
        onSuccess: (_data, recipeId) => {
            qc.invalidateQueries({queryKey: ["recipes"]});
            qc.invalidateQueries({queryKey: ["recipes", recipeId]});
            qc.invalidateQueries({queryKey: ["batches"]});
            qc.invalidateQueries({queryKey: ["batch"]});
        },
    });
}

export function useDeleteRecipe() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => recipesApi.delete(id),
        onSuccess: () => qc.invalidateQueries({queryKey: ["recipes"]}),
    });
}
