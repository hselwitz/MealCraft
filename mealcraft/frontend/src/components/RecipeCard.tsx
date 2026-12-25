import {useNavigate} from "react-router-dom";
import type {RecipeSummary} from "@/types";
import {DishThumb} from "./DishArt";

interface RecipeCardProps {
    recipe: RecipeSummary;
    footer?: React.ReactNode;
}

export function RecipeCard({recipe, footer}: RecipeCardProps) {
    const navigate = useNavigate();
    const facts = [
        recipe.difficulty.charAt(0).toUpperCase() + recipe.difficulty.slice(1),
        `${recipe.total_time_min} min`,
        `${recipe.servings} ${recipe.servings === 1 ? "serving" : "servings"}`,
        recipe.calories_per_serving ? `${recipe.calories_per_serving} cal` : null,
    ].filter(Boolean);

    return (
        <article
            onClick={() => navigate(`/recipes/${recipe.id}`)}
            className="group cursor-pointer tactile-panel hover:border-primary-300 hover:shadow-md transition-all overflow-hidden flex flex-col h-full"
        >
            <DishThumb
                title={recipe.title}
                tags={recipe.tags}
                description={recipe.description}
                imageUrl={recipe.image_url}
                className="aspect-[16/10] w-full rounded-none"
            />

            <div className="p-4 flex-1 flex flex-col gap-3">
                <div className="flex-1 space-y-1">
                    <h3 className="font-display font-semibold text-lg text-gray-900 group-hover:text-primary-700 transition-colors line-clamp-2 leading-snug">
                        {recipe.title}
                    </h3>
                    <p className="text-xs text-gray-500">{facts.join(" · ")}</p>
                </div>

                {footer && (
                    <div onClick={(e) => e.stopPropagation()} className="flex items-center justify-between gap-2">
                        {footer}
                    </div>
                )}
            </div>
        </article>
    );
}
