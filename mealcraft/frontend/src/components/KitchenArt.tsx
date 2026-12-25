/** Bespoke gouache culinary scene artwork. */
export function KitchenArt({
    variant = "prep",
    className = "",
}: {
    variant?: "prep" | "shop" | "discover";
    className?: string;
}) {
    const src =
        variant === "shop"
            ? "/art/hero-shop.jpg"
            : variant === "discover"
                ? "/art/hero-kitchen.jpg"
                : "/art/hero-cook.jpg";

    return (
        <div
            className={`overflow-hidden rounded-2xl border border-cream-300 bg-cream-50 shadow-card ${className}`}
        >
            <img
                src={src}
                alt=""
                aria-hidden="true"
                className="h-full w-full object-cover"
            />
        </div>
    );
}
