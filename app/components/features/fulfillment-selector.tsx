import { useState, useRef, useEffect, useCallback } from "react";
import { useLocation } from "react-router";
import { Button } from "~/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "~/components/ui/dialog";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "~/components/ui/tooltip";
import { TextSwitch } from "~/components/ui/text-switch";
import {
    Storefront,
    Truck,
    MapPin,
    Check,
    Plus,
    PencilSimple,
} from "@phosphor-icons/react";
import { addressOneLine, cn, joinAddressParts } from "~/lib/utils";
import type { Address, Location, FulfillmentType } from "~/lib/types";
import { toast } from "sonner";
import { AddAddressModal } from "./add-address-modal";
import { AuthPromptModal } from "./auth-prompt-modal";

// ============================================
// Truncated Text with Conditional Tooltip
// ============================================

interface TruncatedTextProps {
    text: string;
    className?: string;
}

/**
 * Text component that shows tooltip only when text is truncated
 */
function TruncatedText({ text, className }: TruncatedTextProps) {
    const textRef = useRef<HTMLSpanElement>(null);
    const [isTruncated, setIsTruncated] = useState(false);

    const checkTruncation = useCallback(() => {
        if (textRef.current) {
            setIsTruncated(textRef.current.scrollWidth > textRef.current.clientWidth);
        }
    }, []);

    useEffect(() => {
        checkTruncation();
        // Re-check on window resize
        window.addEventListener("resize", checkTruncation);
        return () => window.removeEventListener("resize", checkTruncation);
    }, [checkTruncation, text]);

    const textElement = (
        <span
            ref={textRef}
            className={cn("block min-w-0 flex-1 truncate", className)}
        >
            {text}
        </span>
    );

    if (!isTruncated) {
        return textElement;
    }

    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <span
                    ref={textRef}
                    className={cn("block min-w-0 flex-1 truncate cursor-help", className)}
                >
                    {text}
                </span>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-xs">
                <p className="text-xs">{text}</p>
            </TooltipContent>
        </Tooltip>
    );
}

// ============================================
// Types & Interfaces
// ============================================

interface FulfillmentSelectorProps {
    fulfillmentType: FulfillmentType;
    onFulfillmentTypeChange: (type: FulfillmentType) => void;
    pickupLocation?: Location | null;
    selectedShippingAddress?: Address | null;
    shippingAddresses?: Address[];
    onShippingAddressChange?: (addressId: string) => void;
    /** Whether user is authenticated - controls auth modal vs add address modal */
    isAuthenticated?: boolean;
    /** Whether to show "Add Address" button in shipping dialog */
    showAddAddress?: boolean;
    /** Custom class name for the container */
    className?: string;
    /** Callback to refetch addresses after adding new one */
    refetchAddresses?: () => void | Promise<void>;
    /** Callback when a new address is created — optimistically injects + selects it */
    onAddressCreated?: (address: Address) => void;
    /** Whether pickup locations are available (allows free switching even if none selected) */
    pickupAvailable?: boolean;
    /** Whether shipping is enabled for this account — hides the shipping toggle when false */
    shippingEnabled?: boolean;
}

// ============================================
// Main Fulfillment Selector Component
// ============================================

/**
 * Inline fulfillment selector component
 * Used on products and cart pages for selecting shipping/pickup method
 */
export function FulfillmentSelector({
    fulfillmentType,
    onFulfillmentTypeChange,
    pickupLocation,
    selectedShippingAddress,
    shippingAddresses = [],
    onShippingAddressChange,
    isAuthenticated = false,
    showAddAddress = false,
    className,
    refetchAddresses,
    onAddressCreated,
    pickupAvailable,
    shippingEnabled = true,
}: FulfillmentSelectorProps) {
    const [isAddressDialogOpen, setIsAddressDialogOpen] = useState(false);
    const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
    const [isAddAddressModalOpen, setIsAddAddressModalOpen] = useState(false);
    const location = useLocation();

    // Effective fulfillment type — treat as pickup when shipping is disabled
    const effectiveFulfillmentType = shippingEnabled ? fulfillmentType : "pick_up";
    const isPickup = effectiveFulfillmentType === "pick_up";
    const isShipping = effectiveFulfillmentType === "ship";

    // Effective shipping address - use selected or fallback to first available
    const effectiveShippingAddress = selectedShippingAddress || shippingAddresses[0] || null;

    // Determine if pickup should be enabled:
    // - If pickupAvailable prop is explicitly set, use that
    // - Otherwise, fall back to checking if pickupLocation exists (backward compatibility)
    const isPickupEnabled = pickupAvailable !== undefined ? pickupAvailable : !!pickupLocation;

    const switchOptions = [
        {
            value: "ship",
            label: "Shipping",
            icon: <Truck weight={isShipping ? "fill" : "regular"} className="h-4 w-4 sm:h-5 sm:w-5" />,
            disabled: false, // Always enabled - users can switch freely
        },
        {
            value: "pick_up",
            label: "Pickup",
            icon: <Storefront weight={isPickup ? "fill" : "regular"} className="h-4 w-4 sm:h-5 sm:w-5" />,
            disabled: !isPickupEnabled,
        },
    ];

    // Full address formatting - used for display
    // CSS truncate class will handle ellipsis when text overflows
    const fullShippingAddress = effectiveShippingAddress
        ? addressOneLine(effectiveShippingAddress)
        : "";

    const fullPickupAddress = pickupLocation?.address
        ? addressOneLine(pickupLocation.address)
        : "";

    // Stores routinely name a location after the street it is on, in which case
    // the name adds nothing beside the address and only steals width from it.
    const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
    const pickupLocationNameIsDistinct = Boolean(
        pickupLocation?.name &&
        pickupLocation.address &&
        !normalize(fullPickupAddress).startsWith(normalize(pickupLocation.name)),
    );

    const handleAddAddressClick = () => {
        if (!isAuthenticated) {
            // Show sign in modal for unauthenticated users
            setIsAuthModalOpen(true);
        } else {
            // Show add address modal for authenticated users
            setIsAddAddressModalOpen(true);
        }
    };

    const handleAddressAdded = (newAddress: Address) => {
        if (newAddress.id) {
            // Optimistically inject the new address + select it in one render batch.
            // No background refetchAddresses here — handleAddressCreated already updates
            // customer state optimistically, and fetchShippingRates (triggered by address
            // selection) will sync the full customer data from the server when it resolves.
            onAddressCreated?.(newAddress);
        }
        setIsAddAddressModalOpen(false);
    };

    return (
        <TooltipProvider>
            <div className={cn("flex flex-col gap-2.5 sm:gap-2.5 w-full", className)}>
                {/* Toggle Switch — hidden when shipping is disabled (pickup only) */}
                {shippingEnabled ? (
                    <TextSwitch
                        options={switchOptions}
                        value={fulfillmentType}
                        onChange={(val) => onFulfillmentTypeChange(val as FulfillmentType)}
                        size="md"
                        className="w-full"
                    />
                ) : (
                    <div className="flex items-center gap-1.5 sm:gap-2 py-1.5 sm:py-2 text-sm sm:text-base font-medium text-muted-foreground">
                        <Storefront className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" weight="fill" />
                        <span>Pickup</span>
                    </div>
                )}

                {/* Address Display Row - always full width */}
                {/* Hidden when pickup has no location to show, so it leaves no empty gap */}
                <div className={cn("flex items-center gap-1.5 sm:gap-2 min-h-[24px] sm:min-h-[28px] w-full min-w-0 overflow-hidden -mb-1", isPickup && !pickupLocation && "hidden")}>
                    {/* Pickup - Single location with conditional tooltip */}
                    {isPickup && pickupLocation && (
                        <>
                            <MapPin className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground shrink-0" weight="fill" />
                            <div className="flex items-center gap-1 min-w-0 flex-1 text-sm sm:text-base text-muted-foreground overflow-hidden">
                                {/* A location is often named after its street, and
                                    printing the name next to the full address then
                                    shows the same words twice, both truncated to
                                    illegibility. The name is only worth a line when
                                    it says something the address does not. */}
                                {pickupLocationNameIsDistinct && (
                                    <span
                                        className="max-w-[45%] truncate font-medium"
                                        title={pickupLocation.name ?? undefined}
                                    >
                                        {pickupLocation.name}:
                                    </span>
                                )}
                                {pickupLocation.address ? (
                                    <TruncatedText
                                        text={fullPickupAddress}
                                        className="text-sm sm:text-base hover:text-foreground transition-colors"
                                    />
                                ) : (
                                    <span className="truncate font-medium">{pickupLocation.name}</span>
                                )}
                            </div>
                            {/* No placeholder for an edit button here. Shipping
                                keeps one because its button comes and goes with
                                the shopper's sign-in and saved addresses, and
                                the row would reflow underneath it. Pickup has
                                no such button in any state, so the reserved
                                28px only ever shortened the address, cutting it
                                off about 36px before the space ran out. */}
                        </>
                    )}

                    {/* Shipping - with address */}
                    {isShipping && effectiveShippingAddress && (
                        <>
                            <MapPin className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground shrink-0" weight="fill" />
                            <div className="flex items-center gap-1 min-w-0 flex-1 overflow-hidden">
                                <span
                                    className="max-w-[45%] truncate font-medium text-sm sm:text-base text-muted-foreground"
                                    title={effectiveShippingAddress.name || "Deliver to"}
                                >
                                    {effectiveShippingAddress.name || "Deliver to"}:
                                </span>
                                <TruncatedText
                                    text={fullShippingAddress}
                                    className="text-sm sm:text-base text-muted-foreground hover:text-foreground transition-colors"
                                />
                            </div>
                            {/* Edit Icon Button */}
                            {isAuthenticated && shippingAddresses.length > 0 ? (
                                <Dialog open={isAddressDialogOpen} onOpenChange={setIsAddressDialogOpen}>
                                    <DialogTrigger asChild>
                                        <button
                                            className="text-primary hover:text-primary/90 transition-colors shrink-0 p-1 hover:bg-primary/10 rounded w-6 h-6 sm:w-[28px] sm:h-[28px] flex items-center justify-center cursor-pointer"
                                            title="Change Address"
                                        >
                                            <PencilSimple className="h-4 w-4 sm:h-5 sm:w-5" weight="regular" />
                                        </button>
                                    </DialogTrigger>
                                    <AddressSelectionDialog
                                        shippingAddresses={shippingAddresses}
                                        selectedShippingAddress={effectiveShippingAddress}
                                        onShippingAddressChange={onShippingAddressChange}
                                        onClose={() => setIsAddressDialogOpen(false)}
                                        showAddAddress={showAddAddress}
                                        refetchAddresses={refetchAddresses}
                                        onAddressCreated={onAddressCreated}
                                    />
                                </Dialog>
                            ) : (
                                <div className="shrink-0 w-6 h-6 sm:w-[28px] sm:h-[28px]" aria-hidden="true" />
                            )}
                        </>
                    )}

                    {/* Shipping - no address, show centered add button */}
                    {isShipping && !effectiveShippingAddress && (
                        <button
                            onClick={handleAddAddressClick}
                            className="flex items-center justify-center gap-1.5 sm:gap-2 w-full py-1.5 px-3 text-sm sm:text-base text-foreground hover:text-foreground/80 hover:bg-muted rounded-md transition-colors cursor-pointer border border-border hover:border-border"
                        >
                            <Plus className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" weight="bold" />
                            <span className="font-medium">Add shipping address</span>
                        </button>
                    )}
                </div>

                {/* Auth Prompt Modal - for unauthenticated users */}
                <AuthPromptModal
                    isOpen={isAuthModalOpen}
                    onClose={() => setIsAuthModalOpen(false)}
                    title="Sign in to add address"
                    description="Create an account or sign in to save shipping addresses for faster checkout."
                    redirectTo={location.pathname}
                />

                {/* Add Address Modal - for authenticated users */}
                <AddAddressModal
                    isOpen={isAddAddressModalOpen}
                    onClose={() => setIsAddAddressModalOpen(false)}
                    onSuccess={handleAddressAdded}
                    refetchAddresses={refetchAddresses}
                />
            </div>
        </TooltipProvider>
    );
}

// ============================================
// Address Selection Dialog
// ============================================

interface AddressSelectionDialogProps {
    shippingAddresses: Address[];
    selectedShippingAddress?: Address | null;
    onShippingAddressChange?: (addressId: string) => void;
    onClose: () => void;
    showAddAddress?: boolean;
    refetchAddresses?: () => void | Promise<void>;
    onAddressCreated?: (address: Address) => void;
}

/**
 * Address selection dialog for choosing delivery address
 */
function AddressSelectionDialog({
    shippingAddresses,
    selectedShippingAddress,
    onShippingAddressChange,
    onClose,
    showAddAddress = false,
    refetchAddresses,
    onAddressCreated,
}: AddressSelectionDialogProps) {
    const [isAddAddressModalOpen, setIsAddAddressModalOpen] = useState(false);

    const handleAddressSelect = (addressId: string | null | undefined, addressName: string | null | undefined) => {
        if (!addressId) return;
        onShippingAddressChange?.(addressId);
        onClose();
        toast.success("Delivery address selected", {
            description: `Shipping to ${addressName || 'selected address'}`,
        });
    };

    const handleAddAddress = () => {
        setIsAddAddressModalOpen(true);
    };

    const handleAddressAdded = (newAddress: Address) => {
        if (newAddress.id) {
            onAddressCreated?.(newAddress);
        }
        setIsAddAddressModalOpen(false);
        onClose();
    };

    // sm:max-w-md, never a bare max-w-md: DialogContent's own
    // max-w-[calc(100%-2rem)] is what holds the 1rem gutter off each screen edge
    // on mobile, and cn() runs tailwind-merge — an UNPREFIXED max-w here lands in
    // the same group and deletes it, leaving w-full to run the dialog edge to
    // edge. The sm: variant is a separate group, so it caps the width on wider
    // screens and leaves the gutter intact.
    return (
        <DialogContent className="sm:max-w-md max-h-[85vh] overflow-hidden flex flex-col">
            <DialogHeader>
                <DialogTitle className="font-display">Select Delivery Address</DialogTitle>
                {/* mt-0: DialogDescription renders a <p>, and it is not the first
                    child of DialogHeader, so the global
                    "p:not(:first-child) { mt-6 }" rule in app.css stacked 24px on
                    the header's own gap-2. */}
                <DialogDescription className="mt-0">Choose where you'd like your order delivered</DialogDescription>
            </DialogHeader>

            {/* No py-*: DialogContent is a grid with p-6 and gap-4, so py-4 here
                was added to BOTH of those — 16px on top of the 16px header gap,
                and 16px on top of the 24px bottom padding, which is why the gap
                under the last address card was 40px while the left and right
                sides stayed at 24px. Padding inside an overflow-y-auto box
                scrolls away with the content anyway; the dialog's own padding is
                the one that holds. */}
            <div className="flex-1 overflow-y-auto scrollbar-thin space-y-2">
                {/* Add Address Button */}
                {showAddAddress && (
                    <button
                        onClick={handleAddAddress}
                        className="w-full flex items-center gap-3 p-3 sm:p-4 rounded-xl border-2 border-dashed border-border hover:border-primary hover:bg-primary/5 text-left transition-all cursor-pointer"
                    >
                        {/* bg-muted, not bg-secondary: --secondary carries the
                            account's brand accent, so a dark brand colour hid
                            this glyph. --muted is the neutral, unbranded chip. */}
                        <div className="flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-muted text-muted-foreground">
                            <Plus className="h-4 w-4 sm:h-5 sm:w-5" />
                        </div>
                        <div className="flex-1">
                            <p className="font-medium text-sm sm:text-base">Add New Address</p>
                            {/* mt-0: not a first child, so the global
                                "p:not(:first-child) { mt-6 }" rule was pushing
                                this 24px off its title. */}
                            <p className="mt-0 text-xs sm:text-sm text-muted-foreground">Add a new delivery address</p>
                        </div>
                    </button>
                )}

                {/* Address List */}
                {shippingAddresses.filter(address => address.id).map((address) => (
                    <AddressCard
                        key={address.id}
                        address={address}
                        isSelected={selectedShippingAddress?.id === address.id}
                        onSelect={() => handleAddressSelect(address.id!, address.name || address.address1)}
                    />
                ))}

                {/* Empty State */}
                {shippingAddresses.length === 0 && (
                    <div className="text-center py-8 sm:py-12">
                        <div className="w-12 h-12 sm:w-16 sm:h-16 mx-auto mb-3 sm:mb-4 rounded-full bg-muted flex items-center justify-center">
                            <MapPin className="h-6 w-6 sm:h-8 sm:w-8 text-muted-foreground" />
                        </div>
                        {/* mt-0 on both: neither <p> is a first child, so the
                            global "p:not(:first-child) { mt-6 }" rule was adding
                            24px above each one. */}
                        <p className="mt-0 text-muted-foreground mb-2 text-sm sm:text-base">No saved addresses yet</p>
                        <p className="mt-0 text-xs sm:text-sm text-muted-foreground">
                            {showAddAddress ? 'Click "Add New Address" to add one' : 'Add an address during checkout'}
                        </p>
                        {!showAddAddress && (
                            <Button onClick={handleAddAddress} className="mt-4" size="sm">
                                <Plus className="mr-2 h-4 w-4" />
                                Add New Address
                            </Button>
                        )}
                    </div>
                )}
            </div>

            {/* Add Address Modal */}
            <AddAddressModal
                isOpen={isAddAddressModalOpen}
                onClose={() => setIsAddAddressModalOpen(false)}
                onSuccess={handleAddressAdded}
                refetchAddresses={refetchAddresses}
            />
        </DialogContent>
    );
}

// ============================================
// Address Card Component
// ============================================

interface AddressCardProps {
    address: Address;
    isSelected: boolean;
    onSelect: () => void;
}

/**
 * Address card for selection list
 */
function AddressCard({ address, isSelected, onSelect }: AddressCardProps) {
    return (
        <button
            onClick={onSelect}
            className={cn(
                "w-full flex items-start gap-2 sm:gap-3 p-3 sm:p-4 rounded-xl border-2 text-left transition-all cursor-pointer",
                isSelected
                    ? "border-primary bg-primary/5 shadow-sm"
                    : "border-transparent bg-muted hover:bg-muted hover:border-border"
            )}
        >
            <div
                className={cn(
                    "flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-full shrink-0 transition-colors",
                    isSelected
                        ? "bg-primary text-primary-foreground"
                        // See the Add New Address chip above: --secondary is
                        // brand-overridable, --muted is not.
                        : "bg-muted text-muted-foreground"
                )}
            >
                <MapPin className="h-4 w-4 sm:h-5 sm:w-5" weight="fill" />
            </div>
            <div className="flex-1 min-w-0">
                {address.name && <p className="font-medium mb-0.5 text-sm sm:text-base">{address.name}</p>}
                {/* mt-0 on both: when a name renders above, neither <p> is a
                    first child, so the global "p:not(:first-child) { mt-6 }"
                    rule in app.css split the address lines 24px apart. */}
                {/* leading-relaxed on BOTH lines, not just the first: without it
                    the second one keeps app.css's prose leading-7, so a 14px
                    city line sat in a 28px box and the two address lines were
                    spaced further apart than the name is from the street. */}
                <p className="mt-0 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    {joinAddressParts([address.address1, address.address2])}
                </p>
                <p className="mt-0 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    {address.city}, {address.state} {address.zipCode}
                </p>
            </div>
            <div
                className={cn(
                    "flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 shrink-0 mt-1 transition-all",
                    isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-muted-foreground/30"
                )}
            >
                {isSelected && <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5" weight="bold" />}
            </div>
        </button>
    );
}
