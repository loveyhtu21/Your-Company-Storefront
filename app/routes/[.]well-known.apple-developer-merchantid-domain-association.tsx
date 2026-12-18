// Apple Pay domain verification.
//
// Apple validates the domain of the TOP-LEVEL page, not North's checkout iframe, so North's
// own registered domain does not carry over: every storefront host (every *.myskutally.com
// subdomain, every tenant custom domain) has to be registered separately from North's
// Developer Dashboard, and that registration only succeeds while Apple can fetch this file
// over HTTPS at exactly this path.
//
// Without it the failure is quiet rather than loud: ApplePaySession.begin() presents the sheet
// FIRST and fires onvalidatemerchant second, so the shopper gets a complete Apple Pay sheet
// that slides back down ~0.4s later with nothing to act on.
//
// The hex string is North's, copied verbatim from their Apple Pay integration guide. It decodes
// to {"version":1,"pspId":"249E92AC...","createdOn":1747080506461} — North's Platform Integrator
// id, not a per-merchant one, so ONE file covers every tenant host and all three Vercel
// projects; each host still needs its own "Register Domain with Apple Pay" click. It is signed
// public data, not a secret: Apple fetches it anonymously, which is why it lives in the repo
// rather than in an env var that would have to be set three times.
//
// Serve it raw. North's guide is explicit that any decode, re-encode, added whitespace or line
// break makes Apple answer "Content of Apple merchant validation is incorrect", and that a
// redirect, a login wall or a CDN bot-check on this path fails registration the same way.

import type { Route } from "./+types/[.]well-known.apple-developer-merchantid-domain-association";

const DOMAIN_ASSOCIATION =
  "7b2276657273696f6e223a312c227073704964223a2232343945393241434134323946433146343430464241303933323839313632443839354330443030413633383445433730443533394546433245453235413736222c22637265617465644f6e223a313734373038303530363436317d";

export async function loader({}: Route.LoaderArgs) {
  return new Response(DOMAIN_ASSOCIATION, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
