import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";

export interface PlpPaging {
  hasMore: boolean;
  nextCursor: string | null;
}

interface PlpSnapshot {
  key: string;
  products: any[];
  paging: PlpPaging;
  loadedPages: number;
  scrollY: number;
}

// Single entry: only the most recently viewed list can be returned to with
// one back press. Module scope survives route unmounts but dies on a full
// page load, so a reload intentionally starts fresh at page 1.
let snapshot: PlpSnapshot | null = null;

function readSnapshot(key: string): PlpSnapshot | null {
  // Server module state is shared across requests — never read it there.
  if (typeof window === "undefined") return null;
  return snapshot?.key === key ? snapshot : null;
}

/**
 * Pagination state for an infinitely-scrolled product list, restored when the
 * user navigates back to the same history entry.
 *
 * Keyed by `location.key` — the same identity <ScrollRestoration/> uses. A
 * PUSH mints a fresh key, so a new visit can never restore stale pages; a POP
 * back to the list matches the key the snapshot was last saved under. The
 * snapshot is re-saved on every change (including replace-navigations, which
 * swap the key mid-visit), so the latest key always matches the entry the
 * user returns to.
 *
 * Restoration happens synchronously in the state initializers: the first
 * render after back-navigation already contains every loaded page, so the
 * document is at full height before <ScrollRestoration/> restores scroll.
 */
export function usePlpPagination(
  initialProducts: any[],
  initialPaging: PlpPaging,
  onReset?: () => void,
) {
  const location = useLocation();
  const restored = useRef(readSnapshot(location.key)).current;

  const [products, setProducts] = useState<any[]>(
    restored ? restored.products : initialProducts,
  );
  const [paging, setPaging] = useState<PlpPaging>(
    restored ? restored.paging : initialPaging,
  );
  const [loadedPages, setLoadedPages] = useState(restored ? restored.loadedPages : 1);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const onResetRef = useRef(onReset);
  onResetRef.current = onReset;

  // Reset only when the loader data identity changes AFTER mount (filter
  // change, fulfillment switch, revalidation). The ref holds the mount-time
  // loader data, so the mount that restored a snapshot never resets itself.
  const prevLoaderDataRef = useRef({ initialProducts, initialPaging });
  useEffect(() => {
    const prev = prevLoaderDataRef.current;
    if (
      prev.initialProducts === initialProducts &&
      prev.initialPaging === initialPaging
    ) {
      return;
    }
    prevLoaderDataRef.current = { initialProducts, initialPaging };
    onResetRef.current?.();
    setProducts(initialProducts);
    setPaging(initialPaging);
    setLoadedPages(1);
    setIsLoadingMore(false);
  }, [initialProducts, initialPaging]);

  // Save continuously under the current history entry. Keep the already
  // tracked scrollY when re-saving under the same key — state updates must
  // not clobber the scroll position with a pre-restore value.
  useEffect(() => {
    snapshot = {
      key: location.key,
      products,
      paging,
      loadedPages,
      scrollY: snapshot?.key === location.key ? snapshot.scrollY : window.scrollY,
    };
  }, [location.key, products, paging, loadedPages]);

  useEffect(() => {
    const onScroll = () => {
      if (snapshot?.key === location.key) {
        snapshot.scrollY = window.scrollY;
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [location.key]);

  // <ScrollRestoration/> owns scroll restoration. This one-shot corrector
  // covers late layout shifts (filter bars measuring in, image loads) that
  // move the target after it ran; it fires once and only on a large miss, so
  // the two never fight over the scroll position.
  useEffect(() => {
    if (!restored || restored.scrollY <= 0) return;
    const targetY = restored.scrollY;
    const timer = setTimeout(() => {
      if (Math.abs(window.scrollY - targetY) > 80) {
        window.scrollTo(0, targetY);
      }
    }, 100);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only
  }, []);

  return {
    products,
    setProducts,
    paging,
    setPaging,
    loadedPages,
    setLoadedPages,
    isLoadingMore,
    setIsLoadingMore,
  };
}
