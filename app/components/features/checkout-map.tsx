import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { GoogleMap, Marker, useLoadScript } from "@react-google-maps/api";
import { Skeleton } from "~/components/ui/skeleton";
import { cn } from "~/lib/utils";

interface MapLocationAddress {
  address1?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
  countryCode?: string | null;
}

interface MapLocation {
  latitude?: string | number | null;
  longitude?: string | number | null;
  name?: string;
  address?: MapLocationAddress;
}

interface CheckoutMapProps {
  locations: MapLocation[];
  selectedLocationId?: string;
  fulfillmentType?: "pick_up" | "ship";
  className?: string;
}

const mapContainerStyle = {
  width: "100%",
  height: "100%",
};

const libraries: ("places")[] = ["places"];

// Default center (Miami, FL area) - used when no coordinates are available
const DEFAULT_CENTER = { lat: 25.7617, lng: -80.1918 };
const DEFAULT_ZOOM = 10;

/**
 * Returns true when lat/lng represent a usable map coordinate.
 * Rejects null, undefined, NaN, and the (0, 0) "null island" placeholder.
 */
function isValidCoordinate(lat: number, lng: number): boolean {
  return isFinite(lat) && isFinite(lng) && !(lat === 0 && lng === 0);
}

/**
 * Checkout Map Component
 * Displays Google Maps with markers for pickup locations or shipping addresses
 */
export function CheckoutMap({
  locations,
  fulfillmentType = "pick_up",
  className,
}: CheckoutMapProps) {
  const mapRef = useRef<google.maps.Map | null>(null);
  const [markers, setMarkers] = useState<{ lat: number; lng: number; name?: string }[]>([]);
  const [center, setCenter] = useState<{ lat: number; lng: number } | null>(null);

  // Load Google Maps script
  const { isLoaded, loadError } = useLoadScript({
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "",
    libraries,
  });

  const onMapLoad = useCallback((map: google.maps.Map) => {
    mapRef.current = map;
  }, []);

  // Zoom level based on fulfillment type
  const zoom = useMemo(() => {
    return fulfillmentType === "pick_up" ? 15 : 13;
  }, [fulfillmentType]);

  // Build a geocodable address string from structured address fields
  const buildGeoQuery = useCallback((addr: MapLocationAddress): string | null => {
    const parts = [addr.address1, addr.city, addr.state, addr.zipCode, addr.countryCode].filter(Boolean);
    return parts.length > 0 ? parts.join(", ") : null;
  }, []);

  // Parse locations and create markers, geocoding when coordinates are missing
  useEffect(() => {
    let cancelled = false;

    if (!locations || locations.length === 0) {
      setMarkers([]);
      setCenter(null);
      return () => { cancelled = true; };
    }

    const parsed = locations.map((loc) => ({
      lat: parseFloat(String(loc.latitude ?? "")),
      lng: parseFloat(String(loc.longitude ?? "")),
      name: loc.name,
      address: loc.address,
    }));

    const validMarkers = parsed
      .filter((m) => isValidCoordinate(m.lat, m.lng))
      .map(({ lat, lng, name }) => ({ lat, lng, name }));

    if (validMarkers.length > 0) {
      setMarkers(validMarkers);
      const avgLat = validMarkers.reduce((sum, m) => sum + m.lat, 0) / validMarkers.length;
      const avgLng = validMarkers.reduce((sum, m) => sum + m.lng, 0) / validMarkers.length;
      if (isFinite(avgLat) && isFinite(avgLng)) {
        setCenter({ lat: avgLat, lng: avgLng });
      }
      return () => { cancelled = true; };
    }

    // No valid coordinates — try geocoding the first location that has address data
    if (!isLoaded) return () => { cancelled = true; };

    const toGeocode = parsed.find((m) => !isValidCoordinate(m.lat, m.lng) && m.address);
    if (!toGeocode?.address) {
      setMarkers([]);
      setCenter(null);
      return () => { cancelled = true; };
    }

    const query = buildGeoQuery(toGeocode.address);
    if (!query) {
      setMarkers([]);
      setCenter(null);
      return () => { cancelled = true; };
    }

    const geocoder = new google.maps.Geocoder();
    geocoder.geocode({ address: query }, (results, status) => {
      if (cancelled) return;
      if (status === google.maps.GeocoderStatus.OK && results?.[0]) {
        const loc = results[0].geometry.location;
        const geocoded = { lat: loc.lat(), lng: loc.lng(), name: toGeocode.name };
        setMarkers([geocoded]);
        setCenter({ lat: loc.lat(), lng: loc.lng() });
      } else {
        setMarkers([]);
        setCenter(null);
      }
    });

    return () => { cancelled = true; };
  }, [locations, isLoaded, buildGeoQuery]);

  // Pan the map when center changes (GoogleMap `center` prop only sets initial position)
  useEffect(() => {
    if (!mapRef.current) return;

    const target = center || DEFAULT_CENTER;
    const targetZoom = center ? zoom : DEFAULT_ZOOM;

    mapRef.current.panTo(target);
    mapRef.current.setZoom(targetZoom);
  }, [center, zoom]);

  // Map options for a clean look
  const mapOptions = useMemo(
    () => ({
      disableDefaultUI: true,
      zoomControl: true,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      styles: [
        {
          featureType: "poi",
          elementType: "labels",
          stylers: [{ visibility: "off" }],
        },
      ],
    }),
    []
  );

  // Handle loading state
  if (!isLoaded) {
    return <Skeleton className={cn("rounded-lg", className)} />;
  }

  // Handle error state
  if (loadError) {
    return (
      <div className={cn(
        "flex items-center justify-center bg-muted/50 rounded-lg border border-border",
        className
      )}>
        <p className="text-sm text-muted-foreground">Unable to load map</p>
      </div>
    );
  }

  // Use calculated center or default center when no valid coordinates
  const mapCenter = center || DEFAULT_CENTER;
  const mapZoom = center ? zoom : DEFAULT_ZOOM;

  return (
    <div className={cn("rounded-lg overflow-hidden border border-border", className)}>
      <GoogleMap
        mapContainerStyle={mapContainerStyle}
        center={mapCenter}
        zoom={mapZoom}
        options={mapOptions}
        onLoad={onMapLoad}
      >
        {markers.map((marker, index) => (
          <Marker
            key={index}
            position={{ lat: marker.lat, lng: marker.lng }}
            title={marker.name}
          />
        ))}
      </GoogleMap>
    </div>
  );
}
