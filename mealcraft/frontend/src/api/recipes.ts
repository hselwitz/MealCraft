import {apiDelete, apiGet, apiPost, apiPut} from "./client";
import type {GenerateRecipeRequest, Recipe, RecipeCreateOrUpdate} from "@/types";

export const recipesApi = {
    list: (cursor?: string) =>
        apiGet<Recipe[]>("/recipes", cursor ? {cursor, limit: "100"} : {limit: "100"}),

    get: (id: string) => apiGet<Recipe>(`/recipes/${id}`),

    create: (body: RecipeCreateOrUpdate) => apiPost<Recipe>("/recipes", body),

    update: (id: string, body: RecipeCreateOrUpdate) => apiPut<Recipe>(`/recipes/${id}`, body),

    generate: (body: GenerateRecipeRequest) => apiPost<Recipe>("/recipes/generate", body),

    generateArt: (id: string) =>
        apiPost<{ recipe_id: string; image_url: string }>(`/recipes/${id}/art`, {}),

    delete: (id: string) => apiDelete(`/recipes/${id}`),
};
