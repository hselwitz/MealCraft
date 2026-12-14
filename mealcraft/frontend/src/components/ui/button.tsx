import React from "react";

type Variant = "primary" | "flame" | "secondary" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: Variant;
    size?: Size;
    loading?: boolean;
    children: React.ReactNode;
}

const variantClasses: Record<Variant, string> = {
    primary:
        "bg-primary-500 text-white border-2 border-primary-600 shadow-[0_3px_0_#137b3b] hover:bg-primary-600 active:translate-y-[2px] active:shadow-none disabled:bg-primary-200 disabled:border-primary-300 disabled:shadow-none",
    flame:
        "bg-flame-500 text-white border-2 border-flame-600 shadow-[0_3px_0_#ba290c] hover:bg-flame-600 active:translate-y-[2px] active:shadow-none disabled:bg-flame-200 disabled:border-flame-300 disabled:shadow-none",
    secondary:
        "bg-butter-100 text-amber-950 border-2 border-butter-300 shadow-[0_2px_0_#fcdb64] hover:bg-butter-200 active:translate-y-[1px] active:shadow-none disabled:opacity-50 disabled:shadow-none",
    ghost:
        "bg-transparent text-gray-600 border-2 border-transparent hover:bg-gray-100/80 hover:text-gray-900 disabled:text-gray-300",
    danger:
        "bg-red-500 text-white border-2 border-red-600 shadow-[0_3px_0_#b91c1c] hover:bg-red-600 active:translate-y-[2px] active:shadow-none disabled:bg-red-200 disabled:shadow-none",
    outline:
        "border-2 border-[#e5dfd0] bg-white text-gray-800 shadow-[0_2px_0_#e5dfd0] hover:border-primary-300 hover:bg-primary-50/40 active:translate-y-[1px] active:shadow-none disabled:bg-gray-50 disabled:shadow-none",
};

const sizeClasses: Record<Size, string> = {
    sm: "px-3 py-1.5 text-xs rounded-xl",
    md: "px-4 py-2 text-sm rounded-xl",
    lg: "px-6 py-3 text-base rounded-2xl",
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
                "inline-flex items-center justify-center gap-2 font-bold transition-all select-none",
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
