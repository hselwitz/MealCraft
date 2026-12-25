import React from "react";

type BadgeVariant = "green" | "yellow" | "red" | "blue" | "gray" | "purple";

interface BadgeProps {
    children: React.ReactNode;
    variant?: BadgeVariant;
    className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
    green: "bg-primary-100 text-primary-800 border border-primary-200",
    yellow: "bg-butter-100 text-amber-900 border border-butter-300",
    red: "bg-rose-100 text-rose-800 border border-rose-200",
    blue: "bg-sky-100 text-sky-800 border border-sky-200",
    gray: "bg-cream-200 text-gray-700 border border-cream-300",
    purple: "bg-violet-100 text-violet-800 border border-violet-200",
};

export function Badge({children, variant = "gray", className = ""}: BadgeProps) {
    return (
        <span
            className={[
                "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold",
                variantClasses[variant],
                className,
            ].join(" ")}
        >
            {children}
        </span>
    );
}
