import {useEffect, useState} from "react";
import {CheckCircle2, Settings2, X} from "lucide-react";
import {type AppSettings, DEFAULT_SETTINGS, useSettings} from "@/hooks/useSettings";
import {Button} from "@/components/ui/button";
import {Card, CardBody, CardHeader} from "@/components/ui/card";

const DIFFICULTY_OPTIONS: { value: AppSettings["maxDifficulty"]; label: string; desc: string }[] = [
    {value: "easy", label: "Easy", desc: "Simple techniques, minimal prep, 30 min or less"},
    {value: "medium", label: "Medium", desc: "Some skill required, up to 45 min active time"},
    {value: "hard", label: "Hard", desc: "Advanced techniques, longer prep allowed"},
];

const OVERLAP_OPTIONS: { value: AppSettings["ingredientOverlap"]; label: string; desc: string }[] = [
    {
        value: "low",
        label: "More variety",
        desc: "May introduce a second batch component mid-week — slightly longer shopping list"
    },
    {value: "medium", label: "Balanced", desc: "2–3 batch components reused throughout the week"},
    {value: "high", label: "Minimal", desc: "Strictest reuse — same 2–3 components in every meal, shortest shopping list"},
];

function TagInput({
                      values,
                      onChange,
                      placeholder,
                  }: {
    values: string[];
    onChange: (v: string[]) => void;
    placeholder: string;
}) {
    const [input, setInput] = useState("");

    const add = () => {
        const trimmed = input.trim();
        if (trimmed && !values.includes(trimmed)) {
            onChange([...values, trimmed]);
        }
        setInput("");
    };

    return (
        <div className="space-y-2">
            <div className="flex gap-2">
                <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
                    placeholder={placeholder}
                    className="flex-1 text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
                <Button variant="outline" size="sm" onClick={add} disabled={!input.trim()}>
                    Add
                </Button>
            </div>
            {values.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {values.map((v) => (
                        <span
                            key={v}
                            className="inline-flex items-center gap-1 bg-primary-50 text-primary-700 text-xs font-medium px-2.5 py-1 rounded-full"
                        >
                            {v}
                            <button
                                onClick={() => onChange(values.filter((x) => x !== v))}
                                className="hover:text-primary-900"
                            >
                                <X size={11}/>
                            </button>
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
}

export function Settings() {
    const [settings, setSettings, saveSettings] = useSettings();
    const [apiKey, setApiKey] = useState("");
    const [model, setModel] = useState(settings.openRouterModel);
    const [imageModel, setImageModel] = useState(settings.imageModel);
    const [saveError, setSaveError] = useState<string | null>(null);
    useEffect(() => setModel(settings.openRouterModel), [settings.openRouterModel]);
    useEffect(() => setImageModel(settings.imageModel), [settings.imageModel]);
    const [saved, setSaved] = useState(false);

    const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
        setSaveError(null);
        setSettings({[key]: value});
        setSaved(false);
    };

    const handleSave = async () => {
        setSaved(false);
        setSaveError(null);
        try {
            await saveSettings.mutateAsync({
                openRouterModel: model.trim(),
                imageModel: imageModel.trim(),
                ...(apiKey.trim() ? {openRouterApiKey: apiKey.trim()} : {}),
            });
            setApiKey("");
            setSaved(true);
            setTimeout(() => setSaved(false), 2500);
        } catch (error) {
            setSaveError(error instanceof Error ? error.message : "Could not save settings.");
        }
    };

    const handleRemoveKey = async () => {
        setSaveError(null);
        setSaved(false);
        try {
            await saveSettings.mutateAsync({openRouterApiKey: null});
            setApiKey("");
        } catch (error) {
            setSaveError(error instanceof Error ? error.message : "Could not remove key.");
        }
    };

    const handleReset = () => {
        setSaveError(null);
        const {
            openRouterModel: _model,
            hasOpenRouterKey: _hasKey,
            openRouterKeySource: _source,
            ...preferenceDefaults
        } = DEFAULT_SETTINGS;
        setSettings(preferenceDefaults);
        setSaved(false);
    };

    return (
        <div className="max-w-2xl space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                        <Settings2 size={24}/> Settings
                    </h1>
                    <p className="text-sm text-gray-500 mt-1">
                        These preferences are applied the next time you generate a plan.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" onClick={handleReset}>
                        Reset to defaults
                    </Button>
                    <Button size="sm" loading={saveSettings.isPending} disabled={!model.trim()} onClick={handleSave} className="flex items-center gap-1.5">
                        {saved ? <><CheckCircle2 size={14}/> Saved</> : "Save"}
                    </Button>
                </div>
            </div>

            {saveError && <p role="alert" className="text-sm text-red-600">{saveError}</p>}
            <Card>
                <CardHeader>
                    <h2 className="font-semibold text-gray-900">OpenRouter</h2>
                    <p className="text-sm text-gray-500">Powers recipes, meal ideas, shopping lists, and prep.</p>
                </CardHeader>
                <CardBody className="space-y-4 pt-0">
                    <div>
                        <label htmlFor="openrouter-key" className="block text-sm font-medium text-gray-700 mb-2">API key</label>
                        <input id="openrouter-key" type="password" autoComplete="off" spellCheck={false}
                            value={apiKey} onChange={(e) => {setApiKey(e.target.value); setSaved(false);}}
                            placeholder={settings.hasOpenRouterKey ? "Key configured — enter a replacement" : "Paste your OpenRouter API key"}
                            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"/>
                        <p className="text-xs text-gray-500 mt-2">
                            {settings.hasOpenRouterKey
                                ? settings.openRouterKeySource === "environment" ? "Using a key from the server environment." : "A key is saved on the server."
                                : "No key configured."} Leave blank to keep the current key.
                            {" "}Keys entered here are stored in MealCraft’s server database.
                        </p>
                        <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer"
                            className="text-xs text-primary-600 hover:underline">Get an OpenRouter key</a>
                    </div>
                    <div>
                        <label htmlFor="openrouter-model" className="block text-sm font-medium text-gray-700 mb-2">Model</label>
                        <input id="openrouter-model" value={model}
                            onChange={(e) => {setModel(e.target.value); setSaved(false);}}
                            placeholder="anthropic/claude-sonnet-4"
                            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"/>
                        <p className="text-xs text-gray-500 mt-2">Use an OpenRouter model ID that supports tool calling. Click Save to apply the model and key.</p>
                    </div>
                    <div className="pt-2 border-t border-gray-100 space-y-3">
                        <div>
                            <label htmlFor="openrouter-image-model" className="block text-sm font-medium text-gray-700 mb-2">
                                Recipe Art Model
                            </label>
                            <input
                                id="openrouter-image-model"
                                value={imageModel}
                                onChange={(e) => {setImageModel(e.target.value); setSaved(false);}}
                                placeholder="google/gemini-2.5-flash-image"
                                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                            />
                            <p className="text-xs text-gray-500 mt-1.5">
                                Paints custom gouache food art for each recipe (e.g. <code>google/gemini-2.5-flash-image</code> or <code>google/gemini-3.1-flash-image</code>).
                            </p>
                        </div>
                        <label className="flex items-center gap-2.5 text-sm text-gray-700 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={settings.autoGenerateArt}
                                onChange={(e) => update("autoGenerateArt", e.target.checked)}
                                className="rounded accent-primary-600"
                            />
                            <span>Automatically paint custom art when new recipes are generated</span>
                        </label>
                    </div>
                    {settings.openRouterKeySource === "settings" && (
                        <Button variant="ghost" size="sm" disabled={saveSettings.isPending} onClick={handleRemoveKey}>Remove saved key</Button>
                    )}
                </CardBody>
            </Card>

            {/* Recipe Complexity */}
            <Card>
                <CardHeader>
                    <h2 className="font-semibold text-gray-900">Recipe Complexity</h2>
                    <p className="text-sm text-gray-500">Sets the difficulty ceiling for generated recipes.</p>
                </CardHeader>
                <CardBody className="space-y-2 pt-0">
                    {DIFFICULTY_OPTIONS.map((opt) => (
                        <label
                            key={opt.value}
                            className={[
                                "flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors",
                                settings.maxDifficulty === opt.value
                                    ? "border-primary-400 bg-primary-50"
                                    : "border-gray-200 hover:bg-gray-50",
                            ].join(" ")}
                        >
                            <input
                                type="radio"
                                name="difficulty"
                                value={opt.value}
                                checked={settings.maxDifficulty === opt.value}
                                onChange={() => update("maxDifficulty", opt.value)}
                                className="mt-0.5 text-primary-600"
                            />
                            <div>
                                <div className="text-sm font-medium text-gray-800">{opt.label}</div>
                                <div className="text-xs text-gray-500">{opt.desc}</div>
                            </div>
                        </label>
                    ))}
                </CardBody>
            </Card>

            {/* Shopping List Scope */}
            <Card>
                <CardHeader>
                    <h2 className="font-semibold text-gray-900">Ingredient Variety</h2>
                    <p className="text-sm text-gray-500">
                        Controls how many different batch components are planned across the week.
                        All meals still assemble from pre-cooked components.
                    </p>
                </CardHeader>
                <CardBody className="space-y-2 pt-0">
                    {OVERLAP_OPTIONS.map((opt) => (
                        <label
                            key={opt.value}
                            className={[
                                "flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors",
                                settings.ingredientOverlap === opt.value
                                    ? "border-primary-400 bg-primary-50"
                                    : "border-gray-200 hover:bg-gray-50",
                            ].join(" ")}
                        >
                            <input
                                type="radio"
                                name="overlap"
                                value={opt.value}
                                checked={settings.ingredientOverlap === opt.value}
                                onChange={() => update("ingredientOverlap", opt.value)}
                                className="mt-0.5 text-primary-600"
                            />
                            <div>
                                <div className="text-sm font-medium text-gray-800">{opt.label}</div>
                                <div className="text-xs text-gray-500">{opt.desc}</div>
                            </div>
                        </label>
                    ))}
                </CardBody>
            </Card>

            {/* Portions & Nutrition */}
            <Card>
                <CardHeader>
                    <h2 className="font-semibold text-gray-900">Portions & Nutrition</h2>
                </CardHeader>
                <CardBody className="space-y-4 pt-0">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Default servings per meal
                        </label>
                        <div className="flex items-center gap-3">
                            <input
                                type="range"
                                min={1}
                                max={6}
                                value={settings.defaultServings}
                                onChange={(e) => update("defaultServings", Number(e.target.value))}
                                className="w-40 accent-primary-600"
                            />
                            <span className="text-sm font-semibold text-gray-800 w-16">
                                {settings.defaultServings} {settings.defaultServings === 1 ? "person" : "people"}
                            </span>
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Daily calorie target <span className="text-gray-400">(soft guide)</span>
                        </label>
                        <div className="flex items-center gap-3">
                            <input
                                type="range"
                                min={1500}
                                max={4000}
                                step={100}
                                value={settings.calorieTarget}
                                onChange={(e) => update("calorieTarget", Number(e.target.value))}
                                className="w-40 accent-primary-600"
                            />
                            <span className="text-sm font-semibold text-gray-800 w-20">
                                {settings.calorieTarget.toLocaleString()} kcal
                            </span>
                        </div>
                    </div>
                </CardBody>
            </Card>

            {/* Pantry Staples */}
            <Card>
                <CardHeader>
                    <h2 className="font-semibold text-gray-900">Pantry Staples</h2>
                    <p className="text-sm text-gray-500">
                        Items always on hand — excluded from the grocery list.
                    </p>
                </CardHeader>
                <CardBody className="pt-0">
                    <TagInput
                        values={settings.pantryStaples}
                        onChange={(v) => update("pantryStaples", v)}
                        placeholder="e.g. garlic, butter, soy sauce…"
                    />
                </CardBody>
            </Card>

            {/* Store-bought preference */}
            <Card>
                <CardHeader>
                    <h2 className="font-semibold text-gray-900">Condiments & Sauces</h2>
                    <p className="text-sm text-gray-500">
                        When enabled, recipes use store-bought condiments (tzatziki, hummus, pesto, harissa, etc.)
                        rather than making them from scratch.
                    </p>
                </CardHeader>
                <CardBody className="pt-0">
                    <label className="flex items-center gap-3 cursor-pointer">
                        <div className="relative">
                            <input
                                type="checkbox"
                                className="sr-only"
                                checked={settings.preferStoreBought}
                                onChange={(e) => update("preferStoreBought", e.target.checked)}
                            />
                            <div className={[
                                "w-10 h-6 rounded-full transition-colors",
                                settings.preferStoreBought ? "bg-primary-500" : "bg-gray-300",
                            ].join(" ")}/>
                            <div className={[
                                "absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform",
                                settings.preferStoreBought ? "translate-x-5" : "translate-x-1",
                            ].join(" ")}/>
                        </div>
                        <span className="text-sm font-medium text-gray-800">
                            Prefer store-bought condiments
                        </span>
                    </label>
                </CardBody>
            </Card>

            {/* Cuisine & Dietary */}
            <Card>
                <CardHeader>
                    <h2 className="font-semibold text-gray-900">Cuisine & Dietary</h2>
                    <p className="text-sm text-gray-500">Applied as soft preferences in the planning prompt.</p>
                </CardHeader>
                <CardBody className="space-y-4 pt-0">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            Cuisine preferences
                        </label>
                        <TagInput
                            values={settings.cuisinePreferences}
                            onChange={(v) => update("cuisinePreferences", v)}
                            placeholder="e.g. Mediterranean, Japanese, Mexican…"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            Dietary restrictions
                        </label>
                        <TagInput
                            values={settings.dietaryRestrictions}
                            onChange={(v) => update("dietaryRestrictions", v)}
                            placeholder="e.g. gluten-free, no pork, dairy-free…"
                        />
                    </div>
                </CardBody>
            </Card>
        </div>
    );
}
