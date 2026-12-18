import type { Route } from "./+types/api.account.switch";
import { getSession, createSession } from "~/lib/session.server";
import { sessionDataFrom, shopperRequest } from "~/lib/rest/shopper.server";
import type { RestSession } from "~/lib/rest/types";
import { type JsonBody } from "~/lib/json";

export async function action({ request }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  try {
    const body = await request.json<JsonBody>();
    const { contactId } = body;

    if (!contactId) {
      return Response.json(
        { error: "Missing contactId" },
        { status: 400 }
      );
    }

    // Get current session to use existing token for the mutation
    const session = await getSession(request);

    if (!session?.token) {
      return Response.json(
        { error: "Not authenticated" },
        { status: 401 }
      );
    }

    // Preserve the original user ID - this never changes during the session
    const originalUserId = session.originalUserId;

    if (!originalUserId) {
      return Response.json(
        { error: "Session missing original user context" },
        { status: 400 }
      );
    }

    // Storefront REST API: PUT /me/contact. It hands back a new session (and
    // the old one stops working).
    // The switcher sends the person's own customer id to go back to the
    // personal account. The API answers 404 for an id that is not one of
    // their companies, so ask for the personal account explicitly.
    const contact_id = contactId === originalUserId ? null : contactId;
    const { result: restResult } = await shopperRequest<RestSession>(session, "PUT", "/me/contact", { body: { contact_id } });

    if (restResult.error) {
      const status = restResult.error.status || 500;
      const error = restResult.error.code === "not_found" ? "That account is not available." : restResult.error.message;
      return Response.json({ error }, { status });
    }

    const activeContactId = restResult.data.contact?.id || null;
    const newSessionCookie = await createSession(
      sessionDataFrom(restResult.data, { originalUserId, activeContactId })
    );

    return Response.json(
      {
        success: true,
        activeContactId,
        customer: {
          id: restResult.data.customer.id,
          businessName: restResult.data.customer.business_name,
        },
      },
      { headers: { "Set-Cookie": newSessionCookie } }
    );
  } catch (error: any) {
    console.error("Failed to switch account:", error);
    return Response.json(
      { error: error.message || "Failed to switch account" },
      { status: 500 }
    );
  }
}
