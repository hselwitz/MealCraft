import {useEffect, useMemo, useRef, useState} from "react";
import {Link} from "react-router-dom";
import {AnimatePresence, motion} from "framer-motion";
import {
    Check,
    Copy,
    Eye,
    EyeOff,
    PartyPopper,
    Plus,
    RotateCcw,
    ShoppingCart,
    Sparkles,
    Trash2,
} from "lucide-react";
import {AmazonFreshModal} from "@/components/AmazonFreshModal";
import {ConfettiBurst} from "@/components/ConfettiBurst";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {SlideDrawer} from "@/components/ui/SlideDrawer";
import {SpringCheck} from "@/components/ui/SpringCheck";
import {GroceryListSkeleton} from "@/components/ui/skeleton";
import {
    useActiveBatch,
    useAddCustomShopItem,
    useBatchShop,
    useClearConsolidatedShop,
    useConsolidateShop,
    useDeleteCustomShopItem,
    usePatchShopItem,
} from "@/hooks/useBatch";
import {useSettings} from "@/hooks/useSettings";
import type {BatchShoppingItem, StoreSection} from "@/types";

const SECTION_META: Record<StoreSection, { emoji: string; short: string; label: string; badge: string }> = {
    produce: {emoji: "🥦", short: "Produce", label: "Produce", badge: "bg-primary-100 text-primary-800"},
    meat: {emoji: "🥩", short: "Meat", label: "Meat & Seafood", badge: "bg-flame-100 text-flame-700"},
    dairy: {emoji: "🥛", short: "Dairy", label: "Dairy & Eggs", badge: "bg-sky-100 text-sky-800"},
    bakery: {emoji: "🍞", short: "Bakery", label: "Bakery", badge: "bg-butter-100 text-amber-900"},
    pantry: {emoji: "🥫", short: "Pantry", label: "Pantry & Dry Goods", badge: "bg-amber-100 text-amber-900"},
    frozen: {emoji: "🧊", short: "Frozen", label: "Frozen", badge: "bg-cyan-100 text-cyan-800"},
    other: {emoji: "📦", short: "Other", label: "Other", badge: "bg-gray-100 text-gray-700"},
};

const SECTION_ORDER: StoreSection[] = [
    "produce",
    "meat",
    "dairy",
    "bakery",
    "pantry",
    "frozen",
    "other",
];

const QUICK_EXTRAS: Array<{ name: string; qty: number; unit: string; section: StoreSection; emoji: string }> = [
    {name: "Eggs", qty: 1, unit: "dozen", section: "dairy", emoji: "🥚"},
    {name: "Milk", qty: 1, unit: "carton", section: "dairy", emoji: "🥛"},
    {name: "Greek yogurt", qty: 1, unit: "tub", section: "dairy", emoji: "🥣"},
    {name: "Bananas", qty: 1, unit: "bunch", section: "produce", emoji: "🍌"},
    {name: "Avocados", qty: 2, unit: "", section: "produce", emoji: "🥑"},
    {name: "Sourdough bread", qty: 1, unit: "loaf", section: "bakery", emoji: "🍞"},
    {name: "Olive oil", qty: 1, unit: "bottle", section: "pantry", emoji: "🫒"},
    {name: "Paper towels", qty: 1, unit: "pack", section: "other", emoji: "🧻"},
];

function formatQty(qty: number): string {
    return qty % 1 === 0 ? String(qty) : qty.toFixed(2).replace(/\.?0+$/, "");
}

export function ShopView() {
    const {data: batch} = useActiveBatch();
    const {data: shop, isLoading} = useBatchShop(batch?.id);
    const [settings] = useSettings();

    const consolidate = useConsolidateShop();
    const clearConsolidated = useClearConsolidatedShop();
    const patchItem = usePatchShopItem();
    const addCustom = useAddCustomShopItem();
    const deleteCustom = useDeleteCustomShopItem();

    const [showAmazon, setShowAmazon] = useState(false);
    const [showAddDrawer, setShowAddDrawer] = useState(false);
    const [copied, setCopied] = useState(false);
    const [dismissMenuKey, setDismissMenuKey] = useState<string | null>(null);
    const [selectedSection, setSelectedSection] = useState<StoreSection | "all">("all");
    const [hideChecked, setHideChecked] = useState(false);
    const [confettiTick, setConfettiTick] = useState(0);
    const prevAllCheckedRef = useRef(false);

    // Custom ad-hoc item state
    const [customName, setCustomName] = useState("");
    const [customQty, setCustomQty] = useState("1");
    const [customUnit, setCustomUnit] = useState("");
    const [customSection, setCustomSection] = useState<StoreSection>("produce");

    const itemsBySection = useMemo(() => {
        return (shop?.items ?? []).reduce<Record<string, BatchShoppingItem[]>>((acc, item) => {
            const s = item.store_section;
            if (!acc[s]) acc[s] = [];
            acc[s].push(item);
            return acc;
        }, {});
    }, [shop?.items]);

    const activeSections = SECTION_ORDER.filter((s) => (itemsBySection[s]?.length ?? 0) > 0);
    const visibleSections =
        selectedSection === "all"
            ? activeSections
            : activeSections.filter((s) => s === selectedSection);

    const checkedCount = shop?.checked_count ?? 0;
    const totalCount = shop?.total_count ?? 0;
    const uncheckedCount = totalCount - checkedCount;
    const progressPct = totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;
    const allChecked = totalCount > 0 && checkedCount === totalCount;

    useEffect(() => {
        if (allChecked && !prevAllCheckedRef.current) {
            setConfettiTick((t) => t + 1);
        }
        prevAllCheckedRef.current = allChecked;
    }, [allChecked]);

    // Reset section filter if that aisle empties out
    useEffect(() => {
        if (selectedSection !== "all" && !activeSections.includes(selectedSection)) {
            setSelectedSection("all");
        }
    }, [activeSections, selectedSection]);

    const handleToggle = (item: BatchShoppingItem) => {
        if (!batch) return;
        patchItem.mutate({
            batchId: batch.id,
            body: {
                item_key: item.item_key,
                ingredient_name: item.ingredient_name,
                quantity: item.quantity,
                unit: item.unit,
                store_section: item.store_section,
                notes: item.notes,
                checked: !item.checked,
            },
        });
    };

    const handleDismiss = (item: BatchShoppingItem, addToPantry: boolean) => {
        if (!batch) return;
        setDismissMenuKey(null);
        patchItem.mutate({
            batchId: batch.id,
            body: {
                item_key: item.item_key,
                ingredient_name: item.ingredient_name,
                quantity: item.quantity,
                unit: item.unit,
                store_section: item.store_section,
                notes: item.notes,
                dismissed: true,
                add_to_pantry: addToPantry,
            },
        });
    };

    const handleRestore = (item: BatchShoppingItem) => {
        if (!batch) return;
        patchItem.mutate({
            batchId: batch.id,
            body: {
                item_key: item.item_key,
                ingredient_name: item.ingredient_name,
                quantity: item.quantity,
                unit: item.unit,
                store_section: item.store_section,
                notes: item.notes,
                dismissed: false,
            },
        });
    };

    const handleAddCustom = (e: React.FormEvent) => {
        e.preventDefault();
        if (!batch || !customName.trim()) return;
        addCustom.mutate(
            {
                batchId: batch.id,
                body: {
                    ingredient_name: customName.trim(),
                    quantity: Math.max(0.1, Number(customQty) || 1),
                    unit: customUnit.trim(),
                    store_section: customSection,
                },
            },
            {
                onSuccess: () => {
                    setCustomName("");
                    setCustomQty("1");
                    setCustomUnit("");
                    setShowAddDrawer(false);
                },
            }
        );
    };

    const handleQuickExtra = (extra: (typeof QUICK_EXTRAS)[number]) => {
        if (!batch) return;
        addCustom.mutate({
            batchId: batch.id,
            body: {
                ingredient_name: extra.name,
                quantity: extra.qty,
                unit: extra.unit,
                store_section: extra.section,
            },
        });
    };

    const handleCopy = async () => {
        if (!shop) return;
        const lines: string[] = [`${batch?.name ?? "MealCraft"} — Shopping List`, ""];
        for (const section of SECTION_ORDER) {
            const list = itemsBySection[section]?.filter((i) => !i.checked);
            if (!list?.length) continue;
            lines.push(`${SECTION_META[section].emoji} ${SECTION_META[section].label}`);
            for (const item of list) {
                const qtyPart = `${formatQty(item.quantity)}${item.unit ? ` ${item.unit}` : ""}`;
                const notePart = item.notes ? ` (${item.notes})` : "";
                lines.push(`- [ ] ${item.ingredient_name} — ${qtyPart}${notePart}`);
            }
            lines.push("");
        }
        try {
            await navigator.clipboard.writeText(lines.join("\n").trim());
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // Clipboard permission denied — ignore
        }
    };

    return (
        <div className="max-w-5xl mx-auto space-y-6">
            <ConfettiBurst trigger={confettiTick}/>

            {/* ── ILLUSTRATED MARKET HEADER ── */}
            <section className="rounded-3xl bg-white border-2 border-[#ebe6d8] shadow-[0_5px_0_#ebe6d8] overflow-hidden">
                <div className="grid md:grid-cols-[1fr_230px] items-stretch">
                    <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
                        <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 text-sky-800 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                                    🛒 {batch?.name ?? "Active Batch"}
                                </span>
                                {shop?.consolidated && (
                                    <Badge variant="yellow">✨ Smart Rounded</Badge>
                                )}
                            </div>
                            <h1 className="text-3xl sm:text-4xl kitchen-title text-gray-900">
                                Market Run
                            </h1>
                            <p className="text-sm text-gray-500">
                                {totalCount > 0
                                    ? `${uncheckedCount} left to grab · ${checkedCount} in cart`
                                    : "Your combined ingredients appear here automatically as you add dishes."}
                            </p>
                        </div>

                        {/* Action Bar */}
                        <div className="flex flex-wrap items-center gap-2">
                            {batch && (
                                <Button
                                    size="sm"
                                    variant="primary"
                                    onClick={() => setShowAddDrawer(true)}
                                >
                                    <Plus size={15}/> Add extra item
                                </Button>
                            )}

                            {uncheckedCount > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setShowAmazon(true)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-flame-500 hover:bg-flame-600 text-white text-xs font-bold shadow-[0_3px_0_#ba290c] active:translate-y-[2px] active:shadow-none transition-all"
                                >
                                    <ShoppingCart size={14}/>
                                    Amazon Fresh
                                    <span className="bg-white/25 text-white text-[11px] font-extrabold px-1.5 py-0.5 rounded-full">
                                        {uncheckedCount}
                                    </span>
                                </button>
                            )}

                            {totalCount > 0 && (
                                <Button variant="outline" size="sm" onClick={handleCopy}>
                                    {copied ? <Check size={14}/> : <Copy size={14}/>}
                                    {copied ? "Copied!" : "Copy"}
                                </Button>
                            )}

                            {batch && batch.dish_count > 0 && (
                                shop?.consolidated ? (
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        loading={clearConsolidated.isPending}
                                        onClick={() => clearConsolidated.mutate(batch.id)}
                                    >
                                        <RotateCcw size={14}/> Exact amounts
                                    </Button>
                                ) : (
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        loading={consolidate.isPending}
                                        disabled={!settings.hasOpenRouterKey}
                                        onClick={() => consolidate.mutate(batch.id)}
                                        title="Use AI to round to store package sizes & merge near-duplicates"
                                    >
                                        <Sparkles size={14}/> Smart Round
                                    </Button>
                                )
                            )}
                        </div>
                    </div>

                    <div className="hidden md:block relative bg-[#fbf8f1] border-l-2 border-[#ebe6d8]">
                        <img
                            src="/art/hero-shop.jpg"
                            alt="Fresh market tote filled with herbs, bread, and produce"
                            className="w-full h-full object-cover"
                        />
                    </div>
                </div>

                {/* Progress Strip inside Header */}
                {totalCount > 0 && (
                    <div className="px-5 sm:px-6 py-3 bg-[#fbf8f1] border-t-2 border-[#ebe6d8] flex items-center gap-4">
                        <span className="text-xs font-bold text-gray-600 shrink-0">
                            {allChecked
                                ? "🎉 Cart complete!"
                                : progressPct >= 75
                                    ? "Almost done!"
                                    : progressPct >= 50
                                        ? "Halfway there!"
                                        : "In cart"}
                        </span>
                        <div className="flex-1 h-3 bg-[#e8e2d2] rounded-full overflow-hidden">
                            <motion.div
                                className="h-full bg-gradient-to-r from-sky-400 to-primary-500 rounded-full"
                                initial={false}
                                animate={{width: `${progressPct}%`}}
                                transition={{type: "spring", stiffness: 260, damping: 28}}
                            />
                        </div>
                        <span className="font-display text-sm font-bold text-primary-700 tabular-nums shrink-0">
                            {checkedCount}/{totalCount}
                        </span>
                    </div>
                )}
            </section>

            {consolidate.error && (
                <p role="alert" className="text-sm text-red-700 bg-red-50 border-2 border-red-200 rounded-2xl p-3.5">
                    {consolidate.error.message}
                </p>
            )}

            {shop?.consolidated_stale && (
                <div className="rounded-2xl bg-butter-50 border-2 border-butter-300 px-4 py-3 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2">
                    <span>
                        Your batch changed, so you’re seeing exact recalculated amounts. Tap <strong>Smart Round</strong> to re-optimize for store packages.
                    </span>
                </div>
            )}

            {isLoading && <GroceryListSkeleton/>}

            {!isLoading && totalCount === 0 && (
                <div className="rounded-3xl border-2 border-dashed border-[#ded7c5] bg-white/70 p-10 text-center space-y-3">
                    <img
                        src="/art/hero-shop.jpg"
                        alt="Empty market bag"
                        className="w-36 h-24 object-cover rounded-2xl mx-auto opacity-85 border-2 border-[#ebe6d8]"
                    />
                    <p className="font-display text-xl font-bold text-gray-800">
                        Your market bag is empty
                    </p>
                    <p className="text-sm text-gray-500 max-w-md mx-auto">
                        Add dishes to your{" "}
                        <Link to="/" className="font-bold text-primary-700 hover:underline">
                            Prep Batch
                        </Link>{" "}
                        and every ingredient automatically combines here by store aisle.
                    </p>
                </div>
            )}

            {/* ── AISLE FILTER PILLS + HIDE CHECKED ── */}
            {totalCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => setSelectedSection("all")}
                            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border-2 transition-all ${
                                selectedSection === "all"
                                    ? "bg-gray-900 border-gray-900 text-white shadow-[0_2px_0_#000]"
                                    : "bg-white border-[#ebe6d8] text-gray-600 hover:border-gray-300"
                            }`}
                        >
                            All aisles ({uncheckedCount})
                        </button>
                        {activeSections.map((sec) => {
                            const meta = SECTION_META[sec];
                            const list = itemsBySection[sec] ?? [];
                            const rem = list.filter((i) => !i.checked).length;
                            const active = selectedSection === sec;
                            return (
                                <button
                                    key={sec}
                                    type="button"
                                    onClick={() => setSelectedSection(active ? "all" : sec)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border-2 transition-all ${
                                        active
                                            ? "bg-sky-500 border-sky-600 text-white shadow-[0_2px_0_#0369a1]"
                                            : rem === 0
                                                ? "bg-primary-50/70 border-primary-200 text-primary-700"
                                                : "bg-white border-[#ebe6d8] text-gray-700 hover:border-sky-300"
                                    }`}
                                >
                                    <span>{meta.emoji}</span>
                                    <span>{meta.short}</span>
                                    <span
                                        className={`text-[10px] px-1.5 py-0.5 rounded-full font-extrabold ${
                                            active
                                                ? "bg-white/25 text-white"
                                                : rem === 0
                                                    ? "bg-primary-200/70 text-primary-800"
                                                    : "bg-[#f4f1e8] text-gray-600"
                                        }`}
                                    >
                                        {rem === 0 ? "✓" : rem}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {checkedCount > 0 && (
                        <button
                            type="button"
                            onClick={() => setHideChecked((v) => !v)}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-gray-900 px-2.5 py-1.5 rounded-xl hover:bg-[#f4f1e8] transition-colors"
                        >
                            {hideChecked ? <Eye size={14}/> : <EyeOff size={14}/>}
                            {hideChecked ? `Show ${checkedCount} checked` : "Hide checked"}
                        </button>
                    )}
                </div>
            )}

            {/* ── AISLE CARDS ── */}
            <div className="space-y-4">
                {visibleSections.map((section) => {
                    const allItems = itemsBySection[section] ?? [];
                    const displayedItems = hideChecked
                        ? allItems.filter((i) => !i.checked)
                        : allItems;
                    if (displayedItems.length === 0) return null;

                    const sectionChecked = allItems.filter((i) => i.checked).length;
                    const sectionDone = sectionChecked === allItems.length;
                    const meta = SECTION_META[section];

                    return (
                        <motion.section
                            key={section}
                            layout
                            className="rounded-3xl bg-white border-2 border-[#ebe6d8] shadow-[0_4px_0_#ebe6d8] overflow-hidden"
                        >
                            <div className="px-5 py-3.5 bg-[#fbf8f1] border-b-2 border-[#ebe6d8] flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5">
                                    <span className="text-xl leading-none">{meta.emoji}</span>
                                    <h2 className="font-display text-lg font-bold text-gray-900">
                                        {meta.label}
                                    </h2>
                                </div>
                                <span
                                    className={`text-xs font-extrabold px-2.5 py-1 rounded-full ${
                                        sectionDone
                                            ? "bg-primary-100 text-primary-800"
                                            : "bg-white border border-[#e3dccb] text-gray-600"
                                    }`}
                                >
                                    {sectionDone ? "✓ All grabbed" : `${sectionChecked}/${allItems.length}`}
                                </span>
                            </div>

                            <div className="divide-y divide-[#f2ede0] px-3 sm:px-4 py-1">
                                <AnimatePresence initial={false}>
                                    {displayedItems.map((item) => (
                                        <motion.div
                                            key={item.item_key}
                                            layout
                                            initial={{opacity: 0, y: -4}}
                                            animate={{opacity: 1, y: 0}}
                                            exit={{opacity: 0, height: 0}}
                                            transition={{duration: 0.16}}
                                            className="py-2.5"
                                        >
                                            <div className="flex items-center gap-3 px-1.5 py-1 rounded-2xl hover:bg-[#fbf8f1] transition-colors">
                                                <SpringCheck
                                                    checked={item.checked}
                                                    onChange={() => handleToggle(item)}
                                                    accent="sky"
                                                    size="md"
                                                    label={`Mark ${item.ingredient_name} as ${item.checked ? "unchecked" : "checked"}`}
                                                />

                                                <div
                                                    onClick={() => handleToggle(item)}
                                                    className="flex-1 min-w-0 cursor-pointer"
                                                >
                                                    <div className="flex flex-wrap items-baseline gap-x-2">
                                                        <span
                                                            className={`text-[15px] font-semibold transition-colors ${
                                                                item.checked
                                                                    ? "line-through text-gray-400"
                                                                    : "text-gray-900"
                                                            }`}
                                                        >
                                                            {item.ingredient_name}
                                                        </span>
                                                        {item.notes && (
                                                            <span className="text-xs text-gray-500">
                                                                ({item.notes})
                                                            </span>
                                                        )}
                                                    </div>
                                                    {item.source_recipes.length > 0 && (
                                                        <p className="text-[11px] text-gray-400 mt-0.5 truncate">
                                                            {item.source_recipes.join(" · ")}
                                                        </p>
                                                    )}
                                                </div>

                                                <div className="flex items-center gap-2 shrink-0">
                                                    <span
                                                        className={`text-sm font-bold tabular-nums px-2.5 py-1 rounded-xl ${
                                                            item.checked
                                                                ? "bg-transparent text-gray-300"
                                                                : "bg-[#f4f1e8] text-gray-800"
                                                        }`}
                                                    >
                                                        {formatQty(item.quantity)}
                                                        {item.unit ? ` ${item.unit}` : ""}
                                                    </span>

                                                    {item.is_custom ? (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                batch &&
                                                                deleteCustom.mutate({
                                                                    batchId: batch.id,
                                                                    itemId: item.id,
                                                                })
                                                            }
                                                            className="p-1.5 rounded-xl text-gray-300 hover:text-flame-600 hover:bg-flame-50 transition-colors"
                                                            title="Delete custom item"
                                                        >
                                                            <Trash2 size={14}/>
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setDismissMenuKey(
                                                                    dismissMenuKey === item.item_key
                                                                        ? null
                                                                        : item.item_key
                                                                )
                                                            }
                                                            className={`text-[11px] font-bold px-2.5 py-1 rounded-xl border transition-colors ${
                                                                dismissMenuKey === item.item_key
                                                                    ? "bg-gray-900 border-gray-900 text-white"
                                                                    : "border-[#e5dfd0] text-gray-500 hover:bg-white hover:text-gray-900"
                                                            }`}
                                                            title="Already have this at home?"
                                                        >
                                                            Have it
                                                        </button>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Animated inline "Already have it" drawer */}
                                            <AnimatePresence>
                                                {dismissMenuKey === item.item_key && (
                                                    <motion.div
                                                        initial={{opacity: 0, height: 0}}
                                                        animate={{opacity: 1, height: "auto"}}
                                                        exit={{opacity: 0, height: 0}}
                                                        className="overflow-hidden"
                                                    >
                                                        <div className="mt-2 ml-10 mr-2 flex flex-wrap items-center gap-2 rounded-2xl bg-[#f7f3e8] border-2 border-[#e8e1ce] px-3.5 py-2.5 text-xs">
                                                            <span className="font-semibold text-gray-700">
                                                                Already have {item.ingredient_name}?
                                                            </span>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDismiss(item, false)}
                                                                className="px-3 py-1.5 rounded-xl bg-white border border-[#ded7c5] font-bold text-gray-700 hover:bg-gray-50"
                                                            >
                                                                Skip this trip
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDismiss(item, true)}
                                                                className="px-3 py-1.5 rounded-xl bg-primary-500 text-white font-bold hover:bg-primary-600 shadow-[0_2px_0_#137b3b]"
                                                            >
                                                                Always in my pantry
                                                            </button>
                                                        </div>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </motion.div>
                                    ))}
                                </AnimatePresence>
                            </div>
                        </motion.section>
                    );
                })}
            </div>

            {/* Dismissed / Already Have Tray */}
            {shop && shop.dismissed_items.length > 0 && (
                <details className="rounded-3xl bg-white border-2 border-[#ebe6d8] p-4">
                    <summary className="text-sm font-bold text-gray-600 cursor-pointer inline-flex items-center gap-2">
                        <EyeOff size={15} className="text-gray-400"/>
                        Skipped items you already have ({shop.dismissed_items.length})
                    </summary>
                    <div className="mt-3 flex flex-wrap gap-2">
                        {shop.dismissed_items.map((item) => (
                            <button
                                key={item.item_key}
                                type="button"
                                onClick={() => handleRestore(item)}
                                className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f1e8] hover:bg-primary-50 border border-[#e6dfd0] px-3 py-1 text-xs font-medium text-gray-700 transition-colors"
                                title="Click to add back to shopping list"
                            >
                                <span>{item.ingredient_name}</span>
                                <span className="text-primary-700 font-bold">+ Restore</span>
                            </button>
                        ))}
                    </div>
                </details>
            )}

            {/* Celebration CTA */}
            {allChecked && (
                <motion.div
                    initial={{scale: 0.94, opacity: 0}}
                    animate={{scale: 1, opacity: 1}}
                    className="tactile-panel bg-gradient-to-r from-primary-50 via-white to-butter-50 border-primary-300 p-6 text-center space-y-3"
                >
                    <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-500 text-white shadow-[0_3px_0_#137b3b] mx-auto">
                        <PartyPopper size={28}/>
                    </div>
                    <p className="font-display text-2xl font-bold text-gray-900">
                        Groceries bagged — ready to cook!
                    </p>
                    <p className="text-sm text-gray-600">
                        Head to Kitchen Conductor to run your parallel prep timeline.
                    </p>
                    <Link to="/cook" className="inline-block">
                        <Button variant="flame" size="lg">
                            Open Kitchen Conductor →
                        </Button>
                    </Link>
                </motion.div>
            )}

            {/* ── ADD EXTRA ITEM SLIDE DRAWER ── */}
            <SlideDrawer
                open={showAddDrawer}
                onClose={() => setShowAddDrawer(false)}
                title="Add extra item"
                subtitle="Toss household essentials or snack items onto this market run."
            >
                <div className="space-y-6">
                    {/* 1-tap quick essentials */}
                    <div className="space-y-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-gray-400">
                            Quick 1-tap adds
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {QUICK_EXTRAS.map((extra) => (
                                <motion.button
                                    key={extra.name}
                                    whileTap={{scale: 0.94}}
                                    type="button"
                                    onClick={() => handleQuickExtra(extra)}
                                    className="inline-flex items-center gap-1.5 rounded-full bg-white border-2 border-[#ebe6d8] hover:border-sky-400 hover:bg-sky-50 px-3 py-1.5 text-xs font-bold text-gray-800 shadow-[0_2px_0_#ebe6d8] transition-colors"
                                >
                                    <span>{extra.emoji}</span>
                                    <span>{extra.name}</span>
                                    <Plus size={12} className="text-sky-600"/>
                                </motion.button>
                            ))}
                        </div>
                    </div>

                    <div className="border-t-2 border-[#ebe6d8] pt-5">
                        <form onSubmit={handleAddCustom} className="space-y-4">
                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                    Item name
                                </label>
                                <input
                                    value={customName}
                                    onChange={(e) => setCustomName(e.target.value)}
                                    placeholder="e.g. Sparkling water, cilantro, butter…"
                                    autoFocus
                                    className="w-full rounded-2xl border-2 border-[#e5dfd0] bg-white px-4 py-2.5 text-sm font-medium focus:border-primary-500 focus:outline-none"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                        Quantity
                                    </label>
                                    <input
                                        type="number"
                                        step="any"
                                        min={0.1}
                                        value={customQty}
                                        onChange={(e) => setCustomQty(e.target.value)}
                                        className="w-full rounded-2xl border-2 border-[#e5dfd0] bg-white px-3.5 py-2.5 text-sm font-semibold focus:border-primary-500 focus:outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                        Unit (optional)
                                    </label>
                                    <input
                                        value={customUnit}
                                        onChange={(e) => setCustomUnit(e.target.value)}
                                        placeholder="box, lb, bunch…"
                                        className="w-full rounded-2xl border-2 border-[#e5dfd0] bg-white px-3.5 py-2.5 text-sm font-medium focus:border-primary-500 focus:outline-none"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">
                                    Store aisle
                                </label>
                                <div className="flex flex-wrap gap-2">
                                    {SECTION_ORDER.map((sec) => {
                                        const meta = SECTION_META[sec];
                                        const active = customSection === sec;
                                        return (
                                            <button
                                                key={sec}
                                                type="button"
                                                onClick={() => setCustomSection(sec)}
                                                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold border-2 transition-all ${
                                                    active
                                                        ? "bg-primary-500 border-primary-600 text-white shadow-[0_2px_0_#137b3b]"
                                                        : "bg-white border-[#ebe6d8] text-gray-700 hover:border-primary-300"
                                                }`}
                                            >
                                                <span>{meta.emoji}</span>
                                                <span>{meta.short}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <Button
                                type="submit"
                                variant="primary"
                                size="lg"
                                className="w-full"
                                disabled={!customName.trim()}
                                loading={addCustom.isPending}
                            >
                                <Plus size={16}/> Add to shopping list
                            </Button>
                        </form>
                    </div>
                </div>
            </SlideDrawer>

            {showAmazon && shop && (
                <AmazonFreshModal
                    items={shop.items}
                    onClose={() => setShowAmazon(false)}
                    onCheck={(item) => handleToggle(item)}
                />
            )}
        </div>
    );
}
