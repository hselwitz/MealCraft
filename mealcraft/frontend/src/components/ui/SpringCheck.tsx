import {motion} from "framer-motion";

type CheckSize = "sm" | "md" | "lg";
type CheckAccent = "primary" | "sky" | "flame";

interface CheckMarkProps {
    checked: boolean;
    size?: CheckSize;
    accent?: CheckAccent;
}

const SIZE_CLS: Record<CheckSize, string> = {
    sm: "h-5 w-5",
    md: "h-6 w-6",
    lg: "h-7 w-7",
};

// Invisible padding that brings every size up to a 44px tap target.
const HIT_AREA_CLS: Record<CheckSize, string> = {
    sm: "-m-3 p-3",
    md: "-m-2.5 p-2.5",
    lg: "-m-2 p-2",
};

const ACCENT_CLS: Record<CheckAccent, string> = {
    primary: "bg-primary-500 border-primary-600",
    sky: "bg-sky-700 border-sky-800",
    flame: "bg-flame-500 border-flame-600",
};

/** The circle on its own, for rows that are already a checkbox. */
export function CheckMark({checked, size = "md", accent = "primary"}: CheckMarkProps) {
    return (
        <motion.span
            aria-hidden="true"
            initial={false}
            animate={{scale: checked ? [1, 1.18, 1] : 1}}
            transition={{duration: 0.22}}
            className={[
                "shrink-0 rounded-full border-2 flex items-center justify-center transition-colors",
                SIZE_CLS[size],
                checked
                    ? `${ACCENT_CLS[accent]} text-white`
                    : "bg-white border-cream-500 text-transparent",
            ].join(" ")}
        >
            <motion.svg
                viewBox="0 0 16 16"
                fill="none"
                className="w-3.5 h-3.5"
                initial={false}
                animate={checked ? {opacity: 1, scale: 1} : {opacity: 0, scale: 0.4}}
                transition={{type: "spring", stiffness: 500, damping: 25}}
            >
                <path
                    d="M3.5 8.5L6.5 11.5L12.5 4.5"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </motion.svg>
        </motion.span>
    );
}

interface SpringCheckProps extends CheckMarkProps {
    onChange: () => void;
    label?: string;
}

export function SpringCheck({checked, onChange, size = "md", accent = "primary", label}: SpringCheckProps) {
    return (
        <button
            type="button"
            role="checkbox"
            aria-checked={checked}
            aria-label={label}
            onClick={(e) => {
                e.stopPropagation();
                onChange();
            }}
            className={`shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${HIT_AREA_CLS[size]}`}
        >
            <CheckMark checked={checked} size={size} accent={accent}/>
        </button>
    );
}
