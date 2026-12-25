import React from "react";

type Variant = "primary" | "flame" | "secondary" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: Variant;
    size?: Size;
    loading?: boolean;
    children: React.ReactNode;
}

const disabledFill = "disabled:bg-cream-200 disabled:border-cream-300 disabled:text-gray-500 disabled:shadow-none";

// Only primary and flame are raised, so each screen has one obvious action.
const variantClasses: Record<Variant, string> = {
    primary:
        `bg-primary-500 text-white border-primary-600 shadow-btn-primary hover:bg-primary-600 active:translate-y-[2px] active:shadow-none ${disabledFill}`,
    flame:
        `bg-flame-500 text-white border-flame-600 shadow-btn-flame hover:bg-flame-600 active:translate-y-[2px] active:shadow-none ${disabledFill}`,
    secondary:
        `bg-butter-100 text-amber-950 border-butter-300 hover:bg-butter-200 ${disabledFill}`,
    ghost:
        "bg-transparent text-gray-600 border-transparent hover:bg-cream-200 hover:text-gray-900 disabled:text-gray-400",
    danger:
        `bg-red-600 text-white border-red-700 hover:bg-red-700 ${disabledFill}`,
    outline:
        `border-cream-400 bg-white text-gray-800 hover:border-primary-400 hover:bg-primary-50 ${disabledFill}`,
};

const sizeClasses: Record<Size, string> = {
    sm: "min-h-9 px-3 py-1.5 text-xs rounded-xl",
    md: "min-h-11 px-4 py-2 text-sm rounded-xl",
    lg: "min-h-12 px-6 py-3 text-base rounded-2xl",
};

export function Button({
    variant = "primary",
    size = "md",
    loading = false,
    disabled,
    children,
    className = "",
    ...props
}: ButtonProps) {
    return (
        <button
            {...props}
            disabled={disabled || loading}
            className={[
                "inline-flex items-center justify-center gap-2 border font-bold transition-all select-none",
                "focus:outline-none focus:ring-2 focus:ring-primary-400 focus:ring-offset-1",
                "disabled:cursor-not-allowed",
                variantClasses[variant],
                sizeClasses[size],
                className,
            ].join(" ")}
        >
            {loading && (
                <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                    />
                </svg>
            )}
            {children}
        </button>
    );
}
