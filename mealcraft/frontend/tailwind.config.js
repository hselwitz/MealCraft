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
                    200: "#b7f5cc",
                    300: "#7eeba5",
                    400: "#3ed976",
                    500: "#1ebf5a",
                    600: "#149c47",
                    700: "#137b3b",
                    800: "#156132",
                    900: "#13502b",
                },
                flame: {
                    50: "#fff4ed",
                    100: "#ffe6d5",
                    200: "#fec9aa",
                    300: "#fda474",
                    400: "#fb733c",
                    500: "#f95316",
                    600: "#e03a0c",
                    700: "#ba290c",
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
        },
    },
    plugins: [],
};
