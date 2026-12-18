import { create } from "zustand";

interface SearchState {
  query: string;
  isOpen: boolean;
  recentSearches: string[];

  // Actions
  setQuery: (query: string) => void;
  setOpen: (open: boolean) => void;
  addRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;
}

const MAX_RECENT_SEARCHES = 5;

export const useSearchStore = create<SearchState>((set, get) => ({
  // Initial state
  query: "",
  isOpen: false,
  recentSearches: [],

  // Set search query
  setQuery: (query: string) => {
    set({ query });
  },

  // Toggle search open state
  setOpen: (open: boolean) => {
    set({ isOpen: open });
  },

  // Add to recent searches
  addRecentSearch: (query: string) => {
    const { recentSearches } = get();
    const trimmedQuery = query.trim();

    if (!trimmedQuery) return;

    // Remove if already exists, then add to front
    const filtered = recentSearches.filter((s) => s !== trimmedQuery);
    const updated = [trimmedQuery, ...filtered].slice(0, MAX_RECENT_SEARCHES);

    set({ recentSearches: updated });
  },

  // Clear recent searches
  clearRecentSearches: () => {
    set({ recentSearches: [] });
  },
}));
