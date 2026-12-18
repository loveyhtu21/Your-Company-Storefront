import type { Route } from "./+types/api.payment-methods";
import { getSession } from "~/lib/session.server";
import { addNorthCustomerPaymentMethod, createApiClient, createNorthStorageSession } from "~/lib/rest/api.server";
import { type JsonBody } from "~/lib/json";

/**
 * Saved-card management that can't go through the profile route's <Form> action,
 * because <NorthAddCardSection> has to call it mid-flow with fetch() and read the
 * JSON back (a session token, then the vaulted card).
 *
 * Both intents require a signed-in customer — a card on file has to belong to
 * someone. Unlike /api/checkout there are no public intents here.
 */
export async function action({ request }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const session = await getSession(request);
  if (!session?.token) {
    return Response.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const data = await request.json<JsonBody>();
    const { intent } = data;
    const client = await createApiClient(request);

    switch (intent) {
      // Zero-dollar North STORAGE session for the "add a card" hosted fields.
      // Nothing is charged; the amount is forced to 0 server-side.
      case "createNorthStorageSession": {
        const result = await createNorthStorageSession(client);

        if (result.error) {
          return Response.json(
            { error: result.error.message, apiError: result.error },
            { status: result.error.status }
          );
        }

        return Response.json({ token: result.data?.token });
      }

      // The browser already vaulted the card at North via checkout.submit(); all
      // it holds is the session token. The server verifies that session and
      // stores the resulting stored-credential BRIC — the browser is never
      // trusted with the outcome.
      case "addNorthCard": {
        if (!data.sessionToken) {
          return Response.json({ error: "Missing session token" }, { status: 400 });
        }

        const result = await addNorthCustomerPaymentMethod(client, {
          sessionToken: data.sessionToken,
          name: data.name || null,
        });

        if (result.error) {
          return Response.json(
            { error: result.error.message, apiError: result.error },
            { status: result.error.status }
          );
        }

        return Response.json({
          customerPaymentMethod: result.data,
          success: true,
        });
      }

      default:
        return Response.json({ error: "Invalid intent" }, { status: 400 });
    }
  } catch (error: any) {
    console.error("[API Payment Methods] Error:", {
      message: error?.message,
    });
    return Response.json({ error: error?.message || "An error occurred" }, { status: 500 });
  }
}
