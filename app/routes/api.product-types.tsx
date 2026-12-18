import type { Route } from "./+types/api.product-types";
import { createApiClient, getProductTypes } from "~/lib/rest/api.server";
import { getTokenFromSession } from "~/lib/session.server";

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const query = url.searchParams.get("q") || "";
  const after = url.searchParams.get("after") || undefined;
  const first = parseInt(url.searchParams.get("first") || "20", 10);

  const token = await getTokenFromSession(request);
  const client = await createApiClient(request);

  const result = await getProductTypes(client, {
    query: query || undefined,
    first,
    after,
  });

  if (result.error) {
    return Response.json(
      {
        error: result.error.message,
        apiError: result.error,
        options: [],
        hasMore: false,
        nextCursor: null,
      },
      { status: result.error.status }
    );
  }

  const productTypes = (result.data?.items || []).map((item: any) => ({
    value: item.id,
    label: item.name,
  }));

  const paging = { hasMore: result.data?.hasMore ?? false, nextCursor: result.data?.nextCursor ?? null };

  return Response.json({
    options: productTypes,
    hasMore: paging.hasMore || false,
    nextCursor: paging.nextCursor || null,
  });
}
