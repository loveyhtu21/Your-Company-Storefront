export const PRODUCTS_FILTERS_STORAGE_KEY = "skutally_products_filters";

export interface PersistedProductsFiltersState {
  searchParams: string;
  timestamp: number;
}

export function loadPersistedProductsFiltersState(): PersistedProductsFiltersState | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const stored = localStorage.getItem(PRODUCTS_FILTERS_STORAGE_KEY);
    if (!stored) {
      return null;
    }

    return JSON.parse(stored) as PersistedProductsFiltersState;
  } catch {
    return null;
  }
}
