import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ClockCounterClockwise, FunnelSimple, MagnifyingGlass, Tag, X } from "@phosphor-icons/react";
import { Input } from "~/components/ui/input";
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList,
} from "~/components/ui/command";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "~/components/ui/popover";
import { cn } from "~/lib/utils";
import suggestionsData from "../../../mocks/search/suggestions.json";

type ProductTypeSuggestion = {
  id: string;
  name: string;
};

interface SearchWithSuggestionsProps {
  value: string;
  onChange: (value: string) => void;
  onSubmitSearch: (value: string) => void;
  onSelectProductType: (productTypeId: string, name?: string) => void;
  activeProductTypeId?: string | null;
  activeProductTypeName?: string;
  onClearProductType?: () => void;
  /**
   * Static product-type list. Used when `fetchProductTypes` is not provided.
   * Defaults to a bundled mock dataset.
   */
  productTypes?: ProductTypeSuggestion[];
  /**
   * Async fetcher for product types. When provided, the component fetches on
   * focus and on (debounced) query change, ignoring `productTypes`. Use this
   * to wire the dropdown to a real backend so clicks return real IDs.
   */
  fetchProductTypes?: (query: string) => Promise<ProductTypeSuggestion[]>;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  maxResults?: number;
  ariaLabel?: string;
}

type SuggestionItem =
  | { kind: "clearFilter"; value: string; domId: string; productType: ProductTypeSuggestion }
  | { kind: "search"; value: string; domId: string }
  | { kind: "recent"; value: string; domId: string; query: string }
  | { kind: "productType"; value: string; domId: string; productType: ProductTypeSuggestion }
  | { kind: "showMore"; value: string; domId: string; hiddenCount: number };

const DEFAULT_PRODUCT_TYPES: ProductTypeSuggestion[] = (suggestionsData.productTypes || []) as ProductTypeSuggestion[];
const SEARCH_ROW_VALUE = "__search__";
const NAME_SEPARATOR = " > ";
const RECENT_SEARCHES_KEY = "skutally-recent-searches";
const MAX_RECENT = 5;

function parseProductTypeName(name: string): { leaf: string; parent: string | null } {
  const idx = name.lastIndexOf(NAME_SEPARATOR);
  if (idx === -1) return { leaf: name, parent: null };
  return { leaf: name.slice(idx + NAME_SEPARATOR.length), parent: name.slice(0, idx) };
}

function loadRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string" && x.length > 0).slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function saveRecentSearches(values: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(values));
  } catch {
    // ignore quota / private-mode errors
  }
}

function pushRecentSearch(existing: string[], query: string): string[] {
  const trimmed = query.trim();
  if (!trimmed) return existing;
  const lower = trimmed.toLowerCase();
  const deduped = existing.filter((x) => x.toLowerCase() !== lower);
  return [trimmed, ...deduped].slice(0, MAX_RECENT);
}

const WORD_SPLIT_REGEX = /[\s,/&>()-]+/;
const WORD_BOUNDARY_REGEX = /[a-z0-9]+/g;

function tokenize(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

function fuzzyThreshold(token: string): number {
  if (token.length <= 3) return 0;
  if (token.length <= 6) return 1;
  return 2;
}

// Bounded Levenshtein — returns `threshold + 1` as soon as it's certain the
// distance exceeds the threshold, so most pairs short-circuit quickly.
function levenshtein(a: string, b: string, threshold: number): number {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (Math.abs(al - bl) > threshold) return threshold + 1;
  if (al === 0) return bl;
  if (bl === 0) return al;

  let prev = new Array<number>(bl + 1);
  let curr = new Array<number>(bl + 1);
  for (let j = 0; j <= bl; j++) prev[j] = j;

  for (let i = 1; i <= al; i++) {
    curr[0] = i;
    let rowMin = i;
    for (let j = 1; j <= bl; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      const v = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      curr[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > threshold) return threshold + 1;
    [prev, curr] = [curr, prev];
  }
  return prev[bl];
}

function acronymOf(text: string): string {
  return text
    .toLowerCase()
    .split(WORD_SPLIT_REGEX)
    .filter(Boolean)
    .map((w) => w[0])
    .join("");
}

function findWordPositions(lowerText: string): Array<{ word: string; start: number; end: number }> {
  const out: Array<{ word: string; start: number; end: number }> = [];
  const re = new RegExp(WORD_BOUNDARY_REGEX.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(lowerText)) !== null) {
    out.push({ word: m[0], start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function findTokenRanges(text: string, token: string): Array<[number, number]> {
  const lower = text.toLowerCase();
  const ranges: Array<[number, number]> = [];
  let i = 0;
  while (i < lower.length) {
    const idx = lower.indexOf(token, i);
    if (idx === -1) break;
    ranges.push([idx, idx + token.length]);
    i = idx + token.length;
  }
  if (ranges.length > 0) return ranges;

  const threshold = fuzzyThreshold(token);
  if (threshold === 0) return [];
  let best: { start: number; end: number; distance: number } | null = null;
  for (const w of findWordPositions(lower)) {
    const d = levenshtein(token, w.word, threshold);
    if (d <= threshold && (!best || d < best.distance)) {
      best = { start: w.start, end: w.end, distance: d };
    }
  }
  return best ? [[best.start, best.end]] : [];
}

function highlightTokens(text: string, query: string): Array<{ text: string; match: boolean }> {
  const tokens = tokenize(query);
  if (tokens.length === 0) return [{ text, match: false }];
  const ranges: Array<[number, number]> = [];
  for (const t of tokens) ranges.push(...findTokenRanges(text, t));
  if (ranges.length === 0) return [{ text, match: false }];
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [start, end] of ranges) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  const out: Array<{ text: string; match: boolean }> = [];
  let prev = 0;
  for (const [start, end] of merged) {
    if (start > prev) out.push({ text: text.slice(prev, start), match: false });
    out.push({ text: text.slice(start, end), match: true });
    prev = end;
  }
  if (prev < text.length) out.push({ text: text.slice(prev), match: false });
  return out;
}

function scoreToken(
  token: string,
  leafWords: string[],
  leafLower: string,
  fullWords: string[],
  fullLower: string,
  leafAcronym: string,
  fullAcronym: string,
): number | null {
  if (leafWords.includes(token)) return 80;
  if (leafWords.some((w) => w.startsWith(token))) return 50;
  if (leafLower.includes(token)) return 25;
  if (fullWords.some((w) => w.startsWith(token))) return 15;
  if (fullLower.includes(token)) return 5;

  // Acronym match (e.g. "ac" → "Air conditioning compressor" via leafAcronym "acc").
  // Only meaningful for 2+ char tokens; 1-char tokens would match everything.
  if (token.length >= 2) {
    if (leafAcronym.startsWith(token)) return 35;
    if (leafAcronym.includes(token)) return 18;
    if (fullAcronym.startsWith(token)) return 12;
    if (fullAcronym.includes(token)) return 6;
  }

  const threshold = fuzzyThreshold(token);
  if (threshold === 0) return null;

  let bestLeaf = threshold + 1;
  for (const w of leafWords) {
    const d = levenshtein(token, w, threshold);
    if (d < bestLeaf) bestLeaf = d;
    if (bestLeaf === 0) break;
  }
  if (bestLeaf <= threshold) return Math.max(8, 30 - bestLeaf * 10);

  let bestFull = threshold + 1;
  for (const w of fullWords) {
    const d = levenshtein(token, w, threshold);
    if (d < bestFull) bestFull = d;
    if (bestFull === 0) break;
  }
  if (bestFull <= threshold) return Math.max(3, 15 - bestFull * 5);

  return null;
}

function scoreMatch(name: string, query: string): number | null {
  const tokens = tokenize(query);
  if (tokens.length === 0) return 0;

  const fullLower = name.toLowerCase();
  const { leaf } = parseProductTypeName(name);
  const leafLower = leaf.toLowerCase();
  const leafWords = leafLower.split(WORD_SPLIT_REGEX).filter(Boolean);
  const fullWords = fullLower.split(WORD_SPLIT_REGEX).filter(Boolean);
  const leafAcronym = acronymOf(leaf);
  const fullAcronym = acronymOf(name);
  const queryLower = query.trim().toLowerCase();

  let score = 0;
  if (leafLower === queryLower) score += 1000;
  if (leafLower.startsWith(queryLower)) score += 500;
  else if (fullLower.startsWith(queryLower)) score += 200;
  if (leafAcronym === queryLower) score += 300;

  for (const t of tokens) {
    const s = scoreToken(t, leafWords, leafLower, fullWords, fullLower, leafAcronym, fullAcronym);
    if (s === null) return null;
    score += s;
  }

  // Prefer shorter / more specific names when scores tie at the bonus level.
  score -= leafLower.length * 0.1;
  return score;
}

function GroupHeading({ label, count }: { label: string; count: number }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="truncate uppercase tracking-wide">{label}</span>
      <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
        {count}
      </span>
    </div>
  );
}

function ProductTypeRow({
  item,
  query,
  onSelect,
  hideParent = false,
  isActive = false,
}: {
  item: Extract<SuggestionItem, { kind: "productType" }>;
  query: string;
  onSelect: () => void;
  hideParent?: boolean;
  isActive?: boolean;
}) {
  const { leaf, parent } = parseProductTypeName(item.productType.name);
  const leafParts = highlightTokens(leaf, query);
  return (
    <CommandItem
      id={item.domId}
      value={item.value}
      onSelect={onSelect}
      aria-current={isActive ? "true" : undefined}
      className={cn("gap-3", isActive && "bg-primary/5")}
    >
      {isActive ? (
        <Check weight="bold" className="text-primary" />
      ) : (
        <Tag className="text-muted-foreground" />
      )}
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate font-medium">
          {leafParts.map((part, idx) =>
            part.match ? (
              <span key={idx} className="font-semibold text-primary">
                {part.text}
              </span>
            ) : (
              <span key={idx}>{part.text}</span>
            )
          )}
        </span>
        {!hideParent && parent && (
          <span className="truncate text-[11px] text-muted-foreground">{parent}</span>
        )}
      </span>
      {isActive && (
        <span className="ml-auto shrink-0 rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
          Active
        </span>
      )}
    </CommandItem>
  );
}

export function SearchWithSuggestions({
  value,
  onChange,
  onSubmitSearch,
  onSelectProductType,
  activeProductTypeId,
  activeProductTypeName,
  onClearProductType,
  productTypes,
  fetchProductTypes,
  placeholder = "Search products...",
  className,
  inputClassName,
  maxResults = 8,
  ariaLabel = "Search products",
}: SearchWithSuggestionsProps) {
  const [open, setOpen] = useState(false);
  const [activeValue, setActiveValue] = useState<string>("");
  // Whether the shopper moved the highlight themselves. The list always keeps
  // one row highlighted so the arrow keys have somewhere to start, which is not
  // the same as having chosen it: Enter must only "select" (the footer's ↵ hint)
  // once ↑↓ has been used. Without this, an untouched list hands Enter its first
  // row, so clearing the box and pressing Enter re-ran the top recent search.
  const [activeFromUser, setActiveFromUser] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [showAllResults, setShowAllResults] = useState(false);
  const [fetchedProductTypes, setFetchedProductTypes] = useState<ProductTypeSuggestion[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const effectiveProductTypes = fetchProductTypes
    ? fetchedProductTypes
    : (productTypes ?? DEFAULT_PRODUCT_TYPES);
  const reactId = useId();
  const listboxId = `${reactId}-listbox`;

  const trimmedValue = value.trim();
  const hasQuery = trimmedValue.length > 0;

  // Load persisted recents after mount — avoids SSR hydration mismatch.
  useEffect(() => {
    setRecentSearches(loadRecentSearches());
  }, []);

  // Debounced backend fetch for product-type suggestions. Skipped when no
  // fetcher prop is provided (component falls back to static list / mock).
  useEffect(() => {
    if (!fetchProductTypes) return;
    const controller = new AbortController();
    const delay = trimmedValue ? 200 : 0;
    const timeoutId = setTimeout(async () => {
      try {
        const result = await fetchProductTypes(trimmedValue);
        if (!controller.signal.aborted) setFetchedProductTypes(result);
      } catch {
        // Keep previous results on error.
      }
    }, delay);
    return () => {
      controller.abort();
      clearTimeout(timeoutId);
    };
  }, [trimmedValue, fetchProductTypes]);

  // Cross-tab sync: when another tab adds/removes a recent search, mirror it.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handler = (e: StorageEvent) => {
      if (e.key !== RECENT_SEARCHES_KEY) return;
      setRecentSearches(loadRecentSearches());
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }, []);

  // A new query means the previous "Show more" expansion no longer applies.
  useEffect(() => {
    setShowAllResults(false);
  }, [trimmedValue]);

  const allProductTypeMatches = useMemo(() => {
    if (!trimmedValue) {
      return effectiveProductTypes.filter((pt) => !pt.name.includes(NAME_SEPARATOR));
    }
    const scored: Array<{ pt: ProductTypeSuggestion; score: number }> = [];
    for (const pt of effectiveProductTypes) {
      const s = scoreMatch(pt.name, trimmedValue);
      if (s !== null) scored.push({ pt, score: s });
    }
    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.pt.name.localeCompare(b.pt.name);
    });
    return scored.map((s) => s.pt);
  }, [trimmedValue, effectiveProductTypes]);

  const productTypeMatches = useMemo(
    () => (showAllResults ? allProductTypeMatches : allProductTypeMatches.slice(0, maxResults)),
    [allProductTypeMatches, showAllResults, maxResults],
  );

  const hiddenMatchCount = allProductTypeMatches.length - productTypeMatches.length;

  const visibleRecentSearches = useMemo(() => {
    if (hasQuery) return [];
    return recentSearches.slice(0, MAX_RECENT);
  }, [hasQuery, recentSearches]);

  const activeProductType = useMemo(() => {
    if (!activeProductTypeId) return null;
    const found = effectiveProductTypes.find((pt) => pt.id === activeProductTypeId);
    if (found) return found;
    // Active id may not be in the currently-fetched window — fall back to
    // the server-resolved label provided by the parent, if any.
    if (activeProductTypeName) {
      return { id: activeProductTypeId, name: activeProductTypeName };
    }
    return null;
  }, [activeProductTypeId, activeProductTypeName, effectiveProductTypes]);

  const canClearFilter = Boolean(activeProductType && onClearProductType);

  const items = useMemo<SuggestionItem[]>(() => {
    const list: SuggestionItem[] = [];
    if (canClearFilter && activeProductType) {
      list.push({
        kind: "clearFilter",
        value: "__clear_filter__",
        domId: `${reactId}-clear-filter`,
        productType: activeProductType,
      });
    }
    if (hasQuery) {
      list.push({ kind: "search", value: SEARCH_ROW_VALUE, domId: `${reactId}-search` });
    } else {
      visibleRecentSearches.forEach((q, i) => {
        list.push({
          kind: "recent",
          value: `__recent__${i}__${q}`,
          domId: `${reactId}-recent-${i}`,
          query: q,
        });
      });
    }
    productTypeMatches.forEach((pt) => {
      list.push({
        kind: "productType",
        value: pt.id,
        domId: `${reactId}-pt-${pt.id}`,
        productType: pt,
      });
    });
    if (hiddenMatchCount > 0) {
      list.push({
        kind: "showMore",
        value: "__show_more__",
        domId: `${reactId}-show-more`,
        hiddenCount: hiddenMatchCount,
      });
    }
    return list;
  }, [
    canClearFilter,
    activeProductType,
    hasQuery,
    productTypeMatches,
    visibleRecentSearches,
    hiddenMatchCount,
    reactId,
  ]);

  const hasItems = items.length > 0;

  useEffect(() => {
    if (!hasItems) {
      setActiveValue("");
      setActiveFromUser(false);
      return;
    }
    setActiveValue((prev) => {
      if (prev && items.some((item) => item.value === prev)) return prev;
      // Falling back to the first row is the component's own doing, not the
      // shopper's, so the highlight stops counting as a choice.
      setActiveFromUser(false);
      return items[0].value;
    });
  }, [items, hasItems]);

  // Editing the query abandons whatever row was highlighted for the old one.
  useEffect(() => {
    setActiveFromUser(false);
  }, [value]);

  // Global hotkey: Cmd/Ctrl+K from anywhere, "/" when not already editing.
  // Hidden instances no-op because .focus() is ignored on display:none elements.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const input = inputRef.current;
      if (!input) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.focus();
        input.select();
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const isEditing =
          target?.tagName === "INPUT" ||
          target?.tagName === "TEXTAREA" ||
          target?.isContentEditable;
        if (!isEditing) {
          e.preventDefault();
          input.focus();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Keep keyboard-active item visible inside the scrollable list — the input
  // is outside cmdk's tree, so cmdk's built-in scroll behavior doesn't apply.
  const activeItem = items.find((i) => i.value === activeValue);
  const activeDescendantId = open && activeItem ? activeItem.domId : undefined;

  useEffect(() => {
    if (!activeDescendantId) return;
    const el = document.getElementById(activeDescendantId);
    el?.scrollIntoView({ block: "nearest" });
  }, [activeDescendantId]);

  const persistRecent = (query: string) => {
    setRecentSearches((prev) => {
      const updated = pushRecentSearch(prev, query);
      saveRecentSearches(updated);
      return updated;
    });
  };

  const removeRecent = (query: string) => {
    setRecentSearches((prev) => {
      const updated = prev.filter((x) => x !== query);
      saveRecentSearches(updated);
      return updated;
    });
  };

  const clearAllRecent = () => {
    setRecentSearches([]);
    saveRecentSearches([]);
  };

  const submitSearch = (overrideQuery?: string) => {
    const query = (overrideQuery ?? trimmedValue).trim();
    if (query) persistRecent(query);
    onSubmitSearch(query);
    setOpen(false);
    inputRef.current?.blur();
  };

  const selectProductType = (productType: ProductTypeSuggestion) => {
    // Forward the display name so the parent can echo it back into the
    // search input — gives the user visual confirmation of what they picked.
    onSelectProductType(productType.id, productType.name);
    setOpen(false);
    inputRef.current?.blur();
  };

  const selectRecent = (query: string) => {
    onChange(query);
    submitSearch(query);
  };

  const clearActiveFilter = () => {
    onClearProductType?.();
    setOpen(false);
    inputRef.current?.blur();
  };

  const activate = (val: string) => {
    const item = items.find((i) => i.value === val);
    if (!item) return;
    if (item.kind === "clearFilter") {
      clearActiveFilter();
    } else if (item.kind === "search") {
      submitSearch();
    } else if (item.kind === "recent") {
      selectRecent(item.query);
    } else if (item.kind === "showMore") {
      setShowAllResults(true);
    } else {
      selectProductType(item.productType);
    }
  };

  const moveActive = (direction: 1 | -1) => {
    if (items.length === 0) return;
    const currentIdx = items.findIndex((i) => i.value === activeValue);
    const nextIdx =
      currentIdx === -1
        ? direction === 1
          ? 0
          : items.length - 1
        : (currentIdx + direction + items.length) % items.length;
    setActiveValue(items[nextIdx].value);
    setActiveFromUser(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      moveActive(1);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      moveActive(-1);
      return;
    }
    if (e.key === "Home" && open && items.length > 0) {
      e.preventDefault();
      setActiveValue(items[0].value);
      setActiveFromUser(true);
      return;
    }
    if (e.key === "End" && open && items.length > 0) {
      e.preventDefault();
      setActiveValue(items[items.length - 1].value);
      setActiveFromUser(true);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      // Only a highlight the shopper moved to counts as a selection. On an
      // untouched list Enter searches what is typed, which is what the empty
      // box needs (submit nothing, clear the query) and what the "Press Enter
      // to search products" hint promises.
      if (open && activeValue && activeFromUser) {
        activate(activeValue);
      } else {
        submitSearch();
      }
      return;
    }
    // Shift+Backspace removes the active recent search.
    if (e.key === "Backspace" && e.shiftKey && open) {
      const item = items.find((i) => i.value === activeValue);
      if (item?.kind === "recent") {
        e.preventDefault();
        removeRecent(item.query);
        return;
      }
    }
    if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        setOpen(false);
      } else if (value) {
        // Popover already closed — second press clears the input.
        e.preventDefault();
        onChange("");
      }
    }
  };

  const clearSearch = () => {
    onChange("");
    // Clicking the X is an explicit reset — also clear the active category
    // filter so the user starts from a clean slate (matches their intent of
    // dismissing what they just picked).
    if (activeProductTypeId && onClearProductType) {
      onClearProductType();
    }
    // Dismiss the popover and drop focus, so the next click on the input
    // is a fresh focus event (which fires `onFocus` → reopens the dropdown).
    setOpen(false);
    inputRef.current?.blur();
  };

  const clearFilterItem = items.find((i) => i.kind === "clearFilter") as
    | Extract<SuggestionItem, { kind: "clearFilter" }>
    | undefined;
  const showMoreItem = items.find((i) => i.kind === "showMore") as
    | Extract<SuggestionItem, { kind: "showMore" }>
    | undefined;
  const searchItem = items.find((i) => i.kind === "search");
  const recentItems = items.filter((i) => i.kind === "recent") as Extract<
    SuggestionItem,
    { kind: "recent" }
  >[];
  const productTypeItems = items.filter((i) => i.kind === "productType") as Extract<
    SuggestionItem,
    { kind: "productType" }
  >[];

  // When matches span multiple parent categories, render them in per-parent
  // groups so the user can mentally scan by section. Single-parent results
  // stay flat under one "Categories" / "Browse categories" heading.
  const productTypeGroups = useMemo(() => {
    const groups: Array<{
      key: string;
      heading: string | null;
      items: Extract<SuggestionItem, { kind: "productType" }>[];
    }> = [];
    const indexByKey = new Map<string, number>();
    for (const item of productTypeItems) {
      const { parent } = parseProductTypeName(item.productType.name);
      const key = parent ?? "__top__";
      const existing = indexByKey.get(key);
      if (existing === undefined) {
        indexByKey.set(key, groups.length);
        groups.push({ key, heading: parent, items: [item] });
      } else {
        groups[existing].items.push(item);
      }
    }
    return groups;
  }, [productTypeItems]);

  const shouldGroupByParent = hasQuery && productTypeGroups.length >= 2;
  const showNoCategoryMatches = hasQuery && productTypeItems.length === 0;

  return (
    <Popover open={open && hasItems} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className={cn("relative", className)}>
          <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label={ariaLabel}
            aria-expanded={open && hasItems}
            aria-autocomplete="list"
            aria-controls={listboxId}
            aria-activedescendant={activeDescendantId}
            placeholder={placeholder}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              if (!open) setOpen(true);
            }}
            onClick={() => setOpen(true)}
            onFocus={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            className={cn("pl-10 pr-10", inputClassName)}
          />
          {value ? (
            <button
              type="button"
              aria-label="Clear search"
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onClick={clearSearch}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground sm:block"
            >
              /
            </kbd>
          )}
        </div>
      </PopoverAnchor>

      <PopoverContent
        align="start"
        sideOffset={6}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        className="w-auto overflow-hidden p-0"
        style={{
          width: "var(--radix-popper-anchor-width)",
          maxHeight: "var(--radix-popover-content-available-height)",
        }}
      >
        <Command shouldFilter={false} value={activeValue} onValueChange={setActiveValue}>
          <CommandList
            id={listboxId}
            className="max-h-[min(calc(var(--radix-popover-content-available-height)-1rem),360px)]"
          >
            {!hasItems && (
              <div className="px-3 py-6 text-center text-sm text-muted-foreground">
                No suggestions.
              </div>
            )}

            {clearFilterItem && (
              <CommandGroup heading={<GroupHeading label="Active filter" count={1} />}>
                <CommandItem
                  key={clearFilterItem.value}
                  id={clearFilterItem.domId}
                  value={clearFilterItem.value}
                  onSelect={clearActiveFilter}
                  className="gap-3"
                >
                  <FunnelSimple weight="fill" className="text-primary" />
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="truncate font-medium">
                      {parseProductTypeName(clearFilterItem.productType.name).leaf}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Currently filtering — select to clear
                    </span>
                  </span>
                  <span className="ml-auto flex shrink-0 items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    <X className="h-3 w-3" /> Clear
                  </span>
                </CommandItem>
              </CommandGroup>
            )}

            {searchItem && (
              <CommandGroup heading="Search">
                <CommandItem
                  key={searchItem.value}
                  id={searchItem.domId}
                  value={searchItem.value}
                  onSelect={() => submitSearch()}
                  className="gap-3"
                >
                  <MagnifyingGlass className="text-muted-foreground" />
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="truncate font-medium">
                      Search for <span className="font-semibold">&ldquo;{trimmedValue}&rdquo;</span>
                    </span>
                    <span className="text-[11px] text-muted-foreground">Free-text search</span>
                  </span>
                  <span className="ml-auto shrink-0 rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    ENTER
                  </span>
                </CommandItem>
              </CommandGroup>
            )}

            {recentItems.length > 0 && (
              <CommandGroup
                heading={
                  <div className="flex items-center justify-between">
                    <span>Recent searches</span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={clearAllRecent}
                      className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground"
                    >
                      Clear all
                    </button>
                  </div>
                }
              >
                {recentItems.map((item) => (
                  <CommandItem
                    key={item.value}
                    id={item.domId}
                    value={item.value}
                    onSelect={() => selectRecent(item.query)}
                    className="group gap-3"
                  >
                    <ClockCounterClockwise className="text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate font-medium">{item.query}</span>
                    <button
                      type="button"
                      aria-label={`Remove "${item.query}" from recent searches`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeRecent(item.query);
                      }}
                      className="ml-auto shrink-0 rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {productTypeItems.length > 0 && shouldGroupByParent &&
              productTypeGroups.map((group) => (
                <CommandGroup
                  key={group.key}
                  heading={
                    <GroupHeading
                      label={group.heading ?? "Top-level"}
                      count={group.items.length}
                    />
                  }
                >
                  {group.items.map((item) => (
                    <ProductTypeRow
                      key={item.value}
                      item={item}
                      query={trimmedValue}
                      onSelect={() => selectProductType(item.productType)}
                      hideParent
                      isActive={item.productType.id === activeProductTypeId}
                    />
                  ))}
                </CommandGroup>
              ))}

            {productTypeItems.length > 0 && !shouldGroupByParent && (
              <CommandGroup
                heading={
                  <GroupHeading
                    label={hasQuery ? "Categories" : "Browse categories"}
                    count={productTypeItems.length}
                  />
                }
              >
                {productTypeItems.map((item) => (
                  <ProductTypeRow
                    key={item.value}
                    item={item}
                    query={trimmedValue}
                    onSelect={() => selectProductType(item.productType)}
                    isActive={item.productType.id === activeProductTypeId}
                  />
                ))}
              </CommandGroup>
            )}

            {showMoreItem && (
              <CommandGroup>
                <CommandItem
                  id={showMoreItem.domId}
                  value={showMoreItem.value}
                  onSelect={() => setShowAllResults(true)}
                  className="justify-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  Show {showMoreItem.hiddenCount} more{" "}
                  {showMoreItem.hiddenCount === 1 ? "match" : "matches"}
                </CommandItem>
              </CommandGroup>
            )}

            {showNoCategoryMatches && (
              <div className="flex items-start gap-2 px-3 py-3 text-[11px] text-muted-foreground">
                <MagnifyingGlass className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span>
                  No matching categories for{" "}
                  <span className="font-medium text-foreground">&ldquo;{trimmedValue}&rdquo;</span>. Press{" "}
                  <kbd className="rounded border border-border bg-background px-1 py-0.5 font-mono text-[10px] font-medium">
                    Enter
                  </kbd>{" "}
                  to search products.
                </span>
              </div>
            )}
          </CommandList>

          <div className="hidden items-center justify-between gap-3 border-t border-border bg-muted/40 px-3 py-1.5 text-[10px] text-muted-foreground sm:flex">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-border bg-background px-1 font-mono">↑↓</kbd>
                navigate
              </span>
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-border bg-background px-1 font-mono">↵</kbd>
                select
              </span>
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-border bg-background px-1 font-mono">esc</kbd>
                close
              </span>
            </div>
            {recentItems.length > 0 && (
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-border bg-background px-1 font-mono">⇧⌫</kbd>
                remove recent
              </span>
            )}
          </div>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
