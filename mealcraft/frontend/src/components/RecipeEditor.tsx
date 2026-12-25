import {useState} from "react";
import {Plus, Trash2} from "lucide-react";
import type {Recipe, RecipeCreateOrUpdate, RecipeIngredientInput, RecipeStepInput} from "@/types";
import {Button} from "./ui/button";

interface RecipeEditorProps {
    initial?: Recipe;
    submitLabel: string;
    isPending: boolean;
    error?: Error | null;
    onSubmit: (payload: RecipeCreateOrUpdate) => void;
    onCancel: () => void;
}

export function RecipeEditor({
    initial,
    submitLabel,
    isPending,
    error,
    onSubmit,
    onCancel,
}: RecipeEditorProps) {
    const [title, setTitle] = useState(initial?.title ?? "");
    const [description, setDescription] = useState(initial?.description ?? "");
    const [servings, setServings] = useState(initial?.servings ?? 4);
    const [prepMin, setPrepMin] = useState(initial?.prep_time_min ?? 10);
    const [cookMin, setCookMin] = useState(initial?.cook_time_min ?? 25);
    const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">(
        initial?.difficulty ?? "easy"
    );
    const [calories, setCalories] = useState(
        initial?.calories_per_serving != null ? String(initial.calories_per_serving) : ""
    );
    const [protein, setProtein] = useState(
        initial?.protein_g != null ? String(initial.protein_g) : ""
    );
    const [tagsText, setTagsText] = useState((initial?.tags ?? []).join(", "));

    const [ingredients, setIngredients] = useState<RecipeIngredientInput[]>(
        initial?.recipe_ingredients?.length
            ? initial.recipe_ingredients.map((ri) => ({
                ingredient_name: ri.ingredient_name,
                quantity: ri.quantity,
                unit: ri.unit,
                prep_note: ri.prep_note ?? "",
                is_optional: ri.is_optional,
            }))
            : [{ingredient_name: "", quantity: 1, unit: "lb", prep_note: "", is_optional: false}]
    );

    const [steps, setSteps] = useState<RecipeStepInput[]>(
        initial?.steps?.length
            ? initial.steps.map((s) => ({
                step_number: s.step_number,
                instruction: s.instruction,
                duration_min: s.duration_min ?? null,
                is_active: s.is_active,
            }))
            : [{step_number: 1, instruction: "", duration_min: 10, is_active: true}]
    );

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const cleanedIngredients = ingredients
            .filter((i) => i.ingredient_name.trim())
            .map((i) => ({
                ...i,
                ingredient_name: i.ingredient_name.trim(),
                quantity: Number(i.quantity) > 0 ? Number(i.quantity) : 1,
                unit: i.unit.trim(),
                prep_note: i.prep_note?.trim() || null,
            }));
        const cleanedSteps = steps
            .filter((s) => s.instruction.trim())
            .map((s, idx) => ({
                ...s,
                step_number: idx + 1,
                instruction: s.instruction.trim(),
                duration_min: s.duration_min != null && s.duration_min >= 0 ? Number(s.duration_min) : null,
            }));
        const tags = tagsText
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);

        onSubmit({
            title: title.trim(),
            description: description.trim(),
            prep_time_min: Math.max(0, Number(prepMin) || 0),
            cook_time_min: Math.max(0, Number(cookMin) || 0),
            total_time_min: Math.max(0, (Number(prepMin) || 0) + (Number(cookMin) || 0)),
            difficulty,
            servings: Math.max(0.5, Number(servings) || 2),
            calories_per_serving: calories.trim() ? Number(calories) : null,
            protein_g: protein.trim() ? Number(protein) : null,
            carbs_g: initial?.carbs_g ?? null,
            fat_g: initial?.fat_g ?? null,
            tags,
            ingredients: cleanedIngredients,
            steps: cleanedSteps,
        });
    };

    return (
        <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
            <div className="grid sm:grid-cols-2 gap-4">
                <label className="block text-sm font-medium text-gray-700 sm:col-span-2">
                    Recipe title
                    <input
                        required
                        maxLength={255}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. Sheet-Pan Honey Garlic Chicken & Broccoli"
                        className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    />
                </label>

                <label className="block text-sm font-medium text-gray-700 sm:col-span-2">
                    Short description
                    <textarea
                        rows={2}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Quick notes on flavor, style, or why it's great for prep."
                        className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    />
                </label>

                <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                    <label className="block text-xs font-medium text-gray-600">
                        Servings
                        <input
                            type="number"
                            min={0.5}
                            max={24}
                            step={0.5}
                            value={servings}
                            onChange={(e) => setServings(Number(e.target.value))}
                            className="mt-1 block w-full rounded-lg border border-gray-300 px-2.5 py-2 text-sm"
                        />
                    </label>
                    <label className="block text-xs font-medium text-gray-600">
                        Prep (min)
                        <input
                            type="number"
                            min={0}
                            max={240}
                            value={prepMin}
                            onChange={(e) => setPrepMin(Number(e.target.value))}
                            className="mt-1 block w-full rounded-lg border border-gray-300 px-2.5 py-2 text-sm"
                        />
                    </label>
                    <label className="block text-xs font-medium text-gray-600">
                        Cook (min)
                        <input
                            type="number"
                            min={0}
                            max={480}
                            value={cookMin}
                            onChange={(e) => setCookMin(Number(e.target.value))}
                            className="mt-1 block w-full rounded-lg border border-gray-300 px-2.5 py-2 text-sm"
                        />
                    </label>
                </div>

                <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                    <label className="block text-xs font-medium text-gray-600">
                        Difficulty
                        <select
                            value={difficulty}
                            onChange={(e) => setDifficulty(e.target.value as "easy" | "medium" | "hard")}
                            className="mt-1 block w-full rounded-lg border border-gray-300 px-2.5 py-2 text-sm"
                        >
                            <option value="easy">Easy</option>
                            <option value="medium">Medium</option>
                            <option value="hard">Hard</option>
                        </select>
                    </label>
                    <label className="block text-xs font-medium text-gray-600">
                        Calories / serv
                        <input
                            type="number"
                            min={0}
                            placeholder="Optional"
                            value={calories}
                            onChange={(e) => setCalories(e.target.value)}
                            className="mt-1 block w-full rounded-lg border border-gray-300 px-2.5 py-2 text-sm"
                        />
                    </label>
                    <label className="block text-xs font-medium text-gray-600">
                        Protein (g)
                        <input
                            type="number"
                            min={0}
                            placeholder="Optional"
                            value={protein}
                            onChange={(e) => setProtein(e.target.value)}
                            className="mt-1 block w-full rounded-lg border border-gray-300 px-2.5 py-2 text-sm"
                        />
                    </label>
                </div>

                <label className="block text-xs font-medium text-gray-600 sm:col-span-2">
                    Tags (comma-separated)
                    <input
                        value={tagsText}
                        onChange={(e) => setTagsText(e.target.value)}
                        placeholder="high-protein, sheet-pan, meal-prep"
                        className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    />
                </label>
            </div>

            {/* Ingredients */}
            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-gray-800">Ingredients</h3>
                    <button
                        type="button"
                        onClick={() =>
                            setIngredients([
                                ...ingredients,
                                {ingredient_name: "", quantity: 1, unit: "", prep_note: "", is_optional: false},
                            ])
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary-700 hover:underline"
                    >
                        <Plus size={13}/> Add ingredient
                    </button>
                </div>
                <div className="space-y-2">
                    {ingredients.map((ing, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                            <input
                                type="number"
                                step="any"
                                min={0.01}
                                value={ing.quantity}
                                onChange={(e) =>
                                    setIngredients(
                                        ingredients.map((row, i) =>
                                            i === idx ? {...row, quantity: Number(e.target.value)} : row
                                        )
                                    )
                                }
                                placeholder="Qty"
                                className="col-span-2 rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                            />
                            <input
                                value={ing.unit}
                                onChange={(e) =>
                                    setIngredients(
                                        ingredients.map((row, i) =>
                                            i === idx ? {...row, unit: e.target.value} : row
                                        )
                                    )
                                }
                                placeholder="unit"
                                className="col-span-2 rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                            />
                            <input
                                value={ing.ingredient_name}
                                onChange={(e) =>
                                    setIngredients(
                                        ingredients.map((row, i) =>
                                            i === idx ? {...row, ingredient_name: e.target.value} : row
                                        )
                                    )
                                }
                                placeholder="Ingredient (e.g. chicken thighs)"
                                className="col-span-4 rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                            />
                            <input
                                value={ing.prep_note ?? ""}
                                onChange={(e) =>
                                    setIngredients(
                                        ingredients.map((row, i) =>
                                            i === idx ? {...row, prep_note: e.target.value} : row
                                        )
                                    )
                                }
                                placeholder="Cut / prep note"
                                className="col-span-3 rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                            />
                            <button
                                type="button"
                                onClick={() => setIngredients(ingredients.filter((_, i) => i !== idx))}
                                className="col-span-1 p-1.5 text-gray-500 hover:text-red-500 justify-self-center"
                                title="Remove ingredient"
                            >
                                <Trash2 size={14}/>
                            </button>
                        </div>
                    ))}
                </div>
            </div>

            {/* Steps */}
            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-gray-800">Steps</h3>
                    <button
                        type="button"
                        onClick={() =>
                            setSteps([
                                ...steps,
                                {step_number: steps.length + 1, instruction: "", duration_min: 10, is_active: true},
                            ])
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary-700 hover:underline"
                    >
                        <Plus size={13}/> Add step
                    </button>
                </div>
                <div className="space-y-2">
                    {steps.map((step, idx) => (
                        <div key={idx} className="rounded-xl border border-gray-200 p-3 space-y-2 bg-gray-50/50">
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-gray-500">Step {idx + 1}</span>
                                <input
                                    type="number"
                                    min={0}
                                    value={step.duration_min ?? ""}
                                    onChange={(e) =>
                                        setSteps(
                                            steps.map((row, i) =>
                                                i === idx
                                                    ? {
                                                        ...row,
                                                        duration_min: e.target.value ? Number(e.target.value) : null,
                                                    }
                                                    : row
                                            )
                                        )
                                    }
                                    placeholder="min"
                                    className="w-16 rounded-lg border border-gray-300 px-2 py-1 text-xs bg-white"
                                />
                                <span className="text-xs text-gray-500">min</span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setSteps(
                                            steps.map((row, i) =>
                                                i === idx ? {...row, is_active: !row.is_active} : row
                                            )
                                        )
                                    }
                                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                        step.is_active
                                            ? "bg-amber-100 text-amber-800"
                                            : "bg-blue-100 text-blue-800"
                                    }`}
                                >
                                    {step.is_active ? "active" : "passive"}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSteps(steps.filter((_, i) => i !== idx))}
                                    className="ml-auto p-1 text-gray-500 hover:text-red-500"
                                    title="Remove step"
                                >
                                    <Trash2 size={14}/>
                                </button>
                            </div>
                            <textarea
                                rows={2}
                                value={step.instruction}
                                onChange={(e) =>
                                    setSteps(
                                        steps.map((row, i) =>
                                            i === idx ? {...row, instruction: e.target.value} : row
                                        )
                                    )
                                }
                                placeholder="Describe what to do, temp, and doneness cue..."
                                className="block w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm bg-white"
                            />
                        </div>
                    ))}
                </div>
            </div>

            {error && (
                <p role="alert" className="text-sm text-red-600">
                    {error.message}
                </p>
            )}

            <div className="flex items-center gap-2 pt-2">
                <Button type="submit" loading={isPending} disabled={!title.trim()}>
                    {submitLabel}
                </Button>
                <Button type="button" variant="ghost" onClick={onCancel}>
                    Cancel
                </Button>
            </div>
        </form>
    );
}
