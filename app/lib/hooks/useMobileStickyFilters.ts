import { useState, useEffect, useCallback, useRef } from "react";

interface UseMobileStickyFiltersOptions {
  enabled?: boolean;
  headerHeight?: number;
  filterSectionHeight?: number;
  scrollThreshold?: number;
}

interface UseMobileStickyFiltersReturn {
  isHeaderHidden: boolean;
  isFilterSticky: boolean;
  scrollDirection: "up" | "down" | null;
  filterSectionRef: React.RefObject<HTMLDivElement | null>;
}

export function useMobileStickyFilters(
  options: UseMobileStickyFiltersOptions = {}
): UseMobileStickyFiltersReturn {
  const {
    enabled = true,
    headerHeight = 56, // Default h-14 (56px)
    scrollThreshold = 10,
  } = options;

  const [isHeaderHidden, setIsHeaderHidden] = useState(false);
  const [isFilterSticky, setIsFilterSticky] = useState(false);
  const [scrollDirection, setScrollDirection] = useState<"up" | "down" | null>(null);

  const filterSectionRef = useRef<HTMLDivElement>(null);
  const lastScrollY = useRef(0);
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

    // Determine scroll direction
    const direction = currentScrollY > lastScrollY.current ? "down" : "up";
    if (direction !== scrollDirection) {
      setScrollDirection(direction);
    }

    // Check if we should hide/show header based on scroll
    const filterTop = filterSectionTop.current;
    const hasScrolledPastThreshold = currentScrollY > scrollThreshold;

    if (direction === "down" && hasScrolledPastThreshold) {
      // Scrolling down: hide header when filter section reaches top
      if (filterTop !== null && currentScrollY >= filterTop - headerHeight) {
        setIsHeaderHidden(true);
        setIsFilterSticky(true);
      }
    } else if (direction === "up") {
      // Scrolling up: show header when we're back at the top
      if (currentScrollY <= (filterTop || headerHeight) - headerHeight) {
        setIsHeaderHidden(false);
        setIsFilterSticky(false);
      }
    }

    // Always show header when at the very top of the page
    if (currentScrollY <= 0) {
      setIsHeaderHidden(false);
      setIsFilterSticky(false);
    }

    lastScrollY.current = currentScrollY;
    ticking.current = false;
  }, [enabled, headerHeight, scrollThreshold, scrollDirection]);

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

    // Only apply on mobile and tablet screens (up to just before lg breakpoint)
    const isMobile = window.matchMedia("(max-width: 1023px)").matches;
    if (!isMobile) return;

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
    isHeaderHidden,
    isFilterSticky,
    scrollDirection,
    filterSectionRef,
  };
}
