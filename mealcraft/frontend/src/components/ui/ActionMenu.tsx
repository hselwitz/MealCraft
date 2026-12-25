import {useEffect, useId, useRef, useState, type ReactNode} from "react";
import {Ellipsis} from "lucide-react";

export interface MenuAction {
    key: string;
    label: string;
    icon: ReactNode;
    hint?: string;
    disabled?: boolean;
    /** Leave the menu open, for actions that confirm themselves in place. */
    keepOpen?: boolean;
    className?: string;
    onSelect: () => void;
}

/** Overflow button for the occasional actions that shouldn't compete with the main one. */
export function ActionMenu({label, actions}: { label: string; actions: MenuAction[] }) {
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelId = useId();

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: PointerEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            setOpen(false);
            triggerRef.current?.focus();
        };
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    if (actions.length === 0) return null;

    return (
        <div ref={rootRef} className="relative shrink-0">
            <button
                ref={triggerRef}
                type="button"
                aria-label={label}
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                onClick={() => setOpen((v) => !v)}
                className="h-11 w-11 inline-flex items-center justify-center rounded-xl border border-cream-400 bg-white text-gray-700 hover:border-primary-400 hover:bg-primary-50 transition-colors"
            >
                <Ellipsis size={18}/>
            </button>
            {open && (
                <div
                    id={panelId}
                    className="absolute right-0 top-full z-30 mt-1.5 w-64 rounded-2xl border border-cream-300 bg-white p-1.5 shadow-lg animate-pop"
                >
                    {actions.map((action) => (
                        <button
                            key={action.key}
                            type="button"
                            disabled={action.disabled}
                            onClick={() => {
                                action.onSelect();
                                if (!action.keepOpen) setOpen(false);
                            }}
                            className={`w-full min-h-11 flex items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold text-gray-800 hover:bg-cream-200 disabled:text-gray-500 disabled:hover:bg-transparent ${action.className ?? ""}`}
                        >
                            <span className="shrink-0 text-gray-500">{action.icon}</span>
                            <span className="min-w-0">
                                {action.label}
                                {action.hint && (
                                    <span className="block text-xs font-normal text-gray-500">{action.hint}</span>
                                )}
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
