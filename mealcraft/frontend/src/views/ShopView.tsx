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
import {ActionMenu, type MenuAction} from "@/components/ui/ActionMenu";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {SlideDrawer} from "@/components/ui/SlideDrawer";
import {CheckMark} from "@/components/ui/SpringCheck";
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
import {dishSummary, formatAmount, shelfNote} from "@/utils/shopping";

const SECTION_META: Record<StoreSection, { emoji: string; short: string; label: string }> = {
    produce: {emoji: "🥦", short: "Produce", label: "Produce"},
    meat: {emoji: "🥩", short: "Meat", label: "Meat & Seafood"},
    dairy: {emoji: "🥛", short: "Dairy", label: "Dairy & Eggs"},
    bakery: {emoji: "🍞", short: "Bakery", label: "Bakery"},
    pantry: {emoji: "🥫", short: "Pantry", label: "Pantry & Dry Goods"},
    frozen: {emoji: "🧊", short: "Frozen", label: "Frozen"},
    other: {emoji: "📦", short: "Other", label: "Other"},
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

const QUICK_EXTRAS: Array<{ name: string; qty: number; unit: string; section: StoreSection }> = [
    {name: "Eggs", qty: 1, unit: "dozen", section: "dairy"},
    {name: "Milk", qty: 1, unit: "carton", section: "dairy"},
    {name: "Greek yogurt", qty: 1, unit: "tub", section: "dairy"},
    {name: "Bananas", qty: 1, unit: "bunch", section: "produce"},
    {name: "Avocados", qty: 2, unit: "", section: "produce"},
    {name: "Sourdough bread", qty: 1, unit: "loaf", section: "bakery"},
    {name: "Olive oil", qty: 1, unit: "bottle", section: "pantry"},
    {name: "Paper towels", qty: 1, unit: "pack", section: "other"},
];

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
            lines.push(SECTION_META[section].label);
            for (const item of list) {
                const note = shelfNote(item);
                lines.push(
                    `- [ ] ${item.ingredient_name} — ${formatAmount(item.quantity, item.unit)}${note ? ` (${note})` : ""}`
                );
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

    const menuActions: MenuAction[] = [];
    if (uncheckedCount > 0) {
        menuActions.push({
            key: "amazon",
            label: "Shop on Amazon Fresh",
            icon: <ShoppingCart size={16}/>,
            className: "sm:hidden",
            onSelect: () => setShowAmazon(true),
        });
    }
    if (batch && batch.dish_count > 0) {
        menuActions.push(
            shop?.consolidated
                ? {
                    key: "exact",
                    label: "Use exact amounts",
                    icon: <RotateCcw size={16}/>,
                    disabled: clearConsolidated.isPending,
                    onSelect: () => clearConsolidated.mutate(batch.id),
                }
                : {
                    key: "round",
                    label: "Smart Round",
                    icon: <Sparkles size={16}/>,
                    hint: settings.hasOpenRouterKey
                        ? "Match store package sizes"
                        : "Needs an OpenRouter key in Settings",
                    disabled: !settings.hasOpenRouterKey || consolidate.isPending,
                    onSelect: () => consolidate.mutate(batch.id),
                }
        );
    }
    if (uncheckedCount > 0) {
        menuActions.push({
            key: "copy",
            label: copied ? "Copied" : "Copy list",
            icon: copied ? <Check size={16}/> : <Copy size={16}/>,
            keepOpen: true,
            onSelect: handleCopy,
        });
    }
    if (checkedCount > 0) {
        menuActions.push({
            key: "checked",
            label: hideChecked ? "Show checked items" : "Hide checked items",
            icon: hideChecked ? <Eye size={16}/> : <EyeOff size={16}/>,
            onSelect: () => setHideChecked((v) => !v),
        });
    }

    return (
        <div className="max-w-5xl mx-auto space-y-4">
            <ConfettiBurst trigger={confettiTick}/>

            {/* ── HEADER ── */}
            <section className="!mt-0 md:grid md:grid-cols-[1fr_200px] md:rounded-2xl md:border md:border-cream-300 md:bg-white md:shadow-card">
                <div className="space-y-3 md:p-5">
                    <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <h1 className="text-2xl sm:text-3xl kitchen-title text-gray-900">
                                Market Run
                            </h1>
                            <p className="text-sm text-gray-500 truncate">{batch?.name ?? "Active Batch"}</p>
                        </div>
                        {batch && (
                            <div className="flex items-center gap-2 shrink-0">
                                {uncheckedCount > 0 && (
                                    <Button
                                        variant="outline"
                                        className="hidden sm:inline-flex"
                                        onClick={() => setShowAmazon(true)}
                                    >
                                        <ShoppingCart size={15}/> Amazon Fresh
                                    </Button>
                                )}
                                <Button onClick={() => setShowAddDrawer(true)}>
                                    <Plus size={16}/> Add item
                                </Button>
                                <ActionMenu label="More list actions" actions={menuActions}/>
                            </div>
                        )}
                    </div>

                    {totalCount > 0 ? (
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-gray-600">
                                <span>
                                    {allChecked ? "Cart complete" : `${uncheckedCount} left · ${checkedCount} in cart`}
                                </span>
                                {shop?.consolidated && <Badge variant="yellow">Smart Rounded</Badge>}
                            </div>
                            <div className="h-2 bg-cream-300 rounded-full overflow-hidden">
                                <motion.div
                                    className="h-full bg-primary-500 rounded-full"
                                    initial={false}
                                    animate={{width: `${progressPct}%`}}
                                    transition={{type: "spring", stiffness: 260, damping: 28}}
                                />
                            </div>
                        </div>
                    ) : (
                        <p className="text-sm text-gray-500">
                            Your combined ingredients appear here automatically as you add dishes.
                        </p>
                    )}
                </div>

                <div className="hidden md:block relative overflow-hidden rounded-r-2xl border-l border-cream-300">
                    <img
                        src="/art/hero-shop.jpg"
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 w-full h-full object-cover"
                    />
                </div>
            </section>

            {consolidate.isPending && (
                <p role="status" className="text-sm text-amber-950 bg-butter-50 border border-butter-300 rounded-2xl p-3.5">
                    Smart Round is matching your list to store package sizes…
                </p>
            )}

            {consolidate.error && (
                <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-2xl p-3.5">
                    {consolidate.error.message}
                </p>
            )}

            {shop?.consolidated_stale && (
                <div className="rounded-2xl bg-butter-50 border border-butter-300 px-4 py-3 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2">
                    <span>
                        Your batch changed, so you’re seeing exact amounts again.
                    </span>
                    {batch && (
                        <Button
                            size="sm"
                            variant="outline"
                            loading={consolidate.isPending}
                            disabled={!settings.hasOpenRouterKey}
                            onClick={() => consolidate.mutate(batch.id)}
                        >
                            Smart Round again
                        </Button>
                    )}
                </div>
            )}

            {isLoading && <GroceryListSkeleton/>}

            {!isLoading && totalCount === 0 && (
                <div className="rounded-3xl border border-dashed border-cream-400 bg-white/70 p-10 text-center space-y-3">
                    <img
                        src="/art/hero-shop.jpg"
                        alt="Empty market bag"
                        className="w-36 h-24 object-cover rounded-2xl mx-auto opacity-85 border border-cream-300"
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

            {/* ── AISLE FILTERS ── */}
            {activeSections.length > 1 && (
                <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex gap-1.5 overflow-x-auto sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {(["all", ...activeSections] as const).map((sec) => {
                        const active = selectedSection === sec;
                        const remaining =
                            sec === "all"
                                ? uncheckedCount
                                : (itemsBySection[sec] ?? []).filter((i) => !i.checked).length;
                        return (
                            <button
                                key={sec}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setSelectedSection(active ? "all" : sec)}
                                className={`shrink-0 min-h-11 sm:min-h-9 px-3.5 rounded-full text-xs font-semibold border transition-colors ${
                                    active
                                        ? "bg-gray-900 border-gray-900 text-white"
                                        : "bg-white border-cream-400 text-gray-700 hover:border-gray-500"
                                }`}
                            >
                                {sec === "all" ? "All" : SECTION_META[sec].short}{" "}
                                <span className={active ? "text-white/80" : "text-gray-500"}>
                                    {remaining === 0 ? "✓" : remaining}
                                </span>
                            </button>
                        );
                    })}
                </div>
            )}

            {/* ── AISLES ── */}
            <div className="space-y-3">
                {visibleSections.map((section) => {
                    const allItems = itemsBySection[section] ?? [];
                    const displayedItems = hideChecked
                        ? allItems.filter((i) => !i.checked)
                        : allItems;
                    if (displayedItems.length === 0) return null;

                    const sectionChecked = allItems.filter((i) => i.checked).length;
                    const meta = SECTION_META[section];

                    return (
                        <motion.section
                            key={section}
                            layout="position"
                            className="rounded-2xl bg-white border border-cream-300 shadow-card overflow-hidden"
                        >
                            <div className="px-4 py-2.5 bg-cream-100 border-b border-cream-300 flex items-center justify-between gap-2">
                                <h2 className="font-display text-base font-semibold text-gray-900 flex items-center gap-2">
                                    <span aria-hidden="true">{meta.emoji}</span>
                                    {meta.label}
                                </h2>
                                <span className="text-xs font-semibold text-gray-500 tabular-nums">
                                    {sectionChecked === allItems.length
                                        ? "All in cart"
                                        : `${sectionChecked} of ${allItems.length}`}
                                </span>
                            </div>

                            <div className="divide-y divide-cream-200">
                                <AnimatePresence initial={false}>
                                    {displayedItems.map((item) => {
                                        const detail = [shelfNote(item), dishSummary(item.source_recipes)]
                                            .filter(Boolean)
                                            .join(" · ");
                                        const menuOpen = dismissMenuKey === item.item_key;
                                        return (
                                            <motion.div
                                                key={item.item_key}
                                                layout="position"
                                                initial={{opacity: 0, y: -4}}
                                                animate={{opacity: 1, y: 0}}
                                                exit={{opacity: 0, height: 0}}
                                                transition={{duration: 0.16}}
                                            >
                                                <div className="flex items-stretch">
                                                    <button
                                                        type="button"
                                                        role="checkbox"
                                                        aria-checked={item.checked}
                                                        onClick={() => handleToggle(item)}
                                                        className="flex-1 min-w-0 min-h-14 flex items-center gap-3 pl-4 pr-2 py-2 text-left hover:bg-cream-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 transition-colors"
                                                    >
                                                        <CheckMark checked={item.checked}/>
                                                        <span className="flex-1 min-w-0">
                                                            <span
                                                                className={`block text-[15px] leading-snug font-semibold ${
                                                                    item.checked
                                                                        ? "line-through text-gray-500"
                                                                        : "text-gray-900"
                                                                }`}
                                                            >
                                                                {item.ingredient_name}
                                                            </span>
                                                            {detail && !item.checked && (
                                                                <span className="block text-xs text-gray-500 truncate">
                                                                    {detail}
                                                                </span>
                                                            )}
                                                        </span>
                                                        <span
                                                            className={`shrink-0 text-sm font-semibold tabular-nums ${
                                                                item.checked ? "text-gray-500" : "text-gray-900"
                                                            }`}
                                                        >
                                                            {formatAmount(item.quantity, item.unit)}
                                                        </span>
                                                    </button>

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
                                                            className="w-[72px] shrink-0 inline-flex items-center justify-center text-gray-500 hover:text-flame-600 hover:bg-flame-50 transition-colors"
                                                            aria-label={`Delete ${item.ingredient_name}`}
                                                            title="Delete item"
                                                        >
                                                            <Trash2 size={16}/>
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            aria-expanded={menuOpen}
                                                            aria-label={`Already have ${item.ingredient_name}`}
                                                            onClick={() =>
                                                                setDismissMenuKey(menuOpen ? null : item.item_key)
                                                            }
                                                            className={`w-[72px] shrink-0 text-xs font-semibold transition-colors ${
                                                                menuOpen
                                                                    ? "bg-cream-200 text-gray-900"
                                                                    : "text-gray-500 hover:bg-cream-100 hover:text-gray-900"
                                                            }`}
                                                        >
                                                            Have it
                                                        </button>
                                                    )}
                                                </div>

                                                <AnimatePresence>
                                                    {menuOpen && (
                                                        <motion.div
                                                            initial={{opacity: 0, height: 0}}
                                                            animate={{opacity: 1, height: "auto"}}
                                                            exit={{opacity: 0, height: 0}}
                                                            className="overflow-hidden bg-cream-200"
                                                        >
                                                            <div className="px-4 py-3 space-y-2.5">
                                                                {item.source_recipes.length > 0 && (
                                                                    <p className="text-xs text-gray-600">
                                                                        For {item.source_recipes.join(", ")}
                                                                    </p>
                                                                )}
                                                                <div className="flex flex-wrap gap-2">
                                                                    <Button
                                                                        variant="outline"
                                                                        onClick={() => handleDismiss(item, false)}
                                                                    >
                                                                        Skip this trip
                                                                    </Button>
                                                                    <Button
                                                                        variant="outline"
                                                                        onClick={() => handleDismiss(item, true)}
                                                                    >
                                                                        Always in my pantry
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        </motion.div>
                                                    )}
                                                </AnimatePresence>
                                            </motion.div>
                                        );
                                    })}
                                </AnimatePresence>
                            </div>
                        </motion.section>
                    );
                })}
            </div>

            {hideChecked && checkedCount > 0 && (
                <Button variant="ghost" className="w-full" onClick={() => setHideChecked(false)}>
                    <Eye size={15}/> Show {checkedCount} checked
                </Button>
            )}

            {/* Dismissed / Already Have Tray */}
            {shop && shop.dismissed_items.length > 0 && (
                <details className="rounded-3xl bg-white border border-cream-300 p-4">
                    <summary className="text-sm font-bold text-gray-600 cursor-pointer inline-flex items-center gap-2">
                        <EyeOff size={15} className="text-gray-500"/>
                        Skipped items you already have ({shop.dismissed_items.length})
                    </summary>
                    <div className="mt-3 flex flex-wrap gap-2">
                        {shop.dismissed_items.map((item) => (
                            <button
                                key={item.item_key}
                                type="button"
                                onClick={() => handleRestore(item)}
                                className="inline-flex items-center gap-1.5 rounded-full bg-cream-200 hover:bg-primary-50 border border-cream-300 px-3 py-1 text-xs font-medium text-gray-700 transition-colors"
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
                    <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-500 text-white mx-auto">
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
                        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                            Quick 1-tap adds
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {QUICK_EXTRAS.map((extra) => (
                                <motion.button
                                    key={extra.name}
                                    whileTap={{scale: 0.94}}
                                    type="button"
                                    onClick={() => handleQuickExtra(extra)}
                                    className="inline-flex items-center gap-1.5 rounded-full bg-white border border-cream-300 hover:border-primary-400 hover:bg-primary-50 px-3.5 py-2 text-xs font-semibold text-gray-800 shadow-card transition-colors"
                                >
                                    <span>{extra.name}</span>
                                    <Plus size={12} className="text-primary-600"/>
                                </motion.button>
                            ))}
                        </div>
                    </div>

                    <div className="border-t border-cream-300 pt-5">
                        <form onSubmit={handleAddCustom} className="space-y-4">
                            <div>
                                <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">
                                    Item name
                                </label>
                                <input
                                    value={customName}
                                    onChange={(e) => setCustomName(e.target.value)}
                                    placeholder="e.g. Sparkling water, cilantro, butter…"
                                    autoFocus
                                    className="field"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">
                                        Quantity
                                    </label>
                                    <input
                                        type="number"
                                        step="any"
                                        min={0.1}
                                        value={customQty}
                                        onChange={(e) => setCustomQty(e.target.value)}
                                        className="field"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">
                                        Unit (optional)
                                    </label>
                                    <input
                                        value={customUnit}
                                        onChange={(e) => setCustomUnit(e.target.value)}
                                        placeholder="box, lb, bunch…"
                                        className="field"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">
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
                                                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold border transition-all ${
                                                    active
                                                        ? "bg-primary-500 border-primary-600 text-white"
                                                        : "bg-white border-cream-300 text-gray-700 hover:border-primary-300"
                                                }`}
                                            >
                                                {meta.short}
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
