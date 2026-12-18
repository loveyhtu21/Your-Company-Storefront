import * as React from "react";
import { cn } from "~/lib/utils";

interface TextSwitchOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

interface TextSwitchProps {
  options: TextSwitchOption[];
  value: string;
  onChange: (value: string) => void;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * A pill-shaped toggle switch with text labels
 * Similar to iOS segmented control but with smooth sliding animation
 */
export function TextSwitch({
  options,
  value,
  onChange,
  size = "md",
  className,
}: TextSwitchProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [indicatorStyle, setIndicatorStyle] = React.useState({ left: 0, width: 0 });
  // The first measurement places the pill without animating it in from 0;
  // only later changes (a click, a resize) slide it.
  const [hasMeasured, setHasMeasured] = React.useState(false);

  const selectedIndex = options.findIndex((opt) => opt.value === value);

  // Calculate indicator position based on selected value
  const measure = React.useCallback(() => {
    if (!containerRef.current || selectedIndex === -1) return;

    const buttons = containerRef.current.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    const selectedButton = buttons[selectedIndex];

    if (selectedButton) {
      const containerRect = containerRef.current.getBoundingClientRect();
      const buttonRect = selectedButton.getBoundingClientRect();

      setIndicatorStyle({
        left: buttonRect.left - containerRect.left,
        width: buttonRect.width,
      });
    }
  }, [selectedIndex]);

  React.useEffect(() => {
    measure();
    const frame = requestAnimationFrame(() => setHasMeasured(true));
    return () => cancelAnimationFrame(frame);
  }, [measure, options]);

  // Keep the pill under the selected option when the layout width changes
  React.useEffect(() => {
    if (!containerRef.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [measure]);

  // Responsive size classes - smaller on mobile, larger on desktop
  const sizeClasses = {
    sm: {
      container: "h-8 sm:h-9 p-0.5 sm:p-1 text-xs sm:text-sm",
      button: "px-2 sm:px-3 py-1 sm:py-1.5 gap-1 sm:gap-1.5",
      icon: "h-3.5 w-3.5 sm:h-4 sm:w-4",
    },
    md: {
      container: "h-9 sm:h-11 p-0.5 sm:p-1 text-xs sm:text-sm",
      button: "px-2.5 sm:px-4 py-1.5 sm:py-2 gap-1.5 sm:gap-2",
      icon: "h-3.5 w-3.5 sm:h-4 sm:w-4",
    },
    lg: {
      container: "h-10 sm:h-12 p-1 sm:p-1.5 text-sm sm:text-base",
      button: "px-3 sm:px-5 py-1.5 sm:py-2 gap-1.5 sm:gap-2",
      icon: "h-4 w-4 sm:h-5 sm:w-5",
    },
  };

  const sizes = sizeClasses[size];

  // Check if full width mode
  const isFullWidth = className?.includes("w-full");

  return (
    <div
      ref={containerRef}
      role="tablist"
      className={cn(
        "relative flex items-center rounded-lg border border-border bg-muted dark:bg-black/60",
        !isFullWidth && "inline-flex",
        sizes.container,
        className
      )}
    >
      {/* Sliding Indicator — solid brand pill that springs between options */}
      <div
        aria-hidden="true"
        className={cn(
          "absolute top-0.5 bottom-0.5 sm:top-1 sm:bottom-1 rounded-md border border-border bg-background shadow-md dark:border-white/25 dark:bg-white/[0.16] dark:shadow-black/60 dark:ring-1 dark:ring-inset dark:ring-white/5",
          hasMeasured &&
            "transition-[left,width] duration-500 ease-[cubic-bezier(0.34,1.4,0.64,1)] motion-reduce:transition-none"
        )}
        style={{
          left: indicatorStyle.left,
          width: indicatorStyle.width,
          opacity: indicatorStyle.width ? 1 : 0,
        }}
      />

      {/* Options */}
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={isSelected}
            data-state={isSelected ? "active" : "inactive"}
            tabIndex={isSelected ? 0 : -1}
            disabled={option.disabled}
            onClick={() => !option.disabled && onChange(option.value)}
            className={cn(
              "relative border-0 z-10 flex items-center justify-center rounded-md font-medium transition-colors duration-300",
              sizes.button,
              isFullWidth && "flex-1",
              isSelected
                ? "text-foreground font-semibold"
                : "text-muted-foreground/80 hover:text-foreground hover:bg-foreground/5",
              option.disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
            )}
          >
            {option.icon && (
              <span
                className={cn(
                  "flex items-center justify-center transition-transform duration-300",
                  sizes.icon,
                  isSelected ? "scale-110 text-foreground" : "opacity-70"
                )}
              >
                {option.icon}
              </span>
            )}
            <span className="flex items-center">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
