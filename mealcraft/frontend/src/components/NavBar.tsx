import {Link, NavLink} from "react-router-dom";
import {
    BookOpen,
    ChefHat,
    Flame,
    Layers,
    Settings2,
    ShoppingCart,
    Sparkles,
} from "lucide-react";
import {useActiveBatch} from "@/hooks/useBatch";

const navItems = [
    {to: "/", label: "Batch", icon: Layers},
    {to: "/discover", label: "Discover", icon: Sparkles},
    {to: "/shop", label: "Shop", icon: ShoppingCart},
    {to: "/cook", label: "Cook", icon: Flame},
    {to: "/library", label: "Library", icon: BookOpen},
];

export function NavBar() {
    const {data: batch} = useActiveBatch();
    const uncheckedShop = batch
        ? Math.max(0, batch.shop_summary.total_count - batch.shop_summary.checked_count)
        : 0;

    return (
        <>
            <nav
                aria-label="Main navigation"
                className="hidden lg:block fixed top-0 left-0 right-0 z-50 bg-cream-50/95 backdrop-blur border-b border-cream-300"
            >
                <div className="max-w-6xl mx-auto px-4 flex items-center justify-between h-16">
                    <Link to="/" className="flex items-center gap-2.5 group">
                        <span className="brand-mark group-hover:-rotate-6">
                            <ChefHat size={20}/>
                        </span>
                        <span className="font-display font-bold text-xl text-gray-900 tracking-tight">
                            Meal<span className="text-primary-600">Craft</span>
                        </span>
                    </Link>

                    <div className="flex items-center gap-1.5">
                        {navItems.map(({to, label, icon: Icon}) => (
                            <NavLink
                                key={to}
                                to={to}
                                end={to === "/"}
                                className={({isActive}) =>
                                    `relative flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold transition-all ${
                                        isActive
                                            ? "bg-primary-100 text-primary-800 border border-primary-300"
                                            : "text-gray-600 border border-transparent hover:bg-white hover:border-cream-300 hover:text-gray-900"
                                    }`
                                }
                            >
                                <Icon size={16}/>
                                {label}
                                {to === "/shop" && uncheckedShop > 0 && (
                                    <span className="ml-0.5 rounded-full bg-flame-500 text-white text-[11px] font-bold px-1.5 py-0.2 leading-4">
                                        {uncheckedShop}
                                    </span>
                                )}
                            </NavLink>
                        ))}
                        <NavLink
                            to="/settings"
                            aria-label="Settings"
                            title="Settings"
                            className={({isActive}) =>
                                `ml-2 p-2.5 rounded-xl border transition-all ${
                                    isActive
                                        ? "bg-primary-100 border-primary-300 text-primary-800"
                                        : "border-transparent text-gray-500 hover:bg-white hover:border-cream-300 hover:text-gray-800"
                                }`
                            }
                        >
                            <Settings2 size={18}/>
                        </NavLink>
                    </div>
                </div>
            </nav>

            <div className="lg:hidden fixed top-0 left-0 right-0 z-50 bg-cream-50/95 backdrop-blur border-b border-cream-300 h-14 flex items-center justify-between px-4">
                <Link to="/" className="flex items-center gap-2 font-display font-bold text-lg text-gray-900">
                    <span className="brand-mark">
                        <ChefHat size={18}/>
                    </span>
                    <span>
                        Meal<span className="text-primary-600">Craft</span>
                    </span>
                </Link>
                <NavLink
                    to="/settings"
                    aria-label="Settings"
                    className={({isActive}) =>
                        `p-2 rounded-xl ${isActive ? "bg-primary-100 text-primary-800" : "text-gray-500"}`
                    }
                >
                    <Settings2 size={18}/>
                </NavLink>
            </div>

            <nav
                aria-label="Mobile navigation"
                className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/95 backdrop-blur border-t border-cream-300 safe-area-bottom"
            >
                <div className="grid grid-cols-5 h-16">
                    {navItems.map(({to, label, icon: Icon}) => (
                        <NavLink
                            key={to}
                            to={to}
                            end={to === "/"}
                            className={({isActive}) =>
                                `relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                                    isActive ? "text-primary-600" : "text-gray-500"
                                }`
                            }
                        >
                            <Icon size={20}/>
                            {label}
                            {to === "/shop" && uncheckedShop > 0 && (
                                <span className="absolute top-1.5 right-3 rounded-full bg-flame-500 text-white text-[11px] font-bold px-1.5 leading-4">
                                    {uncheckedShop}
                                </span>
                            )}
                        </NavLink>
                    ))}
                </div>
            </nav>
        </>
    );
}
