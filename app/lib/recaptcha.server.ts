/**
 * Server-side reCAPTCHA v2 token verification.
 *
 * Verifies a reCAPTCHA token by calling Google's siteverify API.
 * v2 is pass/fail — no score involved.
 */

const RECAPTCHA_VERIFY_URL = "https://www.google.com/recaptcha/api/siteverify";

/** Read the secret key at call time so env is fully loaded */
function getSecretKey(): string | undefined {
  const key = process.env.GOOGLE_RECAPTCHA_SECRET_KEY;
  return key && key.trim() ? key.trim() : undefined;
}

interface RecaptchaVerifyResponse {
  success: boolean;
  challenge_ts: string;
  hostname: string;
  "error-codes"?: string[];
}

interface VerificationResult {
  success: boolean;
  error?: string;
}

/**
 * Verify a reCAPTCHA v2 token server-side.
 *
 * @param token - The reCAPTCHA token from the client (g-recaptcha-response).
 * @returns Verification result with success flag.
 */
export async function verifyRecaptcha(
  token: string | null | undefined
): Promise<VerificationResult> {
  const secretKey = getSecretKey();

  // If secret key is not configured, skip verification (development / keys not set yet)
  if (!secretKey) {
    console.warn(
      "[reCAPTCHA] GOOGLE_RECAPTCHA_SECRET_KEY is not set. Skipping verification."
    );
    return { success: true };
  }

  // Secret key IS configured but no token was provided
  if (!token || !token.trim()) {
    return {
      success: false,
      error: "Please complete the reCAPTCHA verification.",
    };
  }

  try {
    const response = await fetch(RECAPTCHA_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        secret: secretKey,
        response: token,
      }),
    });

    if (!response.ok) {
      console.error(
        "[reCAPTCHA] Verification API returned status:",
        response.status
      );
      return {
        success: false,
        error: "reCAPTCHA verification failed. Please try again.",
      };
    }

    const data: RecaptchaVerifyResponse = await response.json();

    if (!data.success) {
      console.error("[reCAPTCHA] Verification failed:", data["error-codes"]);
      return {
        success: false,
        error: "reCAPTCHA verification failed. Please try again.",
      };
    }

    return { success: true };
  } catch (error) {
    console.error("[reCAPTCHA] Verification request failed:", error);
    return {
      success: false,
      error: "reCAPTCHA verification failed. Please try again.",
    };
  }
}

/**
 * Whether reCAPTCHA verification is configured (secret key is present).
 */
export function isRecaptchaVerificationEnabled(): boolean {
  return !!getSecretKey();
}
