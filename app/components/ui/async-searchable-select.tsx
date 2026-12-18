import * as React from "react";
import { Check, CaretUpDown, SpinnerGap, X } from "@phosphor-icons/react";

import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "~/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Dialog, DialogContent, DialogTitle } from "~/components/ui/dialog";

const SELECT_DIALOG_MEDIA_QUERY = "(max-width: 1023px), ((any-pointer: coarse) and (max-width: 1366px))";

export interface AsyncSearchableSelectOption {
  value: string;
  label: string;
}

export interface FetchOptionsResult {
  options: AsyncSearchableSelectOption[];
  hasMore: boolean;
  nextCursor: string | null;
}

interface AsyncSearchableSelectProps {
  fetchOptions: (query: string, after?: string) => Promise<FetchOptionsResult>;
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  allOption?: { value: string; label: string };
  /** Debounce delay in milliseconds */
  debounceMs?: number;
  /** Initial selected option label (for displaying when options haven't loaded yet) */
  initialLabel?: string;
  showClearButton?: boolean;
  onClear?: () => void;
  clearButtonLabel?: string;
}

export function AsyncSearchableSelect({
  fetchOptions,
  value,
  onValueChange,
  placeholder = "Select...",
  searchPlaceholder = "Search...",
  emptyText = "No results found.",
  disabled = false,
  className,
  triggerClassName,
  allOption = { value: "all", label: "All" },
  debounceMs = 300,
  initialLabel,
  showClearButton = false,
  onClear,
  clearButtonLabel = "Clear selection",
}: AsyncSearchableSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [isMobile, setIsMobile] = React.useState(false);
  const [hasIntersectionObserver, setHasIntersectionObserver] = React.useState(false);
  const [options, setOptions] = React.useState<AsyncSearchableSelectOption[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [isLoadingMore, setIsLoadingMore] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedLabel, setSelectedLabel] = React.useState(initialLabel || "");
  const [hasMore, setHasMore] = React.useState(false);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const loadMoreRef = React.useRef<HTMLDivElement>(null);
  const [triggerWidth, setTriggerWidth] = React.useState<number>(0);
  const debounceRef = React.useRef<NodeJS.Timeout | null>(null);
  const openLoadedRef = React.useRef(false);
  const observerRef = React.useRef<IntersectionObserver | null>(null);
  const isLoadingMoreRef = React.useRef(false);
  const hasMoreRef = React.useRef(false);
  const nextCursorRef = React.useRef<string | null>(null);
  const searchQueryRef = React.useRef(searchQuery);

  // Fetch options (initial load or search)
  const loadOptions = React.useCallback(async (query: string) => {
    setIsLoading(true);
    try {
      const results = await fetchOptions(query);
      setOptions(results.options);
      setHasMore(results.hasMore);
      hasMoreRef.current = results.hasMore;
      setNextCursor(results.nextCursor);
      nextCursorRef.current = results.nextCursor;
    } catch (error) {
      console.error("Error fetching options:", error);
      setOptions([]);
      setHasMore(false);
      hasMoreRef.current = false;
      setNextCursor(null);
      nextCursorRef.current = null;
    } finally {
      setIsLoading(false);
    }
  }, [fetchOptions]);

  // Load more options (pagination)
  const loadMoreOptions = React.useCallback(async () => {
    // Use refs for synchronous state checks to avoid stale closure issues
    if (isLoadingMoreRef.current || !hasMoreRef.current || !nextCursorRef.current) return;

    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const results = await fetchOptions(searchQueryRef.current, nextCursorRef.current);
      setOptions((prev) => [...prev, ...results.options]);
      setHasMore(results.hasMore);
      hasMoreRef.current = results.hasMore;
      setNextCursor(results.nextCursor);
      nextCursorRef.current = results.nextCursor;
    } catch (error) {
      console.error("Error loading more options:", error);
    } finally {
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [fetchOptions]);

  // Load options when popover opens
  React.useEffect(() => {
    if (open) {
      openLoadedRef.current = true;
      setSearchQuery("");
      loadOptions("");
    }
  }, [open]);

  // Debounced search (skip if open effect already loaded initial data)
  React.useEffect(() => {
    if (!open || openLoadedRef.current) return;

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(() => {
      loadOptions(searchQuery);
    }, debounceMs);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [searchQuery, debounceMs, open]);

  // Infinite scroll handler (fallback for browsers without IntersectionObserver support)
  // Only used when IntersectionObserver is not available
  const handleScroll = React.useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    const scrollBottom = target.scrollHeight - target.scrollTop - target.clientHeight;

    // Use refs for synchronous state checks to avoid stale closure issues
    if (scrollBottom < 100 && hasMoreRef.current && !isLoadingMoreRef.current && !isLoading) {
      loadMoreOptions();
    }
  }, [isLoading, loadMoreOptions]);

  // Intersection Observer for more reliable infinite scroll detection
  // This works better in browser DevTools mobile simulation than onScroll events
  React.useEffect(() => {
    // Check if IntersectionObserver is supported
    if (typeof IntersectionObserver === "undefined") {
      return;
    }

    // Clean up previous observer
    if (observerRef.current) {
      observerRef.current.disconnect();
      observerRef.current = null;
    }

    // Only set up observer when dropdown is open and has more pages
    // Note: hasMore and isLoadingMore are used here to trigger re-creation
    // when the sentinel element appears/disappears from the DOM
    if (!open || !hasMore || isLoadingMore || isLoading) {
      return;
    }

    const sentinel = loadMoreRef.current;
    if (!sentinel) return;

    // Create intersection observer to detect when sentinel enters viewport
    observerRef.current = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        // Use refs for synchronous state checks to avoid stale closure issues
        if (entry.isIntersecting && hasMoreRef.current && !isLoadingMoreRef.current && !isLoading) {
          loadMoreOptions();
        }
      },
      {
        root: listRef.current, // Use the scrollable list as the root
        rootMargin: "0px 0px 100px 0px", // Start loading 100px before sentinel enters view
        threshold: 0,
      }
    );

    observerRef.current.observe(sentinel);

    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
    };
  }, [open, isLoading, hasMore, isLoadingMore, loadMoreOptions]);

  React.useEffect(() => {
    if (triggerRef.current) {
      setTriggerWidth(triggerRef.current.offsetWidth);
    }
  }, [open, value]);

  React.useEffect(() => {
    const mediaQuery = window.matchMedia(SELECT_DIALOG_MEDIA_QUERY);
    const updateIsMobile = () => setIsMobile(mediaQuery.matches);

    updateIsMobile();
    mediaQuery.addEventListener("change", updateIsMobile);

    return () => mediaQuery.removeEventListener("change", updateIsMobile);
  }, []);

  // Check for IntersectionObserver support
  React.useEffect(() => {
    setHasIntersectionObserver(typeof IntersectionObserver !== "undefined");
  }, []);

  // Keep searchQueryRef in sync with state
  React.useEffect(() => {
    searchQueryRef.current = searchQuery;
  }, [searchQuery]);

  // Get display label
  const displayLabel = React.useMemo(() => {
    if (!value || value === allOption.value) {
      return placeholder;
    }
    // Check if we have the option in our loaded options
    const option = options.find((opt) => opt.value === value);
    if (option) {
      return option.label;
    }
    // Fall back to selected label or initial label
    return selectedLabel || initialLabel || value;
  }, [value, options, selectedLabel, initialLabel, placeholder, allOption.value]);

  const handleSelect = (optionValue: string, optionLabel: string) => {
    if (optionValue === value) {
      onValueChange("");
      setSelectedLabel("");
    } else {
      onValueChange(optionValue);
      setSelectedLabel(optionLabel);
    }
    setOpen(false);
  };

  const handleClear = (event: React.PointerEvent | React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onClear?.();
  };

  const triggerButton = (
    <Button
      ref={triggerRef}
      variant="outline"
      role="combobox"
      aria-expanded={open}
      className={cn(
        "justify-between bg-background border-border font-normal max-w-[280px] disabled:opacity-100 disabled:bg-muted/40 hover:!text-foreground",
        !value && "text-muted-foreground hover:!text-foreground",
        triggerClassName
      )}
      disabled={disabled}
      onClick={isMobile ? () => setOpen(true) : undefined}
    >
      <span className="truncate">{displayLabel}</span>
      {showClearButton && onClear ? (
        <span
          role="button"
          aria-label={clearButtonLabel}
          tabIndex={-1}
          className="ml-2 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          onPointerDown={handleClear}
          onClick={handleClear}
        >
          <X className="h-3.5 w-3.5" />
        </span>
      ) : (
        <CaretUpDown className="ml-2 h-4 w-4 shrink-0 opacity-70" />
      )}
    </Button>
  );

  return (
    <>
      {isMobile ? (
        <>
          {triggerButton}
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent
              showCloseButton={false}
              onOpenAutoFocus={(event) => event.preventDefault()}
              className="top-0 left-0 h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 rounded-none border-0 p-0 sm:max-w-none lg:max-w-none"
            >
              <DialogTitle className="sr-only">{placeholder}</DialogTitle>
              <Command shouldFilter={false} className="h-full rounded-none bg-background">
                <div className="flex items-center gap-3 border-b p-4">
                  <CommandInput
                    placeholder={searchPlaceholder}
                    value={searchQuery}
                    onValueChange={(val) => { openLoadedRef.current = false; setSearchQuery(val); }}
                    wrapperClassName="min-w-0 flex-1 rounded-full border border-border/50 px-3 border-b-0"
                    className="h-11 py-0 text-base"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-10 w-10 shrink-0 rounded-full"
                    onClick={() => setOpen(false)}
                  >
                    <X className="h-5 w-5" />
                    <span className="sr-only">Close</span>
                  </Button>
                </div>
                <CommandList
                  ref={listRef}
                  onScroll={hasIntersectionObserver ? undefined : handleScroll}
                  className="max-h-none flex-1 pb-4"
                >
                  {isLoading ? (
                    <div className="flex items-center justify-center py-6">
                      <SpinnerGap className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                  ) : (
                    <>
                      <CommandEmpty>{emptyText}</CommandEmpty>
                      <CommandGroup>
                        <CommandItem
                          value={allOption.label}
                          onSelect={() => handleSelect(allOption.value, allOption.label)}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4 shrink-0",
                              value === allOption.value || !value ? "opacity-100" : "opacity-0"
                            )}
                          />
                          <span className="truncate">{allOption.label}</span>
                        </CommandItem>
                        {options.map((option) => (
                          <CommandItem
                            key={option.value}
                            value={option.label}
                            onSelect={() => handleSelect(option.value, option.label)}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4 shrink-0",
                                value === option.value ? "opacity-100" : "opacity-0"
                              )}
                            />
                            <span className="truncate">{option.label}</span>
                          </CommandItem>
                        ))}
                        {isLoadingMore && (
                          <div className="flex items-center justify-center py-2">
                            <SpinnerGap className="h-4 w-4 animate-spin text-muted-foreground" />
                          </div>
                        )}
                        {/* Sentinel element for IntersectionObserver-based infinite scroll */}
                        {hasMore && !isLoadingMore && (
                          <div ref={loadMoreRef} className="h-2" aria-hidden="true" />
                        )}
                      </CommandGroup>
                    </>
                  )}
                </CommandList>
              </Command>
            </DialogContent>
          </Dialog>
        </>
      ) : (
        <Popover open={open} onOpenChange={setOpen} modal={true}>
          <PopoverTrigger asChild>
            {triggerButton}
          </PopoverTrigger>
          <PopoverContent
            className={cn("w-auto overflow-hidden p-0 max-h-[var(--radix-popover-content-available-height)]", className)}
            align="start"
            collisionPadding={12}
            style={{
              minWidth: Math.max(triggerWidth, 200),
              maxWidth: 350,
              maxHeight: "var(--radix-popover-content-available-height)",
            }}
          >
            <Command shouldFilter={false}>
              <CommandInput
                placeholder={searchPlaceholder}
                value={searchQuery}
                onValueChange={(val) => { openLoadedRef.current = false; setSearchQuery(val); }}
              />
              <CommandList
                ref={listRef}
                onScroll={hasIntersectionObserver ? undefined : handleScroll}
                className="max-h-[min(calc(var(--radix-popover-content-available-height)-3rem),300px)]"
              >
                {isLoading ? (
                  <div className="flex items-center justify-center py-6">
                    <SpinnerGap className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <>
                    <CommandEmpty>{emptyText}</CommandEmpty>
                    <CommandGroup>
                      <CommandItem
                        value={allOption.label}
                        onSelect={() => handleSelect(allOption.value, allOption.label)}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4 shrink-0",
                            value === allOption.value || !value ? "opacity-100" : "opacity-0"
                          )}
                        />
                        <span className="truncate">{allOption.label}</span>
                      </CommandItem>
                      {options.map((option) => (
                        <CommandItem
                          key={option.value}
                          value={option.label}
                          onSelect={() => handleSelect(option.value, option.label)}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4 shrink-0",
                              value === option.value ? "opacity-100" : "opacity-0"
                            )}
                          />
                          <span className="truncate">{option.label}</span>
                        </CommandItem>
                      ))}
                      {isLoadingMore && (
                        <div className="flex items-center justify-center py-2">
                          <SpinnerGap className="h-4 w-4 animate-spin text-muted-foreground" />
                        </div>
                      )}
                      {/* Sentinel element for IntersectionObserver-based infinite scroll */}
                      {hasMore && !isLoadingMore && (
                        <div ref={loadMoreRef} className="h-2" aria-hidden="true" />
                      )}
                    </CommandGroup>
                  </>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      )}
    </>
  );
}
