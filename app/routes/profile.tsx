import { useState, useEffect, lazy, Suspense } from "react";
import { Form, Link, useActionData, useNavigation, useRevalidator, useRouteLoaderData } from "react-router";

const PhoneInput = lazy(() =>
  import("react-phone-input-2").then((mod) => ({
    default: mod.default,
  }))
);
import type { Route } from "./+types/profile";
import { MainLayout } from "~/components/layout";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Separator } from "~/components/ui/separator";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  User,
  Envelope,
  Phone,
  MapPin,
  Package,
  PencilSimple,
  Plus,
  SignIn,
  ArrowRight,
  SpinnerGap,
  Check,
  Buildings,
  CaretRight,
  CaretDown,
  CreditCard,
  Trash,
} from "@phosphor-icons/react";
import { CountryDropdown, RegionDropdown } from "react-country-region-selector";
import { ThemeToggle } from "~/components/theme-toggle";
import { toast } from "sonner";
import { apiFetch } from "~/lib/api-client";
import { cn } from "~/lib/utils";
import { getBrandLogoUrl, getBrandStoreName } from "~/lib/brand";
import { getSession } from "~/lib/session.server";
import { useAuthStore } from "~/lib/stores/auth";
import { useAccountStore } from "~/lib/stores/account";
import { clearCartLocalStorage, useCartStore } from "~/lib/stores/cart";
import type { loader as rootLoader } from "~/root";
import { getBrandName } from "~/lib/seo/brand";
import { NorthCheckoutProvider, NorthAddCardSection } from "~/components/north";
import { type JsonBody } from "~/lib/json";
import { addCustomerAddress, createApiClient, getAccount, getMe, removeCustomerPaymentMethod, updateCustomer, updateCustomerAddress, updateCustomerPaymentMethod } from "~/lib/rest/api.server";

export function meta({ matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  return [
    { title: `Profile | ${brand}` },
    { name: "description", content: "Manage your profile and addresses" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const session = await getSession(request);
  const client = await createApiClient(request);

  const accountResult = await getAccount(client);

  if (!session?.token) {
    return {
      account: {
        name: getBrandStoreName(),
        logoUrl: getBrandLogoUrl(),
        northPaymentMethodId: accountResult.data?.northPaymentMethodId,
        storefrontPaymentProvider: accountResult.data?.storefrontPaymentProvider,
      },
      isAuthenticated: false,
      customer: null,
      apiError: accountResult.error || undefined,
    };
  }

  const meResult = await getMe(client);
  const criticalError = accountResult.error || meResult.error;

  return {
    account: {
      name: getBrandStoreName(),
      logoUrl: getBrandLogoUrl(),
      // Which gateway (if any) can vault a card from the profile page. North's
      // zero-dollar STORAGE session is the only add-a-card path we have; a
      // Stripe storefront still saves cards only at checkout.
      northPaymentMethodId: accountResult.data?.northPaymentMethodId,
      storefrontPaymentProvider: accountResult.data?.storefrontPaymentProvider,
    },
    isAuthenticated: true,
    customer: meResult.data?.customer || null,
    apiError: criticalError || undefined,
  };
}

export async function action({ request }: Route.ActionArgs) {
  const session = await getSession(request);
  if (!session?.token) {
    return { error: "Not authenticated" };
  }

  const client = await createApiClient(request);
  const formData = await request.formData();
  const intent = formData.get("intent") as string;

  try {
    if (intent === "updateProfile") {
      const firstName = formData.get("firstName") as string;
      const lastName = formData.get("lastName") as string;
      const email = formData.get("email") as string;
      const phoneNumber = formData.get("phoneNumber") as string;

      if (!firstName?.trim() || !lastName?.trim()) {
        return { error: "First name and last name are required" };
      }
      if (!email?.includes("@")) {
        return { error: "Please enter a valid email address" };
      }

      const result = await updateCustomer(client, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phoneNumber: phoneNumber?.trim() || "",
      });

      if (result.error) {
        return { error: result.error.message, apiError: result.error };
      }

      return { success: true, message: "Profile updated successfully" };
    }

    if (intent === "addAddress") {
      const address1 = formData.get("address1") as string;
      const address2 = formData.get("address2") as string;
      const city = formData.get("city") as string;
      const state = formData.get("state") as string;
      const zipCode = formData.get("zipCode") as string;
      const countryCode = formData.get("countryCode") as string || "US";
      const name = formData.get("name") as string;

      if (!address1?.trim() || !city?.trim() || !state?.trim() || !zipCode?.trim()) {
        return { error: "Please fill in all required address fields" };
      }

      const result = await addCustomerAddress(client, {
        address1: address1.trim(),
        address2: address2?.trim() || undefined,
        city: city.trim(),
        state: state.trim(),
        zipCode: zipCode.trim(),
        countryCode: countryCode.trim(),
        name: name?.trim() || "",
      });

      if (result.error) {
        return { error: result.error.message, apiError: result.error };
      }

      return { success: true, message: "Address added successfully" };
    }

    if (intent === "updateAddress") {
      const addressId = formData.get("addressId") as string;
      const address1 = formData.get("address1") as string;
      const address2 = formData.get("address2") as string;
      const city = formData.get("city") as string;
      const state = formData.get("state") as string;
      const zipCode = formData.get("zipCode") as string;
      const countryCode = formData.get("countryCode") as string;
      const name = formData.get("name") as string;
      const isPrimary = formData.get("isPrimary") === "true";

      if (!addressId) {
        return { error: "Address ID is required" };
      }

      const result = await updateCustomerAddress(client, {
        id: addressId,
        address1: address1?.trim() || undefined,
        address2: address2 != null ? address2.trim() : undefined,
        city: city?.trim() || undefined,
        state: state?.trim() || undefined,
        zipCode: zipCode?.trim() || undefined,
        countryCode: countryCode?.trim() || undefined,
        name: name != null ? name.trim() : undefined,
        isPrimary,
      });

      if (result.error) {
        return { error: result.error.message, apiError: result.error };
      }

      return { success: true, message: "Address updated successfully" };
    }

    if (intent === "setPrimaryAddress") {
      const addressId = formData.get("addressId") as string;

      if (!addressId) {
        return { error: "Address ID is required" };
      }

      const result = await updateCustomerAddress(client, {
        id: addressId,
        isPrimary: true,
      });

      if (result.error) {
        return { error: result.error.message, apiError: result.error };
      }

      return { success: true, message: "Primary address updated" };
    }

    if (intent === "removePaymentMethod") {
      const customerPaymentMethodId = formData.get("customerPaymentMethodId") as string;

      if (!customerPaymentMethodId) {
        return { error: "Payment method ID is required" };
      }

      const result = await removeCustomerPaymentMethod(client, {
        customerPaymentMethodId,
      });

      if (result.error) {
        return { error: result.error.message, apiError: result.error };
      }

      return { success: true, message: "Card removed" };
    }

    if (intent === "updatePaymentMethod") {
      const customerPaymentMethodId = formData.get("customerPaymentMethodId") as string;
      const name = formData.get("name") as string;

      if (!customerPaymentMethodId) {
        return { error: "Payment method ID is required" };
      }

      const result = await updateCustomerPaymentMethod(client, {
        customerPaymentMethodId,
        name: name?.trim() || null,
      });

      if (result.error) {
        return { error: result.error.message, apiError: result.error };
      }

      return { success: true, message: "Card updated" };
    }

    return { error: "Unknown action" };
  } catch (error: any) {
    return { error: error?.message || "Something went wrong" };
  }
}

function getDisplayName(customer: any) {
  const fullName = [customer?.firstName, customer?.lastName].filter(Boolean).join(" ").trim();
  return fullName || customer?.businessName || "Your account";
}

function getInitials(customer: any) {
  const first = customer?.firstName?.[0] || customer?.businessName?.[0] || "A";
  const last = customer?.lastName?.[0] || customer?.businessName?.split(" ")?.[1]?.[0] || "";
  return `${first}${last}`.toUpperCase();
}

export default function Profile({ loaderData }: Route.ComponentProps) {
  const { isAuthenticated, customer, account } = loaderData;
  const rootData = useRouteLoaderData<typeof rootLoader>("root");
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const isSubmitting = navigation.state === "submitting";
  const hasCompanyContacts = !!rootData?.originalUser?.companyContacts?.length;
  const { originalUser, activeContactId } = useAccountStore();

  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isAddingAddress, setIsAddingAddress] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [editingPaymentMethodId, setEditingPaymentMethodId] = useState<string | null>(null);
  const [isAddingCard, setIsAddingCard] = useState(false);
  // Bumped on every open so the add-card dialog mounts a FRESH
  // <NorthAddCardSection>: North's checkout.mount() is one-shot and each card
  // entry needs its own STORAGE session.
  const [addCardKey, setAddCardKey] = useState(0);
  const [phone, setPhone] = useState(customer?.phoneNumber?.replace(/^\+/, "") || "");
  const [phoneError, setPhoneError] = useState("");
  const [isSwitchingAccount, setIsSwitchingAccount] = useState(false);
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    import("react-phone-input-2/lib/style.css");
    setIsClient(true);
  }, []);

  useEffect(() => {
    setPhone(customer?.phoneNumber?.replace(/^\+/, "") || "");
  }, [customer?.phoneNumber]);

  // Close dialogs on successful action
  useEffect(() => {
    if (actionData?.success) {
      setIsEditingProfile(false);
      setIsAddingAddress(false);
      setEditingAddressId(null);
      setEditingPaymentMethodId(null);
    }
  }, [actionData]);

  // The add-card flow doesn't go through this route's <Form> action (the North
  // panel posts JSON to /api/payment-methods mid-flow), so it closes itself and
  // asks the loader for the refreshed card list.
  const handleCardSaved = () => {
    setIsAddingCard(false);
    toast.success("Card saved");
    revalidator.revalidate();
  };

  const handleLogout = () => {
    useAuthStore.getState().logout();
    useCartStore.getState().clearCart();
    clearCartLocalStorage();
    useAccountStore.getState().clearAccount();
    window.location.href = "/api/logout";
  };

  const handleAccountSwitch = async (selectedId: string) => {
    setIsSwitchingAccount(true);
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

      revalidator.revalidate();
    } catch (error: any) {
      toast.error(error.message || "Failed to switch account");
    } finally {
      setIsSwitchingAccount(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <MainLayout>
        <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-4">
          <Card className="border-border bg-card max-w-lg mx-auto py-6">
            <CardContent className="flex flex-col items-center justify-center py-0">
              <div className="rounded-full bg-muted p-4 lg:p-5 mb-4 lg:mb-5">
                <SignIn className="h-10 w-10 text-muted-foreground" />
              </div>
              <h2 className="text-xl font-medium mb-2">
                Sign in to view your profile
              </h2>
              {/* mt-0 cancels app.css's 24px top margin on any p that isn't a
                  first child; without it the h2's mb-2 became a 32px gap and
                  the heading sat further from its own sentence than from the
                  icon above it. Same fix the orders empty states already carry. */}
              <p className="mt-0 text-muted-foreground text-center max-w-md mb-6">
                Please sign in to your account to manage your profile and addresses.
              </p>
              <Button asChild>
                <Link to="/login?redirect=/profile">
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

  const addresses = customer?.addresses || [];
  const paymentMethods = customer?.customerPaymentMethods || [];
  // Adding a card from the profile needs North: it's a zero-dollar STORAGE
  // session through North's hosted fields. Stripe storefronts have no equivalent
  // here, so they keep saving cards at checkout only.
  const canAddCard =
    account?.storefrontPaymentProvider !== "stripe" && !!account?.northPaymentMethodId;

  const openAddCard = () => {
    setAddCardKey((key) => key + 1);
    setIsAddingCard(true);
  };
  const displayName = getDisplayName(customer);
  const initials = getInitials(customer);
  const accountOptions =
    hasCompanyContacts && originalUser
      ? [
        {
          id: originalUser.id || "",
          name:
            originalUser.businessName ||
            [originalUser.firstName, originalUser.lastName]
              .filter(Boolean)
              .join(" ")
              .trim() ||
            "Personal",
          isPersonal: true,
          isCurrent: !activeContactId,
        },
        ...(originalUser.companyContacts || []).map((contact: any) => ({
          id: contact.id,
          name:
            contact.contactable?.businessName ||
            contact.email ||
            "Company",
          isPersonal: false,
          isCurrent: activeContactId === contact.id,
        })),
      ]
      : [];

  return (
    <MainLayout>
      {/* Same container rhythm as Products, Orders and Cart: px-3 lg:px-4 with
          py-3 lg:py-4. pb-28 clears the mobile bottom nav, and lg:pb-4 is
          required to put the desktop page back on py-4 — a bare pb-28 wins over
          py-* at every width, so without it desktop carries 112px of dead space
          under the last card. */}
      <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-3 lg:py-4 pb-28 lg:pb-4">
        <div className="mb-2 hidden lg:mb-3 lg:block">
          <h1 className="lg:text-2xl text-xl font-semibold tracking-tight">Your Profile</h1>
          <p className="mt-0 text-sm text-muted-foreground">
            Manage your profile, addresses, and account preferences.
          </p>
        </div>

        {/* Success/Error Messages */}
        {actionData?.error && (
          <div className="mb-6 rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive">
            {actionData.error}
          </div>
        )}
        {actionData?.success && actionData?.message && (
          <div className="mb-6 rounded-lg border border-green-500/50 bg-green-500/10 p-4 text-sm text-green-700 dark:text-green-400 flex items-center gap-2">
            <Check className="h-4 w-4" />
            {actionData.message}
          </div>
        )}

        <div className="space-y-4">
          {/* Mobile Account Layout */}
          <section className="space-y-3 lg:hidden">
            {/* Header: name left, icons right */}
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1 pt-1">
                <h2 className="truncate leading-tight text-xl">
                  {displayName}
                </h2>
                <p className="mt-0.5 truncate text-sm text-muted-foreground">
                  {customer?.email || "No email on file"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <ThemeToggle />
                {hasCompanyContacts ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        disabled={isSwitchingAccount}
                        // hover:bg-secondary/80, not hover:bg-muted: --secondary
                        // is brand-overridden per account while --muted is not,
                        // so swapping the background to muted on hover left
                        // text-secondary-foreground stranded against a surface
                        // it was never computed for. Fading the same background
                        // keeps the pair intact for any brand colour.
                        className="flex size-10 items-center justify-center rounded-full bg-secondary text-secondary-foreground text-sm font-semibold transition-colors hover:bg-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {isSwitchingAccount ? (
                          <SpinnerGap className="h-4 w-4 animate-spin" />
                        ) : (
                          initials
                        )}
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-64">
                      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                        Switch account
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {accountOptions.map((account) => (
                        <DropdownMenuItem
                          key={account.id}
                          onClick={() => handleAccountSwitch(account.id)}
                          disabled={account.isCurrent || isSwitchingAccount}
                          className={cn(
                            "cursor-pointer gap-3",
                            account.isCurrent && "bg-accent text-accent-foreground"
                          )}
                        >
                          {account.isPersonal ? (
                            <User className={cn("h-4 w-4 shrink-0", account.isCurrent ? "text-accent-foreground" : "text-muted-foreground")} />
                          ) : (
                            <Buildings className={cn("h-4 w-4 shrink-0", account.isCurrent ? "text-accent-foreground" : "text-muted-foreground")} />
                          )}
                          <span className="flex-1 truncate">
                            {account.name}
                          </span>
                          {account.isCurrent && (
                            <Check
                              className="h-4 w-4 shrink-0 text-accent-foreground"
                              weight="bold"
                            />
                          )}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : (
                  <div className="flex size-10 items-center justify-center rounded-full bg-secondary text-secondary-foreground text-sm font-semibold">
                    {initials}
                  </div>
                )}
              </div>
            </div>

            {/* Menu List */}
            <div className="overflow-hidden rounded-2xl border border-border">
              <button
                type="button"
                className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors active:bg-muted"
                onClick={() => setIsEditingProfile(true)}
              >
                <div className="flex size-9 items-center justify-center rounded-full bg-secondary">
                  <User className="h-[18px] w-[18px] text-secondary-foreground" />
                </div>
                {/* [&>p]:mt-0 + explicit leading: app.css gives every <p> a 28px
                    line-height and a 24px top margin when it isn't the first
                    child, so the subtitle hung 24px under its title instead of
                    reading as one row. Same fix as the address block below. */}
                <div className="min-w-0 flex-1 [&>p]:mt-0">
                  <p className="text-[15px] font-medium leading-5 text-foreground">
                    Personal information
                  </p>
                  <p className="mt-0.5 text-xs leading-4 text-muted-foreground">
                    Name, email, and phone
                  </p>
                </div>
                <CaretRight className="h-5 w-5 shrink-0 text-muted-foreground" />
              </button>

              <Separator />

              <Link
                to="/orders"
                className="flex w-full items-center gap-3.5 px-4 py-3.5 transition-colors active:bg-muted"
              >
                <div className="flex size-9 items-center justify-center rounded-full bg-secondary">
                  <Package className="h-[18px] w-[18px] text-secondary-foreground" />
                </div>
                {/* Same [&>p]:mt-0 as the row above — see the note there. */}
                <div className="min-w-0 flex-1 [&>p]:mt-0">
                  <p className="text-[15px] font-medium leading-5 text-foreground">
                    Order history
                  </p>
                  <p className="mt-0.5 text-xs leading-4 text-muted-foreground">
                    View past orders
                  </p>
                </div>
                <CaretRight className="h-5 w-5 shrink-0 text-muted-foreground" />
              </Link>
            </div>

            {/* Saved Addresses */}
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-base font-semibold">Saved addresses</h3>
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setIsAddingAddress(true)}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Add
                </Button>
              </div>

              {addresses.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-muted py-8 text-center">
                  <MapPin className="mx-auto mb-2.5 h-8 w-8 text-muted-foreground/25" />
                  <p className="text-sm font-medium">No addresses yet</p>
                  <p className="mx-auto mt-1 max-w-[200px] text-xs text-muted-foreground">
                    Add a delivery address for faster checkout.
                  </p>
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-border">
                  {addresses.map((address: any, index: number) => (
                    <div key={address.id}>
                      {index > 0 && <Separator />}
                      <div className="flex items-start gap-3 p-4">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted">
                          <MapPin className="h-[18px] w-[18px] text-foreground/70" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[15px] font-medium">
                              {address.name || "Address"}
                            </span>
                            {address.isPrimary && (
                              <Badge className="bg-primary/15 px-1.5 py-0 text-[10px] text-primary">
                                Primary
                              </Badge>
                            )}
                          </div>
                          {/* Same app.css <p> margin trap as AddressCard: the
                              city line is not a first child, so it inherited a
                              24px top margin and split the address in two. */}
                          <div className="mt-0.5 text-sm leading-relaxed text-muted-foreground [&>p]:mt-0">
                            <p>
                              {[address.address1, address.address2]
                                .filter(Boolean)
                                .join(", ")}
                            </p>
                            <p>
                              {[address.city, address.state, address.zipCode]
                                .filter(Boolean)
                                .join(", ")}
                            </p>
                          </div>
                          {!address.isPrimary && (
                            <Form method="post" className="mt-1.5">
                              <input type="hidden" name="intent" value="setPrimaryAddress" />
                              <input type="hidden" name="addressId" value={address.id} />
                              <Button
                                type="submit"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-0 text-xs text-primary hover:bg-transparent hover:underline"
                              >
                                Set as primary
                              </Button>
                            </Form>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit address ${address.name || "Address"}`}
                          className="size-8 shrink-0 rounded-full"
                          onClick={() => setEditingAddressId(address.id)}
                        >
                          <PencilSimple className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Saved cards (mobile) */}
            {(paymentMethods.length > 0 || canAddCard) && (
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-base font-semibold">Saved cards</h3>
                  {canAddCard && paymentMethods.length > 0 && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={openAddCard}
                    >
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      Add
                    </Button>
                  )}
                </div>
                {paymentMethods.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-border bg-muted py-8 text-center">
                    <CreditCard className="mx-auto mb-2.5 h-8 w-8 text-muted-foreground/25" />
                    <p className="text-sm font-medium">No saved cards yet</p>
                    <p className="mx-auto mt-1 max-w-[220px] text-xs text-muted-foreground">
                      Add a card now, or tick "Save this card" at checkout.
                    </p>
                    <Button variant="outline" size="sm" className="mt-4" onClick={openAddCard}>
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      Add card
                    </Button>
                  </div>
                ) : (
                <div className="overflow-hidden rounded-2xl border border-border">
                  {paymentMethods.map((pm: any, index: number) => (
                    <div key={pm.id}>
                      {index > 0 && <Separator />}
                      <div className="flex items-center gap-3 p-4">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted">
                          <CreditCard className="h-[18px] w-[18px] text-foreground/70" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="block text-[15px] font-medium">
                            {pm.name || pm.label || `${pm.accttype || "Card"} •••• ${pm.last4 || ""}`}
                          </span>
                          {pm.name && (
                            <span className="block text-xs text-muted-foreground">
                              {`${pm.accttype || "Card"} •••• ${pm.last4 || ""}`}
                            </span>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 shrink-0 rounded-full text-muted-foreground"
                          aria-label="Edit card"
                          onClick={() => setEditingPaymentMethodId(pm.id)}
                        >
                          <PencilSimple className="h-4 w-4" />
                        </Button>
                        <Form method="post">
                          <input type="hidden" name="intent" value="removePaymentMethod" />
                          <input type="hidden" name="customerPaymentMethodId" value={pm.id} />
                          <Button
                            type="submit"
                            variant="ghost"
                            size="icon"
                            className="size-8 shrink-0 rounded-full text-muted-foreground hover:text-destructive"
                            aria-label="Remove card"
                          >
                            <Trash className="h-4 w-4" />
                          </Button>
                        </Form>
                      </div>
                    </div>
                  ))}
                </div>
                )}
              </div>
            )}

            {/* Sign out */}
            <button
              type="button"
              className="w-full py-3 text-center text-sm font-medium text-destructive transition-colors active:text-destructive/70"
              onClick={handleLogout}
            >
              Sign out
            </button>
          </section>

          {/* Profile Information (desktop) */}
          {/* lg:flex, not lg:block — `hidden` has to be undone at lg, but
              lg:block also killed the Card primitive's own `flex flex-col
              gap-6`, so its 24px header-to-content gap never applied and each
              card hand-rolled a pb-6 on CardHeader instead. lg:flex restores
              the primitive's gap so these three cards space themselves the
              same way every other Card in the app does. */}
          <Card className="hidden border-border bg-card lg:flex py-4 gap-2">
            <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between px-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <User className="h-5 w-5" />
                  Personal Information
                </CardTitle>
                <CardDescription className="mt-1 leading-7">
                  Keep your contact details up to date for checkout and delivery.
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" className="w-full sm:w-auto" onClick={() => setIsEditingProfile(true)}>
                <PencilSimple className="h-4 w-4 mr-2" />
                Edit
              </Button>
            </CardHeader>
            <CardContent className="px-4">
              <div className="grid gap-3 lg:grid-cols-3">
                <div className="flex items-center gap-3 rounded-2xl bg-muted p-4">
                  <div className="rounded-xl bg-background p-2 shadow-sm">
                    <User className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm text-muted-foreground">Name</p>
                    <p className="font-medium mt-0">
                      {customer?.firstName} {customer?.lastName}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-2xl bg-muted p-4">
                  <div className="rounded-xl bg-background p-2 shadow-sm">
                    <Envelope className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm text-muted-foreground">Email</p>
                    <p className="font-medium break-all mt-0">{customer?.email || "—"}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-2xl bg-muted p-4">
                  <div className="rounded-xl bg-background p-2 shadow-sm">
                    <Phone className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm text-muted-foreground">Phone</p>
                    <p className="font-medium mt-0">{customer?.phoneNumber || "—"}</p>
                  </div>
                </div>

                {customer?.businessName && (
                  <div className="flex items-center gap-3 rounded-2xl bg-muted p-4 lg:col-span-3">
                    <div className="rounded-xl bg-background p-2 shadow-sm">
                      <User className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm text-muted-foreground">Business</p>
                      <p className="font-medium">{customer.businessName}</p>
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Addresses (desktop) */}
          <Card className="hidden border-border bg-card lg:flex py-4 gap-2">
            <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between px-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="h-5 w-5" />
                  Addresses
                </CardTitle>
                <CardDescription className="mt-1 leading-7">
                  Manage your saved delivery destinations.
                </CardDescription>
              </div>
              {addresses.length > 0 && (
                <Button variant="outline" size="sm" className="w-full sm:w-auto" onClick={() => setIsAddingAddress(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Address
                </Button>
              )}
            </CardHeader>
            <CardContent className="px-4">
              {addresses.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-border bg-muted py-10 text-center">
                  <MapPin className="h-12 w-12 mx-auto text-muted-foreground/30 mb-4" />
                  <p className="text-base font-medium mt-0">No addresses saved yet</p>
                  <p className="mx-auto mt-1 max-w-xs text-sm leading-relaxed text-muted-foreground">
                    Add your first delivery location so checkout is faster next time.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-5"
                    onClick={() => setIsAddingAddress(true)}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add your first address
                  </Button>
                </div>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {addresses.map((address: any) => (
                    <AddressCard
                      key={address.id}
                      address={address}
                      onEdit={() => setEditingAddressId(address.id)}
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Payment Methods (desktop) */}
          <Card className="hidden border-border bg-card lg:flex py-4 gap-2">
            <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between px-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard className="h-5 w-5" />
                  Payment Methods
                </CardTitle>
                <CardDescription className="mt-1 leading-7">
                  Cards you've saved for faster checkout.
                </CardDescription>
              </div>
              {canAddCard && paymentMethods.length > 0 && (
                <Button variant="outline" size="sm" className="w-full sm:w-auto" onClick={openAddCard}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Card
                </Button>
              )}
            </CardHeader>
            <CardContent className="px-4">
              {paymentMethods.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-border bg-muted py-10 text-center">
                  <CreditCard className="h-12 w-12 mx-auto text-muted-foreground/30 mb-4" />
                  <p className="text-base font-medium mt-0">No saved cards yet</p>
                  <p className="mx-auto mt-1 max-w-xs text-sm leading-relaxed text-muted-foreground">
                    {canAddCard
                      ? "Add a card now, or check \"Save this card\" at checkout."
                      : "Check \"Save this card\" at checkout to reuse it next time."}
                  </p>
                  {canAddCard && (
                    <Button variant="outline" size="sm" className="mt-5" onClick={openAddCard}>
                      <Plus className="h-4 w-4 mr-2" />
                      Add Card
                    </Button>
                  )}
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-border">
                  {paymentMethods.map((pm: any, index: number) => (
                    <div key={pm.id}>
                      {index > 0 && <Separator />}
                      <div className="flex items-center gap-3 p-4">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
                          <CreditCard className="h-5 w-5 text-foreground/70" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="block text-[15px] font-medium">
                            {pm.name || pm.label || `${pm.accttype || "Card"} •••• ${pm.last4 || ""}`}
                          </span>
                          {pm.name && (
                            <span className="block text-sm text-muted-foreground">
                              {`${pm.accttype || "Card"} •••• ${pm.last4 || ""}`}
                            </span>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-muted-foreground"
                          onClick={() => setEditingPaymentMethodId(pm.id)}
                        >
                          <PencilSimple className="h-4 w-4 mr-2" />
                          Edit
                        </Button>
                        <Form method="post">
                          <input type="hidden" name="intent" value="removePaymentMethod" />
                          <input type="hidden" name="customerPaymentMethodId" value={pm.id} />
                          <Button
                            type="submit"
                            variant="ghost"
                            size="sm"
                            className="text-muted-foreground hover:text-destructive"
                          >
                            <Trash className="h-4 w-4 mr-2" />
                            Remove
                          </Button>
                        </Form>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Standalone Dialogs (shared by mobile + desktop) */}
        <Dialog open={isEditingProfile} onOpenChange={setIsEditingProfile}>
          <DialogContent
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain p-4 lg:p-6"
            onOpenAutoFocus={(event) => event.preventDefault()}
          >
            <DialogHeader>
              <DialogTitle>Edit Profile</DialogTitle>
            </DialogHeader>
            <Form method="post" className="space-y-4">
              <input type="hidden" name="intent" value="updateProfile" />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="firstName">First name</Label>
                  <Input
                    id="firstName"
                    name="firstName"
                    defaultValue={customer?.firstName || ""}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last name</Label>
                  <Input
                    id="lastName"
                    name="lastName"
                    defaultValue={customer?.lastName || ""}
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  defaultValue={customer?.email || ""}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="phoneNumber">Phone number</Label>
                <div className="relative phone-input-wrapper">
                  <input type="hidden" name="phoneNumber" value={phone ? `+${phone.replace(/^\+/, "")}` : ""} />
                  {isClient ? (
                    <Suspense
                      fallback={
                        <Input placeholder="Phone number" disabled />
                      }
                    >
                      <PhoneInput
                        {...(phone ? {} : { country: "us" })}
                        value={phone}
                        onChange={(value: string) => {
                          setPhone(value);
                          if (value && value.replace(/\D/g, "").length > 0 && value.replace(/\D/g, "").length < 10) {
                            setPhoneError("Invalid phone number");
                          } else {
                            setPhoneError("");
                          }
                        }}
                        inputProps={{
                          id: "phoneNumber",
                          autoComplete: "tel",
                        }}
                        containerClass="phone-input-container"
                        inputClass="phone-input-field"
                        buttonClass="phone-input-button"
                        dropdownClass="phone-input-dropdown"
                      />
                    </Suspense>
                  ) : (
                    <Input placeholder="Phone number" disabled />
                  )}
                  {phoneError && (
                    <p className="text-xs text-destructive mt-1">{phoneError}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={() => setIsEditingProfile(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" className="w-full sm:w-auto" disabled={isSubmitting || !!phoneError}>
                  {isSubmitting ? (
                    <>
                      <SpinnerGap className="h-4 w-4 mr-2 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    "Save Changes"
                  )}
                </Button>
              </div>
            </Form>
          </DialogContent>
        </Dialog>

        <Dialog open={isAddingAddress} onOpenChange={setIsAddingAddress}>
          <DialogContent
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain p-4 lg:p-6"
            onOpenAutoFocus={(event) => event.preventDefault()}
          >
            <DialogHeader>
              <DialogTitle>Add New Address</DialogTitle>
            </DialogHeader>
            <AddressForm
              intent="addAddress"
              isSubmitting={isSubmitting}
              onCancel={() => setIsAddingAddress(false)}
            />
          </DialogContent>
        </Dialog>

        {addresses.map((address: any) => (
          <Dialog
            key={address.id}
            open={editingAddressId === address.id}
            onOpenChange={(open) => { if (!open) setEditingAddressId(null); }}
          >
            <DialogContent
              className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain p-4 lg:p-6"
              onOpenAutoFocus={(event) => event.preventDefault()}
            >
              <DialogHeader>
                <DialogTitle>Edit Address</DialogTitle>
              </DialogHeader>
              <AddressForm
                intent="updateAddress"
                address={address}
                isSubmitting={isSubmitting}
                onCancel={() => setEditingAddressId(null)}
              />
            </DialogContent>
          </Dialog>
        ))}

        {/* Add a card on file (North zero-dollar STORAGE). Keyed on addCardKey so
            every open gets a brand-new <NorthAddCardSection> with its own session:
            North's checkout.mount() is one-shot. The dialog also unmounts the
            panel on close, which is the only safe way to take the hosted iframe
            down — it must never be hidden with display:none while live. */}
        <Dialog
          open={isAddingCard}
          onOpenChange={(open) => { if (!open) setIsAddingCard(false); }}
        >
          <DialogContent
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain p-4 lg:p-6"
            onOpenAutoFocus={(event) => event.preventDefault()}
          >
            <DialogHeader>
              <DialogTitle>Add a card</DialogTitle>
            </DialogHeader>
            <NorthCheckoutProvider>
              <NorthAddCardSection
                key={addCardKey}
                onSaved={handleCardSaved}
                onCancel={() => setIsAddingCard(false)}
              />
            </NorthCheckoutProvider>
          </DialogContent>
        </Dialog>

        {paymentMethods.map((pm: any) => (
          <Dialog
            key={pm.id}
            open={editingPaymentMethodId === pm.id}
            onOpenChange={(open) => { if (!open) setEditingPaymentMethodId(null); }}
          >
            <DialogContent className="p-4 lg:p-6" onOpenAutoFocus={(event) => event.preventDefault()}>
              <DialogHeader>
                <DialogTitle>Rename card</DialogTitle>
              </DialogHeader>
              <p className="text-sm text-muted-foreground -mt-2 mb-2">
                {`${pm.accttype || "Card"} •••• ${pm.last4 || ""}`}
              </p>
              <Form method="post" className="space-y-4">
                <input type="hidden" name="intent" value="updatePaymentMethod" />
                <input type="hidden" name="customerPaymentMethodId" value={pm.id} />
                <div className="space-y-2">
                  <Label htmlFor={`pm-name-${pm.id}`}>Card name</Label>
                  <Input
                    id={`pm-name-${pm.id}`}
                    name="name"
                    defaultValue={pm.name || ""}
                    placeholder="e.g. Personal Visa"
                    maxLength={255}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setEditingPaymentMethodId(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isSubmitting}>
                    {isSubmitting ? "Saving..." : "Save"}
                  </Button>
                </div>
              </Form>
            </DialogContent>
          </Dialog>
        ))}
      </div>
    </MainLayout>
  );
}

function AddressForm({
  intent,
  address,
  isSubmitting,
  onCancel,
}: {
  intent: "addAddress" | "updateAddress";
  address?: any;
  isSubmitting: boolean;
  onCancel: () => void;
}) {
  const [countryCode, setCountryCode] = useState(address?.countryCode || "US");
  const [state, setState] = useState(address?.state || "");
  const [isPrimary, setIsPrimary] = useState(address?.isPrimary || false);

  // These are native <select>s from react-country-region-selector, so they
  // can't use our Select component — they borrow Input's classes verbatim
  // instead, because each one sits beside a real Input (State/City,
  // Country/ZIP) and any drift shows up as a mismatched row. The old string
  // was a stale copy of an older Input: h-10 vs h-9 and bg-background vs
  // bg-input-background made the selects taller and lighter than their
  // neighbours. appearance-none drops the OS arrow, which rendered flush
  // against the right edge with no padding; pr-9 reserves room for the caret
  // rendered beside it at the same right-3 offset SelectTrigger uses.
  //
  // A <select> has no ::placeholder, so "Select state" is an ordinary option
  // and rendered at full foreground weight next to City's muted placeholder.
  // Callers mute the whole control while its value is empty (the native
  // equivalent of SelectTrigger's data-[placeholder]:text-muted-foreground);
  // [&>option]:text-foreground keeps the open list at full contrast so that
  // muting doesn't bleed into every option.
  const dropdownClassName =
    "border-input bg-input-background h-9 w-full min-w-0 appearance-none rounded-md border px-3 py-1 pr-9 text-base shadow-xs transition-[color,box-shadow] outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[1px] [&>option]:text-foreground";

  return (
    <Form method="post" className="space-y-4">
      <input type="hidden" name="intent" value={intent} />
      {address?.id && <input type="hidden" name="addressId" value={address.id} />}
      <input type="hidden" name="countryCode" value={countryCode} />
      <input type="hidden" name="state" value={state} />
      <input type="hidden" name="isPrimary" value={isPrimary ? "true" : "false"} />

      <div className="space-y-2">
        <Label htmlFor="name">Address label (optional)</Label>
        <Input
          id="name"
          name="name"
          placeholder="Home, Work, etc."
          defaultValue={address?.name || ""}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="address1">Street address</Label>
        <Input
          id="address1"
          name="address1"
          placeholder="123 Main Street"
          defaultValue={address?.address1 || ""}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="address2">Apt, suite, etc. (optional)</Label>
        <Input
          id="address2"
          name="address2"
          placeholder="Apt 4B"
          defaultValue={address?.address2 || ""}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="city">City</Label>
          <Input
            id="city"
            name="city"
            placeholder="New York"
            defaultValue={address?.city || ""}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="state">State</Label>
          <div className="relative">
            <RegionDropdown
              country={countryCode}
              countryValueType="short"
              value={state}
              valueType="short"
              onChange={(val) => setState(val)}
              blankOptionLabel="No country selected"
              defaultOptionLabel="Select state"
              className={cn(dropdownClassName, !state && "text-muted-foreground")}
              required
            />
            <CaretDown
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 opacity-50"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="zipCode">ZIP code</Label>
          <Input
            id="zipCode"
            name="zipCode"
            placeholder="10001"
            defaultValue={address?.zipCode || ""}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="countryCode">Country</Label>
          <div className="relative">
            <CountryDropdown
              value={countryCode}
              valueType="short"
              onChange={(val) => {
                setCountryCode(val);
                setState("");
              }}
              defaultOptionLabel="Select Country"
              className={cn(dropdownClassName, !countryCode && "text-muted-foreground")}
              required
            />
            <CaretDown
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 opacity-50"
            />
          </div>
        </div>
      </div>

      {intent === "updateAddress" && (
        <div className="flex items-center space-x-2 rounded-2xl bg-muted px-4 py-3">
          <Checkbox
            id={`isPrimary-${intent}`}
            checked={isPrimary}
            onCheckedChange={(checked) => setIsPrimary(checked === true)}
          />
          <Label
            htmlFor={`isPrimary-${intent}`}
            className="text-sm font-normal cursor-pointer"
          >
            Set as primary address
          </Label>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" className="w-full sm:w-auto" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <SpinnerGap className="h-4 w-4 mr-2 animate-spin" />
              Saving...
            </>
          ) : intent === "addAddress" ? (
            "Add Address"
          ) : (
            "Save Changes"
          )}
        </Button>
      </div>
    </Form>
  );
}

function AddressCard({
  address,
  onEdit,
}: {
  address: any;
  onEdit: () => void;
}) {
  const formatAddress = () => {
    const parts = [
      address.address1,
      address.address2,
      [address.city, address.state, address.zipCode].filter(Boolean).join(", "),
    ].filter(Boolean);
    return parts;
  };

  return (
    <div className="flex h-full flex-col rounded-3xl border border-border bg-muted p-4 shadow-sm transition-colors hover:border-primary/20">
      <div className="flex min-w-0 items-start gap-3">
        <div className="rounded-2xl bg-background p-2 shadow-sm">
          <MapPin className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{address.name || "Saved address"}</span>
          </div>
          {/* [&>p]:mt-0 + leading-5, not space-y-*: app.css gives every <p> a
              28px line-height and a 24px top margin when it isn't the first
              child, and Tailwind v4 compiles space-y-* inside :where() (zero
              specificity), so it loses to that base rule — the address lines
              were stacking ~24px apart instead of reading as one block. mt-1
              under the name matches the title/subtitle gap used page-wide. */}
          <div className="mt-0.5 text-sm leading-relaxed text-muted-foreground [&>p]:mt-0">
            {formatAddress().map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 ml-11 flex items-center justify-between gap-3">
        {!address.isPrimary ? (
          <Form method="post">
            <input type="hidden" name="intent" value="setPrimaryAddress" />
            <input type="hidden" name="addressId" value={address.id} />
            <Button type="submit" variant="outline" size="sm" className="rounded-full px-4">
              Set as primary
            </Button>
          </Form>
        ) : (
          <Badge className="h-9 rounded-full border border-primary/20 bg-primary/10 px-4 text-sm font-medium text-primary">
            Primary
          </Badge>
        )}

        <Button variant="outline" size="sm" className="rounded-full px-4" onClick={onEdit}>
          Edit
        </Button>
      </div>
    </div>
  );
}
