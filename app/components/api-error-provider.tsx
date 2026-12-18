"use client";

import { useEffect, useRef } from "react";
import { useMatches } from "react-router";
import { reportCallError } from "~/lib/api-error";

/**
 * API Error Provider Component
 *
 * Monitors all route loader/action data for `apiError` and displays toast notifications.
 * Also provides a wrapper for client-side error handling via apiFetch.
 *
 * Usage: Wrap your app with this provider in root.tsx
 */
export function ApiErrorProvider({ children }: { children: React.ReactNode }) {
  const matches = useMatches();
  const shownErrorsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    // Check all route matches for apiError in their data
    matches.forEach((match) => {
      const data = match.data as any;

      if (data?.apiError) {
        const error = data.apiError;

        // Only show each unique error once per mount
        const baseKey = `${error.callName}-${error.message}`;
        if (!shownErrorsRef.current.has(baseKey)) {
          shownErrorsRef.current.add(baseKey);
          reportCallError(error);

          // Clear after 5 seconds to allow showing again if it happens later
          setTimeout(() => {
            shownErrorsRef.current.delete(baseKey);
          }, 5000);
        }
      }
    });
  }, [matches]);

  return <>{children}</>;
}
