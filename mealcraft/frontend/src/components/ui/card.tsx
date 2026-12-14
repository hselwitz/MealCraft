import React from "react";

interface CardProps {
    children: React.ReactNode;
    className?: string;
    onClick?: () => void;
}

export function Card({children, className = "", onClick}: CardProps) {
    return (
        <div
            onClick={onClick}
            className={[
                "bg-white rounded-2xl border-2 border-[#ebe6d8] shadow-[0_3px_0_#ebe6d8]",
                onClick
                    ? "cursor-pointer hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-[0_5px_0_#b7f5cc] transition-all"
                    : "",
                className,
            ].join(" ")}
        >
            {children}
        </div>
    );
}

export function CardHeader({children, className = ""}: { children: React.ReactNode; className?: string }) {
    return (
        <div className={`px-4 py-3 border-b border-gray-100 ${className}`}>
            {children}
        </div>
    );
}

export function CardBody({children, className = ""}: { children: React.ReactNode; className?: string }) {
    return <div className={`px-4 py-3 ${className}`}>{children}</div>;
}

export function CardFooter({children, className = ""}: { children: React.ReactNode; className?: string }) {
    return (
        <div className={`px-4 py-3 border-t border-gray-100 ${className}`}>
            {children}
        </div>
    );
}
