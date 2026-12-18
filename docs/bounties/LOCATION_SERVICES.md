# Location Services

## Overview

Automatically detect customer location to pre-select the nearest pickup location, show accurate shipping estimates, and surface location-relevant product availability.

## Business Value

- Reduces friction in checkout by pre-filling pickup location
- Improves accuracy of shipping time/cost estimates
- Better user experience for multi-location retailers
- Enables geo-targeted inventory availability display

## User Stories

1. As a customer, I want the nearest pickup location pre-selected when I choose pickup
2. As a customer, I want to see shipping estimates based on my location
3. As a customer, I want to see which products are available at my nearest store
4. As a customer, I want to manually change my location if auto-detect is wrong

## Acceptance Criteria

- [ ] Browser geolocation permission requested at appropriate time
- [ ] Fallback to IP-based location if geolocation denied
- [ ] Nearest pickup location auto-selected in checkout
- [ ] Location selection dropdown with distance to each location
- [ ] Location persisted in session/localStorage
- [ ] Manual location override available
- [ ] Shipping estimates reflect detected location
- [ ] Location indicator visible in header (optional)

---

# AI Agent Implementation Guide

## Architecture

### Location Detection Flow

1. On first visit, prompt for geolocation (contextually, not immediately)
2. Calculate distances to all pickup locations
3. Sort by distance, pre-select nearest
4. Store selection in localStorage + session cookie

### Geolocation Fallback

```
User geolocation → IP geolocation → Default location → Manual selection
```

## File Locations

### New Files to Create

| File | Purpose |
|------|---------|
| `app/lib/stores/location.ts` | Zustand store for location state |
| `app/lib/geo/distance.ts` | Haversine distance calculation |
| `app/lib/geo/detect.ts` | Geolocation detection logic |
| `app/components/features/location-selector.tsx` | Location picker component |
| `app/routes/api.geolocate.tsx` | IP geolocation API endpoint |

### Files to Modify

| File | Changes |
|------|---------|
| `app/routes/checkout.tsx` | Use location store for pickup selection |
| `app/components/layout/header.tsx` | Optional location indicator |

## Types

```typescript
interface StoreLocation {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  distance?: number; // Calculated client-side
}

interface LocationState {
  userCoords: { lat: number; lng: number } | null;
  selectedLocationId: string | null;
  detectionMethod: 'gps' | 'ip' | 'manual' | null;
  isLoading: boolean;
}
```

## Zustand Store

```typescript
// app/lib/stores/location.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useLocationStore = create<LocationState>()(
  persist(
    (set, get) => ({
      userCoords: null,
      selectedLocationId: null,
      detectionMethod: null,
      isLoading: false,
      
      detectLocation: async () => {
        set({ isLoading: true });
        
        try {
          // Try browser geolocation first
          if ('geolocation' in navigator) {
            const position = await new Promise<GeolocationPosition>((resolve, reject) => {
              navigator.geolocation.getCurrentPosition(resolve, reject, {
                timeout: 5000,
                maximumAge: 600000,
              });
            });
            
            set({
              userCoords: { lat: position.coords.latitude, lng: position.coords.longitude },
              detectionMethod: 'gps',
            });
            return;
          }
        } catch {
          // Fall through to IP geolocation
        }
        
        // Fallback to IP geolocation
        const response = await fetch('/api/geolocate');
        const data = await response.json();
        
        if (data.lat && data.lng) {
          set({
            userCoords: { lat: data.lat, lng: data.lng },
            detectionMethod: 'ip',
          });
        }
        
        set({ isLoading: false });
      },
      
      setSelectedLocation: (id) => set({ selectedLocationId: id, detectionMethod: 'manual' }),
    }),
    { name: 'skutally:location' }
  )
);
```

## Distance Calculation

```typescript
// app/lib/geo/distance.ts
export function haversineDistance(
  lat1: number, lng1: number,
  lat2: number, lng2: number
): number {
  const R = 3959; // Earth radius in miles
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLng / 2) ** 2;
  
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRad(deg: number): number {
  return deg * (Math.PI / 180);
}

export function sortLocationsByDistance(
  locations: StoreLocation[],
  userLat: number,
  userLng: number
): StoreLocation[] {
  return locations
    .map((loc) => ({
      ...loc,
      distance: haversineDistance(userLat, userLng, loc.lat, loc.lng),
    }))
    .sort((a, b) => (a.distance || 0) - (b.distance || 0));
}
```

## Testing Checklist

- [ ] Geolocation prompt appears at appropriate time
- [ ] Nearest location pre-selected after detection
- [ ] Locations sorted by distance in dropdown
- [ ] Manual selection overrides auto-detection
- [ ] Selection persists across page loads
- [ ] IP fallback works when GPS denied
- [ ] Distance displayed in location selector
