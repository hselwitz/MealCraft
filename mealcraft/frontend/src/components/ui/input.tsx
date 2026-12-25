import React from "react";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
    label?: string;
    error?: string;
    hint?: string;
}

export function Input({label, error, hint, className = "", id, ...props}: InputProps) {
    const inputId = id ?? label?.toLowerCase().replace(/\s+/g, "-");
    return (
        <div className="flex flex-col gap-1">
            {label && (
                <label htmlFor={inputId} className="text-sm font-semibold text-gray-800">
                    {label}
                </label>
            )}
            <input
                id={inputId}
                className={[
                    "field",
                    error ? "!border-red-500 !bg-red-50" : "",
                    className,
                ].join(" ")}
                {...props}
            />
            {error && <p className="text-xs text-red-600">{error}</p>}
            {hint && !error && <p className="text-xs text-gray-500">{hint}</p>}
        </div>
    );
}
