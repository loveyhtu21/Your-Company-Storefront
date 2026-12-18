import { useState } from "react";
import { useRouteLoaderData, useRevalidator, useNavigate, useLocation } from "react-router";
import { useAccountStore } from "~/lib/stores/account";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { toast } from "sonner";
import { Buildings, User, CaretDown, Check, SpinnerGap } from "@phosphor-icons/react";
import { cn } from "~/lib/utils";
import type { loader as rootLoader } from "~/root";
import { apiFetch } from "~/lib/api-client";
import { type JsonBody } from "~/lib/json";

interface AccountOption {
  id: string;
  name: string;
  email?: string;
  isPersonal: boolean;
  isCurrent: boolean;
}

interface AccountSwitcherProps {
  /** Variant for different contexts - header (pill dropdown) or mobile (full-width select) */
  variant?: "header" | "mobile";
  className?: string;
}

/**
 * Account switcher for B2B users with company contacts.
 * 
 * Uses the original user's companyContacts (available from the person who logged in)
 * to build the list of accounts. The activeContactId tracks which contact is selected.
 * 
 * To switch back to personal account, we pass the original user's customer ID
 * (not a contact ID) to the selectContact mutation.
 * 
 * Variants:
 * - "header": Compact pill with dropdown menu, color-coded by account type
 * - "mobile": Full-width select for mobile menu
 */
export function AccountSwitcher({ variant = "header", className }: AccountSwitcherProps) {
  // Get server auth state to ensure consistency
  const rootData = useRouteLoaderData<typeof rootLoader>("root");
  const serverUser = rootData?.user ?? null;

  const { originalUser, activeContactId } = useAccountStore();
  const revalidator = useRevalidator();
  const navigate = useNavigate();
  const location = useLocation();
  const [isLoading, setIsLoading] = useState(false);

  // Don't show if:
  // 1. Server says not authenticated (source of truth)
  // 2. No company contacts available in store
  if (!serverUser || !originalUser?.companyContacts || originalUser.companyContacts.length === 0) {
    return null;
  }

  // Build account list: original user's personal account + their company contacts
  const accounts: AccountOption[] = [
    // Personal account (the original user)
    {
      id: originalUser.id!, // Customer ID for switching back to personal
      name: originalUser.businessName || `${originalUser.firstName || ''} ${originalUser.lastName || ''}`.trim() || 'Personal Account',
      email: originalUser.email,
      isPersonal: true,
      isCurrent: !activeContactId, // Active when no contact is selected
    },
    // Company accounts (contacts the user can act as)
    ...originalUser.companyContacts.map((contact) => ({
      id: contact.id, // Contact ID for switching to this company
      name: contact.contactable?.businessName || contact.email || 'Company Account',
      email: contact.email,
      isPersonal: false,
      isCurrent: activeContactId === contact.id,
    })),
  ];

  const currentAccount = accounts.find((acc) => acc.isCurrent);
  const isCompanyContext = !!activeContactId;

  const handleAccountSwitch = async (selectedId: string) => {
    const selectedAccount = accounts.find((acc) => acc.id === selectedId);
    if (!selectedAccount || selectedAccount.isCurrent) return;

    setIsLoading(true);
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

      const accountName = selectedAccount.isPersonal ? "personal account" : selectedAccount.name;
      toast.success(`Switched to ${accountName}`);

      // On checkout, navigate to cart (checkout state can't carry over between accounts)
      if (location.pathname === "/checkout") {
        navigate("/cart");
      } else {
        revalidator.revalidate();
      }
    } catch (error: any) {
      console.error("Failed to switch account:", error);
      toast.error(error.message || "Failed to switch account");
    } finally {
      setIsLoading(false);
    }
  };

  // Mobile variant - uses Select for full-width display
  if (variant === "mobile") {
    return (
      <Select
        value={currentAccount?.id}
        onValueChange={handleAccountSwitch}
        disabled={isLoading}
      >
        <SelectTrigger className={cn("w-full", className)}>
          {isLoading ? (
            <SpinnerGap className="mr-2 h-4 w-4 animate-spin" />
          ) : currentAccount?.isPersonal ? (
            <User className="mr-2 h-4 w-4" />
          ) : (
            <Buildings className="mr-2 h-4 w-4" />
          )}
          <SelectValue placeholder="Select account">
            {currentAccount?.name}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {accounts.map((account) => (
            <SelectItem key={account.id} value={account.id}>
              <div className="flex items-center gap-3 w-full">
                {account.isPersonal ? (
                  <User className="h-4 w-4 text-muted-foreground shrink-0" />
                ) : (
                  <Buildings className="h-4 w-4 text-muted-foreground shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate" title={account.name}>{account.name}</p>
                  {account.email && (
                    <p className="text-xs text-muted-foreground truncate" title={account.email}>{account.email}</p>
                  )}
                </div>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  // Header variant - uses DropdownMenu with pill trigger
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          disabled={isLoading}
          className={cn(
            "flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium transition-all",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            "disabled:opacity-70 disabled:cursor-not-allowed",
            isCompanyContext
              ? "bg-primary/15 text-primary border border-primary/30 hover:bg-primary/20"
              : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground",
            className
          )}
        >
          {isLoading ? (
            <SpinnerGap className="h-4 w-4 animate-spin" />
          ) : isCompanyContext ? (
            <Buildings className="h-4 w-4" weight="fill" />
          ) : (
            <User className="h-4 w-4" />
          )}
          <span className="max-w-[150px] truncate" title={currentAccount?.name}>{currentAccount?.name}</span>
          {!isLoading && <CaretDown className="h-3 w-3 opacity-60" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
          Switch Account
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {accounts.map((account) => (
          <DropdownMenuItem
            key={account.id}
            onClick={() => handleAccountSwitch(account.id)}
            disabled={account.isCurrent || isLoading}
            className={cn(
              "flex items-center gap-3 cursor-pointer",
              "focus:[&_svg]:!text-accent-foreground",
              // bg-accent alone left this row painting default popover text,
              // muted sub-text and a text-primary check onto the accent fill —
              // and primary resolves to the same yellow as accent in branded
              // themes, so the check read as invisible. Pair the fill with its
              // own foreground for every child that had a colour pinned.
              account.isCurrent &&
                "bg-accent text-accent-foreground [&_p]:text-accent-foreground [&_svg]:!text-accent-foreground"
            )}
          >
            {account.isPersonal ? (
              <User className="h-4 w-4 text-muted-foreground shrink-0" />
            ) : (
              <Buildings className="h-4 w-4 text-muted-foreground shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <p className="font-medium truncate" title={account.name}>{account.name}</p>
              {account.email && (
                <p className="text-xs text-muted-foreground truncate" title={account.email}>{account.email}</p>
              )}
            </div>
            {account.isCurrent && (
              <Check className="h-4 w-4 shrink-0" weight="bold" />
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
