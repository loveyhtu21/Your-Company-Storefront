import type { Route } from "./+types/api.logout";
import { destroySession, getSession } from "~/lib/session.server";
import { shopperRequest } from "~/lib/rest/shopper.server";
import { redirect } from "react-router";

/**
 * Sign out: revoke the shopper's REST session (DELETE /auth/sessions/current),
 * so its tokens stop working at once, then clear the cookie. The revoke is
 * best effort: the cookie is cleared even if the API can't be reached.
 */
async function signOut(request: Request) {
  const session = await getSession(request);
  if (session?.rest) {
    const { result } = await shopperRequest(session, "DELETE", "/auth/sessions/current");
    if (result.error && result.error.status !== 401) {
      console.error("[logout] Could not revoke the REST session:", result.error);
    }
  }

  return redirect("/", {
    headers: {
      "Set-Cookie": await destroySession(),
    },
  });
}

export async function action({ request }: Route.ActionArgs) {
  return signOut(request);
}

// Also support GET for simple logout links
export async function loader({ request }: Route.LoaderArgs) {
  return signOut(request);
}
