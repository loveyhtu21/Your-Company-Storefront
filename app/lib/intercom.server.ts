import { createHmac } from "crypto";

/**
 * Generate HMAC hash for Intercom Identity Verification
 * 
 * This prevents users from impersonating other users by generating
 * a server-side hash that Intercom validates.
 * 
 * @see https://developers.intercom.com/docs/build-an-integration/getting-started/identity-verification/identity-verification-web/
 */
export function generateIntercomUserHash(userId: string): string | null {
  const secret = process.env.INTERCOM_IDENTITY_SECRET;
  
  if (!secret) {
    // Identity Verification not configured
    return null;
  }

  const hash = createHmac("sha256", secret)
    .update(userId)
    .digest("hex");

  return hash;
}

/**
 * Get Intercom App ID from environment
 */
export function getIntercomAppId(): string {
  return process.env.VITE_INTERCOM_APP_ID || "";
}
