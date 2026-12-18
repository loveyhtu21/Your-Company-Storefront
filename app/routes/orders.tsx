import { Link, useRouteLoaderData, useFetcher, Outlet, useOutlet } from "react-router";
import type { Route } from "./+types/orders";
import { useRef, useState, useEffect, useLayoutEffect, useCallback, useMemo } from "react";
import { MainLayout } from "~/components/layout";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { SearchableSelect } from "~/components/ui/searchable-select";
import {
  ClipboardText,
  ArrowRight,
  CaretRight,
  SignIn,
  Package,
  WarningCircle,
  FileText,
  CircleNotch,
  X,
} from "@phosphor-icons/react";
import { getBrandLogoUrl, getBrandStoreName } from "~/lib/brand";
import { getSession } from "~/lib/session.server";
import { format } from "date-fns";
import type { loader as rootLoader } from "~/root";
import { getBrandName } from "~/lib/seo/brand";
import { createApiClient, getAccount, getMyOrders } from "~/lib/rest/api.server";
import { getStatusColor } from "~/components/features/order-status/utils";

export function shouldRevalidate({ currentUrl, nextUrl, defaultShouldRevalidate }: { currentUrl: URL; nextUrl: URL; defaultShouldRevalidate: boolean }) {
  const currentIsListOnly = currentUrl.pathname === "/orders";
  const nextIsListOnly = nextUrl.pathname === "/orders";
  if (currentIsListOnly !== nextIsListOnly) {
    return false;
  }
  return defaultShouldRevalidate;
}

export function meta({ matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  return [
    { title: `Orders | ${brand}` },
    { name: "description", content: "Your order history" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

// Filter options - synchronized with backend SalesOrder model constants
// See: skutally/app/models/sales_order.rb
const ALL_VALUE = "all";

// Sales Order statuses: ordered, on_hold, fulfilled, cancelled
// See: SalesOrders::StatusResolver::STATUS
const STATUS_OPTIONS = [
  { value: ALL_VALUE, label: "All Statuses" },
  { value: "ordered", label: "Ordered" },
  { value: "on_hold", label: "On Hold" },
  { value: "fulfilled", label: "Fulfilled" },
  { value: "cancelled", label: "Cancelled" },
];

// Financial statuses: unpaid, partially_paid, paid
// See: SalesOrder::FINANCIAL_STATUS
const FINANCIAL_STATUS_OPTIONS = [
  { value: ALL_VALUE, label: "All Payment Status" },
  { value: "unpaid", label: "Unpaid" },
  { value: "partially_paid", label: "Partially Paid" },
  { value: "paid", label: "Paid" },
];

// Fulfillment statuses: unfulfilled, partially_fulfilled, fulfilled
// See: SalesOrder::FULFILLMENT_STATUS
const FULFILLMENT_STATUS_OPTIONS = [
  { value: ALL_VALUE, label: "All Fulfillment" },
  { value: "unfulfilled", label: "Unfulfilled" },
  { value: "partially_fulfilled", label: "Partially Fulfilled" },
  { value: "fulfilled", label: "Fulfilled" },
];

// Draft statuses: draft, sent, expired, archived, ordered
// See: SalesOrder::DRAFT_STATUS
const DRAFT_STATUS_OPTIONS = [
  { value: ALL_VALUE, label: "All Statuses" },
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "ordered", label: "Ordered" },
  { value: "expired", label: "Expired" },
  { value: "archived", label: "Archived" },
];

// Helper to convert "all" to empty string for API calls
function getFilterValue(value: string): string | undefined {
  return value === ALL_VALUE || value === "" ? undefined : value;
}

export async function loader({ request }: Route.LoaderArgs) {
  const session = await getSession(request);
  const client = await createApiClient(request);

  const url = new URL(request.url);
  const tab = url.searchParams.get("tab") || "sales";
  const cursor = url.searchParams.get("_cursor") || "";
  const isPagination = url.searchParams.has("_cursor");

  try {
    let accountData: any = null;
    let accountError = null;
    if (!isPagination) {
      const result = await getAccount(client);
      accountData = result.data;
      accountError = result.error;
    }

    let salesOrders: any[] = [];
    let draftOrders: any[] = [];
    let totalCount = 0;
    let hasMore = false;
    let nextCursor = "";
    let ordersError: string | null = null;
    let ordersApiError = null;

    if (session?.token) {
      const ordersResult = await getMyOrders(client, {
        first: 100,
        searchText: "",
        after: cursor,
        numbers: [],
      });

      if (ordersResult.error) {
        ordersApiError = ordersResult.error;
        ordersError = ordersResult.error.message;
      } else {
        const page = ordersResult.data;
        const pageOrders = page?.items || [];
        totalCount = page?.totalCount ?? 0;
        hasMore = page?.hasMore ?? false;
        nextCursor = page?.nextCursor ?? "";

        if (page === null || page === undefined) {
          ordersError = "Authentication issue: the orders request returned nothing. The token may be invalid or expired. Try logging out and back in.";
        }

        salesOrders = pageOrders.filter((order: any) => !order.isDraft);
        draftOrders = pageOrders.filter((order: any) => order.isDraft);
      }
    }

    return {
      account: isPagination ? null : {
        name: getBrandStoreName(),
        logoUrl: getBrandLogoUrl(),
      },
      user: isPagination ? null : (session?.user || null),
      isAuthenticated: !!session?.token,
      salesOrders,
      draftOrders,
      activeTab: tab,
      ordersError,
      totalCount,
      hasMore,
      nextCursor,
      apiError: accountError || ordersApiError || undefined,
    };
  } catch (error: any) {
    return {
      account: null,
      user: null,
      isAuthenticated: false,
      salesOrders: [],
      draftOrders: [],
      activeTab: "sales",
      ordersError: error?.message || "Failed to load page",
      totalCount: 0,
      hasMore: false,
      nextCursor: "",
    };
  }
}

function formatDate(dateString: string | undefined) {
  if (!dateString) return null;
  try {
    return format(new Date(dateString), "MMM d, yyyy");
  } catch {
    return null;
  }
}

function formatCurrency(value: number | string | undefined) {
  if (value === undefined || value === null) return null;
  const num = typeof value === "string" ? parseFloat(value) : value;
  return `$${num.toFixed(2)}`;
}

function formatStatusLabel(status: string) {
  return status
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

// Persists across component unmount/remount (route navigations) so that
// re-clicking the "Orders" nav link shows counts instantly from cache.
let _orderCountsCache: { sales: number; drafts: number } | null = null;

export default function Orders({ loaderData }: Route.ComponentProps) {
  const {
    isAuthenticated,
    user,
    ordersError,
    totalCount,
  } = loaderData;

  const fetcher = useFetcher<typeof loader>();
  const outlet = useOutlet();
  const scrollYRef = useRef(0);
  const savedScrollY = useRef(0);

  // Track scroll position while list is visible
  useEffect(() => {
    if (outlet) return;
    const onScroll = () => { scrollYRef.current = window.scrollY; };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [!!outlet]);

  // Freeze scroll position before the list is hidden
  useLayoutEffect(() => {
    if (outlet) {
      savedScrollY.current = scrollYRef.current;
    }
  }, [!!outlet]);

  // Restore scroll when returning from order status page
  useEffect(() => {
    if (!outlet && savedScrollY.current > 0) {
      const y = savedScrollY.current;
      savedScrollY.current = 0;
      const raf = requestAnimationFrame(() => {
        window.scrollTo(0, y);
        setTimeout(() => window.scrollTo(0, y), 60);
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [!!outlet]);

  const rootData = useRouteLoaderData<typeof rootLoader>("root");
  const rootOriginalUser = rootData?.originalUser;
  const rootActiveContactId = rootData?.activeContactId;

  const isCompanyContext = !!rootActiveContactId;
  const displayName = isCompanyContext
    ? `Welcome, ${rootOriginalUser?.companyContacts?.find((c: any) => c.id === rootActiveContactId)?.contactable?.businessName
    || user?.businessName
    || "Company"}`
    : `Welcome, ${user?.firstName || user?.email || ""}`;

  // Tab state is local — switching tabs is instant, no server round-trip
  const [activeTab, setActiveTab] = useState(loaderData.activeTab || "sales");

  const [filters, setFilters] = useState({
    status: "",
    financialStatus: "",
    fulfillmentStatus: "",
    draftStatus: "",
  });

  const handleTabChange = (value: string) => {
    setActiveTab(value);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", value);
      window.history.replaceState(null, "", url.toString());
    }
    setFilters({ status: "", financialStatus: "", fulfillmentStatus: "", draftStatus: "" });
  };

  const handleFilterChange = (key: string, value: string) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value === ALL_VALUE ? "" : value,
    }));
  };

  const getSelectValue = (value: string) => value || ALL_VALUE;

  // Check if any sales order filter is active
  const hasActiveSalesFilters = useMemo(() => {
    return !!(filters.status || filters.financialStatus || filters.fulfillmentStatus);
  }, [filters.status, filters.financialStatus, filters.fulfillmentStatus]);

  // Check if any draft order filter is active
  const hasActiveDraftFilters = useMemo(() => {
    return !!filters.draftStatus;
  }, [filters.draftStatus]);

  // Reset all sales order filters
  const handleResetSalesFilters = () => {
    setFilters((prev) => ({
      ...prev,
      status: "",
      financialStatus: "",
      fulfillmentStatus: "",
    }));
  };

  // Reset all draft order filters
  const handleResetDraftFilters = () => {
    setFilters((prev) => ({
      ...prev,
      draftStatus: "",
    }));
  };

  // --- Background pagination: load remaining pages without blocking initial render ---
  const [extraSalesOrders, setExtraSalesOrders] = useState<any[]>([]);
  const [extraDraftOrders, setExtraDraftOrders] = useState<any[]>([]);
  const [backgroundLoadingDone, setBackgroundLoadingDone] = useState(!loaderData.hasMore);
  const bgCursorRef = useRef(loaderData.nextCursor);
  const bgHasMoreRef = useRef(loaderData.hasMore);
  const isFetchingRef = useRef(false);

  // Reset when loader data changes (fresh navigation to /orders)
  useEffect(() => {
    setExtraSalesOrders([]);
    setExtraDraftOrders([]);
    setBackgroundLoadingDone(!loaderData.hasMore);
    bgCursorRef.current = loaderData.nextCursor;
    bgHasMoreRef.current = loaderData.hasMore;
    isFetchingRef.current = false;
  }, [loaderData.nextCursor, loaderData.salesOrders, loaderData.hasMore]);

  const loadNextPage = useCallback(() => {
    if (bgHasMoreRef.current && bgCursorRef.current && !isFetchingRef.current) {
      isFetchingRef.current = true;
      fetcher.load(`/orders?_cursor=${encodeURIComponent(bgCursorRef.current)}`);
    }
  }, [fetcher]);

  // Kick off background loading after mount
  useEffect(() => {
    if (!backgroundLoadingDone) {
      loadNextPage();
    }
  }, [backgroundLoadingDone, loadNextPage]);

  // Process each fetcher response and chain to the next page
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data && isFetchingRef.current) {
      isFetchingRef.current = false;
      const data = fetcher.data;

      if (data.salesOrders?.length) {
        setExtraSalesOrders(prev => [...prev, ...data.salesOrders]);
      }
      if (data.draftOrders?.length) {
        setExtraDraftOrders(prev => [...prev, ...data.draftOrders]);
      }

      bgCursorRef.current = data.nextCursor ?? "";
      bgHasMoreRef.current = data.hasMore ?? false;

      if (data.hasMore && data.nextCursor) {
        setTimeout(loadNextPage, 0);
      } else {
        setBackgroundLoadingDone(true);
      }
    }
  }, [fetcher.state, fetcher.data, loadNextPage]);

  // Combined orders from initial load + background pages
  const allSalesOrders = useMemo(
    () => [...loaderData.salesOrders, ...extraSalesOrders],
    [loaderData.salesOrders, extraSalesOrders],
  );
  const allDraftOrders = useMemo(
    () => [...loaderData.draftOrders, ...extraDraftOrders],
    [loaderData.draftOrders, extraDraftOrders],
  );

  // Client-side filtered lists
  const filteredSalesOrders = useMemo(() => {
    return allSalesOrders.filter((order: any) => {
      const statusFilter = getFilterValue(filters.status);
      const financialFilter = getFilterValue(filters.financialStatus);
      const fulfillmentFilter = getFilterValue(filters.fulfillmentStatus);

      if (statusFilter && order.status !== statusFilter) return false;
      if (financialFilter && order.financialStatus !== financialFilter) return false;
      if (fulfillmentFilter && order.fulfillmentStatus !== fulfillmentFilter) return false;

      return true;
    });
  }, [allSalesOrders, filters.status, filters.financialStatus, filters.fulfillmentStatus]);

  const filteredDraftOrders = useMemo(() => {
    return allDraftOrders.filter((order: any) => {
      const draftStatusFilter = getFilterValue(filters.draftStatus);
      if (draftStatusFilter && order.draftStatus !== draftStatusFilter) return false;
      return true;
    });
  }, [allDraftOrders, filters.draftStatus]);

  // Persist split counts once all data is loaded so subsequent
  // navigations to /orders can display them instantly from cache.
  useEffect(() => {
    if (backgroundLoadingDone) {
      _orderCountsCache = {
        sales: allSalesOrders.length,
        drafts: allDraftOrders.length,
      };
    }
  }, [backgroundLoadingDone, allSalesOrders.length, allDraftOrders.length]);

  // Stable display counts — never show the incrementing in-progress value.
  // While loading: show cached count from a previous visit (or spinner if first visit).
  // Once loaded: show the accurate (possibly filtered) count.
  const displaySalesCount = backgroundLoadingDone
    ? filteredSalesOrders.length
    : (_orderCountsCache?.sales ?? null);

  const displayDraftsCount = backgroundLoadingDone
    ? filteredDraftOrders.length
    : (_orderCountsCache?.drafts ?? null);

  // Progressive rendering for large lists
  const PAGE_SIZE = 20;
  const [visibleSalesCount, setVisibleSalesCount] = useState(PAGE_SIZE);
  const [visibleDraftCount, setVisibleDraftCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleSalesCount(PAGE_SIZE);
  }, [filters.status, filters.financialStatus, filters.fulfillmentStatus]);

  useEffect(() => {
    setVisibleDraftCount(PAGE_SIZE);
  }, [filters.draftStatus]);

  const visibleSalesOrders = useMemo(
    () => filteredSalesOrders.slice(0, visibleSalesCount),
    [filteredSalesOrders, visibleSalesCount],
  );

  const visibleDraftOrders = useMemo(
    () => filteredDraftOrders.slice(0, visibleDraftCount),
    [filteredDraftOrders, visibleDraftCount],
  );

  const hasMoreSales = visibleSalesCount < filteredSalesOrders.length;
  const hasMoreDrafts = visibleDraftCount < filteredDraftOrders.length;
  const hasMore = activeTab === "sales" ? hasMoreSales : hasMoreDrafts;

  const loadMore = useCallback(() => {
    if (activeTab === "sales" && hasMoreSales) {
      setVisibleSalesCount((prev) => prev + PAGE_SIZE);
    } else if (activeTab === "quotes" && hasMoreDrafts) {
      setVisibleDraftCount((prev) => prev + PAGE_SIZE);
    }
  }, [activeTab, hasMoreSales, hasMoreDrafts]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          loadMore();
        }
      },
      { rootMargin: "200px" },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  if (!isAuthenticated) {
    if (outlet) {
      return (
        <MainLayout hideFooter>
          <Outlet />
        </MainLayout>
      );
    }
    return (
      <MainLayout>
        <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-3 lg:py-4">
          <div className="flex items-center justify-between mb-2 lg:mb-3">
            <h1 className="lg:text-2xl text-xl font-semibold tracking-tight">Your Orders</h1>
          </div>
          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-center justify-center py-6">
              <div className="rounded-full bg-muted p-6 mb-6">
                <SignIn className="h-12 w-12 text-muted-foreground" />
              </div>
              <h2 className="text-xl font-medium mb-2">
                Sign in to view your orders
              </h2>
              <p className="mt-0 text-muted-foreground text-center max-w-md mb-6">
                Please sign in to your account to view your order history and
                track your deliveries.
              </p>
              <Button asChild>
                <Link to="/login?redirect=/orders">
                  Sign In
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout hideFooter={!!outlet}>
    <div style={{ display: outlet ? "none" : undefined }}>
      <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-3 lg:py-4">
        <div className="flex items-center justify-between mb-2 lg:mb-3">
          <h1 className="lg:text-2xl text-xl font-semibold tracking-tight">Your Orders</h1>
          {user && (
            <p className="text-muted-foreground mt-0">
              {displayName}
            </p>
          )}
        </div>

        {/* gap-*, not space-y-*: Tabs' own base is "flex flex-col gap-2", and a
            space-y-* margin stacks on that 8px gap instead of replacing it,
            which left more room between the tab row and the filter pills than
            anywhere else on the page. gap-* replaces gap-2 outright, and the
            3/lg:4 scale matches the container's p-3 lg:p-4. */}
        <Tabs value={activeTab} onValueChange={handleTabChange} className="gap-3 lg:gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 lg:gap-4">
            <TabsList>
              <TabsTrigger value="sales" className="gap-2">
                <Package className="h-4 w-4" />
                Sales Orders
                <Badge variant="secondary" className="ml-1 text-xs inline-flex items-center gap-1 bg-background/60 text-foreground group-data-[state=active]:bg-black/20 group-data-[state=active]:text-primary-foreground">
                  {displaySalesCount !== null ? (
                    displaySalesCount
                  ) : (
                    <CircleNotch className="h-3 w-3 animate-spin" />
                  )}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="quotes" className="gap-2">
                <FileText className="h-4 w-4" />
                Quotes
                <Badge variant="secondary" className="ml-1 text-xs inline-flex items-center gap-1 bg-background/60 text-foreground group-data-[state=active]:bg-black/20 group-data-[state=active]:text-primary-foreground">
                  {displayDraftsCount !== null ? (
                    displayDraftsCount
                  ) : (
                    <CircleNotch className="h-3 w-3 animate-spin" />
                  )}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </div>

          {/* Sales Orders Tab */}
          <TabsContent value="sales" className="space-y-4">
            {/* Filters - Mobile-friendly horizontal scrollable pills */}
            <div className="-mx-3 px-3 lg:-mx-4 lg:px-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div className="flex min-w-max items-center gap-2">
                <SearchableSelect
                  options={STATUS_OPTIONS}
                  value={getSelectValue(filters.status)}
                  onValueChange={(value) => handleFilterChange("status", value)}
                  placeholder="Status"
                  searchPlaceholder="Search statuses..."
                  triggerClassName="h-10 w-auto shrink-0 rounded-full border-border bg-background px-4 max-w-none"
                  showClearButton={!!filters.status}
                  onClear={() => handleFilterChange("status", "")}
                  clearButtonLabel="Clear status filter"
                />

                <SearchableSelect
                  options={FINANCIAL_STATUS_OPTIONS}
                  value={getSelectValue(filters.financialStatus)}
                  onValueChange={(value) => handleFilterChange("financialStatus", value)}
                  placeholder="Payment"
                  searchPlaceholder="Search payment statuses..."
                  triggerClassName="h-10 w-auto shrink-0 rounded-full border-border bg-background px-4 max-w-none"
                  showClearButton={!!filters.financialStatus}
                  onClear={() => handleFilterChange("financialStatus", "")}
                  clearButtonLabel="Clear payment status filter"
                />

                <SearchableSelect
                  options={FULFILLMENT_STATUS_OPTIONS}
                  value={getSelectValue(filters.fulfillmentStatus)}
                  onValueChange={(value) => handleFilterChange("fulfillmentStatus", value)}
                  placeholder="Fulfillment"
                  searchPlaceholder="Search fulfillment statuses..."
                  triggerClassName="h-10 w-auto shrink-0 rounded-full border-border bg-background px-4 max-w-none"
                  showClearButton={!!filters.fulfillmentStatus}
                  onClear={() => handleFilterChange("fulfillmentStatus", "")}
                  clearButtonLabel="Clear fulfillment status filter"
                />

                {/* Reset Filters Button - shown when filters are active */}
                {hasActiveSalesFilters && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleResetSalesFilters}
                    className="h-10 shrink-0 rounded-full px-3 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4 mr-1" />
                    Reset
                  </Button>
                )}
              </div>
            </div>

            {/* Sales Orders List */}
            {filteredSalesOrders.length === 0 ? (
              <Card className="border-border bg-card">
                <CardContent className="flex flex-col items-center justify-center py-6">
                  <div className="rounded-full bg-muted p-6 mb-6">
                    <ClipboardText className="h-12 w-12 text-muted-foreground" />
                  </div>
                  <h2 className="text-xl font-medium mb-2">
                    No orders found
                  </h2>
                  <p className="mt-0 text-muted-foreground text-center max-w-md mb-6">
                    {filters.status || filters.financialStatus || filters.fulfillmentStatus
                      ? "No orders match your current filters. Try adjusting your filters."
                      : "You haven't placed any orders yet. Start shopping to see your order history here."}
                  </p>
                  <Button asChild>
                    <Link to="/products">
                      Browse Products
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Link>
                  </Button>
                  {ordersError && (
                    <div className="mt-6 p-4 rounded-lg bg-destructive/10 border border-destructive/20 max-w-md w-full">
                      <div className="flex items-start gap-2">
                        <WarningCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm font-medium text-destructive">
                            Orders fetch error
                          </p>
                          <p className="text-xs text-destructive/80 mt-1 font-mono break-all">
                            {ordersError}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : (
              // space-y-3 matches the page's own 12px section rhythm
              <div className="space-y-3">
                {visibleSalesOrders.map((order: any) => (
                  <SalesOrderCard key={order.id} order={order} />
                ))}
              </div>
            )}
          </TabsContent>

          {/* Quotes/Draft Orders Tab */}
          <TabsContent value="quotes" className="space-y-4">
            {/* Filters - Mobile-friendly horizontal scrollable pills */}
            <div className="-mx-3 px-3 lg:-mx-4 lg:px-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div className="flex min-w-max items-center gap-2">
                <SearchableSelect
                  options={DRAFT_STATUS_OPTIONS}
                  value={getSelectValue(filters.draftStatus)}
                  onValueChange={(value) => handleFilterChange("draftStatus", value)}
                  placeholder="Status"
                  searchPlaceholder="Search statuses..."
                  triggerClassName="h-10 w-auto shrink-0 rounded-full border-border bg-background px-4 max-w-none"
                  showClearButton={!!filters.draftStatus}
                  onClear={() => handleFilterChange("draftStatus", "")}
                  clearButtonLabel="Clear draft status filter"
                />

                {/* Reset Filters Button - shown when filters are active */}
                {hasActiveDraftFilters && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleResetDraftFilters}
                    className="h-10 shrink-0 rounded-full px-3 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4 mr-1" />
                    Reset
                  </Button>
                )}
              </div>
            </div>

            {/* Draft Orders List */}
            {filteredDraftOrders.length === 0 ? (
              <Card className="border-border bg-card">
                <CardContent className="flex flex-col items-center justify-center py-6">
                  <div className="rounded-full bg-muted p-6 mb-6">
                    <FileText className="h-12 w-12 text-muted-foreground" />
                  </div>
                  <h2 className="text-xl font-medium mb-2">
                    No quotes found
                  </h2>
                  <p className="mt-0 text-muted-foreground text-center max-w-md mb-6">
                    {filters.draftStatus
                      ? "No quotes match your current filter. Try adjusting your filter."
                      : "You don't have any quotes yet. Contact us to request a quote."}
                  </p>
                </CardContent>
              </Card>
            ) : (
              // space-y-3 matches the page's own 12px section rhythm
              <div className="space-y-3">
                {visibleDraftOrders.map((order: any) => (
                  <DraftOrderCard key={order.id} order={order} />
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>

        {/* Infinite scroll sentinel + loading indicator */}
        {hasMore && (
          <div ref={sentinelRef} className="flex items-center justify-center py-8">
            <div className="flex items-center gap-3 text-muted-foreground">
              <CircleNotch className="h-5 w-5 animate-spin" />
              <span className="text-sm">Loading more orders...</span>
            </div>
          </div>
        )}
        {!hasMore && (filteredSalesOrders.length > 0 || filteredDraftOrders.length > 0) && (
          <div className="flex items-center justify-center py-6">
            <p className="text-sm text-muted-foreground">
              {backgroundLoadingDone ? "All orders loaded" : "Loading more orders in background..."}
            </p>
          </div>
        )}
      </div>
    </div>
    <Outlet />
    </MainLayout>
  );
}

function SalesOrderCard({ order }: { order: any }) {
  const displayNumber = order.formattedNumber || (order.number ? `#${order.number}` : order.id?.slice(0, 8));
  const createdDate = formatDate(order.createdAt);
  const total = formatCurrency(order.total);

  // Build destination summary
  const destination = order.destinationType === "ship"
    ? [order.destinationAddress?.address1, order.destinationAddress?.city].filter(Boolean).join(", ")
    : order.location?.name || null;
  const destinationLabel = order.destinationType === "ship" ? "Ship" : "Pickup";

  // Payment status display - matches backend logic
  // Backend shows paymentTerm.statusI18n when order has payment term and is not paid
  const isPaid = order.financialStatus === "paid";
  const hasPaymentTerm = order.paymentTerm && order.paymentTerm.statusI18n;
  const paymentDisplay = !isPaid && hasPaymentTerm 
    ? order.paymentTerm.statusI18n 
    : (order.financialStatus ? formatStatusLabel(order.financialStatus) : null);

  return (
    <Link
      to={`/orders/${order.id}/status`}
      className="group block rounded-lg border border-border bg-card hover:border-primary/40 hover:bg-card transition-all"
    >
      <div className="flex items-center gap-3 px-4 py-3">
        {/* Order info - left */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm text-foreground">
              {displayNumber}
            </span>
            {destination && (
              <>
                <span className="text-border">·</span>
                <span className="min-w-0 max-w-full truncate text-xs text-muted-foreground">
                  {destinationLabel}: {destination}
                </span>
              </>
            )}
            {createdDate && (
              <>
                <span className="text-border hidden sm:inline">·</span>
                <span className="text-xs text-muted-foreground hidden sm:inline">{createdDate}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1.5 mt-1.5">
            {/* Financial Status Badge - Always shown for sales orders */}
            {paymentDisplay && (
              <Badge variant="outline" className={`${getStatusColor(order.financialStatus || "")} text-[11px] px-1.5 py-0`}>
                {paymentDisplay}
              </Badge>
            )}
            
            {/* Fulfillment Status Badge - Always shown for sales orders */}
            <Badge variant="outline" className={`${getStatusColor(order.fulfillmentStatus || "unfulfilled")} text-[11px] px-1.5 py-0`}>
              {formatStatusLabel(order.fulfillmentStatus || "unfulfilled")}
            </Badge>
            
            {/* Order Status Badge - Only shown when cancelled */}
            {(order.cancelled || order.status === "cancelled") && (
              <Badge className={`${getStatusColor("cancelled")} text-[11px] px-1.5 py-0`}>
                {formatStatusLabel("cancelled")}
              </Badge>
            )}
            
            {/* Date on mobile (below badges) */}
            {createdDate && (
              <span className="text-[11px] text-muted-foreground sm:hidden ml-1">{createdDate}</span>
            )}
          </div>
        </div>

        {/* Price + arrow - right */}
        <div className="flex items-center gap-2 shrink-0">
          {total && (
            <span className="font-semibold text-sm text-foreground tabular-nums">
              {total}
            </span>
          )}
          <CaretRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
        </div>
      </div>
    </Link>
  );
}

function DraftOrderCard({ order }: { order: any }) {
  const displayNumber = order.formattedNumber || order.id?.slice(0, 8);
  const createdDate = formatDate(order.createdAt);
  const total = formatCurrency(order.total);

  // Build destination summary
  const destination = order.destinationType === "ship"
    ? [order.destinationAddress?.address1, order.destinationAddress?.city].filter(Boolean).join(", ")
    : order.location?.name || null;
  const destinationLabel = order.destinationType === "ship" ? "Ship" : "Pickup";

  return (
    <Link
      to={`/orders/${order.id}/status?from=quotes`}
      className="group block rounded-lg border border-border bg-card hover:border-primary/40 hover:bg-card transition-all"
    >
      <div className="flex items-center gap-3 px-4 py-3">
        {/* Quote info - left */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm text-foreground">
              {displayNumber}
            </span>
            {destination && (
              <>
                <span className="text-border">·</span>
                <span className="min-w-0 max-w-full truncate text-xs text-muted-foreground">
                  {destinationLabel}: {destination}
                </span>
              </>
            )}
            {createdDate && (
              <>
                <span className="text-border hidden sm:inline">·</span>
                <span className="text-xs text-muted-foreground hidden sm:inline">{createdDate}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1.5 mt-1.5">
            {/* Draft Status Badge - Only show draft status, matching backend behavior */}
            {order.draftStatus && (
              <Badge className={`${getStatusColor(order.draftStatus)} text-[11px] px-1.5 py-0`}>
                {formatStatusLabel(order.draftStatus)}
              </Badge>
            )}
            
            {createdDate && (
              <span className="text-[11px] text-muted-foreground sm:hidden ml-1">{createdDate}</span>
            )}
          </div>
        </div>

        {/* Price + arrow - right */}
        <div className="flex items-center gap-2 shrink-0">
          {total && (
            <span className="font-semibold text-sm text-foreground tabular-nums">
              {total}
            </span>
          )}
          <CaretRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
        </div>
      </div>
    </Link>
  );
}
