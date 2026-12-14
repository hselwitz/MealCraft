import {useEffect, useState, type ReactNode} from "react";

/** Maps any dish title/tags/description to a matching bespoke gouache illustration. */

export interface DishVisual {
    src: string;
    gradient: string;
    label: string;
}

const VISUALS: { match: RegExp; visual: DishVisual }[] = [
    {
        match: /pasta|noodle|spaghetti|penne|lasagna|marinara|alfredo|ramen|udon|mac\b|orzo/i,
        visual: {
            src: "/art/dish-pasta.jpg",
            gradient: "from-rose-100 to-amber-50",
            label: "Pasta & Noodles",
        },
    },
    {
        match: /salmon|shrimp|fish|cod|tuna|tilapia|seafood|prawn|mahi/i,
        visual: {
            src: "/art/dish-seafood.jpg",
            gradient: "from-orange-100 to-sky-50",
            label: "Seafood",
        },
    },
    {
        match: /taco|burrito|fajita|wrap|quesadilla|enchilada|gyro|pita|shawarma|flatbread/i,
        visual: {
            src: "/art/dish-tacos.jpg",
            gradient: "from-amber-100 to-emerald-50",
            label: "Tacos & Wraps",
        },
    },
    {
        match: /soup|stew|curry|chili\b|chowder|tikka|dal|broth|braise|gumbo|risotto/i,
        visual: {
            src: "/art/dish-soup.jpg",
            gradient: "from-amber-100 to-orange-50",
            label: "Curry & Stew",
        },
    },
    {
        match: /beef|steak|pork|sausage|meatball|patty|patties|lamb|bolognese|bulgogi|teriyaki beef|burger/i,
        visual: {
            src: "/art/dish-beef-skillet.jpg",
            gradient: "from-amber-100 to-rose-50",
            label: "Savory Skillet",
        },
    },
    {
        match: /tofu|tempeh|chickpea|lentil|veggie|vegetarian|vegan|cauliflower|broccoli bowl|sweet potato|quinoa salad|buddha/i,
        visual: {
            src: "/art/dish-veggie.jpg",
            gradient: "from-emerald-100 to-butter-100",
            label: "Fresh & Veggie",
        },
    },
    {
        match: /chicken|turkey|wing|thigh|breast|poultry|gochujang|honey garlic/i,
        visual: {
            src: "/art/dish-chicken-bowl.jpg",
            gradient: "from-orange-100 to-emerald-50",
            label: "Roasted Bowl",
        },
    },
];

const FALLBACKS: DishVisual[] = [
    {src: "/art/dish-chicken-bowl.jpg", gradient: "from-orange-100 to-emerald-50", label: "Prep Dish"},
    {src: "/art/dish-beef-skillet.jpg", gradient: "from-amber-100 to-rose-50", label: "Skillet"},
    {src: "/art/dish-veggie.jpg", gradient: "from-emerald-100 to-butter-100", label: "Grain Bowl"},
    {src: "/art/dish-pasta.jpg", gradient: "from-rose-100 to-amber-50", label: "Comfort"},
];

export function getDishVisual(title: string, tags: string[] = [], description = ""): DishVisual {
    const haystack = `${title} ${tags.join(" ")} ${description}`;
    for (const entry of VISUALS) {
        if (entry.match.test(haystack)) {
            return entry.visual;
        }
    }
    let hash = 0;
    for (let i = 0; i < title.length; i++) {
        hash = (hash * 31 + title.charCodeAt(i)) | 0;
    }
    return FALLBACKS[Math.abs(hash) % FALLBACKS.length];
}

export function DishThumb({
    title,
    tags,
    description,
    imageUrl,
    className = "h-16 w-16 rounded-2xl",
    children,
}: {
    title: string;
    tags?: string[];
    description?: string;
    imageUrl?: string | null;
    className?: string;
    children?: ReactNode;
}) {
    const visual = getDishVisual(title, tags, description);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        setFailed(false);
    }, [imageUrl]);

    const src = imageUrl && !failed ? imageUrl : visual.src;

    return (
        <div
            className={`relative overflow-hidden bg-gradient-to-br ${visual.gradient} shrink-0 ${className}`}
        >
            <img
                src={src}
                alt={title}
                loading="lazy"
                onError={() => {
                    if (imageUrl) setFailed(true);
                }}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
            {children}
        </div>
    );
}
