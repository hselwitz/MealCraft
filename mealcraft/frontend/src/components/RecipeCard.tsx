import {useNavigate} from "react-router-dom";
import {Clock, Flame, Users} from "lucide-react";
import type {RecipeSummary} from "@/types";
import {DishThumb} from "./DishArt";
import {Badge} from "./ui/badge";

interface RecipeCardProps {
    recipe: RecipeSummary;
    footer?: React.ReactNode;
}

const difficultyMeta = {
    easy: {label: "Easy", cls: "bg-primary-500 text-white"},
    medium: {label: "Medium", cls: "bg-butter-400 text-amber-950"},
    hard: {label: "Hard", cls: "bg-flame-500 text-white"},
};

export function RecipeCard({recipe, footer}: RecipeCardProps) {
    const navigate = useNavigate();
    const diff = difficultyMeta[recipe.difficulty] ?? difficultyMeta.easy;

    return (
        <article
            onClick={() => navigate(`/recipes/${recipe.id}`)}
            className="group cursor-pointer rounded-3xl bg-white border-2 border-[#ebe6d8] shadow-[0_5px_0_#ebe6d8] hover:-translate-y-1 hover:border-primary-300 hover:shadow-[0_8px_0_#e3dcc8] transition-all overflow-hidden flex flex-col h-full"
        >
            {/* Full-Bleed Gouache Food Cover */}
            <div className="relative">
                <DishThumb
                    title={recipe.title}
                    tags={recipe.tags}
                    description={recipe.description}
                    imageUrl={recipe.image_url}
                    className="aspect-[16/10] w-full rounded-none"
                >
                    <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/10"/>
                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                        <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold shadow-sm ${diff.cls}`}
                        >
                            {diff.label}
                        </span>
                    </div>
                    <div className="absolute bottom-2.5 left-3 right-3 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/95 backdrop-blur px-2.5 py-0.5 text-[11px] font-bold text-gray-800 shadow-sm">
                            <Clock size={11} className="text-primary-600"/>
                            {recipe.total_time_min}m
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/95 backdrop-blur px-2.5 py-0.5 text-[11px] font-bold text-gray-800 shadow-sm">
                            <Users size={11} className="text-sky-600"/>
                            {recipe.servings} serv
                        </span>
                        {recipe.calories_per_serving && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/95 backdrop-blur px-2.5 py-0.5 text-[11px] font-bold text-flame-700 shadow-sm">
                                <Flame size={11}/>
                                {recipe.calories_per_serving} cal
                            </span>
                        )}
                    </div>
                </DishThumb>
            </div>

            {/* Body */}
            <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                    <h3 className="font-display font-bold text-lg text-gray-900 group-hover:text-primary-700 transition-colors line-clamp-2 leading-snug">
                        {recipe.title}
                    </h3>
                    {recipe.description && (
                        <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed">
                            {recipe.description}
                        </p>
                    )}
                </div>

                {recipe.tags && recipe.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                        {recipe.tags.slice(0, 3).map((tag) => (
                            <Badge key={tag} variant="blue">
                                {tag}
                            </Badge>
                        ))}
                    </div>
                )}
            </div>

            {footer && (
                <div
                    onClick={(e) => e.stopPropagation()}
                    className="px-4 py-3 bg-[#fbf8f1] border-t-2 border-[#f0eadc] flex items-center justify-between gap-2"
                >
                    {footer}
                </div>
            )}
        </article>
    );
}
