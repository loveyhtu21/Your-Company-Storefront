"use client";

import { useEffect, useRef, useState } from "react";

interface MapProps {
  latitude?: number | string;
  longitude?: number | string;
  height?: string;
}

export function Map({ latitude, longitude, height = "300px" }: MapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!latitude || !longitude) {
      setError("Location coordinates not available");
      setIsLoading(false);
      return;
    }

    const lat = typeof latitude === "string" ? parseFloat(latitude) : latitude;
    const lng = typeof longitude === "string" ? parseFloat(longitude) : longitude;

    if (isNaN(lat) || isNaN(lng)) {
      setError("Invalid location coordinates");
      setIsLoading(false);
      return;
    }

    // Check if Google Maps script is already loaded
    if (window.google?.maps) {
      initMap(lat, lng);
      return;
    }

    // Load Google Maps script
    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      setError("Google Maps API key not configured");
      setIsLoading(false);
      return;
    }

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places`;
    script.async = true;
    script.defer = true;
    script.onload = () => initMap(lat, lng);
    script.onerror = () => {
      setError("Failed to load Google Maps");
      setIsLoading(false);
    };
    document.head.appendChild(script);

    return () => {
      // Cleanup: remove script if component unmounts during loading
      if (document.head.contains(script)) {
        document.head.removeChild(script);
      }
    };
  }, [latitude, longitude]);

  function initMap(lat: number, lng: number) {
    if (!mapRef.current || !window.google?.maps) return;

    try {
      const map = new window.google.maps.Map(mapRef.current, {
        center: { lat, lng },
        zoom: 15,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
        zoomControl: true,
      });

      new window.google.maps.Marker({
        position: { lat, lng },
        map,
        animation: window.google.maps.Animation.DROP,
      });

      setIsLoading(false);
    } catch (err) {
      setError("Failed to initialize map");
      setIsLoading(false);
    }
  }

  if (error) {
    return (
      <div
        className="w-full rounded-lg bg-muted flex items-center justify-center"
        style={{ height }}
      >
        <p className="text-muted-foreground text-sm">{error}</p>
      </div>
    );
  }

  return (
    <div className="relative w-full rounded-lg overflow-hidden">
      {isLoading && (
        <div
          className="absolute inset-0 bg-muted flex items-center justify-center z-10"
          style={{ height }}
        >
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      )}
      <div ref={mapRef} className="w-full" style={{ height }} />
    </div>
  );
}
