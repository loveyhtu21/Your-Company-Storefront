import { loadStripe } from "@stripe/stripe-js";
import { Elements } from "@stripe/react-stripe-js";
import { type ReactNode, useMemo } from "react";
import { useTheme } from "next-themes";

interface StripeProviderProps {
  clientSecret: string;
  customerSessionClientSecret?: string;
  stripeConnectedAccountId: string;
  stripePublishableKey: string;
  children: ReactNode;
}

/**
 * Stripe Elements provider wrapper
 * Loads Stripe with the connected account and provides payment context
 * Supports both light and dark themes
 */
export function StripeProvider({
  clientSecret,
  customerSessionClientSecret,
  stripeConnectedAccountId,
  stripePublishableKey,
  children,
}: StripeProviderProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  const stripePromise = useMemo(
    () =>
      loadStripe(stripePublishableKey, {
        stripeAccount: stripeConnectedAccountId,
        developerTools: { assistant: { enabled: false } },
      }),
    [stripePublishableKey, stripeConnectedAccountId]
  );

  // Stripe Elements appearance configuration - Dynamic based on theme
  const appearance = useMemo(() => {
    if (isDark) {
      return {
        theme: "night" as const,
        variables: {
          fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif",
          fontLineHeight: "1.5",
          borderRadius: "8px",
          colorBackground: "#1f1f1f", // Match --card (oklch 0.12)
          colorPrimary: "#34d399", // Match --primary emerald
          colorText: "#fafafa", // Match --foreground
          colorTextSecondary: "#a3a3a3", // Match --muted-foreground
          colorDanger: "#ef4444",
          colorSuccess: "#34d399",
          spacingUnit: "4px",
          spacingGridRow: "16px",
          spacingGridColumn: "16px",
        },
        rules: {
          ".Block": {
            backgroundColor: "#1f1f1f",
            boxShadow: "none",
            padding: "12px",
            borderRadius: "8px",
          },
          ".Input": {
            padding: "12px",
            backgroundColor: "#2d2d2d",
            border: "1px solid rgba(255, 255, 255, 0.12)",
            color: "#fafafa",
            borderRadius: "8px",
          },
          ".Input:focus": {
            outline: "none",
            borderColor: "#34d399",
            boxShadow: "0 0 0 1px #34d399",
          },
          ".Input::placeholder": {
            color: "#737373",
          },
          ".Tab": {
            padding: "12px 16px",
            marginBottom: "12px",
            border: "1px solid rgba(255, 255, 255, 0.12)",
            backgroundColor: "#1f1f1f",
            borderRadius: "8px",
            color: "#fafafa",
          },
          ".Tab:hover": {
            backgroundColor: "#2d2d2d",
            borderColor: "rgba(255, 255, 255, 0.2)",
          },
          ".Tab--selected, .Tab--selected:focus, .Tab--selected:hover": {
            backgroundColor: "#34d399",
            color: "#052e16",
            borderColor: "#34d399",
            boxShadow: "none",
          },
          ".Label": {
            fontWeight: "500",
            marginBottom: "6px",
            color: "#fafafa",
          },
          ".Error": {
            color: "#ef4444",
            fontSize: "13px",
            marginTop: "4px",
          },
          ".CheckboxInput": {
            backgroundColor: "#2d2d2d",
            borderColor: "rgba(255, 255, 255, 0.12)",
          },
          ".CheckboxInput--checked": {
            backgroundColor: "#34d399",
            borderColor: "#34d399",
          },
        },
      };
    }

    // Light theme configuration
    return {
      theme: "stripe" as const,
      variables: {
        fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif",
        fontLineHeight: "1.5",
        borderRadius: "8px",
        colorBackground: "#ffffff", // White background for light mode
        colorPrimary: "#059669", // Darker emerald for light mode
        colorText: "#171717", // Dark text for light mode
        colorTextSecondary: "#737373", // Muted text
        colorDanger: "#ef4444",
        colorSuccess: "#059669",
        spacingUnit: "4px",
        spacingGridRow: "16px",
        spacingGridColumn: "16px",
      },
      rules: {
        ".Block": {
          backgroundColor: "#ffffff",
          boxShadow: "none",
          padding: "12px",
          borderRadius: "8px",
        },
        ".Input": {
          padding: "12px",
          backgroundColor: "#fafafa",
          border: "1px solid rgba(0, 0, 0, 0.12)",
          color: "#171717",
          borderRadius: "8px",
        },
        ".Input:focus": {
          outline: "none",
          borderColor: "#059669",
          boxShadow: "0 0 0 1px #059669",
        },
        ".Input::placeholder": {
          color: "#a3a3a3",
        },
        ".Tab": {
          padding: "12px 16px",
          marginBottom: "12px",
          border: "1px solid rgba(0, 0, 0, 0.12)",
          backgroundColor: "#ffffff",
          borderRadius: "8px",
          color: "#171717",
        },
        ".Tab:hover": {
          backgroundColor: "#f5f5f5",
          borderColor: "rgba(0, 0, 0, 0.2)",
        },
        ".Tab--selected, .Tab--selected:focus, .Tab--selected:hover": {
          backgroundColor: "#059669",
          color: "#ffffff",
          borderColor: "#059669",
          boxShadow: "none",
        },
        ".Label": {
          fontWeight: "500",
          marginBottom: "6px",
          color: "#171717",
        },
        ".Error": {
          color: "#ef4444",
          fontSize: "13px",
          marginTop: "4px",
        },
        ".CheckboxInput": {
          backgroundColor: "#fafafa",
          borderColor: "rgba(0, 0, 0, 0.12)",
        },
        ".CheckboxInput--checked": {
          backgroundColor: "#059669",
          borderColor: "#059669",
        },
      },
    };
  }, [isDark]);

  return (
    <Elements
      key={clientSecret}
      options={{
        clientSecret,
        ...(customerSessionClientSecret && { customerSessionClientSecret }),
        appearance,
        loader: "auto",
      }}
      stripe={stripePromise}
    >
      {children}
    </Elements>
  );
}
