import {BrowserRouter, Navigate, Route, Routes} from "react-router-dom";
import {NavBar} from "./components/NavBar";
import {TimerBar} from "./components/TimerBar";
import {ActiveBatchProvider} from "./hooks/useBatch";
import {KitchenTimersProvider} from "./hooks/useTimers";
import {BatchHome} from "./views/BatchHome";
import {CookView} from "./views/CookView";
import {Discover} from "./views/Discover";
import {LibraryView} from "./views/LibraryView";
import {RecipeDetail} from "./views/RecipeDetail";
import {Settings} from "./views/Settings";
import {ShopView} from "./views/ShopView";

export default function App() {
    return (
        <BrowserRouter>
            <ActiveBatchProvider>
                <KitchenTimersProvider>
                    <div className="min-h-screen app-shell">
                        <NavBar/>
                        <TimerBar/>
                        <main className="max-w-6xl mx-auto px-4 pt-20 lg:pt-24 pb-24 lg:pb-12">
                            <Routes>
                                <Route path="/" element={<BatchHome/>}/>
                                <Route path="/discover" element={<Discover/>}/>
                                <Route path="/shop" element={<ShopView/>}/>
                                <Route path="/cook" element={<CookView/>}/>
                                <Route path="/library" element={<LibraryView/>}/>
                                <Route path="/recipes/:id" element={<RecipeDetail/>}/>
                                <Route path="/settings" element={<Settings/>}/>

                                {/* Friendly redirects from previous routes */}
                                <Route path="/grocery" element={<Navigate to="/shop" replace/>}/>
                                <Route path="/prep" element={<Navigate to="/cook" replace/>}/>
                                <Route path="/repertoire" element={<Navigate to="/library" replace/>}/>
                                <Route path="/recipes" element={<Navigate to="/library" replace/>}/>
                                <Route path="/planner" element={<Navigate to="/" replace/>}/>
                                <Route path="/leftovers" element={<Navigate to="/" replace/>}/>
                                <Route path="*" element={<Navigate to="/" replace/>}/>
                            </Routes>
                        </main>
                    </div>
                </KitchenTimersProvider>
            </ActiveBatchProvider>
        </BrowserRouter>
    );
}
