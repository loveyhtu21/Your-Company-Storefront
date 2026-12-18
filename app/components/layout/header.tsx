"use client";

import { Link, useRouteLoaderData, useLocation, useNavigate, useRevalidator } from "react-router";
import { useEffect, useState, useMemo } from "react";
import {
  ShoppingCart,
  User,
  List,
  Package,
  SignOut,
  ChatCircle,
  House,
  Storefront,
  UserCircle,
  Buildings,
  Check,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuGroup,
} from "~/components/ui/dropdown-menu";
import { Badge } from "~/components/ui/badge";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { useAuthStore } from "~/lib/stores/auth";
import { useCartStore, clearCartLocalStorage } from "~/lib/stores/cart";
import { useAccountStore } from "~/lib/stores/account";
import { apiFetch } from "~/lib/api-client";
import { useIntercom } from "~/components/intercom";
import { useBrand } from "~/components/providers/brand-provider";
import { AccountSwitcher } from "~/components/features/account-switcher";
import { cn } from "~/lib/utils";
import { loadPersistedProductsFiltersState } from "~/lib/constants/products-filters";
import { HEADER_HOVER } from "~/lib/constants/hover";
import { TopBanner } from "./top-banner";
import type { loader as rootLoader } from "~/root";
import { ThemeToggle } from "~/components/theme-toggle";
import { type JsonBody } from "~/lib/json";

/**
 * One surface for the user's initials wherever they appear in the header.
 *
 * The three call sites had drifted to three different fills — bg-input/90 on
 * the menu trigger, bg-secondary on the dropdown header right below it, and
 * bg-primary/20 in the mobile sheet — so the same person's avatar changed
 * colour between the trigger and the menu it opened. bg-input/90 is the one
 * kept: it matches the active nav pill, so the avatar sits in the header's own
 * neutral palette instead of picking up a brand tint that shifts per tenant.
 * Size classes stay per-call-site.
 */
const AVATAR_SURFACE = "bg-input/90 text-foreground font-medium";

// Navigation item component for consistent styling
function NavItem({
  to,
  icon: Icon,
  label,
  isActive,
  badge,
}: {
  to: string;
  icon: React.ComponentType<{ className?: string; weight?: "regular" | "fill" | "bold" }>;
  label: string;
  isActive?: boolean;
  badge?: number;
}) {
  return (
    <Link
      to={to}
      className={cn(
        "flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200",
        isActive
          ? "bg-input/90 text-foreground shadow-sm"
          : cn("text-foreground/80", HEADER_HOVER)
      )}
    >
      <Icon
        className="h-5 w-5"
        weight={isActive ? "fill" : "regular"}
      />
      <span>{label}</span>
      {badge !== undefined && badge > 0 && (
        <Badge
          variant={isActive ? "secondary" : "default"}
          className="h-5 min-w-5 rounded-full px-1.5 text-xs flex items-center justify-center"
        >
          {badge > 99 ? "99+" : badge}
        </Badge>
      )}
    </Link>
  );
}

// Navigation button for actions (not links)
function NavButton({
  onClick,
  icon: Icon,
  label,
}: {
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200",
        "text-foreground/80",
        HEADER_HOVER
      )}
    >
      <Icon className="h-5 w-5" />
      <span>{label}</span>
    </button>
  );
}

export function Header() {
  const brand = useBrand();
  const location = useLocation();
  const [isHydrated, setIsHydrated] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const rootData = useRouteLoaderData<typeof rootLoader>("root");
  const serverUser = rootData?.user ?? null;
  const activeCustomerFromRoot = rootData?.activeCustomer ?? null;
  const isAuthenticated = !!serverUser;

  const cartStore = useCartStore();
  const { originalUser: storeOriginalUser, activeContactId: storeActiveContactId } = useAccountStore();
  const { show: showIntercom } = useIntercom();
  const navigate = useNavigate();
  const revalidator = useRevalidator();

  // Prefer root loader data (available immediately) over store (delayed until AccountSync useEffect)
  // to prevent a flash of the personal name when in company context
  const originalUser = rootData?.originalUser ?? storeOriginalUser ?? null;
  const activeContactId = rootData?.activeContactId ?? storeActiveContactId ?? null;

  // Check if user has company contacts for account switching
  const hasCompanyContacts = originalUser?.companyContacts && originalUser.companyContacts.length > 0;

  // Get saved product filters from localStorage for the Products link.
  const productsLinkWithFilters = useMemo(() => {
    // Keep the active URL on the products list itself.
    if (location.pathname === "/products") {
      return `/products${location.search}`;
    }

    // Preserve the current products params only for PDPs that were opened from PLP.
    if (location.pathname.startsWith("/products") && location.state?.from === "plp") {
      return `/products${location.search}`;
    }

    // On any other page, fall back to persisted filters so the link restores
    // filters. Only after hydration — the server can't read localStorage, so
    // the first client render must match its plain "/products" href.
    if (isHydrated) {
      const savedFilters = loadPersistedProductsFiltersState();
      if (savedFilters?.searchParams) {
        return `/products?${savedFilters.searchParams}`;
      }
    }

    return "/products";
  }, [isHydrated, location.pathname, location.search, location.state]);

  useEffect(() => {
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      const y = window.scrollY;
      setScrolled((prev) => {
        // Hysteresis: require crossing a wider band to toggle,
        // preventing flicker when the height change shifts scroll position
        if (prev) return y > 8;   // must scroll well above threshold to un-shrink
        return y > 20;            // original threshold to shrink
      });
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Prefer fresh customer data from root loader over stale session data
  const user = activeCustomerFromRoot || serverUser;
  // Only show cart count after hydration to avoid flash of 0
  const cartItemCount = isHydrated ? cartStore.totalItems : undefined;

  const userName = user
    ? user.firstName
      ? `${user.firstName} ${user.lastName || ""}`.trim()
      : user.email || user.businessName || "Account"
    : null;

  // Get initials for avatar
  const userInitials = user
    ? user.firstName && user.lastName
      ? `${user.firstName[0]}${user.lastName[0]}`
      : user.firstName
        ? user.firstName[0]
        : user.email
          ? user.email[0].toUpperCase()
          : "U"
    : "U";

  const handleLogout = (e: React.MouseEvent) => {
    e.preventDefault();
    useAuthStore.getState().logout();
    useCartStore.getState().clearCart();
    clearCartLocalStorage();
    useAccountStore.getState().clearAccount();
    window.location.href = "/api/logout";
  };

  const handleAccountSwitch = async (selectedId: string) => {
    if ((!activeContactId && selectedId === originalUser?.id) ||
      (activeContactId === selectedId)) return;

    try {
      const response = await apiFetch("/api/account/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ contactId: selectedId }),
      });

      if (!response.ok) {
        const error = await response.json<JsonBody>();
        throw new Error(error.error || "Failed to switch account");
      }

      if (location.pathname === "/checkout") {
        navigate("/cart");
      } else {
        revalidator.revalidate();
      }
    } catch (error: any) {
      toast.error(error.message || "Failed to switch account");
    }
  };

  // Get current active account info for display
  const isCompanyContext = !!activeContactId;
  const activeAccountName = isCompanyContext
    ? originalUser?.companyContacts?.find((c: typeof originalUser.companyContacts[number]) => c.id === activeContactId)?.contactable?.businessName || 'Company'
    : null;

  // Get display info based on active context
  const displayName = isCompanyContext
    ? activeAccountName
    : userName;

  const displayInitials = isCompanyContext
    ? (activeAccountName?.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase() || 'CO')
    : userInitials;

  // Check if current path matches
  const isActive = (path: string) => {
    if (path === "/") return location.pathname === "/" || location.pathname === "/home";
    return location.pathname.startsWith(path);
  };

  // The account trigger doubles as the Profile nav entry on desktop, so it
  // picks up the same selected treatment the NavItems use.
  const isProfileActive = isActive("/profile");

  return (
    <header
      className={cn(
        // The drop shadow is permanent, not scroll-dependent: it keeps the
        // header reading as a layer above the page even at scroll position 0.
        "sticky top-0 z-50 w-full transition-all duration-300 shadow-lg shadow-black/10",
        scrolled
          ? "bg-background/95 backdrop-blur-xl"
          : "bg-background"
      )}
    >
      {/* Top announcement banner */}
      <TopBanner />

      {/* Bottom border */}
      <div className="absolute bottom-0 left-0 right-0 h-px bg-border/50" />

      <div className="container mx-auto px-4">
        <div
          className={cn(
            "flex items-center justify-between transition-all duration-300",
            scrolled ? "h-14" : "h-16"
          )}
        >
          {/* Logo - links to home */}
          <Link
            to="/"
            aria-label={`${brand.name} - Go to homepage`}
            className={cn(
              "flex items-center gap-2 rounded-md p-1 transition-all duration-200",
              "hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 text-primary-foreground"
            )}
           >
		   {/* Logo - Used img for the logo */}
            {brand.logoUrl ? (
              /* Two <img>s swapped by the theme class, not one: an <img> SVG is
                 an isolated document, so a logo with a baked-in plate cannot
                 adapt to the theme from inside. darkLogoUrl falls back to the
                 light logo, so a store with one mode-agnostic logo renders it
                 in both and this costs nothing. Both carry the real alt: the
                 inactive one is display:none, so it is never announced, and
                 the mobile SheetTitle below has no aria-label to fall back on
                 if the visible logo were left nameless. */
              <>
                <img
                  src={brand.logoUrl}
                  alt={brand.name}
                  className={cn(
                    "w-auto object-contain transition-all duration-300 dark:hidden",
                    scrolled ? "h-9" : "h-10"
                  )}
                />
                <img
                  src={brand.darkLogoUrl || brand.logoUrl}
                  alt={brand.name}
                  className={cn(
                    "hidden w-auto object-contain transition-all duration-300 dark:block",
                    scrolled ? "h-9" : "h-10"
                  )}
                />
              </>
            ) : (
              <div className="flex items-center justify-center">
              <div className="flex items-center justify-center h-9 w-9 rounded-lg  text-primary-foreground">
                <Storefront className="h-5 w-5" weight="fill" />
              </div>
              <span className="font-semibold text-primary text-lg">{brand.name}</span>
              </div>
            )}
			 {/* Logo - Used text for the logo */}
			{/* <h3 className="font-medium text-primary text-md">Account Name</h3> */}
          </Link>

          {/* Center Navigation (Desktop) - Basecamp style */}
          <nav className="hidden lg:flex items-center gap-1">
            {/* <NavItem
              to="/"
              icon={House}
              label="Home"
              isActive={isActive("/")}
            /> */}
            <NavItem
              to={productsLinkWithFilters}
              icon={Storefront}
              label="Products"
              isActive={isActive("/products")}
            />
            <NavItem
              to="/orders"
              icon={Package}
              label="Orders"
              isActive={isActive("/orders")}
            />
            <NavItem
              to="/cart"
              icon={ShoppingCart}
              label="Cart"
              isActive={isActive("/cart")}
              badge={cartItemCount}
            />
            <NavButton
              onClick={showIntercom}
              icon={ChatCircle}
              label="Support"
            />
          </nav>

          {/* Right side actions */}
          <div className="flex items-center gap-2">
            <ThemeToggle />
            {/* User Menu with Avatar (authenticated) or Sign In button (unauthenticated) */}
            {isAuthenticated ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    aria-label={`Account menu for ${displayName}`}
                    aria-current={isProfileActive ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2 rounded-full pl-1 pr-3 py-1 transition-colors duration-200",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                      // Company context keeps its resting brand tint; only the
                      // hover is unified, so the trigger still reads as "you
                      // are acting as a company" at rest. On /profile the
                      // selected surface takes over, since the trigger is this
                      // page's nav entry and has to match the other items.
                      isCompanyContext && !isProfileActive && "bg-primary/10",
                      isProfileActive
                        ? "bg-input/90 text-foreground shadow-sm"
                        : HEADER_HOVER
                    )}
                  >
                    <Avatar className="h-8 w-8">
                      <AvatarFallback className={cn("text-sm", AVATAR_SURFACE)}>
                        {displayInitials}
                      </AvatarFallback>
                    </Avatar>
                    {/* Show active account context */}
                    <div className="hidden lg:flex items-center gap-1.5 max-w-[200px]">
                      {isCompanyContext ? (
                        <>
                          <Buildings className="h-3.5 w-3.5 text-foreground shrink-0" weight="fill" />
                          <span className="text-sm font-medium text-foreground truncate">
                            {activeAccountName}
                          </span>
                        </>
                      ) : (
                        <>
                          <User
                            className={cn(
                              "h-3.5 w-3.5 shrink-0",
                              isProfileActive ? "text-foreground" : "text-foreground/80"
                            )}
                            weight={isProfileActive ? "fill" : "regular"}
                          />
                          <span
                            className={cn(
                              "text-sm truncate",
                              isProfileActive
                                ? "text-foreground font-medium"
                                : "text-foreground/80"
                            )}
                          >
                            {userName}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-64 animate-in fade-in-0 zoom-in-95 slide-in-from-top-2"
                >
                  {/* User info header */}
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex items-center gap-3">
                      <Avatar className="h-10 w-10">
                        <AvatarFallback className={AVATAR_SURFACE}>
                          {displayInitials}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex flex-col">
                        <span className="font-medium text-popover-foreground">{displayName}</span>
                        {!isCompanyContext && (
                          <span className="text-xs text-muted-foreground">
                            {user?.email}
                          </span>
                        )}
                      </div>
                    </div>
                  </DropdownMenuLabel>

                  {/* Account switching - only for B2B users with company contacts */}
                  {hasCompanyContacts && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuLabel className="text-xs text-popover-foreground/70 font-normal">
                          Switch Account
                        </DropdownMenuLabel>
                        {/* Personal account */}
                        {/* The Check keeps text-foreground so it stays the
                            prominent "current account" marker at rest; the
                            focus rule's ! overrides it (and the leading icon's
                            muted default) only while the row is highlighted,
                            so nothing paints foreground-on-accent. */}
                        <DropdownMenuItem
                          onClick={() => handleAccountSwitch(originalUser!.id!)}
                          className="flex items-center gap-2 cursor-pointer focus:[&_svg]:!text-accent-foreground"
                        >
                          <User className="h-4 w-4" />
                          <span className="flex-1 truncate">
                            {originalUser!.businessName || `${originalUser!.firstName || ''} ${originalUser!.lastName || ''}`.trim() || 'Personal Account'}
                          </span>
                          {!activeContactId && <Check className="h-4 w-4 text-foreground" weight="bold" />}
                        </DropdownMenuItem>
                        {/* Company accounts */}
                        {originalUser!.companyContacts!.map((contact: typeof originalUser.companyContacts[number]) => (
                          <DropdownMenuItem
                            key={contact.id}
                            onClick={() => handleAccountSwitch(contact.id)}
                            className="flex items-center gap-2 cursor-pointer focus:[&_svg]:!text-accent-foreground"
                          >
                            <Buildings className="h-4 w-4" />
                            <span className="flex-1 truncate">
                              {contact.contactable?.businessName || contact.email || 'Company Account'}
                            </span>
                            {activeContactId === contact.id && <Check className="h-4 w-4 text-foreground" weight="bold" />}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuGroup>
                    </>
                  )}

                  <DropdownMenuSeparator />

                  {/* Personal settings */}
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
                      Personal Settings
                    </DropdownMenuLabel>
                    {/* No text-popover-foreground pinned on the item/link/icon/
                        label: DropdownMenuContent already supplies that colour
                        by inheritance at rest, and pinning it on the inner span
                        beat the item's own focus:text-accent-foreground, so the
                        label stayed white while the row went accent on hover.
                        focus:[&_svg]:!text-accent-foreground carries the icon
                        along so the hovered row recolours as one unit. */}
                    <DropdownMenuItem asChild className="focus:[&_svg]:!text-accent-foreground">
                      <Link to="/profile" className="flex items-center gap-2">
                        <UserCircle className="h-4 w-4" />
                        <span>Profile</span>
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild className="focus:[&_svg]:!text-accent-foreground">
                      <Link to="/orders" className="flex items-center gap-2">
                        <Package className="h-4 w-4" />
                        <span>Order History</span>
                      </Link>
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />

                  {/* Logout */}
                  {/* variant="destructive", not a hand-rolled text-destructive:
                      the variant swaps the hover fill to destructive/10 as well
                      as the text, so the row no longer paints red-on-accent. */}
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={handleLogout}
                    className="flex items-center gap-2 cursor-pointer"
                  >
                    <SignOut className="h-4 w-4" />
                    Log out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button asChild variant="default" size="sm" className="hidden lg:inline-flex">
                <Link to={`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`}>Sign In</Link>
              </Button>
            )}

            {/* Mobile Menu Button */}
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="lg:hidden text-foreground/70 hover:text-foreground hover:bg-muted"
                >
                  <List className="h-5 w-5" />
                  <span className="sr-only">Menu</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-80 overflow-y-auto">
                <SheetHeader className="text-left">
                  <SheetTitle className="font-display flex items-center gap-2">
                    {brand.logoUrl ? (
                      /* Same per-mode pair as the desktop header above. */
                      <>
                        <img
                          src={brand.logoUrl}
                          alt={brand.name}
                          className="h-6 w-auto dark:hidden"
                        />
                        <img
                          src={brand.darkLogoUrl || brand.logoUrl}
                          alt={brand.name}
                          className="hidden h-6 w-auto dark:block"
                        />
                      </>
                    ) : (
                      <>
                        <Storefront className="h-5 w-5 text-primary" weight="fill" />
                        {brand.name}
                      </>
                    )}
                  </SheetTitle>
                </SheetHeader>

                {/* Mobile Navigation */}
                <nav className="mt-8 flex flex-col gap-1">
                  {/* Main nav items with icons */}
                  {/* <Link
                    to="/"
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-3 px-3 py-3 rounded-lg text-base font-medium transition-all duration-200",
                      "animate-fade-in-up stagger-1",
                      isActive("/")
                        ? "bg-primary/10 text-primary"
                        : "hover:bg-muted text-foreground"
                    )}
                  >
                    <House className="h-5 w-5" weight={isActive("/") ? "fill" : "regular"} />
                    Home
                  </Link> */}
                  <Link
                    to={productsLinkWithFilters}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-3 px-3 py-3 rounded-lg text-base font-medium transition-all duration-200",
                      "animate-fade-in-up stagger-2",
                      isActive("/products")
                        ? "bg-primary/10 text-primary"
                        : "hover:bg-muted text-foreground"
                    )}
                  >
                    <Storefront className="h-5 w-5" weight={isActive("/products") ? "fill" : "regular"} />
                    Products
                  </Link>
                  <Link
                    to="/orders"
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-3 px-3 py-3 rounded-lg text-base font-medium transition-all duration-200",
                      "animate-fade-in-up stagger-3",
                      isActive("/orders")
                        ? "bg-primary/10 text-primary"
                        : "hover:bg-muted text-foreground"
                    )}
                  >
                    <Package className="h-5 w-5" weight={isActive("/orders") ? "fill" : "regular"} />
                    Orders
                  </Link>
                  <Link
                    to="/cart"
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-3 px-3 py-3 rounded-lg text-base font-medium transition-all duration-200",
                      "animate-fade-in-up stagger-4",
                      isActive("/cart")
                        ? "bg-primary/10 text-primary"
                        : "hover:bg-muted text-foreground"
                    )}
                  >
                    <ShoppingCart className="h-5 w-5" weight={isActive("/cart") ? "fill" : "regular"} />
                    Cart
                    {cartItemCount !== undefined && cartItemCount > 0 && (
                      <Badge variant="default" className="ml-auto">
                        {cartItemCount}
                      </Badge>
                    )}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      showIntercom();
                    }}
                    className={cn(
                      "flex items-center gap-3 px-3 py-3 rounded-lg text-base font-medium transition-all duration-200",
                      "animate-fade-in-up stagger-5",
                      "text-foreground/80 hover:text-foreground hover:bg-muted text-left w-full"
                    )}
                  >
                    <ChatCircle className="h-5 w-5" />
                    Support
                  </button>

                  {/* Separator */}
                  <div className="my-4 h-px bg-border animate-fade-in-up" style={{ animationDelay: "450ms" }} />

                  {/* User section */}
                  {isAuthenticated ? (
                    <>
                      <div
                        className="flex items-center gap-3 px-3 py-2 animate-fade-in-up"
                        style={{ animationDelay: "500ms" }}
                      >
                        <Avatar className="h-10 w-10">
                          <AvatarFallback className={AVATAR_SURFACE}>
                            {userInitials}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex flex-col">
                          <span className="font-medium text-sm">{userName}</span>
                          <span className="text-xs text-muted-foreground">
                            {user?.email}
                          </span>
                        </div>
                      </div>

                      {/* Account Switcher */}
                      <div
                        className="px-3 py-2 animate-fade-in-up"
                        style={{ animationDelay: "550ms" }}
                      >
                        <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
                          <Buildings className="h-3.5 w-3.5" />
                          Switch Account
                        </div>
                        <AccountSwitcher variant="mobile" />
                      </div>

                      <div className="my-2 h-px bg-border animate-fade-in-up" style={{ animationDelay: "600ms" }} />

                      <Link
                        to="/profile"
                        onClick={() => setMobileMenuOpen(false)}
                        className={cn(
                          "flex items-center gap-3 px-3 py-3 rounded-lg text-base font-medium transition-all duration-200 animate-fade-in-up",
                          isActive("/profile")
                            ? "bg-primary/10 text-primary"
                            : "hover:bg-muted text-foreground"
                        )}
                        style={{ animationDelay: "650ms" }}
                      >
                        <UserCircle className="h-5 w-5" weight={isActive("/profile") ? "fill" : "regular"} />
                        Profile
                      </Link>

                      <button
                        type="button"
                        onClick={(e) => {
                          setMobileMenuOpen(false);
                          handleLogout(e);
                        }}
                        className="flex items-center gap-3 px-3 py-3 rounded-lg text-base font-medium text-destructive hover:bg-destructive/10 transition-all duration-200 animate-fade-in-up w-full text-left"
                        style={{ animationDelay: "700ms" }}
                      >
                        <SignOut className="h-5 w-5" />
                        Log out
                      </button>
                    </>
                  ) : (
                    <>
                      <Link
                        to={`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`}
                        onClick={() => setMobileMenuOpen(false)}
                        className="flex items-center gap-3 px-3 py-3 rounded-lg text-base font-medium hover:bg-muted transition-all duration-200 animate-fade-in-up"
                        style={{ animationDelay: "500ms" }}
                      >
                        <User className="h-5 w-5" />
                        Sign In
                      </Link>
                      <Link
                        to={`/signup?redirect=${encodeURIComponent(location.pathname + location.search)}`}
                        onClick={() => setMobileMenuOpen(false)}
                        className="flex items-center justify-center px-3 py-3 rounded-lg text-base font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-all duration-200 animate-fade-in-up"
                        style={{ animationDelay: "550ms" }}
                      >
                        Create Account
                      </Link>
                    </>
                  )}
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    </header>
  );
}
