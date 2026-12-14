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
            className={`overflow-hidden rounded-2xl border-2 border-[#ebe6d8] bg-[#fffdf7] shadow-[0_3px_0_#ebe6d8] ${className}`}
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
