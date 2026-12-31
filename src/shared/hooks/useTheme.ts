import { useCallback, useEffect } from "react";
import { useLocalStorageState } from "@/shared/hooks/useLocalStorageState";

export type Theme = "light" | "dark";

export function useTheme() {
  const [theme, setTheme] = useLocalStorageState<Theme>("gittracker.theme", () =>
    window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.style.colorScheme = theme;
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === "dark" ? "light" : "dark"));
  }, [setTheme]);

  return { theme, toggleTheme };
}
