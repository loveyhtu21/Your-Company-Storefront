import type { Route } from "./+types/api.products";
import { makeAbsoluteUrl } from "~/lib/url.server";
import { createApiClient, getVariants } from "~/lib/rest/api.server";
import { getTokenFromSession } from "~/lib/session.server";

const DEFAULT_SORT_COLUMN = "best_match";
const DEFAULT_SORT_DIRECTION = "desc";

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const searchText = url.searchParams.get("q") || "";
  // Location is optional: pass undefined for shipping (no location filter), ID for pickup
  const locationId = url.searchParams.get("location") || undefined;
  const after = url.searchParams.get("after") || "";
  const first = parseInt(url.searchParams.get("first") || "50", 10);
  const productTypeId = url.searchParams.get("productTypeId") || undefined;
  const makeId = url.searchParams.get("makeId") || undefined;
  const modelId = url.searchParams.get("modelId") || undefined;
  const year = url.searchParams.get("year") || undefined;
  const subModelId = url.searchParams.get("subModelId") || undefined;
  const sortColumn = DEFAULT_SORT_COLUMN;
  const sortDirection = DEFAULT_SORT_DIRECTION;

  const token = await getTokenFromSession(request);
  const client = await createApiClient(request);

  const result = await getVariants(client, {
    locationId,
    first,
    searchText,
    after,
    productTypeId,
    makeId,
    modelId,
    year,
    subModelId,
    sortColumn,
    sortDirection,
  });

  if (result.error) {
    return Response.json(
      { 
        error: result.error.message, 
        apiError: result.error,
        products: [] 
      },
      { status: result.error.status }
    );
  }

  const variants = result.data;
  // Transform products to make image URLs absolute
  const products = variants?.items?.map((variant: any) => {
    return {
      ...variant,
      // Use basePrice (customer price excluding events) for discount comparison
      defaultPrice: variant.basePrice ?? variant.locationVariants?.[0]?.defaultPrice ?? null,
      eventName: variant.eventInformation?.event?.name ?? null,
      eventFinishAt: variant.eventInformation?.event?.finishAt ?? null,
      eventAmount: variant.eventInformation?.amount ?? null,
      eventDiscountType: variant.eventInformation?.discountType ?? null,
      mainPhoto: variant.mainPhoto ? {
        ...variant.mainPhoto,
        url: makeAbsoluteUrl(variant.mainPhoto.url),
        thumbUrl: makeAbsoluteUrl(variant.mainPhoto.thumbUrl),
      } : null,
    };
  }) || [];

  return Response.json({
    products,
    totalCount: variants?.totalCount || 0,
    paging: variants ? { hasMore: variants.hasMore, nextCursor: variants.nextCursor } : null,
  });
}
