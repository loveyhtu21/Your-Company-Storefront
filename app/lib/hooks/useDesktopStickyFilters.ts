import { useState, useEffect, useCallback, useRef } from "react";

interface UseDesktopStickyFiltersOptions {
  enabled?: boolean;
  scrollThreshold?: number;
}

interface UseDesktopStickyFiltersReturn {
  isFilterSticky: boolean;
  filterSectionRef: React.RefObject<HTMLDivElement | null>;
}

export function useDesktopStickyFilters(
  options: UseDesktopStickyFiltersOptions = {}
): UseDesktopStickyFiltersReturn {
  const {
    enabled = true,
    scrollThreshold = 10,
  } = options;

  const [isFilterSticky, setIsFilterSticky] = useState(false);

  const filterSectionRef = useRef<HTMLDivElement>(null);
  const filterSectionTop = useRef<number | null>(null);
  const ticking = useRef(false);

  const updateScrollState = useCallback(() => {
    if (!enabled) return;

    const currentScrollY = window.scrollY;
    const filterSection = filterSectionRef.current;

    // Calculate filter section top position if not already set
    if (filterSection && filterSectionTop.current === null) {
      const rect = filterSection.getBoundingClientRect();
      filterSectionTop.current = rect.top + currentScrollY;
    }

    const filterTop = filterSectionTop.current;
    const hasScrolledPastThreshold = currentScrollY > scrollThreshold;

    // Make filter sticky when scrolled past the filter section
    if (hasScrolledPastThreshold && filterTop !== null && currentScrollY >= filterTop) {
      setIsFilterSticky(true);
    } else if (currentScrollY <= (filterTop || 0)) {
      setIsFilterSticky(false);
    }

    // Always reset when at the very top of the page
    if (currentScrollY <= 0) {
      setIsFilterSticky(false);
    }

    ticking.current = false;
  }, [enabled, scrollThreshold]);

  const handleScroll = useCallback(() => {
    if (!ticking.current) {
      requestAnimationFrame(updateScrollState);
      ticking.current = true;
    }
  }, [updateScrollState]);

  // Reset filter section top position on resize
  const handleResize = useCallback(() => {
    filterSectionTop.current = null;
    updateScrollState();
  }, [updateScrollState]);

  useEffect(() => {
    if (!enabled) return;

    // Only apply on desktop screens (lg breakpoint and above)
    const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
    if (!isDesktop) return;

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleResize, { passive: true });

    // Initial calculation
    updateScrollState();

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleResize);
    };
  }, [enabled, handleScroll, handleResize, updateScrollState]);

  return {
    isFilterSticky,
    filterSectionRef,
  };
}
