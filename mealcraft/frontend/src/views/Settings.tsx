import {useEffect, useState, type ReactNode} from "react";
import {CheckCircle2, X} from "lucide-react";
import {type AppSettings, DEFAULT_SETTINGS, useSettings} from "@/hooks/useSettings";
import {Button} from "@/components/ui/button";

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

function SettingsSection({title, description, children}: {
    title: string;
    description?: string;
    children: ReactNode;
}) {
    return (
        <section className="tactile-panel p-5 sm:p-6 grid md:grid-cols-[240px_1fr] gap-4 md:gap-8">
            <div>
                <h2 className="font-display text-lg font-semibold text-gray-900">{title}</h2>
                {description && <p className="text-sm text-gray-500 mt-1">{description}</p>}
            </div>
            <div className="min-w-0 space-y-4">{children}</div>
        </section>
    );
}

function RadioCards<T extends string>({name, value, options, onChange}: {
    name: string;
    value: T;
    options: { value: T; label: string; desc: string }[];
    onChange: (value: T) => void;
}) {
    return (
        <div className="space-y-2">
            {options.map((opt) => (
                <label
                    key={opt.value}
                    className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                        value === opt.value
                            ? "border-primary-500 bg-primary-50"
                            : "border-cream-400 hover:bg-cream-100"
                    }`}
                >
                    <input
                        type="radio"
                        name={name}
                        value={opt.value}
                        checked={value === opt.value}
                        onChange={() => onChange(opt.value)}
                        className="mt-0.5 h-4 w-4 accent-primary-500"
                    />
                    <span>
                        <span className="block text-sm font-semibold text-gray-900">{opt.label}</span>
                        <span className="block text-xs text-gray-500">{opt.desc}</span>
                    </span>
                </label>
            ))}
        </div>
    );
}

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
                    className="field flex-1 min-w-0"
                />
                <Button variant="outline" onClick={add} disabled={!input.trim()}>
                    Add
                </Button>
            </div>
            {values.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {values.map((v) => (
                        <span
                            key={v}
                            className="inline-flex items-center gap-1 bg-primary-50 text-primary-700 text-xs font-semibold pl-3 pr-1 py-1 rounded-full"
                        >
                            {v}
                            <button
                                type="button"
                                aria-label={`Remove ${v}`}
                                onClick={() => onChange(values.filter((x) => x !== v))}
                                className="p-1.5 rounded-full hover:bg-primary-100"
                            >
                                <X size={13}/>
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
        <div className="max-w-5xl mx-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl sm:text-3xl kitchen-title text-gray-900">
                        Settings
                    </h1>
                    <p className="text-sm text-gray-500 mt-1">
                        These preferences are applied the next time you generate a plan.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="ghost" onClick={handleReset}>
                        Reset to defaults
                    </Button>
                    <Button loading={saveSettings.isPending} disabled={!model.trim()} onClick={handleSave}>
                        {saved ? <><CheckCircle2 size={14}/> Saved</> : "Save"}
                    </Button>
                </div>
            </div>

            {saveError && <p role="alert" className="text-sm text-red-600">{saveError}</p>}
            <SettingsSection
                title="OpenRouter"
                description="Powers recipes, meal ideas, shopping lists, and prep."
            >
                <div>
                    <label htmlFor="openrouter-key" className="block text-sm font-semibold text-gray-800 mb-2">API key</label>
                    <input id="openrouter-key" type="password" autoComplete="off" spellCheck={false}
                        value={apiKey} onChange={(e) => {setApiKey(e.target.value); setSaved(false);}}
                        placeholder={settings.hasOpenRouterKey ? "Key configured — enter a replacement" : "Paste your OpenRouter API key"}
                        className="field"/>
                    <p className="text-xs text-gray-500 mt-2">
                        {settings.hasOpenRouterKey
                            ? settings.openRouterKeySource === "environment" ? "Using a key from the server environment." : "A key is saved on the server."
                            : "No key configured."} Leave blank to keep the current key.
                        {" "}Keys entered here are stored in MealCraft’s server database.
                    </p>
                    <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer"
                        className="text-sm font-semibold text-primary-700 hover:underline">Get an OpenRouter key</a>
                </div>
                <div>
                    <label htmlFor="openrouter-model" className="block text-sm font-semibold text-gray-800 mb-2">Model</label>
                    <input id="openrouter-model" value={model}
                        onChange={(e) => {setModel(e.target.value); setSaved(false);}}
                        placeholder="anthropic/claude-sonnet-4"
                        className="field"/>
                    <p className="text-xs text-gray-500 mt-2">Use an OpenRouter model ID that supports tool calling. Click Save to apply the model and key.</p>
                </div>
                <div className="pt-2 border-t border-cream-300 space-y-3">
                    <div>
                        <label htmlFor="openrouter-image-model" className="block text-sm font-semibold text-gray-800 mb-2">
                            Recipe Art Model
                        </label>
                        <input
                            id="openrouter-image-model"
                            value={imageModel}
                            onChange={(e) => {setImageModel(e.target.value); setSaved(false);}}
                            placeholder="google/gemini-2.5-flash-image"
                            className="field"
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
                            className="h-4 w-4 rounded accent-primary-500"
                        />
                        <span>Automatically paint custom art when new recipes are generated</span>
                    </label>
                </div>
                {settings.openRouterKeySource === "settings" && (
                    <Button variant="ghost" size="sm" disabled={saveSettings.isPending} onClick={handleRemoveKey}>Remove saved key</Button>
                )}
            </SettingsSection>

            {/* Recipe Complexity */}
            <SettingsSection
                title="Recipe Complexity"
                description="Sets the difficulty ceiling for generated recipes."
            >
                <RadioCards
                    name="difficulty"
                    value={settings.maxDifficulty}
                    options={DIFFICULTY_OPTIONS}
                    onChange={(v) => update("maxDifficulty", v)}
                />
            </SettingsSection>

            {/* Shopping List Scope */}
            <SettingsSection
                title="Ingredient Variety"
                description="Controls how many different batch components are planned across the week. All meals still assemble from pre-cooked components."
            >
                <RadioCards
                    name="overlap"
                    value={settings.ingredientOverlap}
                    options={OVERLAP_OPTIONS}
                    onChange={(v) => update("ingredientOverlap", v)}
                />
            </SettingsSection>

            {/* Portions & Nutrition */}
            <SettingsSection
                title="Portions & Nutrition"
            >
                <div>
                    <label className="block text-sm font-semibold text-gray-800 mb-1">
                        Default servings per meal
                    </label>
                    <div className="flex items-center gap-3">
                        <input
                            type="range"
                            min={1}
                            max={6}
                            value={settings.defaultServings}
                            onChange={(e) => update("defaultServings", Number(e.target.value))}
                            className="w-full max-w-xs accent-primary-500"
                        />
                        <span className="text-sm font-semibold text-gray-800 w-20 shrink-0">
                            {settings.defaultServings} {settings.defaultServings === 1 ? "person" : "people"}
                        </span>
                    </div>
                </div>
                <div>
                    <label className="block text-sm font-semibold text-gray-800 mb-1">
                        Daily calorie target <span className="text-gray-500">(soft guide)</span>
                    </label>
                    <div className="flex items-center gap-3">
                        <input
                            type="range"
                            min={1500}
                            max={4000}
                            step={100}
                            value={settings.calorieTarget}
                            onChange={(e) => update("calorieTarget", Number(e.target.value))}
                            className="w-full max-w-xs accent-primary-500"
                        />
                        <span className="text-sm font-semibold text-gray-800 w-20 shrink-0">
                            {settings.calorieTarget.toLocaleString()} kcal
                        </span>
                    </div>
                </div>
            </SettingsSection>

            {/* Pantry Staples */}
            <SettingsSection
                title="Pantry Staples"
                description="Items always on hand — excluded from the grocery list."
            >
                <TagInput
                    values={settings.pantryStaples}
                    onChange={(v) => update("pantryStaples", v)}
                    placeholder="e.g. garlic, butter, soy sauce…"
                />
            </SettingsSection>

            {/* Store-bought preference */}
            <SettingsSection
                title="Condiments & Sauces"
                description="When enabled, recipes use store-bought condiments (tzatziki, hummus, pesto, harissa, etc.) rather than making them from scratch."
            >
                <label className="flex items-center gap-3 cursor-pointer">
                    <div className="relative">
                        <input
                            type="checkbox"
                            className="peer sr-only"
                            checked={settings.preferStoreBought}
                            onChange={(e) => update("preferStoreBought", e.target.checked)}
                        />
                        <div className={[
                            "w-10 h-6 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary-500 peer-focus-visible:ring-offset-2",
                            settings.preferStoreBought ? "bg-primary-500" : "bg-cream-500",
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
            </SettingsSection>

            {/* Cuisine & Dietary */}
            <SettingsSection
                title="Cuisine & Dietary"
                description="Applied as soft preferences in the planning prompt."
            >
                <div>
                    <label className="block text-sm font-semibold text-gray-800 mb-2">
                        Cuisine preferences
                    </label>
                    <TagInput
                        values={settings.cuisinePreferences}
                        onChange={(v) => update("cuisinePreferences", v)}
                        placeholder="e.g. Mediterranean, Japanese, Mexican…"
                    />
                </div>
                <div>
                    <label className="block text-sm font-semibold text-gray-800 mb-2">
                        Dietary restrictions
                    </label>
                    <TagInput
                        values={settings.dietaryRestrictions}
                        onChange={(v) => update("dietaryRestrictions", v)}
                        placeholder="e.g. gluten-free, no pork, dairy-free…"
                    />
                </div>
            </SettingsSection>
        </div>
    );
}
