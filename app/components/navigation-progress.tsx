import { useNavigation, useLocation, useRevalidator } from "react-router";
import { useEffect, useRef, useState } from "react";

export function NavigationProgress() {
  const navigation = useNavigation();
  const location = useLocation();
  const revalidator = useRevalidator();

  // Show for actual page navigations (pathname change)
  // Skip in-page search param changes (filters, sorting, etc.)
  // which are handled by per-page loading UI.
  const isPageNavigation =
    navigation.state === "loading" &&
    navigation.location != null &&
    navigation.location.pathname !== location.pathname;

  // Also show during explicit revalidation (e.g., account switch)
  const isNavigating = isPageNavigation || revalidator.state === "loading";

  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (isNavigating) {
      setVisible(true);
      setProgress(0);

      // Rapidly jump to ~20%, then slow-crawl toward 90%
      let current = 0;
      intervalRef.current = setInterval(() => {
        current += (90 - current) * 0.1;
        setProgress(current);
      }, 200);
    } else if (visible) {
      // Navigation finished — snap to 100% then fade out
      clearInterval(intervalRef.current);
      setProgress(100);
      timeoutRef.current = setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 300);
    }

    return () => {
      clearInterval(intervalRef.current);
      clearTimeout(timeoutRef.current);
    };
  }, [isNavigating]);

  if (!visible) return null;

  return (
    <div
      className="fixed top-0 left-0 right-0 z-[100] h-[3px] pointer-events-none"
      role="progressbar"
      aria-valuenow={Math.round(progress)}
    >
      <div
        className="h-full bg-primary transition-all duration-200 ease-out"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
}
