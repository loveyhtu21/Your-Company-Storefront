import { format } from "date-fns";

export function formatCurrency(amount: number | undefined | null): string {
  if (amount === undefined || amount === null) return "$0.00";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

export function formatStatusLabel(status: string | undefined): string {
  if (!status) return "";
  return status
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function formatDate(dateString: string | undefined | null): string | null {
  if (!dateString) return null;
  try {
    return format(new Date(dateString), "MMMM d, yyyy 'at' h:mm a");
  } catch {
    return null;
  }
}

// Status pill tones. Each pairs a light-theme tint with a dark-theme one: a
// 15% tint of the hue on the card, a 300-weight text and a 30% border, so every
// pill clears 4.5:1 contrast on the near-black dark theme as well as on white.
const STATUS_TONES = {
  success:
    "border-emerald-600/25 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-300",
  info: "border-sky-600/25 bg-sky-50 text-sky-700 dark:border-sky-400/30 dark:bg-sky-400/15 dark:text-sky-300",
  warning:
    "border-amber-600/25 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300",
  danger: "border-red-600/25 bg-red-50 text-red-700 dark:border-red-400/30 dark:bg-red-400/15 dark:text-red-300",
  neutral: "border-border bg-muted text-foreground/80",
} as const;

const STATUS_TONE_BY_STATUS: Record<string, keyof typeof STATUS_TONES> = {
  fulfilled: "success",
  paid: "success",
  completed: "success",
  delivered: "success",
  ordered: "info",
  sent: "info",
  partially_paid: "info",
  partially_fulfilled: "info",
  processing: "info",
  draft: "warning",
  on_hold: "warning",
  unfulfilled: "warning",
  unpaid: "warning",
  pending: "warning",
  deferred: "warning",
  cancelled: "danger",
  expired: "danger",
  archived: "danger",
  refunded: "danger",
  voided: "danger",
  failed: "danger",
};

/**
 * Classes for an order, quote, payment or fulfillment status pill. The one
 * source for every status pill in the storefront (orders list, order detail,
 * order status page), so they cannot drift apart.
 */
export function getStatusColor(status: string | undefined): string {
  const tone = STATUS_TONE_BY_STATUS[status?.toLowerCase() ?? ""] ?? "neutral";
  return STATUS_TONES[tone];
}

export type PaymentState = "paid" | "failed" | "pending";

// Payments come back in one of the API's own states.
const UNSUCCESSFUL_PAYMENT_STATES = ["failed", "cancelled", "timeout"];

/**
 * Work out how an order's payment should read on the status page.
 *
 * `financialStatus` cannot answer this on its own: the API only ever returns
 * `unpaid | partially_paid | paid`, and on a draft order it is not recalculated
 * at all — so a declined card leaves the order sitting at the `unpaid` it was
 * created with. The failed attempt is only visible on the payments themselves.
 */
export function getPaymentState(order: {
  financialStatus?: string;
  balanceDue?: number;
  payments?: { state?: string }[];
}): PaymentState {
  if (order.financialStatus === "paid") return "paid";

  const stillOwed = (order.balanceDue ?? 0) > 0;
  const hasFailedAttempt = (order.payments ?? []).some((payment) =>
    UNSUCCESSFUL_PAYMENT_STATES.includes((payment.state ?? "").toLowerCase())
  );

  return stillOwed && hasFailedAttempt ? "failed" : "pending";
}
