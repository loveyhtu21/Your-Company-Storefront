# Theme Mode Control

## Overview

Allow per-tenant control over light/dark mode preferences, including default theme and whether users can toggle between modes.

## Current State

- Dark mode is hardcoded as default in `app/root.tsx`
- `<html>` has `className="dark"` always applied
- Light mode styles exist in `app/app.css` but aren't accessible
- `BrandConfig` has `defaultTheme: "dark"` but it's not configurable

## Proposed Implementation

### 1. Extend BrandConfig

```typescript
// app/lib/brand/config.ts
interface BrandConfig {
  // Theme configuration
  defaultTheme: "light" | "dark" | "system";
  allowThemeToggle: boolean;  // Let users override default
}
```

### 2. Theme Store

```typescript
// app/lib/stores/theme.ts
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface ThemeStore {
  theme: "light" | "dark" | "system";
  resolvedTheme: "light" | "dark";
  setTheme: (theme: "light" | "dark" | "system") => void;
}

export const useThemeStore = create<ThemeStore>()(
  persist(
    (set, get) => ({
      theme: "system",
      resolvedTheme: "dark",
      setTheme: (theme) => {
        const resolved = theme === "system" 
          ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
          : theme;
        set({ theme, resolvedTheme: resolved });
        document.documentElement.classList.toggle("dark", resolved === "dark");
        document.documentElement.classList.toggle("light", resolved === "light");
      },
    }),
    { name: "theme-preference" }
  )
);
```

### 3. Theme Initialization Script

Prevent flash of incorrect theme on page load:

```tsx
// app/lib/brand/theme-script.ts
export function generateThemeScript(defaultTheme: string): string {
  return `
    (function() {
      const stored = localStorage.getItem('theme-preference');
      const parsed = stored ? JSON.parse(stored) : null;
      const theme = parsed?.state?.theme || '${defaultTheme}';
      
      let resolved = theme;
      if (theme === 'system') {
        resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }
      
      document.documentElement.classList.add(resolved);
    })();
  `;
}
```

### 4. Update root.tsx

```tsx
// app/root.tsx
export function Layout({ children }: { children: React.ReactNode }) {
  const data = useRouteLoaderData<typeof loader>("root");
  const themeScript = generateThemeScript(data?.brandConfig?.defaultTheme || "dark");
  
  return (
    <html lang="en">
      <head>
        {/* Inline script to prevent FOUC */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* ... */}
      </head>
      {/* Remove hardcoded "dark" class */}
      <body>{children}</body>
    </html>
  );
}
```

### 5. Theme Toggle Component

```tsx
// app/components/ui/theme-toggle.tsx
import { Moon, Sun, Desktop } from "@phosphor-icons/react";

export function ThemeToggle() {
  const brand = useBrand();
  const { theme, setTheme } = useThemeStore();
  
  // Don't render if tenant disables toggle
  if (!brand.allowThemeToggle) return null;
  
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon">
          <Sun className="h-5 w-5 rotate-0 scale-100 dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute h-5 w-5 rotate-90 scale-0 dark:rotate-0 dark:scale-100" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem onClick={() => setTheme("light")}>
          <Sun className="mr-2 h-4 w-4" /> Light
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("dark")}>
          <Moon className="mr-2 h-4 w-4" /> Dark
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("system")}>
          <Desktop className="mr-2 h-4 w-4" /> System
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
```

## Files to Modify

- `app/lib/brand/config.ts` - Add theme config fields
- `app/lib/stores/theme.ts` - New: Theme Zustand store
- `app/lib/brand/theme-script.ts` - New: FOUC prevention script
- `app/root.tsx` - Remove hardcoded dark class, add script
- `app/components/ui/theme-toggle.tsx` - New: Toggle component
- `app/components/layout/header.tsx` - Add toggle to header

## Benefits

- Tenant brand alignment (some prefer light themes)
- User preference respect
- System preference detection
- No flash of wrong theme

## Complexity

**Low** - Frontend-only implementation

## Status

**Proposed** - Can be implemented without backend changes
