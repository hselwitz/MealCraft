import {motion} from "framer-motion";

interface SpringCheckProps {
    checked: boolean;
    onChange: () => void;
    size?: "sm" | "md" | "lg";
    accent?: "primary" | "sky" | "flame";
    label?: string;
}

const SIZE_CLS = {
    sm: "h-5 w-5",
    md: "h-6 w-6",
    lg: "h-7 w-7",
};

const ACCENT_CLS = {
    primary: "bg-primary-500 border-primary-600 shadow-[0_2px_0_#137b3b]",
    sky: "bg-sky-500 border-sky-600 shadow-[0_2px_0_#0369a1]",
    flame: "bg-flame-500 border-flame-600 shadow-[0_2px_0_#ba290c]",
};

export function SpringCheck({
    checked,
    onChange,
    size = "md",
    accent = "primary",
    label,
}: SpringCheckProps) {
    return (
        <motion.button
            type="button"
            role="checkbox"
            aria-checked={checked}
            aria-label={label}
            whileTap={{scale: 0.84}}
            animate={{scale: checked ? [1, 1.18, 1] : 1}}
            transition={{type: "spring", stiffness: 520, damping: 22}}
            onClick={(e) => {
                e.stopPropagation();
                onChange();
            }}
            className={[
                "shrink-0 rounded-full border-2 flex items-center justify-center transition-colors",
                SIZE_CLS[size],
                checked
                    ? `${ACCENT_CLS[accent]} text-white`
                    : "bg-white border-[#d6cfc0] hover:border-primary-400 text-transparent",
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
        </motion.button>
    );
}
