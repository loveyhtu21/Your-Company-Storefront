"use client";

import { toast } from "sonner";

export interface ApiErrorDetails {
  endpoint: string;
  status: number;
  message: string;
  callName?: string;
  callType?: "Read" | "Write";
}

/**
 * Format API endpoint for display
 */
function formatApiName(endpoint: string): string {
  const url = endpoint.startsWith("http") ? new URL(endpoint) : null;
  const path = url ? url.pathname : endpoint;

  const apiNameMap: Record<string, string> = {
    "/api/cart": "Shopping Cart",
    "/api/checkout": "Checkout",
    "/api/account/switch": "Account Switch",
  };

  if (apiNameMap[path]) {
    return apiNameMap[path];
  }

  for (const [key, name] of Object.entries(apiNameMap)) {
    if (path.includes(key)) {
      return name;
    }
  }

  const parts = path.split("/").filter(Boolean);
  if (parts.length > 0) {
    return parts[parts.length - 1]
      .replace(/[-_]/g, " ")
      .replace(/\b\w/g, char => char.toUpperCase());
  }

  return "API";
}

/**
 * Extract error message from various formats
 */
function extractErrorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;

  if (error && typeof error === "object") {
    if ("message" in error && typeof error.message === "string") {
      return error.message;
    }
    if ("error" in error && typeof error.error === "string") {
      return error.error;
    }
  }

  return "An error occurred";
}

/**
 * Global error tracker to prevent duplicate toasts
 */
const recentErrors = new Set<string>();
const ERROR_WINDOW = 3000; // 3 seconds

/**
 * Report an API error - shows toast notification
 */
export function reportApiError(
  endpoint: string,
  status: number,
  error: unknown,
  callName?: string,
  callType?: "Read" | "Write"
): void {
  const message = extractErrorMessage(error);
  const apiName = formatApiName(endpoint);
  const errorKey = `${endpoint}-${status}-${message}`;

  // Prevent duplicate errors within time window
  if (recentErrors.has(errorKey)) {
    return;
  }

  recentErrors.add(errorKey);
  setTimeout(() => recentErrors.delete(errorKey), ERROR_WINDOW);

  // Format title from the call type (Read/Write)
  let title = `${apiName} Error`;
  if (callName && callType) {
    title = `${callType}: ${callName}`;
  }

  toast.error(title, {
    description: message,
    duration: 5000,
  });
}

/**
 * Report an API error (`apiError`) from loader/action data
 */
export function reportCallError(errorInfo: {
  callName: string;
  callType: "Read" | "Write" | "Unknown";
  message: string;
  status: number;
}): void {
  const errorKey = `${errorInfo.callName}-${errorInfo.status}-${errorInfo.message}`;

  // Prevent duplicate errors within time window
  if (recentErrors.has(errorKey)) {
    return;
  }

  recentErrors.add(errorKey);
  setTimeout(() => recentErrors.delete(errorKey), ERROR_WINDOW);

  const title = errorInfo.callType !== "Unknown"
    ? `${errorInfo.callType}: ${errorInfo.callName}`
    : errorInfo.callName;

  toast.error(title, {
    description: errorInfo.message,
    duration: 5000,
  });
}
