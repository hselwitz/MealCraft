import {useEffect} from "react";
import {AnimatePresence, motion} from "framer-motion";
import {X} from "lucide-react";

interface SlideDrawerProps {
    open: boolean;
    onClose: () => void;
    title: string;
    subtitle?: string;
    wide?: boolean;
    children: React.ReactNode;
}

export function SlideDrawer({open, onClose, title, subtitle, wide, children}: SlideDrawerProps) {
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);

    return (
        <AnimatePresence>
            {open && (
                <div className="fixed inset-0 !mt-0 z-[80] flex justify-end">
                    <motion.div
                        initial={{opacity: 0}}
                        animate={{opacity: 1}}
                        exit={{opacity: 0}}
                        transition={{duration: 0.18}}
                        onClick={onClose}
                        className="absolute inset-0 bg-black/35 backdrop-blur-[2px]"
                    />
                    <motion.div
                        role="dialog"
                        aria-modal="true"
                        aria-label={title}
                        initial={{x: "100%"}}
                        animate={{x: 0}}
                        exit={{x: "100%"}}
                        transition={{type: "spring", stiffness: 360, damping: 34}}
                        className={`relative w-full ${wide ? "max-w-2xl" : "max-w-md"} bg-[#fffdf7] h-full shadow-2xl border-l-2 border-[#ebe6d8] flex flex-col`}
                    >
                        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b-2 border-[#ebe6d8] bg-white">
                            <div>
                                <h2 className="font-display text-xl font-bold text-gray-900">{title}</h2>
                                {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
                            </div>
                            <button
                                type="button"
                                onClick={onClose}
                                className="p-2 rounded-xl text-gray-400 hover:bg-[#f4f1e8] hover:text-gray-800 transition-colors"
                            >
                                <X size={18}/>
                            </button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-5">{children}</div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );
}
