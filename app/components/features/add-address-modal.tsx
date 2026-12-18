import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { Checkbox } from "~/components/ui/checkbox";
import { toast } from "sonner";
import type { Address } from "~/lib/types";
import { CountryDropdown, RegionDropdown } from "react-country-region-selector";
import { CaretDown } from "@phosphor-icons/react";
import { apiFetch } from "~/lib/api-client";
import { cn } from "~/lib/utils";
import { type JsonBody } from "~/lib/json";

// These are native <select>s from react-country-region-selector, so they
// can't use our Select component — they borrow Input's classes verbatim
// instead, because each one sits in a row beside real Inputs (City/State/ZIP)
// and any drift shows up as a mismatched row. The old string was a stale copy
// of an older Input: h-10 vs h-9 and bg-background vs bg-input-background made
// the selects taller and darker than their neighbours. appearance-none drops
// the OS arrow, which rendered flush against the right edge with no padding;
// pr-9 reserves room for the caret rendered beside it at the same right-3
// offset SelectTrigger uses.
//
// A <select> has no ::placeholder, so "Select state" is an ordinary option and
// rendered at full foreground weight next to City's muted placeholder. Callers
// mute the whole control while its value is empty (the native equivalent of
// SelectTrigger's data-[placeholder]:text-muted-foreground);
// [&>option]:text-foreground keeps the open list at full contrast so that
// muting doesn't bleed into every option.
const dropdownClassName =
  "border-input bg-input-background h-9 w-full min-w-0 appearance-none rounded-md border px-3 py-1 pr-9 text-base shadow-xs transition-[color,box-shadow] outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[1px] [&>option]:text-foreground";

const dropdownCaretClassName =
  "pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 opacity-50";

interface AddAddressModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (address: Address) => void;
  refetchAddresses?: () => void;
}

export function AddAddressModal({
  isOpen,
  onClose,
  onSuccess,
  refetchAddresses,
}: AddAddressModalProps) {
  const [formData, setFormData] = useState({
    name: "",
    address1: "",
    address2: "",
    city: "",
    state: "",
    zipCode: "",
    countryCode: "US",
    note: "",
    isPrimary: false,
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const handleChange = (field: string, value: string | boolean) => {
    setFormData((prev) => {
      // When country changes, reset state since regions differ per country
      if (field === "countryCode" && typeof value === "string" && value !== prev.countryCode) {
        return { ...prev, countryCode: value, state: "" };
      }
      // Type-safe field updates
      if (field === "isPrimary" && typeof value === "boolean") {
        return { ...prev, isPrimary: value };
      }
      if (typeof value === "string") {
        return { ...prev, [field]: value };
      }
      return prev;
    });
    // Clear error for this field
    if (errors[field]) {
      setErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors[field];
        return newErrors;
      });
    }
  };

  const validate = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.address1.trim()) {
      newErrors.address1 = "Address is required";
    }
    if (!formData.city.trim()) {
      newErrors.city = "City is required";
    }
    if (!formData.state) {
      newErrors.state = "State is required";
    }
    if (!formData.zipCode.trim()) {
      newErrors.zipCode = "Zip code is required";
    }
    if (!formData.countryCode) {
      newErrors.countryCode = "Country is required";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validate()) {
      return;
    }

    setLoading(true);

    try {
      const response = await apiFetch("/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          intent: "addAddress",
          name: formData.name || "",
          address1: formData.address1,
          address2: formData.address2 || undefined,
          city: formData.city,
          state: formData.state,
          zipCode: formData.zipCode,
          countryCode: formData.countryCode,
        }),
      });

      const data = await response.json<JsonBody>();

      if (!response.ok || data.error) {
        toast.error("Failed to add address", {
          description: data.error || "An error occurred",
        });
        return;
      }

      if (data.address) {
        toast.success("Address added successfully");
        // Reset form state
        setFormData({
          name: "",
          address1: "",
          address2: "",
          city: "",
          state: "",
          zipCode: "",
          countryCode: "US",
          note: "",
          isPrimary: false,
        });
        setErrors({});
        // Let the parent handle refetching addresses, selecting, and closing
        onSuccess?.(data.address);
      }
    } catch (error: any) {
      toast.error("Failed to add address", {
        description: error.message || "An error occurred",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    setFormData({
      name: "",
      address1: "",
      address2: "",
      city: "",
      state: "",
      zipCode: "",
      countryCode: "US",
      note: "",
      isPrimary: false,
    });
    setErrors({});
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleCancel}>
      {/* sm: prefix required — a bare max-w-* is tailwind-merged over
          DialogContent's max-w-[calc(100%-2rem)] and costs the mobile gutter. */}
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto p-4 lg:p-6">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">Add New Address</DialogTitle>
          {/* mt-0: DialogDescription renders a <p>, and it is not the first
              child of DialogHeader, so the global "p:not(:first-child) { mt-6 }"
              rule in app.css stacked 24px on top of the header's own gap-2. */}
          <DialogDescription className="mt-0">
            Add a new delivery address to your account
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          {/* Name */}
          <div className="space-y-2">
            <Label htmlFor="name">Name (Optional)</Label>
            <Input
              id="name"
              placeholder="e.g., Home, Office, etc."
              value={formData.name}
              onChange={(e) => handleChange("name", e.target.value)}
            />
          </div>

          {/* Address Line 1 and 2 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2 space-y-2">
              <Label htmlFor="address1">
                Address <span className="text-destructive">*</span>
              </Label>
              <Input
                id="address1"
                placeholder="Street address"
                value={formData.address1}
                onChange={(e) => handleChange("address1", e.target.value)}
                className={errors.address1 ? "border-destructive" : ""}
              />
              {errors.address1 && (
                <p className="text-sm text-destructive">{errors.address1}</p>
              )}
            </div>

            <div className="md:col-span-2 space-y-2">
              <Label htmlFor="address2">Apt, suite, etc (Optional)</Label>
              <Input
                id="address2"
                placeholder="Apartment, suite, unit, building, floor, etc."
                value={formData.address2}
                onChange={(e) => handleChange("address2", e.target.value)}
              />
            </div>
          </div>

          {/* City, State, Zip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="city">
                City <span className="text-destructive">*</span>
              </Label>
              <Input
                id="city"
                placeholder="City"
                value={formData.city}
                onChange={(e) => handleChange("city", e.target.value)}
                className={errors.city ? "border-destructive" : ""}
              />
              {errors.city && (
                <p className="text-sm text-destructive">{errors.city}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="state">
                State <span className="text-destructive">*</span>
              </Label>
              <div className="relative">
                <RegionDropdown
                  country={formData.countryCode}
                  countryValueType="short"
                  value={formData.state}
                  valueType="short"
                  onChange={(val) => handleChange("state", val)}
                  blankOptionLabel="No country selected"
                  defaultOptionLabel="Select state"
                  className={cn(
                    dropdownClassName,
                    !formData.state && "text-muted-foreground",
                    errors.state && "border-destructive",
                  )}
                />
                <CaretDown aria-hidden="true" className={dropdownCaretClassName} />
              </div>
              {errors.state && (
                <p className="text-sm text-destructive">{errors.state}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="zipCode">
                Zip Code <span className="text-destructive">*</span>
              </Label>
              <Input
                id="zipCode"
                placeholder="12345"
                value={formData.zipCode}
                onChange={(e) => handleChange("zipCode", e.target.value)}
                className={errors.zipCode ? "border-destructive" : ""}
              />
              {errors.zipCode && (
                <p className="text-sm text-destructive">{errors.zipCode}</p>
              )}
            </div>
          </div>

          {/* Country */}
          <div className="space-y-2">
            <Label htmlFor="countryCode">
              Country <span className="text-destructive">*</span>
            </Label>
            <div className="relative">
              <CountryDropdown
                value={formData.countryCode}
                valueType="short"
                onChange={(val) => handleChange("countryCode", val)}
                defaultOptionLabel="Select Country"
                className={cn(
                  dropdownClassName,
                  !formData.countryCode && "text-muted-foreground",
                  errors.countryCode && "border-destructive",
                )}
              />
              <CaretDown aria-hidden="true" className={dropdownCaretClassName} />
            </div>
            {errors.countryCode && (
              <p className="text-sm text-destructive">{errors.countryCode}</p>
            )}
          </div>

          {/* Note */}
          <div className="space-y-2">
            <Label htmlFor="note">Delivery Notes (Optional)</Label>
            <Textarea
              id="note"
              placeholder="Any special delivery instructions..."
              value={formData.note}
              onChange={(e) => handleChange("note", e.target.value)}
              rows={3}
            />
          </div>

          {/* Primary Checkbox */}
          <div className="flex items-center space-x-2">
            <Checkbox
              id="isPrimary"
              checked={formData.isPrimary}
              onCheckedChange={(checked) =>
                handleChange("isPrimary", checked === true)
              }
            />
            <Label
              htmlFor="isPrimary"
              className="text-sm font-normal cursor-pointer"
            >
              Set as primary address
            </Label>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-3 justify-end pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={handleCancel}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Adding..." : "Add Address"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
