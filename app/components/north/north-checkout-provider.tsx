import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

const CHECKOUT_JS = "https://checkout.north.com/checkout.js";

/**
 * The origin North serves both checkout.js AND the hosted-field iframe from —
 * and therefore the only origin whose postMessages we act on. Derived from the
 * script URL so the two can never drift apart.
 *
 * See the wallet handler in <NorthCheckoutSection>: Apple Pay / Google Pay are
 * rendered by North inside that iframe, and a postMessage is the only way we
 * hear that one of them went through.
 */
export const NORTH_CHECKOUT_ORIGIN = new URL(CHECKOUT_JS).origin;

interface NorthCheckoutContextValue {
  /** True once checkout.js is loaded and `window.checkout.mount` is callable. */
  ready: boolean;
  /** True if the script failed to load (region block, ad-blocker, network). */
  loadError: boolean;
}

const NorthCheckoutContext = createContext<NorthCheckoutContextValue | null>(null);

/**
 * Loads North's Embedded Checkout script (checkout.js) and exposes a `ready`
 * flag once the global `checkout` object is available. This is the React
 * analog of the backoffice `north_checkout_controller.js` loadScript() step —
 * no Propelr/Collect.js involved; North hosts the card fields entirely.
 *
 * The script tag carries no secrets. The session token (created server-side)
 * is what scopes a mount to a specific merchant + amount, and that's fetched
 * per-payment by <NorthCheckoutSection>.
 *
 * Embedded Checkout is US-only and the fields are domain-locked in Production
 * (CSP frame-ancestors) — each tenant storefront domain must be registered on
 * the North checkout config. Draft Mode relaxes this for localhost/staging.
 */
export function NorthCheckoutProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const markReady = () => {
      if (!cancelled) setReady(true);
    };

    // Already loaded (e.g. navigating back to checkout within the SPA).
    if (typeof window !== "undefined" && (window as any).checkout?.mount) {
      markReady();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-north-checkout="true"]`
    );

    const onLoad = () => {
      if ((window as any).checkout?.mount) markReady();
      else if (!cancelled) setLoadError(true);
    };
    const onError = () => {
      if (!cancelled) setLoadError(true);
    };

    if (existing) {
      existing.addEventListener("load", onLoad);
      existing.addEventListener("error", onError);
      // If it finished loading before we attached, check the global directly.
      if ((window as any).checkout?.mount) markReady();
    } else {
      const script = document.createElement("script");
      script.src = CHECKOUT_JS;
      script.async = true;
      script.dataset.northCheckout = "true";
      script.addEventListener("load", onLoad);
      script.addEventListener("error", onError);
      document.head.appendChild(script);
    }

    return () => {
      cancelled = true;
      existing?.removeEventListener("load", onLoad);
      existing?.removeEventListener("error", onError);
    };
  }, []);

  const value = useMemo<NorthCheckoutContextValue>(
    () => ({ ready, loadError }),
    [ready, loadError]
  );

  return (
    <NorthCheckoutContext.Provider value={value}>
      {children}
    </NorthCheckoutContext.Provider>
  );
}

/**
 * Visible height of the hosted-field clip box, in CSS pixels, for the TALLEST
 * configuration North can render for us: sandbox banner + Apple Pay + Google Pay
 * stacked above the card rows. Measured off North's rendered form —
 *
 *   postal-code input, bottom edge   522px
 *   North's form card ends           545px
 *
 * — so this cuts a few pixels inside North's card, just above the hairline it
 * draws for itself, and leaves 18px of slack under the postal input.
 *
 * Undershooting HIDES AN INPUT (this budget sat at 470px and then at 420px, and
 * both times the postal-code row's label rendered while its input fell past the
 * clipped edge); overshooting only shows more mat. Raise it, never lower it,
 * if North's Checkout Designer config grows a row.
 */
export const NORTH_FIELDS_HEIGHT_MAX = 540;

/**
 * How much of that budget the Apple Pay button and its gap account for.
 *
 * DELIBERATELY SMALLER THAN THE BUTTON. The real block measures appreciably
 * taller than this, but the number is the one thing here that is estimated
 * rather than measured off the form, and the two failure modes are not
 * symmetric: trimming too little leaves cosmetic dead space, trimming too much
 * hides the postal-code input and the shopper cannot pay. So this is set below
 * any plausible height for a wallet button plus its gap — a bare Apple Pay
 * button is ~48px before North adds any spacing at all.
 *
 * Reclaiming the rest is a measurement, not a guess: open checkout in a browser
 * with no Apple Pay (Chrome on anything but macOS), read the bottom edge of
 * North's form card out of the iframe, and set this to 545 minus that.
 */
const FIELDS_HEIGHT_NO_APPLE_PAY_TRIM = 60;

/**
 * Height for the clip box around North's hosted fields, given what THIS browser
 * will actually render inside it.
 *
 * THIS IS THE PRE-MOUNT ESTIMATE ONLY — {@link useNorthFieldsHeight} replaces it
 * with the height North itself reports as soon as the form has laid out. It is
 * what the box is sized at for the few hundred ms before that message arrives,
 * and the fallback if North ever stops sending it.
 *
 * {@link NORTH_FIELDS_HEIGHT_MAX} assumes both wallet buttons, which is a case most
 * browsers never produce — Apple Pay needs WebKit or Chrome on macOS, so on an
 * Android phone (and on a desktop Chrome mobile emulation) North draws Google
 * Pay alone and the form ends well short of the budget. Apple Pay's
 * AVAILABILITY is observable from here, and it runs in the same browser as the
 * iframe, so it decides the same way North's own form does.
 *
 * Returns the tallest budget on the server and on any uncertainty — never
 * trimming is the safe direction.
 */
export function northFieldsHeight(): number {
  if (typeof window === "undefined") return NORTH_FIELDS_HEIGHT_MAX;

  try {
    const applePay = (window as any).ApplePaySession;
    if (applePay?.canMakePayments?.()) return NORTH_FIELDS_HEIGHT_MAX;
  } catch {
    // canMakePayments() throws outside a secure context, and on some embedded
    // webviews. Assume the tall form rather than risk clipping an input.
    return NORTH_FIELDS_HEIGHT_MAX;
  }

  return NORTH_FIELDS_HEIGHT_MAX - FIELDS_HEIGHT_NO_APPLE_PAY_TRIM;
}

/**
 * Smallest and largest heights we will accept from North. The clip box is the
 * only thing standing between the shopper and a half-visible postal-code input,
 * so a malformed or stale number must not be able to collapse it: anything
 * outside this range is treated as "not a height" and ignored.
 */
const FIELDS_HEIGHT_MIN_REPORTED = 300;
const FIELDS_HEIGHT_MAX_REPORTED = 1600;

/**
 * Pull a usable pixel height out of a postMessage from North's origin.
 *
 * The hosted form posts `{ type: "resize", data: { height } }` on every
 * relayout. That is not guesswork — it is in the checkout.js we load (read
 * 2026-12-15), which also exposes it publicly as `checkout.onResize(cb)` and,
 * when `autoResize` is left at its default, uses it to set the iframe's inline
 * height itself.
 *
 * We take the raw message instead of calling `onResize`, for the same reason
 * the raw listener exists alongside onPaymentComplete: `Sn = t` in the minified
 * source is a SINGLE callback slot, so a second subscriber silently replaces
 * the first. And we ignore North's autoResize because it sizes the IFRAME,
 * which has to stay over-tall so the hosted page never scrolls inside a frame
 * we cannot reach into — the height belongs on the clip box around it.
 *
 * Still defensive about depth (see northValidationErrors for the same problem),
 * but no longer about the type: a message that isn't a resize isn't a height.
 */
function reportedFieldsHeight(payload: unknown): number | null {
  const p = payload as any;
  if (p?.type !== "resize") return null;

  const raw = p?.height ?? p?.data?.height ?? p?.data?.data?.height;
  const value = typeof raw === "string" ? Number.parseFloat(raw) : raw;

  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < FIELDS_HEIGHT_MIN_REPORTED || value > FIELDS_HEIGHT_MAX_REPORTED) return null;

  return Math.ceil(value);
}

/**
 * The height to give the hosted-field clip box, kept current for the life of the
 * component.
 *
 * Starts at {@link NORTH_FIELDS_HEIGHT_MAX} — NOT at northFieldsHeight() — so the
 * server and the first client render agree; the browser-specific estimate is
 * applied in an effect, and North's own reported height replaces it a moment
 * later. That reported height is what reclaims the dead band under the
 * postal-code input: the estimate is sized for the tallest form North can
 * render, and every shorter configuration — no sandbox banner in production, a
 * browser with no Apple Pay — used to pay for it in empty mat.
 *
 * It does NOT reclaim the space above the first card row. The sandbox banner,
 * the wallet buttons and the gaps around them are the hosted page's own layout,
 * served from another origin; that spacing is a Checkout Designer setting at
 * North, not a stylesheet we can reach.
 *
 * Both <NorthCheckoutSection> and <NorthAddCardSection> size their box from this
 * and nothing else. They mount the same hosted form, and the one time the number
 * was written out separately in each file they drifted — one was raised, the
 * other stayed at 420px, and its postal-code input disappeared.
 */
export function useNorthFieldsHeight(containerId: string): number {
  const [height, setHeight] = useState(NORTH_FIELDS_HEIGHT_MAX);

  useEffect(() => {
    setHeight(northFieldsHeight());

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== NORTH_CHECKOUT_ORIGIN) return;

      // Same guard as checkout.js's own resize handler: match the message to
      // the frame it came from, not just the origin. mount() names the iframe
      // `${containerId}_iframe`, so each component only ever resizes its own
      // box — otherwise two mounted forms would both take whichever height
      // arrived last.
      const iframe = document.getElementById(`${containerId}_iframe`) as HTMLIFrameElement | null;
      if (!iframe || event.source !== iframe.contentWindow) return;

      const reported = reportedFieldsHeight(event.data);
      if (reported !== null) setHeight(reported);
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [containerId]);

  return height;
}

/** Slack held under the iframe so North never has to scroll its own page. */
const FIELDS_IFRAME_SLACK = 120;

/**
 * Height to hold the IFRAME at, given the clip-box height above it.
 *
 * Deliberately taller than the form: North's page scrolls itself the moment its
 * content doesn't fit, and that scrollbar lives inside a cross-origin frame we
 * can't style away. The clip box hides the surplus, so the slack is free.
 *
 * This used to be a flat 800px, which was fine only while the box was a flat
 * 540px. Now that the box follows North's reported height, a tall configuration
 * could outgrow a fixed iframe and reintroduce exactly the scrollbar the extra
 * height exists to prevent — so the two move together.
 */
export function northFieldsFrameHeight(height: number): number {
  return height + FIELDS_IFRAME_SLACK;
}

/**
 * North's OWN field validation, which runs inside the hosted iframe before it
 * ever contacts EPX. Captured against production on 2026-10-22 by calling
 * `checkout.submit()` with every field left empty:
 *
 *   { type: "failure",
 *     data: { validationErrors: {
 *       card: "Enter a valid card number.",
 *       expiration: "Enter a valid date as MM/YY.",
 *       cvv: "Enter your three digit card CVV.",
 *       "billing-zip": "Enter a valid postal code." } } }
 *
 * Two things follow, and both matter:
 *
 *   • `submit()` RESOLVES with this. Reading checkout.js, it only ever rejects
 *     on its own 10s timeout — so a discarded return value looks exactly like
 *     an approval to the caller.
 *   • Nothing was sent to North, so the session is NOT spent. The shopper can
 *     correct the fields and submit the same session again.
 *
 * Accepts the envelope North posts (`{ type: "submitResponse", data: <this> }`),
 * the value `submit()` resolves with, or a bare payload, because the SDK's
 * onPaymentComplete callback and the raw postMessage hand back different depths.
 */
export function northValidationErrors(payload: unknown): string[] {
  const p = payload as any;
  const errors =
    p?.data?.validationErrors ?? p?.data?.data?.validationErrors ?? p?.validationErrors;
  if (!errors || typeof errors !== "object") return [];

  return Object.values(errors).filter((message): message is string => typeof message === "string");
}

export function useNorthCheckout(): NorthCheckoutContextValue {
  const ctx = useContext(NorthCheckoutContext);
  if (!ctx) {
    throw new Error("useNorthCheckout must be used inside a <NorthCheckoutProvider>");
  }
  return ctx;
}
