import type {BatchShoppingItem} from "@/types";

const IRREGULAR_PLURALS: Record<string, string> = {
    loaf: "loaves",
    leaf: "leaves",
    box: "boxes",
    bunch: "bunches",
    pinch: "pinches",
    pouch: "pouches",
    inch: "inches",
};

const COUNTABLE_UNITS = new Set([
    ...Object.keys(IRREGULAR_PLURALS),
    "bag", "block", "bottle", "bulb", "can", "carton", "clove", "container", "cup", "ear", "fillet",
    "gallon", "head", "jar", "pack", "package", "packet", "piece", "pint", "quart", "slice", "sprig",
    "stalk", "stick", "tub",
]);

export function formatQty(qty: number): string {
    return qty % 1 === 0 ? String(qty) : qty.toFixed(2).replace(/\.?0+$/, "");
}

/** "6 clove" -> "6 cloves", "2 each" -> "2". Units like lb, tbsp, or large stay as they are. */
export function formatAmount(quantity: number, unit?: string | null): string {
    const qty = formatQty(quantity);
    const u = (unit ?? "").trim();
    if (!u || u.toLowerCase() === "each") return qty;
    const key = u.toLowerCase();
    if (quantity > 1 && COUNTABLE_UNITS.has(key)) {
        return `${qty} ${IRREGULAR_PLURALS[key] ?? `${key}s`}`;
    }
    return `${qty} ${u}`;
}

const PREP_STEP =
    /\b(beaten|chopped|crumbled|cubed|cut|diced|divided|grated|halved|juiced|minced|packed|patted|peeled|pitted|pounded|quartered|removed|rinsed|scrubbed|seeded|sliced|stripped|thaw|thinned|toasted|tossed|trimmed|zested)\b/i;
const RECIPE_SPLIT = /^\d.*\bfor\b/i;
const PRE_PACKAGED = /\b(canned|jarred|frozen|pre-?\w+)\b/i;

/**
 * Keep only the part of a recipe note that helps you pick the item off a shelf:
 * "boneless, skinless, cut into 1-inch pieces" -> "boneless, skinless".
 */
export function shelfNote(
    item: Pick<BatchShoppingItem, "ingredient_name" | "unit" | "notes" | "is_custom">
): string {
    const notes = item.notes?.trim();
    if (!notes) return "";
    if (item.is_custom) return notes;

    const packaged = PRE_PACKAGED.test(`${item.ingredient_name} ${notes}`);
    const inCan = /^cans?$/i.test(item.unit ?? "");
    const kept = notes
        .split(/[;,]/)
        .map((part) => part.trim())
        .filter((part) => {
            if (!part || RECIPE_SPLIT.test(part)) return false;
            // "Drained" is the only hint that a cup of beans means canned ones.
            if (/\bdrained\b/i.test(part)) return !inCan && !packaged;
            // Canned or frozen food is sold diced, sliced, and so on.
            return packaged || / or /i.test(part) || !PREP_STEP.test(part);
        });
    return [...new Set(kept)].join(", ");
}

/** "Sesame Beef Bowls (Batch Prep) (4)" -> "Sesame Beef Bowls" */
function dishName(source: string): string {
    return source.replace(/(\s*\([^()]*\))+$/, "");
}

export function dishSummary(sources: string[]): string {
    if (sources.length === 0) return "";
    return sources.length === 1 ? dishName(sources[0]) : `${sources.length} dishes`;
}
