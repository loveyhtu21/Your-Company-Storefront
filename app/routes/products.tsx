import { useLoaderData, useSearchParams, useRevalidator, useNavigation, useNavigate } from "react-router";
import type { Route } from "./+types/products";
import { MainLayout } from "~/components/layout";
import { ProductGrid, FulfillmentSelector, SearchWithSuggestions } from "~/components/features";
import { Button } from "~/components/ui/button";
import { toast } from "sonner";
import { SearchableSelect } from "~/components/ui/searchable-select";
import { AsyncSearchableSelect } from "~/components/ui/async-searchable-select";
import { apiFetch } from "~/lib/api-client";
import {
  Car,
  Tag,
  ShoppingCart,
  CaretRight,
  SpinnerGap,
} from "@phosphor-icons/react";
import { makeAbsoluteUrl } from "~/lib/url.server";
import { getBrandLogoUrl, getBrandPrimaryColor, getBrandStoreName } from "~/lib/brand";
import { useState, useCallback, useEffect, useLayoutEffect, useRef, useMemo } from "react";
import type { Address } from "~/lib/types";
import { useCartStore } from "~/lib/stores";
import { PRODUCTS_FILTERS_STORAGE_KEY } from "~/lib/constants/products-filters";
import { usePlpPagination } from "~/lib/plp-restore";
import { useMobileStickyFilters, useDesktopStickyFilters } from "~/lib/hooks";
import { cn } from "~/lib/utils";
import { getBrandName } from "~/lib/seo/brand";
import { createApiClient, getAccount, getMakes, getMe, getModels, getProductTypes, getSubModels, getVariants, getYears } from "~/lib/rest/api.server";
import { getTokenFromSession } from "~/lib/session.server";
import { type JsonBody } from "~/lib/json";

type LayoutMode = 'vertical' | 'horizontal';

export function meta({ data, location, matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  const d: any = data || {};
  const make = d.selectedMakeLabel?.trim();
  const model = d.selectedModelLabel?.trim();
  const year = d.selectedYear?.toString().trim();
  const type = d.selectedProductTypeLabel?.trim();
  const query = d.searchText?.trim();
  const totalCount = typeof d.totalCount === "number" ? d.totalCount : null;

  const contextParts = [year, make, model, type].filter(Boolean);
  let title: string;
  let description: string;

  if (query) {
    title = `Search: ${query}${contextParts.length ? ` — ${contextParts.join(" ")}` : ""}`;
    description = `Search results${totalCount !== null ? ` (${totalCount})` : ""} for "${query}" at ${brand}.`;
  } else if (contextParts.length) {
    title = `${contextParts.join(" ")} parts`;
    description = `Shop ${contextParts.join(" ")} parts${totalCount !== null ? ` — ${totalCount} items` : ""} at ${brand}. Pickup and shipping available.`;
  } else {
    title = "Shop auto parts";
    description = `Browse the ${brand} catalog of auto parts. Filter by make, model, and year. Pickup or ship to your address.`;
  }

  const isHome = location?.pathname === "/";
  const canonicalPath = isHome ? "/" : "/products";

  return [
    { title: `${title} | ${brand}` },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: canonicalPath },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: brand },
    { name: "twitter:card", content: "summary" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

const DEFAULT_SORT_COLUMN = "best_match";
const DEFAULT_SORT_DIRECTION = "desc";

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const searchText = url.searchParams.get("q") || "";
  const selectedLocationId = url.searchParams.get("location") || "";
  const selectedProductTypeId = url.searchParams.get("productTypeId") || "";
  const selectedMakeId = url.searchParams.get("makeId") || "";
  const selectedModelId = url.searchParams.get("modelId") || "";
  const selectedYear = url.searchParams.get("year") || "";
  const selectedSubModelId = url.searchParams.get("subModelId") || "";
  const sortColumn = DEFAULT_SORT_COLUMN;
  const sortDirection = DEFAULT_SORT_DIRECTION;

  const token = await getTokenFromSession(request);
  const client = await createApiClient(request);

  try {
    const locationId = selectedLocationId || undefined;

    // Resolve selected Product Type label on reload (ID in URL may not be in the first page)
    const selectedProductTypeLabelPromise = selectedProductTypeId
      ? (async () => {
        let after: string | undefined;
        for (let i = 0; i < 10; i++) {
          const { data } = await getProductTypes(client, { query: undefined, first: 100, after });
          const match = (data?.items || []).find((item: any) => item?.id === selectedProductTypeId);
          if (match?.name) return match.name as string;

          if (!data?.hasMore || !data?.nextCursor) break;
          after = data.nextCursor;
        }
        return "";
      })().catch(() => "")
      : Promise.resolve("");

    // Resolve selected Make label on reload (ID in URL may not be in the first page)
    const selectedMakeLabelPromise = selectedMakeId
      ? (async () => {
        let after: string | undefined;
        for (let i = 0; i < 10; i++) {
          const { data } = await getMakes(client, { query: undefined, first: 100, after });
          const match = (data?.items || []).find((item: any) => item?.id === selectedMakeId);
          if (match?.name) return match.name as string;

          if (!data?.hasMore || !data?.nextCursor) break;
          after = data.nextCursor;
        }
        return "";
      })().catch(() => "")
      : Promise.resolve("");

    // Resolve selected Model label on reload (ID in URL may not be in the first page)
    const selectedModelLabelPromise = selectedModelId && selectedMakeId
      ? (async () => {
        let after: string | undefined;
        for (let i = 0; i < 10; i++) {
          const { data } = await getModels(client, { makeId: selectedMakeId, query: undefined, first: 100, after });
          const match = (data?.items || []).find((item: any) => item?.id === selectedModelId);
          if (match?.name) return match.name as string;

          if (!data?.hasMore || !data?.nextCursor) break;
          after = data.nextCursor;
        }
        return "";
      })().catch(() => "")
      : Promise.resolve("");

    // Fetch all data in parallel — conditional vehicle queries and products
    const [accountResult, userResult, yearsResult, subModelsResult, productsResult, selectedProductTypeLabel, selectedMakeLabel, selectedModelLabel] = await Promise.all([
      getAccount(client),
      getMe(client).catch(() => ({ data: null, error: null })),
      selectedModelId
        ? getYears(client, { modelId: selectedModelId })
        : Promise.resolve({ data: null, error: null }),
      selectedModelId && selectedYear
        ? getSubModels(client, { modelId: selectedModelId, year: selectedYear })
        : Promise.resolve({ data: null, error: null }),
      getVariants(client, {
        locationId,
        first: 50,
        searchText,
        after: "",
        productTypeId: selectedProductTypeId || undefined,
        makeId: selectedMakeId || undefined,
        modelId: selectedModelId || undefined,
        year: selectedYear || undefined,
        subModelId: selectedSubModelId || undefined,
        sortColumn: sortColumn || undefined,
        sortDirection: sortDirection || undefined,
      }),
      selectedProductTypeLabelPromise,
      selectedMakeLabelPromise,
      selectedModelLabelPromise,
    ]);

    // Check for critical errors that should be reported
    const criticalError =
      accountResult.error ||
      productsResult.error;

    const account = accountResult.data;
    const me = userResult.data;

    const locations =
      account?.locations || [];

    const validLocations = locations.filter((loc: any) => loc != null);
    const pickupLocation = validLocations.find((loc: any) => loc.pickUpCartEnabled !== false) || validLocations[0] || null;

    const shippingAddresses = me?.customer?.addresses || [];

    const years: string[] = yearsResult?.data || [];
    const subModels = subModelsResult?.data?.items || [];

    const variants = productsResult.data;
    // Transform products to make image URLs absolute
    const products = variants?.items?.map((variant: any) => {
      return {
        ...variant,
        // Use basePrice (customer price excluding events) for discount comparison
        defaultPrice: variant.basePrice ?? variant.locationVariants?.[0]?.defaultPrice ?? null,
        eventName: variant.eventInformation?.event?.name ?? null,
        eventFinishAt: variant.eventInformation?.event?.finishAt ?? null,
        eventAmount: variant.eventInformation?.amount ?? null,
        eventDiscountType: variant.eventInformation?.discountType ?? null,
        mainPhoto: variant.mainPhoto ? {
          ...variant.mainPhoto,
          url: makeAbsoluteUrl(variant.mainPhoto.url),
          thumbUrl: makeAbsoluteUrl(variant.mainPhoto.thumbUrl),
        } : null,
      };
    }) || [];
    const totalCount = variants?.totalCount || 0;
    const paging = { hasMore: variants?.hasMore ?? false, nextCursor: variants?.nextCursor ?? null };

    return {
      products,
      totalCount,
      paging,
      account: {
        name: getBrandStoreName(),
        logoUrl: getBrandLogoUrl(),
        primaryColor: getBrandPrimaryColor(),
      },
      shippingEnabled: account?.shippingEnabled ?? true,
      locations,
      pickupLocation,
      shippingAddresses,
      apiError: criticalError || undefined,
      isAuthenticated: !!token,
      years,
      subModels,
      searchText,
      selectedLocationId: selectedLocationId || "",
      selectedProductTypeId,
      selectedMakeId,
      selectedModelId,
      selectedYear,
      selectedSubModelId,
      selectedProductTypeLabel,
      selectedMakeLabel,
      selectedModelLabel,
      sortColumn,
      sortDirection,
    };
  } catch (error) {
    console.error("Error fetching products:", error);
    return {
      products: [],
      totalCount: 0,
      paging: { hasMore: false, nextCursor: null },
      account: null,
      shippingEnabled: true,
      locations: [],
      pickupLocation: null,
      shippingAddresses: [],
      isAuthenticated: false,
      years: [],
      subModels: [],
      searchText,
      selectedLocationId: "",
      selectedProductTypeId: "",
      selectedMakeId: "",
      selectedModelId: "",
      selectedYear: "",
      selectedSubModelId: "",
      selectedProductTypeLabel: "",
      selectedMakeLabel: "",
      selectedModelLabel: "",
      sortColumn: DEFAULT_SORT_COLUMN,
      sortDirection: DEFAULT_SORT_DIRECTION,
      error: "Failed to load products",
    };
  }
}

interface FiltersState {
  searchParams: string;
  timestamp: number;
}

// Save current filter state to localStorage so it survives tab close/reopen.
function saveFiltersState(searchParams: URLSearchParams) {
  if (typeof window !== "undefined") {
    const state: FiltersState = {
      searchParams: searchParams.toString(),
      timestamp: Date.now(),
    };
    localStorage.setItem(PRODUCTS_FILTERS_STORAGE_KEY, JSON.stringify(state));
  }
}

// Load saved filter state from localStorage.
function loadFiltersState(): FiltersState | null {
  if (typeof window !== "undefined") {
    const stored = localStorage.getItem(PRODUCTS_FILTERS_STORAGE_KEY);
    if (stored) {
      try {
        return JSON.parse(stored);
      } catch {
        return null;
      }
    }
  }
  return null;
}

// Clear saved filter state.
function clearFiltersState() {
  if (typeof window !== "undefined") {
    localStorage.removeItem(PRODUCTS_FILTERS_STORAGE_KEY);
  }
}

function stripLegacySortParams(params: URLSearchParams) {
  params.delete("sortColumn");
  params.delete("sortDirection");
}

function hasPersistedFilters(params: URLSearchParams): boolean {
  return (
    params.has("q") ||
    params.has("productTypeId") ||
    params.has("makeId") ||
    params.has("modelId") ||
    params.has("year") ||
    params.has("subModelId")
  );
}

export default function Products() {
  const {
    products: initialProducts,
    paging: initialPaging,
    pickupLocation,
    shippingEnabled,
    shippingAddresses: loaderShippingAddresses,
    isAuthenticated,
    years,
    subModels,
    searchText: initialSearch,
    selectedProductTypeId,
    selectedMakeId,
    selectedModelId,
    selectedYear,
    selectedSubModelId,
    selectedProductTypeLabel,
    selectedMakeLabel,
    selectedModelLabel,
    error,
  } = useLoaderData<typeof loader>();

  const pageHeading = useMemo(() => {
    const parts = [selectedYear, selectedMakeLabel, selectedModelLabel, selectedProductTypeLabel]
      .map((p) => (typeof p === "string" ? p.trim() : ""))
      .filter(Boolean);
    if (initialSearch?.trim()) {
      return parts.length > 0
        ? `Search "${initialSearch.trim()}" — ${parts.join(" ")}`
        : `Search "${initialSearch.trim()}"`;
    }
    return parts.length > 0 ? `${parts.join(" ")} parts` : "Products";
  }, [initialSearch, selectedYear, selectedMakeLabel, selectedModelLabel, selectedProductTypeLabel]);

  // Local state for shipping addresses to support optimistic updates
  const [shippingAddresses, setShippingAddresses] = useState<Address[]>(loaderShippingAddresses || []);

  // Sync with loader data when it changes (e.g., after revalidation)
  useEffect(() => {
    setShippingAddresses(loaderShippingAddresses || []);
  }, [loaderShippingAddresses]);

  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(initialSearch);
  const [isSearchTyping, setIsSearchTyping] = useState(false);
  const [isControlsSubmitting, setIsControlsSubmitting] = useState(false);
  const [hasRestoredFilters, setHasRestoredFilters] = useState(false);
  const [hasSyncedFulfillment, setHasSyncedFulfillment] = useState(false);
  const [initialSyncComplete, setInitialSyncComplete] = useState(false);
  const [mobileFilterHeight, setMobileFilterHeight] = useState(0);
  const [desktopFilterHeight, setDesktopFilterHeight] = useState(0);
  const desktopFilterContentRef = useRef<HTMLDivElement>(null);
  const [layoutMode] = useState<LayoutMode>('vertical');

  const pendingSearchValueRef = useRef<string | null>(null);
  const controlsBusyRef = useRef(false);
  // The init effect below may rewrite the URL (to add ?location=). That is a
  // real navigation, and it starts AFTER the effect returns, so the "sync is
  // done" check cannot simply read navigation.state in the same tick. These
  // two refs let it wait for that navigation's loading -> idle transition.
  const syncNavPendingRef = useRef(false);
  const syncNavStartedRef = useRef(false);
  const mobileFilterContentRef = useRef<HTMLDivElement>(null);
  const { isHeaderHidden, isFilterSticky, filterSectionRef } = useMobileStickyFilters({
    enabled: true,
    headerHeight: 56,
  });

  // Desktop sticky filters
  const { isFilterSticky: isDesktopFilterSticky, filterSectionRef: desktopFilterSectionRef } = useDesktopStickyFilters({
    enabled: true,
  });

  useLayoutEffect(() => {
    const element = mobileFilterContentRef.current;
    if (!element) return;

    const updateHeight = () => {
      setMobileFilterHeight(element.offsetHeight);
    };

    updateHeight();

    const observer = new ResizeObserver(updateHeight);
    observer.observe(element);
    window.addEventListener("resize", updateHeight, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateHeight);
    };
  }, []);

  // Track desktop filter section height for sticky layout
  useLayoutEffect(() => {
    const element = desktopFilterContentRef.current;
    if (!element) return;

    const updateHeight = () => {
      setDesktopFilterHeight(element.offsetHeight);
    };

    updateHeight();

    const observer = new ResizeObserver(updateHeight);
    observer.observe(element);
    window.addEventListener("resize", updateHeight, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateHeight);
    };
  }, []);

  // Only show the product grid loading state after the initial filter/fulfillment sync
  // has settled, so the sync doesn't cause a second visible loading flash.
  //
  // When that sync rewrites the URL it queues a navigation that has not begun
  // yet, so navigation.state is still "idle" on this pass. Treating that as
  // "settled" let the overlay cover the grid for the whole sync load, which is
  // what swallowed the first click on the page.
  useEffect(() => {
    if (initialSyncComplete) return;
    if (!hasRestoredFilters || !hasSyncedFulfillment) return;

    if (syncNavPendingRef.current) {
      if (navigation.state !== "idle") {
        syncNavStartedRef.current = true;
        return;
      }
      // Still idle and the sync navigation has not started: wait for it.
      if (!syncNavStartedRef.current) return;
      syncNavPendingRef.current = false;
    }

    if (navigation.state === "idle") setInitialSyncComplete(true);
  }, [hasRestoredFilters, hasSyncedFulfillment, navigation.state, initialSyncComplete]);

  const navigatingToListPath = navigation.location?.pathname === "/products" ||
    navigation.location?.pathname === "/";
  const isFilterLoading = navigation.state === "loading" && initialSyncComplete &&
    navigatingToListPath;
  const isControlsBusy = isFilterLoading || isControlsSubmitting;
  const showUpdateIndicators = isControlsBusy && !isSearchTyping;

  useEffect(() => {
    controlsBusyRef.current = isControlsBusy;
  }, [isControlsBusy]);

  useEffect(() => {
    if (navigation.state === "idle") {
      setIsControlsSubmitting(false);
    }
  }, [navigation.state]);

  const submitSearchValue = useCallback((value: string) => {
    setIsControlsSubmitting(true);
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (value) {
        params.set("q", value);
      } else {
        params.delete("q");
      }
      return params;
    });
  }, [setSearchParams]);

  useEffect(() => {
    if (!isControlsBusy && pendingSearchValueRef.current !== null) {
      const pendingValue = pendingSearchValueRef.current;
      pendingSearchValueRef.current = null;
      submitSearchValue(pendingValue);
    }
  }, [isControlsBusy, submitSearchValue]);

  // Use cart store for fulfillment state (single source of truth)
  const {
    fulfillmentType,
    selectedShippingAddressId,
    totalItems,
    isEmpty,
    items,
    setFulfillmentType,
    setSelectedLocationId: setCartLocationId,
    setSelectedShippingAddressId,
  } = useCartStore();

  // Force fulfillment type to pickup when shipping is disabled for this account
  useEffect(() => {
    if (!shippingEnabled && fulfillmentType === "ship") {
      setFulfillmentType("pick_up");
    }
  }, [shippingEnabled, fulfillmentType, setFulfillmentType]);

  // Animation state for cart updates
  const [isCartAnimating, setIsCartAnimating] = useState(false);
  const prevTotalItemsRef = useRef(totalItems);

  // Trigger animation when cart quantity changes
  useEffect(() => {
    if (totalItems !== prevTotalItemsRef.current) {
      setIsCartAnimating(true);
      const timer = setTimeout(() => {
        setIsCartAnimating(false);
      }, 300);
      prevTotalItemsRef.current = totalItems;
      return () => clearTimeout(timer);
    }
  }, [totalItems]);

  // Refetch addresses after adding new one
  const refetchAddresses = () => {
    revalidator.revalidate();
  };

  // Handle newly created address — optimistically inject into addresses list
  // and select it immediately for a responsive UX
  const handleAddressCreated = (newAddress: Address) => {
    if (newAddress.id) {
      // Optimistically add the new address to the list
      setShippingAddresses((prev) => {
        const alreadyExists = prev.some((a) => a.id === newAddress.id);
        if (alreadyExists) return prev;
        return [...prev, newAddress];
      });
      // Select the new address immediately
      setSelectedShippingAddressId(newAddress.id);
    }
    // Still revalidate to ensure we have the latest server state
    refetchAddresses();
  };

  // Product Type is async/paginated, so pass a server-resolved label for reload hydration
  const initialProductTypeLabel = selectedProductTypeLabel || "";

  // Fetch product types dynamically with pagination
  const fetchProductTypes = useCallback(async (query: string, after?: string) => {
    try {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (after) params.set("after", after);
      params.set("first", "20");
      const response = await apiFetch(`/api/product-types?${params.toString()}`);
      const data = await response.json<JsonBody>();
      return {
        options: data.options || [],
        hasMore: data.hasMore || false,
        nextCursor: data.nextCursor || null,
      };
    } catch (error) {
      console.error("Error fetching product types:", error);
      return { options: [], hasMore: false, nextCursor: null };
    }
  }, []);

  // Shape adapter for the SearchWithSuggestions dropdown — translates
  // `{value, label}` from the API to the `{id, name}` shape the component expects.
  const fetchProductTypesForSuggestions = useCallback(
    async (query: string) => {
      const result = await fetchProductTypes(query);
      return result.options.map((o: { value: string; label: string }) => ({
        id: o.value,
        name: o.label,
      }));
    },
    [fetchProductTypes],
  );

  // Fetch makes dynamically with pagination
  const fetchMakes = useCallback(async (query: string, after?: string) => {
    try {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (after) params.set("after", after);
      params.set("first", "20");
      const response = await apiFetch(`/api/makes?${params.toString()}`);
      const data = await response.json<JsonBody>();
      return {
        options: data.options || [],
        hasMore: data.hasMore || false,
        nextCursor: data.nextCursor || null,
      };
    } catch (error) {
      console.error("Error fetching makes:", error);
      return { options: [], hasMore: false, nextCursor: null };
    }
  }, []);

  // Fetch models dynamically with pagination (depends on selected make)
  const fetchModels = useCallback(async (query: string, after?: string) => {
    if (!selectedMakeId) {
      return { options: [], hasMore: false, nextCursor: null };
    }
    try {
      const params = new URLSearchParams();
      params.set("makeId", selectedMakeId);
      if (query) params.set("q", query);
      if (after) params.set("after", after);
      params.set("first", "20");
      const response = await apiFetch(`/api/models?${params.toString()}`);
      const data = await response.json<JsonBody>();
      return {
        options: data.options || [],
        hasMore: data.hasMore || false,
        nextCursor: data.nextCursor || null,
      };
    } catch (error) {
      console.error("Error fetching models:", error);
      return { options: [], hasMore: false, nextCursor: null };
    }
  }, [selectedMakeId]);

  // Labels for async selects (for displaying selected values that may not be in first page)
  const initialMakeLabel = selectedMakeLabel || "";
  const initialModelLabel = selectedModelLabel || "";

  // Find selected shipping address (component handles fallback internally)
  const selectedShippingAddress = shippingAddresses?.find(
    (addr: Address) => addr.id === selectedShippingAddressId
  ) || null;

  // Single init effect: sync fulfillment type AND restore filters/sort from localStorage
  // Merged to prevent competing setSearchParams calls from overwriting each other
  useEffect(() => {
    if (hasRestoredFilters && hasSyncedFulfillment) return;

    let params = new URLSearchParams(searchParams);
    let changed = false;

    const normalizedParams = new URLSearchParams(params);
    stripLegacySortParams(normalizedParams);
    if (normalizedParams.toString() !== params.toString()) {
      params = normalizedParams;
      changed = true;
    }

    // 1. Restore filters from localStorage once on initial mount
    if (!hasRestoredFilters) {
      const savedFilters = loadFiltersState();

      if (savedFilters?.searchParams) {
        const savedParams = new URLSearchParams(savedFilters.searchParams);
        stripLegacySortParams(savedParams);
        const hasCurrentFilters = hasPersistedFilters(params);

        // If URL has no filters but localStorage has saved filters, restore them
        if (!hasCurrentFilters) {
          const savedSearch = savedParams.get("q") || "";
          setSearch(savedSearch);
          params = savedParams;
          changed = params.toString() !== searchParams.toString();
        }
      }

      // Don't clear filters state on reload - keep them for persistence
      // Only clear if this is a fresh navigation without saved filters
      if (!savedFilters?.searchParams) {
        clearFiltersState();
      }

      setHasRestoredFilters(true);
    }

    // 2. Fulfillment sync
    if (!hasSyncedFulfillment) {
      if (fulfillmentType === "pick_up" && pickupLocation) {
        if (params.get("location") !== pickupLocation.id) {
          params.set("location", pickupLocation.id || "");
          changed = true;
        }
        setCartLocationId(pickupLocation.id || null);
      } else if (fulfillmentType === "ship") {
        if (params.has("location")) {
          params.delete("location");
          changed = true;
        }
        setCartLocationId(null);
      }
      setHasSyncedFulfillment(true);
    }

    if (changed) {
      // Tell the "sync settled" effect above that a navigation is coming, so it
      // waits for that navigation instead of declaring the sync done early.
      syncNavPendingRef.current = true;
      setSearchParams(params, { replace: true });
    }
  }, [hasRestoredFilters, hasSyncedFulfillment, fulfillmentType, pickupLocation, searchParams, setSearchParams, setCartLocationId]);

  // Infinite scroll ref
  const loadMoreRef = useRef<HTMLDivElement>(null);
  // Debounced search - timeout ref for "search on stop typing"
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Abort controller for in-flight pagination requests
  const loadMoreAbortRef = useRef<AbortController | null>(null);

  // Pagination state, restored from the in-memory snapshot when navigating
  // back to this history entry (see usePlpPagination for the key semantics)
  const {
    products,
    setProducts,
    paging,
    setPaging,
    loadedPages,
    setLoadedPages,
    isLoadingMore,
    setIsLoadingMore,
  } = usePlpPagination(initialProducts, initialPaging, () => {
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;
  });

  const cancelPendingSearch = () => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
      searchTimeoutRef.current = null;
    }
  };

  // Current search params for API calls
  const currentSearchText = searchParams.get("q") || "";
  const currentLocationId = searchParams.get("location") || "";
  const currentProductTypeId = searchParams.get("productTypeId") || "";
  const currentMakeId = searchParams.get("makeId") || "";
  const currentModelId = searchParams.get("modelId") || "";
  const currentYear = searchParams.get("year") || "";
  const currentSubModelId = searchParams.get("subModelId") || "";

  // Persist filters from the list page only. This keeps the behavior simple:
  // the PLP is the source of truth for saved filters, while PDP/navigation
  // links only read the persisted value.
  useEffect(() => {
    if (!initialSyncComplete) return;

    const currentParams = new URLSearchParams(searchParams);
    const hasFilters = hasPersistedFilters(currentParams);

    if (hasFilters) {
      saveFiltersState(searchParams);
    } else {
      clearFiltersState();
    }
  }, [searchParams, initialSyncComplete]);

  const handleSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isControlsBusy) return;
    cancelPendingSearch();
    setIsSearchTyping(false);
    pendingSearchValueRef.current = null;
    submitSearchValue(search);
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setIsSearchTyping(true);
    cancelPendingSearch();
    searchTimeoutRef.current = setTimeout(() => {
      setIsSearchTyping(false);
      if (controlsBusyRef.current) {
        pendingSearchValueRef.current = value;
      } else {
        pendingSearchValueRef.current = null;
        submitSearchValue(value);
      }
      searchTimeoutRef.current = null;
    }, 300);
  };

  const handleSearchSuggestionSubmit = (value: string) => {
    if (isControlsBusy) return;
    cancelPendingSearch();
    setIsSearchTyping(false);
    pendingSearchValueRef.current = null;
    setSearch(value);
    submitSearchValue(value);
  };

  const handleSuggestionProductType = (productTypeId: string, name?: string) => {
    if (isControlsBusy) return;
    cancelPendingSearch();
    setIsSearchTyping(false);
    pendingSearchValueRef.current = null;
    // Reflect the picked suggestion's display name in the search input so the
    // user can see what they selected. The category filter still drives the
    // result set via `productTypeId`; the input value is purely cosmetic until
    // the user types over it (which will run a fresh free-text search).
    setSearch(name ?? "");
    const params = new URLSearchParams(searchParams);
    params.delete("q");
    if (productTypeId && productTypeId !== "all") {
      params.set("productTypeId", productTypeId);
    } else {
      params.delete("productTypeId");
    }
    setIsControlsSubmitting(true);
    setSearchParams(params);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cancelPendingSearch();
      if (loadMoreAbortRef.current) {
        loadMoreAbortRef.current.abort();
      }
    };
  }, []);

  const handleProductTypeChange = (productTypeId: string) => {
    if (isControlsBusy) return;
    cancelPendingSearch();
    const params = new URLSearchParams(searchParams);
    if (productTypeId && productTypeId !== "all") {
      params.set("productTypeId", productTypeId);
    } else {
      params.delete("productTypeId");
    }
    setIsControlsSubmitting(true);
    setSearchParams(params);
  };

  const handleMakeChange = (makeId: string) => {
    if (isControlsBusy) return;
    cancelPendingSearch();
    const params = new URLSearchParams(searchParams);
    if (makeId && makeId !== "all") {
      params.set("makeId", makeId);
    } else {
      params.delete("makeId");
    }
    params.delete("modelId");
    params.delete("year");
    params.delete("subModelId");
    setIsControlsSubmitting(true);
    setSearchParams(params);
  };

  const handleModelChange = (modelId: string) => {
    if (isControlsBusy) return;
    cancelPendingSearch();
    const params = new URLSearchParams(searchParams);
    if (modelId && modelId !== "all") {
      params.set("modelId", modelId);
    } else {
      params.delete("modelId");
    }
    params.delete("year");
    params.delete("subModelId");
    setIsControlsSubmitting(true);
    setSearchParams(params);
  };

  const handleYearChange = (year: string) => {
    if (isControlsBusy) return;
    cancelPendingSearch();
    const params = new URLSearchParams(searchParams);
    if (year && year !== "all") {
      params.set("year", year);
    } else {
      params.delete("year");
    }
    params.delete("subModelId");
    setIsControlsSubmitting(true);
    setSearchParams(params);
  };

  const handleSubModelChange = (subModelId: string) => {
    if (isControlsBusy) return;
    cancelPendingSearch();
    const params = new URLSearchParams(searchParams);
    if (subModelId && subModelId !== "all") {
      params.set("subModelId", subModelId);
    } else {
      params.delete("subModelId");
    }
    setIsControlsSubmitting(true);
    setSearchParams(params);
  };

  const hasActiveFilters = useMemo(() => {
    return !!(
      currentSearchText ||
      currentProductTypeId ||
      currentMakeId ||
      currentModelId ||
      currentYear ||
      currentSubModelId
    );
  }, [currentSearchText, currentProductTypeId, currentMakeId, currentModelId, currentYear, currentSubModelId]);

  const handleClearFilters = () => {
    if (isControlsBusy) return;
    cancelPendingSearch();
    setSearch("");
    const params = new URLSearchParams();
    // Preserve location parameter (fulfillment-based filter)
    if (currentLocationId) {
      params.set("location", currentLocationId);
    }
    setIsControlsSubmitting(true);
    setSearchParams(params);
    // Clear saved filter state since user explicitly cleared filters
    clearFiltersState();
  };

  const handleRemoveFilter = (key: string) => {
    if (isControlsBusy) return;
    cancelPendingSearch();
    const params = new URLSearchParams(searchParams);

    switch (key) {
      case "q":
        setSearch("");
        params.delete("q");
        break;
      case "productTypeId":
        params.delete("productTypeId");
        break;
      case "makeId":
        params.delete("makeId");
        params.delete("modelId");
        params.delete("year");
        params.delete("subModelId");
        break;
      case "modelId":
        params.delete("modelId");
        params.delete("year");
        params.delete("subModelId");
        break;
      case "year":
        params.delete("year");
        params.delete("subModelId");
        break;
      case "subModelId":
        params.delete("subModelId");
        break;
      default:
        break;
    }

    setIsControlsSubmitting(true);
    setSearchParams(params);
  };

  const loadMoreProducts = useCallback(async () => {
    if (!paging?.hasMore || isLoadingMore) return;

    if (loadMoreAbortRef.current) {
      loadMoreAbortRef.current.abort();
    }
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;

    setIsLoadingMore(true);

    try {
      const params = new URLSearchParams();
      if (currentSearchText) params.set("q", currentSearchText);
      if (currentLocationId) params.set("location", currentLocationId);
      if (currentProductTypeId) params.set("productTypeId", currentProductTypeId);
      if (currentMakeId) params.set("makeId", currentMakeId);
      if (currentModelId) params.set("modelId", currentModelId);
      if (currentYear) params.set("year", currentYear);
      if (currentSubModelId) params.set("subModelId", currentSubModelId);
      params.set("sortColumn", DEFAULT_SORT_COLUMN);
      params.set("sortDirection", DEFAULT_SORT_DIRECTION);
      if (paging.nextCursor) params.set("after", paging.nextCursor);
      params.set("first", "24");

      const response = await apiFetch(`/api/products?${params.toString()}`, {
        signal: controller.signal,
      });
      const data = await response.json<JsonBody>();

      if (controller.signal.aborted) return;

      if (data.error) {
        toast.error("Failed to load more products");
        return;
      }

      setProducts((prev: any[]) => [...prev, ...data.products]);
      setPaging(data.paging);
      setLoadedPages((prev) => prev + 1);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      console.error("Error loading more products:", err);
      toast.error("Failed to load more products");
    } finally {
      setIsLoadingMore(false);
    }
  }, [paging, isLoadingMore, currentSearchText, currentLocationId, currentProductTypeId, currentMakeId, currentModelId, currentYear, currentSubModelId]);

  // Infinite scroll with Intersection Observer
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry.isIntersecting && paging?.hasMore && !isLoadingMore) {
          loadMoreProducts();
        }
      },
      {
        root: null,
        rootMargin: "400px", // Start loading 400px before reaching the bottom
        threshold: 0,
      }
    );

    const currentRef = loadMoreRef.current;
    if (currentRef) {
      observer.observe(currentRef);
    }

    return () => {
      if (currentRef) {
        observer.unobserve(currentRef);
      }
    };
  }, [loadMoreProducts, paging?.hasMore, isLoadingMore]);

  return (
    <MainLayout isMobileHeaderHidden={isHeaderHidden}>
      <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-3 lg:py-4">
        {/* Page Header with Fulfillment Method */}
        {/* mb-4 so the header sits the same 16px above the filter bar that the
            filter bar sits above the grid. */}
        <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          {/* Left: Title */}
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{pageHeading}</h1>
            <p className="mt-0 lg:mt-1 text-sm text-muted-foreground">
              {products.length.toLocaleString()} products loaded
              {paging?.hasMore && (
                <span className="text-primary/70"> &bull; Scroll for more</span>
              )}
            </p>
          </div>

          {/* Right: Inline Fulfillment Method */}
          {/* p-2.5: the compact box the cart page's selector copies. */}
          <div className="w-full lg:w-[380px] p-2.5 rounded-xl border bg-card text-card-foreground shadow-sm hover:shadow-md transition-all duration-200">
            <FulfillmentSelector
              fulfillmentType={fulfillmentType}
              onFulfillmentTypeChange={(type) => {
                // Update cart store (persisted automatically)
                setFulfillmentType(type);

                // Preserve all existing filters when switching fulfillment type
                // Only update the location parameter based on fulfillment type
                const params = new URLSearchParams(searchParams);

                if (type === "pick_up" && pickupLocation) {
                  // Pickup: set location to pickup location
                  params.set("location", pickupLocation.id || "");
                  setCartLocationId(pickupLocation.id || null);
                } else if (type === "ship") {
                  // Shipping: remove location filter (show all products)
                  params.delete("location");
                  setCartLocationId(null);
                }

                setSearchParams(params);
              }}
              pickupLocation={pickupLocation}
              shippingAddresses={shippingAddresses}
              selectedShippingAddress={selectedShippingAddress}
              onShippingAddressChange={(addressId) => {
                setSelectedShippingAddressId(addressId);
              }}
              isAuthenticated={isAuthenticated}
              showAddAddress={isAuthenticated}
              refetchAddresses={refetchAddresses}
              onAddressCreated={handleAddressCreated}
              shippingEnabled={shippingEnabled}
            />
          </div>
        </div>

        {/* Mobile Search and Filters */}
        <div
          ref={filterSectionRef}
          className="mb-4 lg:mb-4 lg:hidden"
          style={isFilterSticky ? { height: mobileFilterHeight } : undefined}
        >
          <div
            ref={mobileFilterContentRef}
            className={cn(
              "space-y-4 lg:space-y-3",
              isFilterSticky && "fixed inset-x-0 top-0 z-40 border-b border-border bg-background/95 px-4 py-3 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85"
            )}
          >
            <div className="flex items-center gap-2">
              <SearchWithSuggestions
                value={search}
                onChange={handleSearchChange}
                onSubmitSearch={handleSearchSuggestionSubmit}
                onSelectProductType={handleSuggestionProductType}
                activeProductTypeId={currentProductTypeId || null}
                activeProductTypeName={selectedProductTypeLabel || undefined}
                onClearProductType={() => handleSuggestionProductType("all")}
                fetchProductTypes={fetchProductTypesForSuggestions}
                placeholder="Search products..."
                className="min-w-0 flex-1"
                inputClassName="h-11 rounded-full border-border bg-background text-base"
              />

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="secondary"
                  className="h-11 shrink-0 rounded-full px-4"
                  onClick={handleClearFilters}
                  disabled={isControlsBusy}
                >
                  Clear
                </Button>
              )}
            </div>

            <div className="-mx-3 px-3 lg:-mx-4 lg:px-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div className="flex min-w-max items-center gap-2">
                <AsyncSearchableSelect
                  fetchOptions={fetchProductTypes}
                  value={selectedProductTypeId || "all"}
                  onValueChange={handleProductTypeChange}
                  placeholder="Product Type"
                  searchPlaceholder="Search types..."
                  allOption={{ value: "all", label: "All Types" }}
                  initialLabel={initialProductTypeLabel}
                  triggerClassName="h-10 w-auto shrink-0 rounded-full border-border bg-background px-4 max-w-none"
                  disabled={isControlsBusy}
                  showClearButton={!!currentProductTypeId}
                  onClear={() => handleRemoveFilter("productTypeId")}
                  clearButtonLabel="Clear product type filter"
                />

                <AsyncSearchableSelect
                  fetchOptions={fetchMakes}
                  value={selectedMakeId || "all"}
                  onValueChange={handleMakeChange}
                  placeholder="Make"
                  searchPlaceholder="Search makes..."
                  allOption={{ value: "all", label: "All Makes" }}
                  initialLabel={initialMakeLabel}
                  triggerClassName="h-10 w-auto shrink-0 rounded-full border-border bg-background px-4 max-w-none"
                  disabled={isControlsBusy}
                  showClearButton={!!currentMakeId}
                  onClear={() => handleRemoveFilter("makeId")}
                  clearButtonLabel="Clear make filter"
                />

                <AsyncSearchableSelect
                  fetchOptions={fetchModels}
                  value={selectedModelId || "all"}
                  onValueChange={handleModelChange}
                  placeholder="Model"
                  searchPlaceholder="Search models..."
                  allOption={{ value: "all", label: "All Models" }}
                  initialLabel={initialModelLabel}
                  disabled={isControlsBusy || !selectedMakeId}
                  triggerClassName="h-10 w-auto shrink-0 rounded-full border-border bg-background px-4 max-w-none"
                  showClearButton={!!currentModelId}
                  onClear={() => handleRemoveFilter("modelId")}
                  clearButtonLabel="Clear model filter"
                />

                <SearchableSelect
                  options={[
                    { value: "all", label: "All Years" },
                    ...years.map((year: string) => ({ value: year, label: year }))
                  ]}
                  value={selectedYear || "all"}
                  onValueChange={handleYearChange}
                  placeholder="Year"
                  searchPlaceholder="Search years..."
                  disabled={isControlsBusy || !selectedModelId}
                  triggerClassName="h-10 w-auto shrink-0 rounded-full border-border bg-background px-4 max-w-none"
                  showClearButton={!!currentYear}
                  onClear={() => handleRemoveFilter("year")}
                  clearButtonLabel="Clear year filter"
                />

                <SearchableSelect
                  options={[
                    { value: "all", label: "All Sub Models" },
                    ...subModels.map((subModel: any) => ({ value: subModel.id, label: subModel.name }))
                  ]}
                  value={selectedSubModelId || "all"}
                  onValueChange={handleSubModelChange}
                  placeholder="Sub Model"
                  searchPlaceholder="Search sub models..."
                  disabled={isControlsBusy || !selectedYear}
                  triggerClassName="h-10 w-auto shrink-0 rounded-full border-border bg-background px-4 max-w-none"
                  showClearButton={!!currentSubModelId}
                  onClear={() => handleRemoveFilter("subModelId")}
                  clearButtonLabel="Clear sub model filter"
                />
              </div>
            </div>

            {showUpdateIndicators && (
              <div className="flex justify-center">
                <div className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-sm">
                  <SpinnerGap className="h-3.5 w-3.5 animate-spin" />
                  Updating results
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Desktop Search and Filters Bar */}
        <div
          ref={desktopFilterSectionRef}
          className={cn(
            "mb-4 hidden lg:block",
            isDesktopFilterSticky && "h-[72px]"
          )}
          style={isDesktopFilterSticky ? { height: desktopFilterHeight || 72 } : undefined}
        >
          <div
            ref={desktopFilterContentRef}
            className={cn(
              "hidden lg:block",
              isDesktopFilterSticky
                ? "fixed inset-x-0 top-0 z-40 w-full rounded-none border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85 px-4 py-3 shadow-md"
                : "bg-card text-card-foreground rounded-xl border p-4 shadow-sm"
            )}
          >
            {/* Same max width as the page wrapper, so the stuck bar's controls
                stay in line with the grid underneath it. */}
            <div className="mx-auto w-full max-w-7xl flex flex-nowrap items-center gap-2 xl:gap-3">
              <SearchWithSuggestions
                value={search}
                onChange={handleSearchChange}
                onSubmitSearch={handleSearchSuggestionSubmit}
                onSelectProductType={handleSuggestionProductType}
                activeProductTypeId={currentProductTypeId || null}
                activeProductTypeName={selectedProductTypeLabel || undefined}
                onClearProductType={() => handleSuggestionProductType("all")}
                fetchProductTypes={fetchProductTypesForSuggestions}
                placeholder="Search products..."
                // max-w-lg + mr-auto: on wide screens the search grew to fill
                // every spare pixel (~530px) and dwarfed the filters. Capped at
                // 512px; mr-auto parks any leftover space between search and
                // the filter group so the selects stay flush with the card's
                // right edge instead of leaving a dead gap after them.
                className="min-w-[140px] max-w-lg flex-[1_1_140px] mr-auto lg:min-w-[180px]"
                inputClassName="h-10 border-border bg-input/30 text-sm"
              />

              <div className="flex shrink-0 items-center gap-1.5">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Tag className="h-4 w-4" />
                  <span className="hidden text-sm font-medium xl:inline">Type:</span>
                </div>
                <AsyncSearchableSelect
                  fetchOptions={fetchProductTypes}
                  value={selectedProductTypeId || "all"}
                  onValueChange={handleProductTypeChange}
                  placeholder="All Types"
                  searchPlaceholder="Search types..."
                  allOption={{ value: "all", label: "All Types" }}
                  initialLabel={initialProductTypeLabel}
                  triggerClassName="w-24 lg:w-28 xl:w-36 2xl:w-44"
                  disabled={isControlsBusy}
                />
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Car className="h-4 w-4" />
                  <span className="hidden text-sm font-medium xl:inline">Vehicle:</span>
                </div>
                <AsyncSearchableSelect
                  fetchOptions={fetchMakes}
                  value={selectedMakeId || "all"}
                  onValueChange={handleMakeChange}
                  placeholder="All Makes"
                  searchPlaceholder="Search makes..."
                  allOption={{ value: "all", label: "All Makes" }}
                  initialLabel={initialMakeLabel}
                  triggerClassName="w-[88px] lg:w-[104px] xl:w-32 2xl:w-36"
                  disabled={isControlsBusy}
                />
              </div>

              <AsyncSearchableSelect
                fetchOptions={fetchModels}
                value={selectedModelId || "all"}
                onValueChange={handleModelChange}
                placeholder="All Models"
                searchPlaceholder="Search models..."
                allOption={{ value: "all", label: "All Models" }}
                initialLabel={initialModelLabel}
                disabled={isControlsBusy || !selectedMakeId}
                triggerClassName="w-[88px] lg:w-[104px] xl:w-32 2xl:w-36"
              />

              <SearchableSelect
                options={[
                  { value: "all", label: "All Years" },
                  ...years.map((year: string) => ({ value: year, label: year }))
                ]}
                value={selectedYear || "all"}
                onValueChange={handleYearChange}
                placeholder="Year"
                searchPlaceholder="Search years..."
                disabled={isControlsBusy || !selectedModelId}
                // xl:w-32/2xl:w-36 match the Makes and Models triggers: the old
                // xl:w-28 cap truncated "All Years" to "All Yea…" on wide screens.
                triggerClassName="w-20 lg:w-24 xl:w-32 2xl:w-36"
              />

              <SearchableSelect
                options={[
                  { value: "all", label: "All Sub Models" },
                  ...subModels.map((subModel: any) => ({ value: subModel.id, label: subModel.name }))
                ]}
                value={selectedSubModelId || "all"}
                onValueChange={handleSubModelChange}
                placeholder="Sub Model"
                searchPlaceholder="Search sub models..."
                disabled={isControlsBusy || !selectedYear}
                triggerClassName="w-[92px] lg:w-[108px] xl:w-36 2xl:w-40"
              />

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-muted-foreground transition-all hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30"
                  title="Clear filters"
                  disabled={isControlsBusy}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Error State */}
        {error && (
          <div className="mb-8 flex items-center gap-3 rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-destructive">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-destructive/15">
              <SpinnerGap className="h-4 w-4" />
            </div>
            <p className="text-sm font-medium">{error}</p>
          </div>
        )}

        {/* Product Grid */}
        <ProductGrid
          products={products}
          isFiltering={showUpdateIndicators && isFilterLoading}
          isLoadingMore={isLoadingMore}
          layout={layoutMode}
        />

        {/* Infinite Scroll Trigger */}
        <div ref={loadMoreRef} className="mt-8 flex justify-center py-8">
          {!paging?.hasMore && products.length > 0 && (
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm text-muted-foreground backdrop-blur-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-primary/60" />
              All {products.length.toLocaleString()} products loaded
            </div>
          )}
        </div>

        {/* Scroll to top floating indicator */}
        {loadedPages > 2 && (
          <div className="fixed bottom-6 right-6 z-40">
            <Button
              size="sm"
              className="rounded-full shadow-lg shadow-primary/20 backdrop-blur-sm hover:shadow-xl hover:shadow-primary/30 transition-all duration-200"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            >
              ↑ Back to top
            </Button>
          </div>
        )}

        {/* Fixed Cart Button - Bottom Center (Desktop) / Bottom Left (Mobile - to avoid layout toggle) */}
        {!isEmpty && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 hidden lg:block">
            <Button
              className={`shadow-xl shadow-primary/20 backdrop-blur-sm bg-primary hover:bg-primary/90 text-primary-foreground h-12 px-5 rounded-full flex items-center gap-3 transition-all duration-300 hover:shadow-2xl hover:shadow-primary/30 ${isCartAnimating ? 'scale-105' : 'scale-100'}`}
              onClick={() => navigate("/cart")}
            >
              <ShoppingCart className="h-5 w-5" weight="fill" />
              <div className="flex flex-col items-start leading-tight">
                <span className="font-semibold text-sm">View Cart</span>
                <span className="text-xs text-primary-foreground/70 -mt-0.5">
                  {totalItems} {totalItems === 1 ? 'item' : 'items'}
                </span>
              </div>
              <CaretRight className="h-5 w-5 text-primary-foreground/60" weight="bold" />
            </Button>
          </div>
        )}

        {/* Mobile Cart Button - Bottom Left (to avoid layout toggle on right) */}
        {!isEmpty && (
          <div className="fixed bottom-6 left-6 z-40 lg:hidden">
            <Button
              size="icon"
              className={`h-13 w-13 rounded-full shadow-xl shadow-primary/25 backdrop-blur-sm bg-primary hover:bg-primary/90 text-primary-foreground transition-all duration-300 hover:shadow-2xl hover:shadow-primary/35 ${isCartAnimating ? 'scale-110' : 'scale-100'}`}
              onClick={() => navigate("/cart")}
              aria-label={`View Cart - ${totalItems} items`}
            >
              <div className="relative">
                <ShoppingCart className="h-5 w-5" weight="fill" />
                {totalItems > 0 && (
                  <span className="absolute -top-2.5 -right-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-[10px] font-bold text-background ring-2 ring-primary">
                    {totalItems > 9 ? '9+' : totalItems}
                  </span>
                )}
              </div>
            </Button>
          </div>
        )}

        {/*
        <div className="fixed right-4 top-[82%] z-40 -translate-y-1/2 md:right-6 md:top-[78%]">
          <Button
            type="button"
            variant="outline"
            className="h-10 rounded-full border-border bg-background/95 px-3 text-sm font-medium text-foreground shadow-lg backdrop-blur-sm transition-all hover:bg-background"
            onClick={() => setLayoutMode(isListView ? 'vertical' : 'horizontal')}
            aria-label={isListView ? "Switch to grid view" : "Switch to list view"}
          >
            {isListView ? (
              <>
                <SquaresFour className="h-4 w-4" weight="fill" />
                <span>Grid</span>
              </>
            ) : (
              <>
                <List className="h-4 w-4" weight="fill" />
                <span>List</span>
              </>
            )}
          </Button>
        </div>
        */}

      </div>
    </MainLayout>
  );
}
