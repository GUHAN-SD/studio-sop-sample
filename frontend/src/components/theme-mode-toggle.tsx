"use client";
import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/format";

export type ColorMode = "light" | "dark";

const STORAGE_KEY = "studio_crm_color_mode";
const EVENT_NAME = "studio_crm_mode_change";

export function readStoredColorMode(): ColorMode {
  if (typeof window === "undefined") return "light";
  try {
    const v =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem("studio_crm_mode") ||
      (localStorage.getItem("studio_crm_dark") === "1" ? "dark" : null);
    return v === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyColorMode(next: ColorMode) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-mode", next);
  document.documentElement.classList.toggle("dark", next === "dark");
  try {
    localStorage.setItem(STORAGE_KEY, next);
    localStorage.setItem("studio_crm_mode", next);
    localStorage.setItem("studio_crm_dark", next === "dark" ? "1" : "0");
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    /* ignore storage errors */
  }
}

export function useThemeMode() {
  const [mode, setModeState] = React.useState<ColorMode>("light");

  React.useEffect(() => {
    const initial = readStoredColorMode();
    setModeState(initial);
    document.documentElement.setAttribute("data-mode", initial);
    document.documentElement.classList.toggle("dark", initial === "dark");

    const onSync = () => {
      setModeState(readStoredColorMode());
    };
    window.addEventListener(EVENT_NAME, onSync);
    window.addEventListener("storage", onSync);
    return () => {
      window.removeEventListener(EVENT_NAME, onSync);
      window.removeEventListener("storage", onSync);
    };
  }, []);

  const setMode = React.useCallback((next: ColorMode) => {
    setModeState(next);
    applyColorMode(next);
  }, []);

  const toggleMode = React.useCallback(() => {
    const next: ColorMode = readStoredColorMode() === "dark" ? "light" : "dark";
    setModeState(next);
    applyColorMode(next);
  }, []);

  return {
    mode,
    isDark: mode === "dark",
    setMode,
    toggleMode,
  };
}

export function ThemeModeToggle({
  variant = "pill",
  onDarkHeader = false,
  className,
}: {
  variant?: "pill" | "icon" | "rail";
  onDarkHeader?: boolean;
  className?: string;
}) {
  const { isDark, toggleMode } = useThemeMode();

  if (variant === "rail") {
    return (
      <button
        type="button"
        onClick={toggleMode}
        title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
        aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-2xl transition",
          isDark
            ? "bg-[#E7D6C1] text-[#1C0D06] shadow-[0_8px_18px_-6px_rgba(231,214,193,0.45)]"
            : "bg-[#1F1009] text-[#A89285] hover:bg-[#321C0F] hover:text-[#FAF6F0]",
          className
        )}
      >
        {isDark ? <Sun size={17} /> : <Moon size={17} />}
      </button>
    );
  }

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={toggleMode}
        title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
        aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition",
          onDarkHeader
            ? "border-[#5C453A] bg-[#321C0F] text-[#FAF6F0] hover:border-[#E7D6C1] hover:bg-[#6B4A3A]"
            : isDark
            ? "border-[#C48A5A]/50 bg-[#26140B] text-[#FAF6F0] hover:bg-[#6B4A3A]"
            : "border-[#E7D6C1] bg-[#FAF6F0] text-[#23140B] hover:border-[#C48A5A] hover:bg-[#E7D6C1]",
          className
        )}
      >
        {isDark ? <Sun size={15} /> : <Moon size={15} />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleMode}
      title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-extrabold transition",
        onDarkHeader
          ? "border-[#5C453A] bg-[#321C0F] text-[#FAF6F0] hover:border-[#E7D6C1] hover:bg-[#6B4A3A]"
          : isDark
          ? "border-[#C48A5A]/50 bg-[#26140B] text-[#FAF6F0] hover:bg-[#6B4A3A]"
          : "border-[#E7D6C1] bg-[#FAF6F0] text-[#23140B] hover:border-[#C48A5A] hover:bg-[#E7D6C1]",
        className
      )}
    >
      {isDark ? (
        <>
          <Sun size={14} className="text-[#C48A5A]" />
          <span>Light</span>
        </>
      ) : (
        <>
          <Moon size={14} className="text-[#6B4A3A]" />
          <span>Dark</span>
        </>
      )}
    </button>
  );
}
