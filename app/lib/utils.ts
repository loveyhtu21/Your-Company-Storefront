import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// The parts of an address that have something in them, joined.
//
// Two things make a part look present when it is not, and both put a stray
// comma on screen. A part can hold only a space -- an address saved through a
// form keeps whatever was typed into "Apt, suite, etc" -- and a space is
// truthy, so `address2 ? ', ' + address2 : ''` adds a separator for nothing. A
// part can also carry its own trailing comma, as "1200 NW 6 AVENUE," does in
// the catalog, and joining then doubles it. Both are settled here, once,
// rather than in the five places that used to build an address line by hand.
export function joinAddressParts(
  parts: (string | null | undefined)[],
  separator = ", ",
) {
  return parts
    .map((part) => (part == null ? "" : String(part).trim().replace(/[,;]+$/, "").trim()))
    .filter(Boolean)
    .join(separator);
}

/** An address as two lines: the street (with its second line), then the place. */
export function addressLines(addr: {
  address1?: string | null;
  address2?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
  countryCode?: string | null;
} | null | undefined) {
  if (!addr) return null;
  const streetLine = joinAddressParts([addr.address1, addr.address2]);
  // City, state and zip read as one phrase ("Miami FL 33301"), so they are
  // spaced rather than comma-separated; the country is a part of its own.
  const place = joinAddressParts([addr.city, addr.state, addr.zipCode], " ");
  const locationLine = joinAddressParts([place, addr.countryCode]);
  return { streetLine, locationLine };
}

/** The same address on one line, for a row that has room for only one. */
export function addressOneLine(addr: Parameters<typeof addressLines>[0]) {
  const lines = addressLines(addr);
  return lines ? joinAddressParts([lines.streetLine, lines.locationLine]) : "";
}

// The option values worth printing beside a product name.
//
// A catalog is free to store the SKU as a variant's first option, and several
// do. Printing those back would repeat the SKU under its own name, so an
// option that only restates the SKU is dropped. Shared by every surface that
// lists a line -- cart, both checkouts, order details -- so one catalog reads
// the same way throughout.
export function meaningfulOptions(
  options: (string | null | undefined)[] | null | undefined,
  sku: string | null | undefined,
) {
  const skuKey = (sku || "").trim().toLowerCase();
  return (options || [])
    .map((option) => (option || "").trim())
    .filter((option) => option && option.toLowerCase() !== skuKey);
}
