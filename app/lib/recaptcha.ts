/**
 * Client-side reCAPTCHA v2 (checkbox) utility
 *
 * Renders the "I'm not a robot" checkbox widget and retrieves the
 * verification token after the user completes the challenge.
 *
 * Usage:
 *   const widgetId = await renderRecaptcha(containerEl, { theme: "dark" });
 *   const token   = getRecaptchaResponse(widgetId);
 */

declare global {
  interface Window {
    grecaptcha: {
      render: (
        container: HTMLElement | string,
        params: {
          sitekey: string;
          theme?: "dark" | "light";
          size?: "normal" | "compact";
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        }
      ) => number;
      getResponse: (widgetId?: number) => string;
      reset: (widgetId?: number) => void;
    };
  }
}

const SITE_KEY = import.meta.env.VITE_GOOGLE_RECAPTCHA_SITE_KEY as string | undefined;

/** Maximum time (ms) to wait for the grecaptcha script to load */
const LOAD_TIMEOUT_MS = 10_000;

/**
 * Wait for `window.grecaptcha` to become available.
 */
function waitForGrecaptcha(): Promise<typeof window.grecaptcha> {
  return new Promise((resolve, reject) => {
    if (typeof window !== "undefined" && window.grecaptcha) {
      resolve(window.grecaptcha);
      return;
    }

    const start = Date.now();
    const interval = setInterval(() => {
      if (typeof window !== "undefined" && window.grecaptcha) {
        clearInterval(interval);
        resolve(window.grecaptcha);
      } else if (Date.now() - start > LOAD_TIMEOUT_MS) {
        clearInterval(interval);
        reject(new Error("Timed out waiting for reCAPTCHA to load"));
      }
    }, 100);
  });
}

/**
 * Render the reCAPTCHA v2 checkbox widget inside a container element.
 *
 * @returns The widget ID (needed for getResponse / reset).
 */
export async function renderRecaptcha(
  container: HTMLElement,
  options?: {
    theme?: "dark" | "light";
    size?: "normal" | "compact";
    callback?: (token: string) => void;
    expiredCallback?: () => void;
  }
): Promise<number> {
  if (!SITE_KEY) {
    throw new Error("VITE_GOOGLE_RECAPTCHA_SITE_KEY is not configured");
  }

  const grecaptcha = await waitForGrecaptcha();

  return grecaptcha.render(container, {
    sitekey: SITE_KEY,
    theme: options?.theme ?? "dark",
    size: options?.size ?? "normal",
    callback: options?.callback,
    "expired-callback": options?.expiredCallback,
  });
}

/**
 * Get the current reCAPTCHA response token.
 * Returns an empty string if the user hasn't completed the challenge yet.
 */
export function getRecaptchaResponse(widgetId?: number): string {
  if (typeof window === "undefined" || !window.grecaptcha) return "";
  return window.grecaptcha.getResponse(widgetId) || "";
}

/**
 * Reset the reCAPTCHA widget so the user can solve it again.
 */
export function resetRecaptcha(widgetId?: number): void {
  if (typeof window === "undefined" || !window.grecaptcha) return;
  window.grecaptcha.reset(widgetId);
}

/**
 * Whether reCAPTCHA is configured (site key is present).
 */
export function isRecaptchaEnabled(): boolean {
  return !!SITE_KEY;
}
