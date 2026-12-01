import type { Config } from "tailwindcss";

const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const themeScale = {
  DEFAULT: v("t-600"),
  soft: v("t-100"),
  50: v("t-50"),
  100: v("t-100"),
  200: v("t-200"),
  300: v("t-300"),
  400: v("t-400"),
  500: v("t-500"),
  600: v("t-600"),
  700: v("t-700"),
  800: v("t-800"),
  900: v("t-900"),
};

const theme2Scale = {
  DEFAULT: v("t2-500"),
  soft: v("t-100"),
  50: v("t-50"),
  100: v("t-100"),
  200: v("t-200"),
  300: v("t-300"),
  400: v("t-400"),
  500: v("t2-500"),
  600: v("t2-600"),
  700: v("t-700"),
  800: v("t-800"),
  900: v("t-900"),
};

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        page: v("page"),
        card: v("card"),
        field: v("field"),
        line: v("line"),
        ink: v("ink"),
        muted: v("muted"),
        brand: { DEFAULT: v("brand"), soft: v("brand-soft") },
        accent: { DEFAULT: v("accent"), soft: v("accent-soft") },
        ok: { DEFAULT: v("ok"), soft: v("ok-soft") },
        warn: { DEFAULT: v("warn"), soft: v("warn-soft") },
        bad: { DEFAULT: v("bad"), soft: v("bad-soft") },
        info: { DEFAULT: v("info"), soft: v("info-soft") },
        violet: themeScale,
        purple: themeScale,
        indigo: theme2Scale,
        teal: themeScale,
        cyan: theme2Scale,
        omni: {
          canvas: "#F3F2F5",
          card: "rgba(255, 255, 255, 0.78)",
          col: "#E9E7EC",
          ink: "#111318",
          muted: "#6E717C",
          dark: "#151925",
          violet: "#8D1FE4",
          orchid: "#A95EF7",
          lavender: "#DDC9EE",
          amber: "#E9A554",
          coral: "#E28C7B",
          mint: "#ACF7D9",
        },
      },
      borderRadius: { card: "20px", field: "14px", omni: "24px", "omni-card": "20px" },
      fontFamily: {
        sans: ['"DM Sans"', '"Noto Sans"', '"Noto Sans Tamil"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      boxShadow: {
        card: "0 1px 3px rgb(0 0 0 / 0.04), 0 1px 2px rgb(0 0 0 / 0.02)",
        pop: "0 12px 32px rgb(0 0 0 / 0.14)",
        omni: "0 14px 36px -14px rgba(21, 25, 37, 0.09), 0 1px 2px rgba(17, 19, 24, 0.04)",
        "omni-glass": "0 18px 42px -18px rgba(141, 31, 228, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.85)",
      },
    },
  },
  plugins: [],
} satisfies Config;
