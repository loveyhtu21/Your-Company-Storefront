# Advanced Search

## Overview

Enhance the product search and browsing experience with filters, facets, and sorting options. Enable customers to quickly narrow down products by category, price, attributes, availability, and other criteria.

## Business Value

- Reduces time to find products, especially in large catalogs
- Increases conversion by surfacing relevant products faster
- Supports B2B customers who know exactly what they need
- Competitive parity with modern e-commerce expectations

## User Stories

1. As a customer, I want to filter products by category so I can browse specific sections
2. As a customer, I want to filter by price range so I can stay within budget
3. As a customer, I want to filter by availability (in stock only)
4. As a customer, I want to sort results by price, name, or relevance
5. As a customer, I want to see how many products match each filter (facet counts)
6. As a customer, I want to combine multiple filters together
7. As a customer, I want to clear filters easily

## Acceptance Criteria

- [ ] Filter sidebar/panel appears on product listing pages
- [ ] Category filter with hierarchical navigation
- [ ] Price range filter (slider or min/max inputs)
- [ ] Availability filter (in stock, out of stock, all)
- [ ] Sort dropdown with options: Relevance, Price (low-high), Price (high-low), Name (A-Z), Newest
- [ ] Facet counts update dynamically as filters are applied
- [ ] URL reflects current filters (shareable, bookmarkable)
- [ ] "Clear all filters" button
- [ ] Mobile-friendly filter experience (bottom sheet or collapsible)
- [ ] Loading states while filters apply
- [ ] Empty state when no products match filters

---

# AI Agent Implementation Guide

## Architecture

### URL-Based State

Filters should be reflected in the URL for shareability and browser history:

```
/products?category=beverages&minPrice=5&maxPrice=50&inStock=true&sort=price-asc
```

### Data Flow

1. User changes filter → Update URL params
2. Loader reads URL params → Fetches filtered products from API
3. Response includes products + facet counts
4. UI renders filtered results with updated facet counts

## File Locations

### New Files to Create

| File | Purpose |
|------|---------|
| `app/components/features/search/filter-sidebar.tsx` | Main filter panel component |
| `app/components/features/search/filter-category.tsx` | Category tree filter |
| `app/components/features/search/filter-price.tsx` | Price range filter |
| `app/components/features/search/filter-availability.tsx` | Stock status filter |
| `app/components/features/search/sort-select.tsx` | Sort dropdown |
| `app/components/features/search/active-filters.tsx` | Pills showing active filters |
| `app/lib/hooks/useSearchFilters.ts` | Hook for managing filter state |
| `app/lib/rest/api.server.ts` | Extend `getVariants` with the new filters and facets |

### Files to Modify

| File | Changes |
|------|---------|
| `app/routes/products.tsx` | Add filter sidebar, parse URL params in loader |
| `app/lib/stores/search.ts` | May need updates for filter state |

## Types

```typescript
interface SearchFilters {
  query?: string;
  categories?: string[];
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  attributes?: Record<string, string[]>;
  sort?: SortOption;
  page?: number;
  limit?: number;
}

type SortOption = 
  | 'relevance' 
  | 'price-asc' 
  | 'price-desc' 
  | 'name-asc' 
  | 'name-desc'
  | 'newest';

interface Facet {
  field: string;
  values: FacetValue[];
}

interface FacetValue {
  value: string;
  label: string;
  count: number;
  selected: boolean;
}

interface SearchResult {
  products: Product[];
  totalCount: number;
  facets: Facet[];
  appliedFilters: SearchFilters;
}
```

## API

Search goes through the Storefront REST API's `GET /variants`, called by `getVariants(api, {...})` in
`app/lib/rest/api.server.ts`. It already takes `q`, `product_type_id`, `make_id`, `model_id`, `year`,
`sub_model_id`, `in_stock`, `shippable`, `sort` and cursor paging (`page[size]`, `page[after]`).

New query parameters this feature needs (backend work):

| Parameter | Type | Purpose |
|-----------|------|---------|
| `min_price`, `max_price` | decimal | Price range |
| `attributes[<name>]` | string | Attribute filters |
| `include=facets` | flag | Return facet counts in `meta.facets` |

Suggested facet shape in the response `meta`:

```json
{
  "meta": {
    "page": { "total_count": 120, "has_more": true, "next": "…" },
    "facets": [
      { "field": "product_type", "values": [{ "value": "…", "label": "Speakers", "count": 12 }] }
    ]
  }
}
```

Map `meta.facets` in `toList` (`app/lib/rest/adapters.ts`).

## Hook for Filter Management

```typescript
// app/lib/hooks/useSearchFilters.ts
import { useSearchParams, useNavigate } from '@remix-run/react';
import { useCallback, useMemo } from 'react';

export function useSearchFilters() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  
  const filters = useMemo((): SearchFilters => ({
    query: searchParams.get('q') || undefined,
    categories: searchParams.getAll('category'),
    minPrice: searchParams.get('minPrice') 
      ? parseFloat(searchParams.get('minPrice')!) 
      : undefined,
    maxPrice: searchParams.get('maxPrice') 
      ? parseFloat(searchParams.get('maxPrice')!) 
      : undefined,
    inStock: searchParams.get('inStock') === 'true',
    sort: (searchParams.get('sort') as SortOption) || 'relevance',
  }), [searchParams]);
  
  const setFilter = useCallback((key: string, value: string | string[] | null) => {
    const params = new URLSearchParams(searchParams);
    
    if (value === null || value === '' || (Array.isArray(value) && value.length === 0)) {
      params.delete(key);
    } else if (Array.isArray(value)) {
      params.delete(key);
      value.forEach(v => params.append(key, v));
    } else {
      params.set(key, value);
    }
    
    // Reset to page 1 when filters change
    params.delete('page');
    
    navigate(`?${params.toString()}`, { replace: true });
  }, [searchParams, navigate]);
  
  const clearFilters = useCallback(() => {
    navigate('/products');
  }, [navigate]);
  
  const hasActiveFilters = useMemo(() => {
    return filters.categories?.length > 0 || 
           filters.minPrice !== undefined ||
           filters.maxPrice !== undefined ||
           filters.inStock;
  }, [filters]);
  
  return { filters, setFilter, clearFilters, hasActiveFilters };
}
```

## UI Components

### FilterSidebar

```tsx
// app/components/features/search/filter-sidebar.tsx
import { Funnel, X } from '@phosphor-icons/react';
import { Button } from '~/components/ui/button';
import { FilterCategory } from './filter-category';
import { FilterPrice } from './filter-price';
import { FilterAvailability } from './filter-availability';
import { useSearchFilters } from '~/lib/hooks/useSearchFilters';

interface Props {
  facets: Facet[];
}

export function FilterSidebar({ facets }: Props) {
  const { filters, setFilter, clearFilters, hasActiveFilters } = useSearchFilters();
  
  const categoryFacet = facets.find(f => f.field === 'category');
  
  return (
    <aside className="w-64 flex-shrink-0">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display font-semibold flex items-center gap-2">
          <Funnel className="w-5 h-5" />
          Filters
        </h2>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear all
          </Button>
        )}
      </div>
      
      <div className="space-y-6">
        {categoryFacet && (
          <FilterCategory 
            facet={categoryFacet}
            selected={filters.categories || []}
            onChange={(value) => setFilter('category', value)}
          />
        )}
        
        <FilterPrice
          minPrice={filters.minPrice}
          maxPrice={filters.maxPrice}
          onMinChange={(v) => setFilter('minPrice', v?.toString() || null)}
          onMaxChange={(v) => setFilter('maxPrice', v?.toString() || null)}
        />
        
        <FilterAvailability
          inStock={filters.inStock}
          onChange={(v) => setFilter('inStock', v ? 'true' : null)}
        />
      </div>
    </aside>
  );
}
```

### SortSelect

```tsx
// app/components/features/search/sort-select.tsx
import { SortAscending } from '@phosphor-icons/react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select';
import { useSearchFilters } from '~/lib/hooks/useSearchFilters';

const sortOptions = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
  { value: 'name-asc', label: 'Name: A to Z' },
  { value: 'name-desc', label: 'Name: Z to A' },
  { value: 'newest', label: 'Newest First' },
];

export function SortSelect() {
  const { filters, setFilter } = useSearchFilters();
  
  return (
    <Select 
      value={filters.sort || 'relevance'} 
      onValueChange={(v) => setFilter('sort', v)}
    >
      <SelectTrigger className="w-48">
        <SortAscending className="w-4 h-4 mr-2" />
        <SelectValue placeholder="Sort by" />
      </SelectTrigger>
      <SelectContent>
        {sortOptions.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
```

## Mobile Experience

For mobile, use a bottom sheet pattern:

```tsx
// app/components/features/search/mobile-filter-sheet.tsx
import { Sheet, SheetContent, SheetTrigger } from '~/components/ui/sheet';
import { Button } from '~/components/ui/button';
import { Funnel } from '@phosphor-icons/react';
import { FilterSidebar } from './filter-sidebar';

export function MobileFilterSheet({ facets }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" className="lg:hidden">
          <Funnel className="w-4 h-4 mr-2" />
          Filters
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" className="h-[80vh]">
        <FilterSidebar facets={facets} />
      </SheetContent>
    </Sheet>
  );
}
```

## Loader Integration

```typescript
// In app/routes/products.tsx
export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  
  const filters: SearchFilters = {
    query: url.searchParams.get('q') || undefined,
    categories: url.searchParams.getAll('category'),
    minPrice: url.searchParams.get('minPrice') 
      ? parseFloat(url.searchParams.get('minPrice')!) 
      : undefined,
    maxPrice: url.searchParams.get('maxPrice') 
      ? parseFloat(url.searchParams.get('maxPrice')!) 
      : undefined,
    inStock: url.searchParams.get('inStock') === 'true',
    sort: (url.searchParams.get('sort') as SortOption) || 'relevance',
    page: parseInt(url.searchParams.get('page') || '1'),
    limit: 24,
  };
  
  const result = await searchProducts(filters);
  
  return json({ 
    products: result.products,
    totalCount: result.totalCount,
    facets: result.facets,
    filters,
  });
}
```

## Performance Considerations

1. **Debounce price inputs** - Wait 300ms after user stops typing
2. **Optimistic UI** - Show loading state immediately, don't wait for response
3. **Prefetch facets** - Facet structure rarely changes, can be cached
4. **URL compression** - Consider short param names for long URLs

## Testing Checklist

- [ ] Category filter applies correctly
- [ ] Multiple categories can be selected
- [ ] Price range filter works with min only, max only, or both
- [ ] In stock filter shows only available products
- [ ] Sort options reorder results correctly
- [ ] Facet counts update when filters applied
- [ ] URL updates with filters (test copy/paste)
- [ ] Browser back button restores previous filter state
- [ ] Clear all removes all filters
- [ ] Empty state shown when no results match
- [ ] Mobile filter sheet works correctly
- [ ] Loading state during filter application
