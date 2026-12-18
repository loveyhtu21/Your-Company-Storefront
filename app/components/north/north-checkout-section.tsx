import { useCallback, useEffect, useRef, useState } from "react";
import { SpinnerGap, CreditCard, LockSimple, ShieldCheck, WarningCircle, CheckCircle } from "@phosphor-icons/react";
import { Button } from "~/components/ui/button";
import {
  NORTH_CHECKOUT_ORIGIN,
  northFieldsFrameHeight,
  northValidationErrors,
  useNorthCheckout,
  useNorthFieldsHeight,
} from "./north-checkout-provider";
import { emptyBody, type JsonBody } from "~/lib/json";

// North's checkout.js attaches a global `checkout` object after load.
declare global {
  interface Window {
    checkout?: {
      mount: (sessionToken: string, containerId: string) => Promise<void> | void;
      submit: () => Promise<unknown>;
      /**
       * North's own "payment finished" subscription; returns an unsubscribe fn.
       * checkout.js only attaches its internal message listener when this is
       * called, so without it North itself ignores the iframe entirely.
       *
       * It forwards `formPaymentComplete` always, and `submitResponse` once the
       * fields iframe is mounted — which is the case that actually carries a
       * wallet payment, so this path does cover Apple/Google Pay.
       *
       * `ze = t` in the minified source is a SINGLE callback slot, not a list:
       * a second subscriber silently replaces the first. Hence the raw listener
       * alongside it.
       */
      onPaymentComplete?: (callback: (data: unknown) => void) => () => void;
    };
  }
}

const CONTAINER_ID = "north-checkout-fields";

/**
 * The hosted page posts `{ type, data }`. Captured off a live Google Pay payment
 * on 2026-10-07:
 *
 *   { type: "submitResponse",
 *     data: { type: "success", status: 200,
 *             data: { auth_guid: "...", auth_resp: true, auth_code: "009980",
 *                     auth_amount: "2.13", auth_masked_account_nbr: "***7497" } } }
 *
 * So a WALLET payment resolves as `submitResponse` — NOT `formPaymentComplete`.
 * Reading checkout.js suggests the opposite (there `formPaymentComplete` is the
 * ungated case and `submitResponse` is gated behind a mounted fields iframe, so
 * it reads like the card path's own ack). It isn't: the payload above is a final
 * authorization result. Both names are therefore treated as "North has resolved
 * this session". Don't re-narrow this to one name without a fresh capture.
 *
 * Nothing is read OUT of the message, deliberately — it is only a trigger, and
 * the server re-reads session_status, which is authoritative. That is also why a
 * decline needs no branch here: the server is what reports it.
 */
const NORTH_RESOLVED_TYPES = ["submitResponse", "formPaymentComplete"];

function isNorthPaymentResolved(data: unknown): boolean {
  if (typeof data === "string") return NORTH_RESOLVED_TYPES.includes(data);
  if (data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    return NORTH_RESOLVED_TYPES.some(
      (name) => d.type === name || d.event === name || d.name === name || d.action === name
    );
  }
  return false;
}

export interface NorthCheckoutSectionProps {
  /**
   * Existing draft / shared-link order id, when paying a persisted order.
   * Omit (null/undefined) for the cart-checkout flow — there's no persisted
   * draft yet, so the server derives the session amount from the cart and
   * materializes the order at placeOrder time.
   */
  salesOrderId?: string | null;
  /** The account's North payment-method id (from account.northPaymentMethodId). */
  paymentMethodId: string;
  /** The payment link's order access token, for a visitor who is not signed in. */
  orderAccessToken?: string | null;
  /**
   * Order total in the storefront's display currency. Used only to detect when
   * the amount changed (a new session must be created — North bakes the amount
   * into the session and requires the submitted amount to match).
   */
  orderTotal: number;
  isSubmitting: boolean;
  /**
   * Whether to offer "Save this card for next time". Only shown when there's a
   * logged-in customer to attach the saved card to (the server also guards on
   * `payment.customer.present?`).
   */
  canSaveCard?: boolean;
  /**
   * The customer's saved North cards (card-on-file). When present, the customer
   * can pick one and pay via token/sale instead of entering a new card — no
   * hosted session/fields needed.
   */
  savedCards?: SavedCard[];
  /** Current payment error to surface inline (mirrors the Stripe section). */
  error?: string | null;
  onError: (error: string | null) => void;
  /**
   * Called to place the order. Two shapes:
   *   • New card — `sessionToken` from the hosted fields (server verifies the
   *     session); `savePaymentData` opts it into the customer vault.
   *   • Saved card — `customerPaymentMethodId`; the server charges the stored
   *     BRIC via token/sale (no session token).
   * Throw to surface the error inline.
   */
  onPay: (params: {
    sessionToken?: string;
    savePaymentData?: boolean;
    customerPaymentMethodId?: string;
  }) => Promise<void>;
}

export interface SavedCard {
  id: string;
  name?: string | null;
  label?: string | null;
  last4?: string | null;
  accttype?: string | null;
  paymentMethodType?: string | null;
}

/**
 * "Pay with card (North)" section. Self-contained — no Propelr/Collect.js.
 *
 * Lifecycle (mirrors the backoffice north_checkout_controller.js, in React):
 *   1. Create a checkout session on our server for this order.
 *   2. checkout.mount(token, container) renders North's hosted card iframes.
 *   3. On Pay: checkout.submit() runs the sale at North, then we hand the
 *      session token up via onPay for server-side verification + order placement.
 *
 * If `orderTotal` changes, the existing session is stale (amount mismatch), so
 * we create a fresh session and re-mount.
 */
export function NorthCheckoutSection({
  salesOrderId,
  paymentMethodId,
  orderTotal,
  isSubmitting,
  canSaveCard = false,
  savedCards = [],
  error,
  onError,
  onPay,
  orderAccessToken,
}: NorthCheckoutSectionProps) {
  const { ready, loadError } = useNorthCheckout();
  const [mounting, setMounting] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [paying, setPaying] = useState(false);
  const [saveCard, setSaveCard] = useState(false);
  // Default to the customer's first saved card when they have one; "" = enter a
  // new card. Lazy initializer so it only seeds from the initial savedCards.
  const [selectedCardId, setSelectedCardId] = useState(() => savedCards[0]?.id ?? "");
  const usingSavedCard = selectedCardId !== "";
  const fieldsHeight = useNorthFieldsHeight(CONTAINER_ID);
  const sessionTokenRef = useRef<string | null>(null);
  const mountedTotalRef = useRef<number | null>(null);
  // Flips true the moment `checkout.submit()` resolves — North has attempted to
  // authorize/capture the card and the session is now spent. From this point on:
  //   • We MUST NOT call checkout.submit() again on this session (double-submit
  //     risk / stale-session error).
  //   • We MUST NOT create a new session (that would re-charge on the next click).
  // A subsequent Pay click can only retry the server-side finalization (onPay)
  // with the same session token.
  const [submitted, setSubmitted] = useState(false);
  // Bumped when we need to discard the current session and mount a fresh one
  // (e.g. checkout.submit() threw and the session might be spent).
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const mountedEpochRef = useRef<number | null>(null);
  // One-shot guard shared by BOTH ways a sale gets finalized: our Pay button and
  // a wallet payment made inside North's iframe. First one in wins. A ref rather
  // than state because the wallet message can land in the same tick as a click,
  // long before any setState has flushed.
  const finalizingRef = useRef(false);

  const createSession = useCallback(async (): Promise<string> => {
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        intent: "createNorthSession",
        // Omit for cart checkout; the server uses the cart's total.
        ...(salesOrderId ? { salesOrderId } : {}),
        ...(orderAccessToken ? { orderAccessToken } : {}),
      }),
    });
    const json = await response.json<JsonBody>().catch(emptyBody);
    if (!response.ok || !json.token) {
      throw new Error(json.error || `Couldn't start North checkout (${response.status})`);
    }
    return json.token as string;
  }, [salesOrderId, orderAccessToken]);

  // Create a session and mount the hosted fields. Re-runs when the order total
  // changes (stale session), once checkout.js becomes ready, or when
  // sessionEpoch is bumped to force a fresh session (e.g. after a failed
  // submit).
  useEffect(() => {
    // Paying with a saved card needs no hosted session/fields.
    if (usingSavedCard) return;
    // Once we've submitted this session, never build another one — that would
    // create a second charge on the next Pay click. The shopper's only option
    // is to retry the server-side finalization (see handlePay).
    if (submitted) return;
    // Don't swap the session out from under an in-flight checkout.submit().
    // If orderTotal changes (e.g. a debounced parent cart refresh) mid-submit,
    // re-creating the session here would overwrite sessionTokenRef.current so
    // the follow-up onPay would use a NEW, never-submitted token — leaving the
    // shopper unable to finish the order. The effect will re-run and settle
    // when paying flips false (either via a sessionEpoch bump on submit-failure
    // or a submitted-lock on submit-success, both of which are effect deps).
    if (paying) return;
    if (!ready || loadError) return;
    if (
      mounted &&
      mountedTotalRef.current === orderTotal &&
      mountedEpochRef.current === sessionEpoch
    ) {
      return;
    }

    let cancelled = false;
    setMounting(true);
    setMounted(false);
    onError(null);

    (async () => {
      try {
        const token = await createSession();
        if (cancelled) return;
        sessionTokenRef.current = token;

        const container = document.getElementById(CONTAINER_ID);
        if (container) container.innerHTML = "";
        if (!window.checkout?.mount) throw new Error("North checkout.js is not ready.");

        await window.checkout.mount(token, CONTAINER_ID);
        if (cancelled) return;

        mountedTotalRef.current = orderTotal;
        mountedEpochRef.current = sessionEpoch;
        setMounted(true);
      } catch (e: any) {
        if (!cancelled) {
          sessionTokenRef.current = null;
          mountedTotalRef.current = null;
          mountedEpochRef.current = null;
          onError(e?.message || "Couldn't load the North payment fields.");
        }
      } finally {
        if (!cancelled) setMounting(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loadError, orderTotal, createSession, usingSavedCard, submitted, sessionEpoch]);

  // --- Wallet payments made inside North's iframe ---------------------------
  //
  // Apple Pay / Google Pay buttons are rendered by NORTH, inside its hosted
  // cross-origin iframe, whenever they're enabled on the merchant's Checkout
  // Designer config. Tapping one authorizes and captures at North without ever
  // going near our Pay button, so `checkout.submit()` never runs. Before this
  // handler existed nothing recorded those sales at all: the shopper was
  // charged, `onPay` never fired, and the order stayed unpaid with no row in
  // `payments` (observed in production on a Google Pay checkout, 2026-10-07).
  //
  // North announces it by posting the sale's authorization result up to our
  // window (as `submitResponse` — see isNorthPaymentResolved). That message is
  // only ever a TRIGGER here: we read no result out of it and hand it no data.
  // Finalization replays the identical server call the card path makes, keyed on
  // the session token we already hold, and the server re-reads `session_status`
  // from North, which is authoritative. So the worst a spoofed message can do is
  // make the server tell us this session isn't approved.
  const finalizeWalletPayment = useCallback(async () => {
    const token = sessionTokenRef.current;
    if (!token) return;

    // North has resolved this session — approved or declined — exactly as if
    // checkout.submit() had returned, so the session is spent either way. Take
    // the same lock the card path takes: never submit it again, never build a
    // new one, and let a retry replay only the server-side finalization.
    setSubmitted(true);
    setPaying(true);
    onError(null);
    try {
      // No savePaymentData: a wallet hands North a device-bound token, not a
      // card we could meaningfully vault and re-charge later.
      await onPay({ sessionToken: token });
    } catch (e: any) {
      onError(
        (e?.message ? `${e.message}. ` : "") +
          "You won't be charged again — click Finish order to retry, or contact support if this keeps failing."
      );
    } finally {
      setPaying(false);
    }
  }, [onError, onPay]);

  // The listener below is attached once, so it reads through refs that always
  // carry this render's values — `onPay` is a fresh closure on every parent
  // render, and re-binding a window listener that often is its own hazard.
  const finalizeWalletRef = useRef(finalizeWalletPayment);
  const usingSavedCardRef = useRef(usingSavedCard);
  useEffect(() => {
    finalizeWalletRef.current = finalizeWalletPayment;
    usingSavedCardRef.current = usingSavedCard;
  });

  useEffect(() => {
    // window.checkout only exists once checkout.js has loaded.
    if (!ready) return;

    const trigger = () => {
      // The hosted fields aren't in play when paying with a card on file.
      if (usingSavedCardRef.current) return;
      // handlePay is already driving this session — it claims the guard before
      // calling submit(), whose own completion comes back through here too.
      if (finalizingRef.current) return;
      // Checked before the guard is claimed, never after: bailing with the guard
      // already set would latch it on and swallow every later wallet payment.
      if (!sessionTokenRef.current) return;
      finalizingRef.current = true;
      void finalizeWalletRef.current();
    };

    // Preferred: North's own subscription. checkout.js parses the envelope and
    // hands back an unsubscribe fn. Note it attaches its internal listener ONLY
    // when something subscribes, so nothing here is redundant with the SDK.
    const unsubscribe = window.checkout?.onPaymentComplete?.((payload: unknown) => {
      if (northValidationErrors(payload).length > 0) return;
      trigger();
    });

    // Fallback for a checkout.js that doesn't expose it. The hosted page posts
    // to OUR window, so the message is reachable with or without the SDK. Both
    // paths firing is fine: the guard in trigger() makes the second a no-op.
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== NORTH_CHECKOUT_ORIGIN) return;
      if (!isNorthPaymentResolved(event.data)) return;
      // A refused form arrives under the same `submitResponse` envelope as a
      // real result, so the envelope alone cannot be trusted as a trigger:
      // finalizing here would ask the server to record a sale North never ran.
      // The card path is already covered by finalizingRef, but this listener
      // also serves the wallet, where nothing claims that guard first.
      if (northValidationErrors(event.data).length > 0) return;
      trigger();
    };
    window.addEventListener("message", onMessage);

    return () => {
      unsubscribe?.();
      window.removeEventListener("message", onMessage);
    };
  }, [ready]);

  const handlePay = async () => {
    // Saved card (card-on-file): charge the stored BRIC via token/sale — no
    // hosted session, no card entry.
    if (usingSavedCard) {
      setPaying(true);
      onError(null);
      try {
        await onPay({ customerPaymentMethodId: selectedCardId });
      } catch (e: any) {
        onError(e?.message || "Payment failed. Please try again.");
      } finally {
        setPaying(false);
      }
      return;
    }

    // Retry path: checkout.submit() already ran on this session, so North has
    // taken the card off the shopper's side. The follow-up onPay (server-side
    // verify + place order) failed. Never call checkout.submit() again — it
    // would either double-submit or the SDK would reject with a stale-session
    // error. Just replay onPay with the same session token; the server will
    // report a decline verbatim if that's what North recorded, or promote the
    // draft to an order if the funds were captured but placement previously
    // failed mid-flight.
    if (submitted) {
      if (!sessionTokenRef.current) {
        onError(
          "Your payment session was lost. Please contact support so we can reconcile any charge before you retry."
        );
        return;
      }
      setPaying(true);
      onError(null);
      try {
        await onPay({
          sessionToken: sessionTokenRef.current,
          savePaymentData: canSaveCard && saveCard,
        });
      } catch (e: any) {
        onError(
          (e?.message ? `${e.message}. ` : "") +
            "You won't be charged again — click Finish order to retry, or contact support if this keeps failing."
        );
      } finally {
        setPaying(false);
      }
      return;
    }

    if (!mounted || !sessionTokenRef.current || !window.checkout?.submit) {
      onError("Enter your card details before paying.");
      return;
    }
    setPaying(true);
    onError(null);
    // Claim the finalize before North can post `formPaymentComplete` back at us:
    // submit() raises that message too, and without this the wallet listener
    // would race this click and finalize the same session twice.
    finalizingRef.current = true;

    // Phase 1: authorize/capture at North. Resolves for approvals AND declines;
    // throws on hard errors / the 10s submit timeout.
    //
    // It also resolves — NOT throws — when North's own field validation refuses
    // the form, so the return value has to be read. See northValidationErrors.
    let submitResult: unknown;
    try {
      submitResult = await window.checkout.submit();
    } catch (e: any) {
      // The session may have partially executed (e.g. timed out mid-authorize),
      // so we can't safely re-submit it. Discard the token and bump the epoch
      // so the mount effect builds a fresh session before the next click.
      sessionTokenRef.current = null;
      mountedTotalRef.current = null;
      mountedEpochRef.current = null;
      setMounted(false);
      setSessionEpoch((n) => n + 1);
      // This session is being thrown away and a fresh one mounted, so release
      // the guard — a wallet payment on the NEW session must still be caught.
      finalizingRef.current = false;
      onError(e?.message || "Payment failed. Please try again.");
      setPaying(false);
      return;
    }

    // North refused the form itself and never contacted EPX, so nothing was
    // authorized, nothing is spent, and this session can be submitted again.
    // Hand back ITS messages — they name the offending field — and leave the
    // shopper on the form to fix them.
    //
    // Going on to onPay here is what produced a run of identical "failed"
    // payments against a form that was never filled in: the server asked North
    // for the session status, North answered `Verified` ("the form loaded, no
    // card was submitted"), and that was recorded as a decline and shown to the
    // shopper as "Payment failed. Please update your payment method."
    // (SO-1205798, reproduced against production on 2026-10-22.)
    const validationErrors = northValidationErrors(submitResult);
    if (validationErrors.length > 0) {
      finalizingRef.current = false;
      onError(validationErrors.join(" "));
      setPaying(false);
      return;
    }

    // Phase 2: North resolved — the session is spent whether it authorized or
    // declined. Lock the UI into "submitted" mode so a retry can only replay
    // onPay, never checkout.submit(), and so a stray orderTotal refresh can't
    // spin up a new session behind our back.
    setSubmitted(true);
    try {
      await onPay({
        sessionToken: sessionTokenRef.current,
        savePaymentData: canSaveCard && saveCard,
      });
    } catch (e: any) {
      onError(
        (e?.message ? `${e.message}. ` : "") +
          "You won't be charged again — click Finish order to retry, or contact support if this keeps failing."
      );
    } finally {
      setPaying(false);
    }
  };

  if (loadError) {
    return (
      <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
        <WarningCircle size={18} className="mt-0.5 shrink-0" />
        <span>
          Couldn't load the secure card fields. North Embedded Checkout is US-only and may
          be blocked by an ad/privacy blocker, VPN, or network. Please disable blockers and retry.
        </span>
      </div>
    );
  }

  const busy = isSubmitting || paying || (!usingSavedCard && (mounting || !mounted));

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LockSimple size={16} />
        <span>Your card is processed securely by North. We never see your card number.</span>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20">
          <div className="flex items-start gap-3">
            <WarningCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" weight="fill" />
            <p className="text-sm text-destructive">{error}</p>
          </div>
        </div>
      )}

      {/* Post-submit banner. North has already resolved the sale for this
          session; we're only waiting on the server-side finalization. Making
          this state loud stops shoppers from thinking nothing happened and
          hunting for the Pay button again. */}
      {submitted && (
        <div className="p-4 rounded-xl bg-green-500/10 border border-green-500/20">
          <div className="flex items-start gap-3">
            <CheckCircle className="h-5 w-5 text-green-600 shrink-0 mt-0.5" weight="fill" />
            <div className="text-sm">
              <p className="font-semibold text-green-700">Payment received</p>
              <p className="text-green-700/80 mt-0.5">
                Finishing your order — please don't close or refresh this page.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Saved cards (card-on-file). Selecting one pays via token/sale and skips
          the hosted fields entirely. "Use a new card" falls back to entry.
          Hidden once we've submitted the new-card session so the shopper can't
          switch payment methods mid-finalization. */}
      {!submitted && savedCards.length > 0 && (
        <div className="space-y-2">
          {savedCards.map((card) => (
            <label
              key={card.id}
              className={`flex items-center gap-3 rounded-xl border p-3 text-sm cursor-pointer transition-colors ${
                selectedCardId === card.id
                  ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                  : "border-border hover:border-muted-foreground/40 hover:bg-muted/30"
              }`}
            >
              <input
                type="radio"
                name="north-saved-card"
                value={card.id}
                checked={selectedCardId === card.id}
                onChange={() => { setSelectedCardId(card.id); onError(null); }}
                disabled={paying || isSubmitting}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors ${
                  selectedCardId === card.id ? "border-primary" : "border-muted-foreground/40"
                }`}
              >
                {selectedCardId === card.id && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
              </span>
              <CreditCard size={18} className="text-muted-foreground shrink-0" />
              <span className="min-w-0">
                <span className="block font-medium">
                  {card.name || card.label || `${card.accttype || "Card"} •••• ${card.last4 || ""}`}
                </span>
                {card.name && (
                  <span className="block text-sm font-medium text-foreground/80">
                    {`${card.accttype || "Card"} •••• ${card.last4 || ""}`}
                  </span>
                )}
              </span>
            </label>
          ))}
          <label
            className={`flex items-center gap-3 rounded-xl border p-3 text-sm cursor-pointer transition-colors ${
              !usingSavedCard
                ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                : "border-border hover:border-muted-foreground/40 hover:bg-muted/30"
            }`}
          >
            <input
              type="radio"
              name="north-saved-card"
              value=""
              checked={!usingSavedCard}
              onChange={() => { setSelectedCardId(""); onError(null); }}
              disabled={paying || isSubmitting}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors ${
                !usingSavedCard ? "border-primary" : "border-muted-foreground/40"
              }`}
            >
              {!usingSavedCard && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
            </span>
            <span className="min-w-0">
              <span className="block font-medium">Use a new card</span>
              <span className="block text-sm text-muted-foreground">Enter your card details</span>
            </span>
          </label>
        </div>
      )}

      {/* Keep North's hosted-field iframe mounted AND painted at all times. Selecting
          a saved card must NOT put it (or any ancestor) in `display:none`: North's
          cross-origin iframe blanks when display is toggled, and the mount guard then
          skips a re-mount (its `mounted` ref is still true), leaving an empty box.
          Instead we move the whole block OFF-SCREEN at full size when a saved card is
          selected OR after we've already submitted this session — the iframe keeps
          its content, but there's no way for the shopper to interact with it. No
          unmount, no re-mount, no display:none. */}
      <div
        className="space-y-5"
        aria-hidden={usingSavedCard || submitted}
        style={
          usingSavedCard || submitted
            ? { position: "absolute", left: "-9999px", top: 0, width: "100%", pointerEvents: "none" }
            : undefined
        }
      >
      {/* North serves the card fields from another origin (checkout.north.com) and
          its checkout.js creates the iframe with inline width/height — so the
          iframe just fills the container and nothing on our page can measure or
          reach inside it. The visible height is ours to pick, and picking it
          short is what hid the postal-code input.

          Same shape as the backoffice's shared/_north_fields_styles: give the
          iframe MORE height than North's form needs, so North never draws its own
          scrollbar, and clip the empty remainder with the container. Both numbers
          below derive from one height and must keep their order — the iframe is
          northFieldsFrameHeight() taller than the box clipping it.

          The visible height comes from useNorthFieldsHeight() — the estimate it
          starts at, the resize message that replaces it, and why the space above
          the card rows is not ours to reclaim all live there.
          <NorthAddCardSection> mounts the SAME hosted form and calls the SAME
          function, which is the point: the number used to be written out in both
          files, and this one was once raised while that one was left at 420px,
          hiding its postal-code input.

          Still true of both: the vertical space North does NOT fill is only
          partly ours. Everything above the first card row — the sandbox banner,
          the wallet buttons, and the gap under them — is the hosted page's own
          layout, served from another origin; its spacing is a Checkout Designer
          setting at North, not a stylesheet we can reach.

          Width is a plain 100%, and the frame around it is OURS. The old
          calc(100% + 20px) was there to push North's vertical scrollbar into the
          clipped overflow, but an iframe taller than its content never has one.

          The iframe is then held 12px narrower than the clip box, and — the part that
          actually matters — at a WHOLE number of CSS pixels.

          North's "fields" form renders with no horizontal padding, so every full-width
          input's left and right border IS the first/last pixel column of the hosted
          page. Give the iframe a fractional width and that last column is half a pixel
          wide: the browser drops it when it rasterises the frame, and the card-number,
          CVV and postal-code inputs render with no right border at all while the left
          one (sitting on the whole-pixel edge) survives. It looks like a styling bug in
          North's form and is really an arithmetic one in ours.

          Fractional widths are the normal case here, not the odd one: this box is a
          flex child, so `calc(100% - 12px)` lands on something like 664.5px, and
          `margin: 0 auto` then halves the leftover and adds another half pixel. Hence
          round() and a fixed margin-left — both edges end up on whole pixels and both
          borders paint. Reproduce a regression by forcing a fractional width on the
          wrapper (e.g. 718.5px) and watching the right-hand borders disappear.

          Beyond our reach: North could keep their borders off the page edge entirely by
          giving the hosted form horizontal padding in Checkout Designer.

          North sets width/height inline, hence !important. */}
      <style>{`
        #${CONTAINER_ID} { width: 100%; height: ${fieldsHeight}px; box-sizing: border-box; overflow: hidden; }
        #${CONTAINER_ID} iframe {
          display: block;
          /* Must resolve to a WHOLE number of CSS pixels — see the note above. The
             plain calc is the fallback for anything without CSS round(); browsers
             that support it take the second declaration. */
          width: calc(100% - 12px) !important;
          width: round(down, calc(100% - 12px), 1px) !important;
          height: ${northFieldsFrameHeight(fieldsHeight)}px !important;
          /* Not "margin: 0 auto" (no backticks in here, this is a template
             literal): centring splits the leftover width in half, which
             re-introduces a half pixel the moment the leftover is odd. */
          margin-left: 6px;
          border: 0;
        }
        /* North's hosted form is themed DARK in North's Checkout Designer
           (Customization: background and card #1c1c1f, inputs #0b0b0d, border
           #3a3a3f, font #fafafa, placeholder #9c9c9c, focus #34c98e — this
           app's own dark tokens). The frame below carries the SAME #1c1c1f, so
           the p-5 mat around the full-bleed iframe reads as the form's own
           padding instead of a darker rim (the page background showing through
           was what looked like broken padding).

           North serves ONE theme per checkout, so light mode INVERTS the
           iframe: inverting the dark tokens lands on light ones (#1c1c1f
           becomes #e3e3e0, inputs become near-white, text near-black) and the
           hue rotation puts the focus green back. The frame's light background
           is that same inverted #e3e3e0, keeping mat and form one surface.
           Wallet buttons invert too — Apple Pay becomes its official white
           variant; Google Pay's logo hues survive the rotation approximately.
           Do not reintroduce a blend-mode "fix" here (no backticks in this
           comment, it lives in a template literal): the old .light
           mix-blend-mode multiply rule erased a WHITE hosted background, which
           no longer exists. */
        .north-fields-frame { background: #1c1c1f; }
        .light .north-fields-frame { background: #e3e3e0; }
        .light #${CONTAINER_ID} iframe { filter: invert(1) hue-rotate(180deg); }
      `}</style>
      {/* p-5 insets the hosted form inside our frame — North's "fields" form renders
          full-bleed (px-0), so without it the wallet buttons and inputs run straight
          into our border. The padding goes on THIS wrapper, not on
          #north-checkout-fields: `overflow` clips at the padding box, so padding on
          the clipping element gets bled into by the iframe rather than reserving
          space around it. No background of its own: with the multiply blend below, the
          surface behind the iframe is what shows through North's white, so this needs
          to be the page's real surface rather than a mat of our own. */}
      <div className="north-fields-frame relative rounded-xl border border-border overflow-hidden px-3 py-4">
        {(mounting || !ready) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-background/95 text-sm text-muted-foreground">
            <SpinnerGap size={18} className="animate-spin" />
            Loading secure card fields…
          </div>
        )}
        {/* North mounts its hosted card iframe inside this element. */}
        <div id={CONTAINER_ID} />
      </div>

      {canSaveCard && (
        <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none">
          <input
            type="checkbox"
            checked={saveCard}
            onChange={(e) => setSaveCard(e.target.checked)}
            disabled={busy}
            className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
          />
          <span>Save this card for next time</span>
        </label>
      )}
      </div>

      <Button
        type="button"
        onClick={handlePay}
        disabled={busy}
        size="lg"
        className="w-full disabled:cursor-not-allowed"
      >
        {paying || isSubmitting ? (
          <>
            <SpinnerGap className="mr-2 h-4 w-4 animate-spin" />
            {submitted ? "Finishing order..." : "Processing..."}
          </>
        ) : submitted ? (
          <>
            <CheckCircle className="mr-2 h-4 w-4" weight="fill" />
            Finish order
          </>
        ) : (
          <>
            <CreditCard className="mr-2 h-4 w-4" />
            Pay ${orderTotal.toFixed(2)}
          </>
        )}
      </Button>

      {/* Trust Signals — mirrors the Stripe section for a cohesive checkout. */}
      <div className="flex flex-col items-center gap-3 pt-2">
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <LockSimple className="h-3.5 w-3.5" />
            <span>SSL Encrypted</span>
          </div>
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Secure Checkout</span>
          </div>
        </div>
        <div className="flex items-center gap-2 opacity-80">
          <svg className="h-6 w-auto" viewBox="0 0 38 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="38" height="24" rx="4" fill="#1A1F36" />
            <path d="M14.8 15.2L16.2 8.8H18L16.6 15.2H14.8ZM12.4 8.8L10.7 13.1L10.4 11.9L10.4 11.9L9.6 9.4C9.6 9.4 9.5 8.8 8.7 8.8H6.1L6 8.9C6 8.9 6.9 9.1 8 9.7L9.5 15.2H11.4L14.3 8.8H12.4ZM26.2 15.2H28L26.4 8.8H24.9C24.3 8.8 24.1 9.3 24.1 9.3L21.3 15.2H23.2L23.6 14.1H25.9L26.2 15.2ZM24.1 12.6L25.1 10.1L25.6 12.6H24.1ZM22.4 10.8L22.7 9.2C22.7 9.2 21.9 8.8 21 8.8C20.1 8.8 18.3 9.2 18.3 10.8C18.3 12.3 20.4 12.3 20.4 13.1C20.4 13.9 18.5 13.7 17.7 13.1L17.4 14.8C17.4 14.8 18.2 15.3 19.4 15.3C20.6 15.3 22.4 14.6 22.4 13.1C22.4 11.6 20.3 11.4 20.3 10.7C20.3 10 21.8 10.1 22.4 10.8Z" fill="white" />
          </svg>
          <svg className="h-6 w-auto" viewBox="0 0 38 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="38" height="24" rx="4" fill="#252525" />
            <circle cx="15" cy="12" r="5" fill="#EB001B" />
            <circle cx="23" cy="12" r="5" fill="#F79E1B" />
            <path d="M19 8.5C20.1 9.4 20.8 10.6 20.8 12C20.8 13.4 20.1 14.6 19 15.5C17.9 14.6 17.2 13.4 17.2 12C17.2 10.6 17.9 9.4 19 8.5Z" fill="#FF5F00" />
          </svg>
          <svg className="h-6 w-auto" viewBox="0 0 38 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="38" height="24" rx="4" fill="#016FD0" />
            <path d="M19 17.5L16.5 10H14L12 17.5H14L14.5 15.5H17L17.5 17.5H19ZM15 14L16 10.5L17 14H15ZM22 17.5L24.5 10H27L24 17.5H22ZM28 17.5V10H30V17.5H28ZM32 14C32 11.8 30.8 10 28.5 10H26V11.5H28C29.5 11.5 30.5 12.5 30.5 14C30.5 15.5 29.5 16.5 28 16.5H26V18H28.5C30.8 18 32 16.2 32 14Z" fill="white" />
          </svg>
        </div>
      </div>
    </div>
  );
}
