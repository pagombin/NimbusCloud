import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "1rem",
      screens: {
        "2xl": "1400px"
      }
    },
    extend: {
      colors: {
        border: "hsl(215 24% 17%)",
        input: "hsl(215 24% 20%)",
        ring: "hsl(216 34% 45%)",
        background: "hsl(222 47% 8%)",
        foreground: "hsl(210 40% 96%)",
        muted: "hsl(222 15% 18%)",
        "muted-foreground": "hsl(216 11% 72%)",
        primary: "hsl(215 93% 57%)",
        "primary-foreground": "hsl(210 40% 98%)",
        secondary: "hsl(222 32% 15%)",
        "secondary-foreground": "hsl(210 40% 96%)",
        destructive: "hsl(0 84% 60%)",
        "destructive-foreground": "hsl(210 40% 98%)",
        success: "hsl(143 71% 35%)",
        warning: "hsl(36 100% 52%)"
      },
      borderRadius: {
        lg: "0.75rem",
        md: "0.5rem",
        sm: "0.375rem"
      }
    }
  },
  plugins: []
};

export default config;
