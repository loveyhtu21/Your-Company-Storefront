import { useEffect, useRef, useState, useCallback } from "react";
import { Input } from "~/components/ui/input";
import { MapPin, SpinnerGap } from "@phosphor-icons/react";
import { cn } from "~/lib/utils";

interface AddressResult {
  address1: string;
  address2?: string;
  city: string;
  state: string;
  zipCode: string;
  countryCode: string;
  latitude?: number;
  longitude?: number;
  formattedAddress: string;
}

interface AddressAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onSelect: (address: AddressResult) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  error?: string;
  onBlur?: () => void;
  /** Force manual entry mode - skip Google Places and use a regular input */
  forceManualEntry?: boolean;
}

// Type definitions for the new Google Places API (PlaceAutocompleteElement)
interface AddressComponent {
  longText?: string;
  shortText?: string;
  types: string[];
}

interface PlaceResult {
  addressComponents?: AddressComponent[];
  formattedAddress?: string;
  location?: {
    lat: () => number;
    lng: () => number;
  };
  fetchFields?: (options: { fields: string[] }) => Promise<void>;
}

// Custom event type for place selection
interface PlaceSelectEvent extends Event {
  place?: PlaceResult;
}

/**
 * Address Autocomplete Component
 * Uses Google Places PlaceAutocompleteElement (new API for 2025+)
 * Falls back to manual input when Google Places is not available
 */
export function AddressAutocomplete({
  value,
  onChange,
  onSelect,
  placeholder = "Start typing your address...",
  disabled = false,
  className,
  id,
  error,
  onBlur,
  forceManualEntry = false,
}: AddressAutocompleteProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const autocompleteElementRef = useRef<HTMLElement | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoaded, setIsGoogleLoaded] = useState(false);
  const [initAttempted, setInitAttempted] = useState(false);

  // Parse address components helper
  const parseAddressComponents = useCallback((place: PlaceResult): AddressResult => {
    const addressComponents = place.addressComponents || [];
    
    const getComponent = (type: string) => {
      const component = addressComponents.find((c) => c.types.includes(type));
      return component?.longText || "";
    };
    
    const getShortComponent = (type: string) => {
      const component = addressComponents.find((c) => c.types.includes(type));
      return component?.shortText || "";
    };

    const streetNumber = getComponent("street_number");
    const route = getComponent("route");
    const address1 = streetNumber ? `${streetNumber} ${route}` : route;

    // Get location coordinates
    let latitude: number | undefined;
    let longitude: number | undefined;
    
    if (place.location) {
      latitude = place.location.lat();
      longitude = place.location.lng();
    }

    return {
      address1,
      city: getComponent("locality") || getComponent("sublocality") || getComponent("administrative_area_level_2"),
      state: getShortComponent("administrative_area_level_1"),
      zipCode: getComponent("postal_code"),
      countryCode: getShortComponent("country") || "US",
      latitude,
      longitude,
      formattedAddress: place.formattedAddress || "",
    };
  }, []);

  // Initialize PlaceAutocompleteElement (new API)
  useEffect(() => {
    const initAutocomplete = () => {
      // Check if PlaceAutocompleteElement is available
      if (!window.google?.maps?.places?.PlaceAutocompleteElement) {
        return false;
      }

      if (!containerRef.current) {
        return false;
      }

      // Don't re-initialize if already set up
      if (autocompleteElementRef.current) {
        return true;
      }

      try {
        // Create the PlaceAutocompleteElement (new web component)
        const autocomplete = new window.google.maps.places.PlaceAutocompleteElement({
          componentRestrictions: { country: "us" },
          types: ["address"],
        });

        // Style the autocomplete element container
        const wrapper = document.createElement("div");
        wrapper.className = "relative w-full";
        
        // Add the map pin icon
        const iconWrapper = document.createElement("div");
        iconWrapper.className = cn(
          "absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 z-10 pointer-events-none flex items-center justify-center",
          error ? "text-destructive" : "text-muted-foreground"
        );
        iconWrapper.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M128,16a88.1,88.1,0,0,0-88,88c0,75.3,80,132.17,83.41,134.55a8,8,0,0,0,9.18,0C136,236.17,216,179.3,216,104A88.1,88.1,0,0,0,128,16Zm0,56a32,32,0,1,1-32,32A32,32,0,0,1,128,72Z"></path></svg>`;
        
        wrapper.appendChild(iconWrapper);
        wrapper.appendChild(autocomplete);

        // Apply styles to the autocomplete element
        autocomplete.style.cssText = `
          width: 100%;
          --gmpx-color-surface: hsl(var(--input));
          --gmpx-color-on-surface: hsl(var(--foreground));
          --gmpx-color-on-surface-variant: hsl(var(--muted-foreground));
          --gmpx-color-outline: hsl(var(--border));
          --gmpx-color-primary: hsl(var(--primary));
          --gmpx-font-family-base: var(--font-body), system-ui, sans-serif;
          --gmpx-font-size-base: 0.875rem;
        `;

        // Style the inner input
        const style = document.createElement("style");
        style.textContent = `
          gmp-place-autocomplete {
            width: 100%;
          }
          gmp-place-autocomplete input {
            width: 100%;
            height: 40px;
            padding: 0.5rem 2.25rem;
            background: hsl(var(--input));
            border: 1px solid hsl(var(--border));
            border-radius: 0.5rem;
            color: hsl(var(--foreground));
            font-size: 0.875rem;
            outline: none;
          }
          gmp-place-autocomplete input::placeholder {
            color: hsl(var(--muted-foreground));
          }
          gmp-place-autocomplete input:focus {
            outline: 2px solid hsl(var(--ring));
            outline-offset: 2px;
          }
          ${error ? `
          gmp-place-autocomplete input {
            border-color: hsl(var(--destructive));
          }
          gmp-place-autocomplete input:focus {
            outline-color: hsl(var(--destructive));
          }
          ` : ""}
        `;
        wrapper.appendChild(style);

        // Listen for place selection
        const handlePlaceSelect = async (event: PlaceSelectEvent) => {
          setIsLoading(true);
          try {
            const place = event.place;
            
            if (place) {
              // Fetch full place details
              if (place.fetchFields) {
                await place.fetchFields({
                  fields: ["addressComponents", "formattedAddress", "location"],
                });
              }

              const result = parseAddressComponents(place);
              
              if (result.address1) {
                onChange(result.address1);
                onSelect(result);
              }
            }
          } catch (err) {
            console.error("Error fetching place details:", err);
          } finally {
            setIsLoading(false);
          }
        };

        autocomplete.addEventListener("gmp-placeselect", handlePlaceSelect);

        // Also sync typed value to parent state (for validation and manual entry)
        const syncInputValue = () => {
          const innerInput = autocomplete.querySelector('input');
          if (innerInput) {
            // Sync input events to parent onChange
            innerInput.addEventListener('input', (e) => {
              const target = e.target as HTMLInputElement;
              onChange(target.value);
            });
            innerInput.addEventListener('blur', () => {
              if (onBlur) onBlur();
            });
            // Pre-populate with existing value if any
            if (value && !innerInput.value) {
              innerInput.value = value;
            }
          }
        };
        
        // Try immediately and with a delay (web component may not be fully ready)
        syncInputValue();
        setTimeout(syncInputValue, 100);
        setTimeout(syncInputValue, 500);

        // Clear the container and add the wrapper
        containerRef.current.innerHTML = "";
        containerRef.current.appendChild(wrapper);
        
        autocompleteElementRef.current = autocomplete;
        setIsGoogleLoaded(true);
        return true;
      } catch (err) {
        console.error("Failed to initialize PlaceAutocompleteElement:", err);
        return false;
      }
    };

    // Try immediately and with delays
    if (initAutocomplete()) return;

    const timer1 = setTimeout(() => {
      if (initAutocomplete()) return;
      setInitAttempted(true);
    }, 1000);
    
    const timer2 = setTimeout(() => {
      if (initAutocomplete()) return;
    }, 2500);
    
    const timer3 = setTimeout(() => {
      if (initAutocomplete()) return;
      setInitAttempted(true);
    }, 5000);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
    };
  }, [onChange, onSelect, parseAddressComponents, error]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      autocompleteElementRef.current = null;
    };
  }, []);

  // If forceManualEntry is true, always render the fallback input
  if (forceManualEntry) {
    return (
      <div className="relative">
        <MapPin className={cn(
          "absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 z-10 pointer-events-none",
          error ? "text-destructive" : "text-muted-foreground"
        )} />
        <Input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete="street-address"
          aria-invalid={!!error}
          className={cn(
            "pl-9 pr-9",
            error && "border-destructive focus-visible:ring-destructive",
            className
          )}
        />
        
        {error && (
          <p className="mt-1.5 text-xs text-destructive">{error}</p>
        )}
      </div>
    );
  }

  // If Google is loaded and rendering the PlaceAutocompleteElement
  if (isGoogleLoaded) {
    return (
      <div className="relative">
        <div ref={containerRef} className={cn("w-full", className)} />
        {isLoading && (
          <SpinnerGap className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground z-10" />
        )}
        {error && (
          <p className="mt-1.5 text-xs text-destructive">{error}</p>
        )}
      </div>
    );
  }

  // Fallback to regular input when Google is not available
  return (
    <div className="relative">
      {/* Hidden container for PlaceAutocompleteElement initialization */}
      <div ref={containerRef} className="hidden" />
      
      <MapPin className={cn(
        "absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 z-10 pointer-events-none",
        error ? "text-destructive" : "text-muted-foreground"
      )} />
      <Input
        ref={inputRef}
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="street-address"
        aria-invalid={!!error}
        className={cn(
          "pl-9 pr-9",
          error && "border-destructive focus-visible:ring-destructive",
          className
        )}
      />
      
      {error && (
        <p className="mt-1.5 text-xs text-destructive">{error}</p>
      )}

      {/* Info message when falling back to manual entry */}
      {initAttempted && !isGoogleLoaded && value.length >= 3 && (
        <p className="mt-1 text-xs text-muted-foreground">
          Enter your full address manually
        </p>
      )}
    </div>
  );
}
