"use client";

import { User, Envelope, Phone, MapPin, Storefront } from "@phosphor-icons/react";
import { addressLines } from "~/lib/utils";
import type { OrderStatusOrder, OrderAddress } from "./types";

interface ContactShippingSectionProps {
  customer: OrderStatusOrder["customer"];
  destinationAddress?: OrderStatusOrder["destinationAddress"];
  location?: OrderStatusOrder["location"];
  destinationType?: string;
}

export function ContactShippingSection({
  customer,
  destinationAddress,
  location,
  destinationType,
}: ContactShippingSectionProps) {
  const isPickup = destinationType === "pick_up";

  // An address in two lines, the same way every other surface prints one.
  const formatAddress = (addr: OrderAddress | null | undefined) => addressLines(addr);

  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {/* Contact Information. The heading binds to its own rows at 16px while
          sections stay 24px apart, so a heading reads as part of the block it
          titles instead of floating midway between two. Both columns MUST
          carry the same value — they sit on one grid row, so a mismatch starts
          one column's rows above the other's. */}
      <div className="space-y-4">
        <h3 className="text-base font-medium text-foreground">
          Contact Information
        </h3>

        {/* Single-line rows: items-center keeps icon and text truly centered
            on each other, with no hand-tuned margin to drift when a line
            height changes. leading-5 pins the text to text-sm's 20px line so
            the base `p { leading-7 }` rule can't stretch the rows. */}
        <div className="space-y-2">
          {/* Name */}
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 shrink-0 text-muted-foreground" />
            {(() => {
              const displayName = customer?.businessName
                ? customer.businessName
                : `${customer?.firstName || ""} ${customer?.lastName || ""}`.trim() || "Customer";
              return (
                <p
                  className="mt-0 min-w-0 truncate text-sm leading-5 text-foreground"
                  title={displayName}
                >
                  {displayName}
                </p>
              );
            })()}
          </div>

          {/* Email */}
          {customer?.email && (
            <div className="flex items-center gap-2">
              <Envelope className="h-4 w-4 shrink-0 text-muted-foreground" />
              <p className="mt-0 min-w-0 truncate text-sm leading-5 text-foreground" title={customer.email}>{customer.email}</p>
            </div>
          )}

          {/* Phone */}
          {(destinationAddress?.phone || location?.phoneNumber) && (
            <div className="flex items-center gap-2">
              <Phone className="h-4 w-4 shrink-0 text-muted-foreground" />
              <p
                className="mt-0 min-w-0 truncate text-sm leading-5 text-foreground"
                title={destinationAddress?.phone || location?.phoneNumber || undefined}
              >
                {destinationAddress?.phone || location?.phoneNumber}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Shipping/Pickup Address */}
      <div className="space-y-4">
        <h3 className="text-base font-medium text-foreground">
          {isPickup ? "Pickup Location" : "Shipping Address"}
        </h3>

        <div className="space-y-2">
          {/* leading-5 on each line: these p's carry no text-size utility, so
              the base `p { leading-7 }` rule would give 14px text a 28px line
              box and make this column read airier than the contact rows.
              space-y-0.5 keeps an address reading as one block rather than
              three separate rows. mt-0 is
              load-bearing too: space-y-* sets margin-BOTTOM (Tailwind v4), so
              without it the base `p:not(:first-child)` rule stacks 24px of
              top margin between these lines. */}
          {isPickup && location ? (
            <div className="flex items-start gap-2">
              <Storefront className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-0.5 text-sm text-foreground">
                {location.name && (
                  <p className="mt-0 font-medium leading-5">{location.name}</p>
                )}
                {location.address && (
                  <>
                    {(() => {
                      const formatted = formatAddress(location.address);
                      return formatted ? (
                        <>
                          <p className="mt-0 leading-5">{formatted.streetLine}</p>
                          <p className="mt-0 leading-5">{formatted.locationLine}</p>
                        </>
                      ) : null;
                    })()}
                  </>
                )}
              </div>
            </div>
          ) : destinationAddress ? (
            <div className="flex items-start gap-2">
              <MapPin className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-0.5 text-sm text-foreground">
                {/* Recipient name */}
                {(destinationAddress.name && destinationAddress.name.length > 3 && !destinationAddress.name.match(/^(avenue|street|road|blvd|drive|lane|way|ave|st|rd|dr|ln)$/i)) ? (
                  <p className="mt-0 font-medium leading-5">
                    {destinationAddress.name}
                  </p>
                ) : destinationAddress.firstName || destinationAddress.lastName ? (
                  <p className="mt-0 font-medium leading-5">
                    {[destinationAddress.firstName, destinationAddress.lastName].filter(Boolean).join(" ")}
                  </p>
                ) : null}

                {/* Address - max 2 lines */}
                {(() => {
                  const formatted = formatAddress(destinationAddress);
                  return formatted ? (
                    <>
                      <p className="mt-0 leading-5">{formatted.streetLine}</p>
                      <p className="mt-0 leading-5">{formatted.locationLine}</p>
                    </>
                  ) : null;
                })()}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No address provided</p>
          )}
        </div>
      </div>
    </div>
  );
}
