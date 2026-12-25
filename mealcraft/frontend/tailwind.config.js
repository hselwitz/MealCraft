/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            fontFamily: {
                sans: ['"Plus Jakarta Sans"', "system-ui", "-apple-system", "sans-serif"],
                display: ['"Fredoka"', '"Plus Jakarta Sans"', "system-ui", "sans-serif"],
            },
            colors: {
                primary: {
                    50: "#effdf4",
                    100: "#dafbe5",
                    200: "#b7f0ca",
                    300: "#7fd9a0",
                    400: "#3bb56c",
                    // 500 and darker carry white text at 4.5:1 or better.
                    500: "#158040",
                    600: "#116a35",
                    700: "#0e572c",
                    800: "#0e4726",
                    900: "#0c3a20",
                },
                flame: {
                    50: "#fff4ed",
                    100: "#ffe6d5",
                    200: "#fec9aa",
                    300: "#fda474",
                    400: "#f0703d",
                    500: "#c8430f",
                    600: "#ab360b",
                    700: "#8c2c0a",
                },
                // Warm neutrals: page, panel, fill, border, strong border, control outline.
                cream: {
                    50: "#fffdf7",
                    100: "#fbf8f1",
                    200: "#f4f1e8",
                    300: "#ebe6d8",
                    400: "#d6cfc0",
                    500: "#948c79",
                },
                // Secondary text; stays above 4.5:1 on every cream surface.
                gray: {
                    500: "#5f6672",
                },
                butter: {
                    50: "#fffdf0",
                    100: "#fef7d0",
                    200: "#fdec9f",
                    300: "#fcdb64",
                    400: "#f9c52f",
                    500: "#eaa812",
                },
            },
            boxShadow: {
                card: "0 1px 2px rgba(74, 62, 30, 0.06)",
                // The raised edge is reserved for primary actions.
                "btn-primary": "0 3px 0 #0e572c",
                "btn-flame": "0 3px 0 #8c2c0a",
            },
        },
    },
    plugins: [],
};
