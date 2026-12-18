"use client";

import { Moon, Sun } from "@phosphor-icons/react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { HEADER_HOVER } from "~/lib/constants/hover";

export function ThemeToggle() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Avoid hydration mismatch - only render interactive button after mount
  useEffect(() => {
    setMounted(true);
  }, []);

  // During SSR and initial hydration, render a static placeholder
  // that matches what the server renders (dark mode default)
  if (!mounted) {
    return (
      <div 
        className="w-9 h-9 rounded-full flex items-center justify-center text-foreground/50"
        aria-hidden="true"
      >
        <Sun className="h-5 w-5" weight="fill" />
      </div>
    );
  }

  // After hydration, render the interactive toggle
  const isLight = theme === "light" || resolvedTheme === "light";

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(isLight ? "dark" : "light")}
      className={cn(
        "w-9 h-9 rounded-full text-foreground/70 focus-visible:ring-2 focus-visible:ring-primary/50 transition-colors",
        // Was hover:text-foreground hover:bg-muted, which tailwind-merge let
        // win over ghost's hover:bg-accent but NOT over its dark:hover:bg-accent/50
        // — so this button washed brand-accent in dark mode and grey in light,
        // while the links beside it went grey in both. Same constant now.
        HEADER_HOVER
      )}
      title={isLight ? "Switch to dark mode" : "Switch to light mode"}
    >
      {isLight ? (
        <Moon className="h-5 w-5" weight="fill" />
      ) : (
        <Sun className="h-5 w-5" weight="fill" />
      )}
      <span className="sr-only">Toggle theme</span>
    </Button>
  );
}
