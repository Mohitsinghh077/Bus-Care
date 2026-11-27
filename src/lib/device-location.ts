import { reverseGeocodeNominatim } from "./geocoding";

export const LOW_ACCURACY_THRESHOLD_METERS = 250;

export interface DeviceLocationResult {
  ok: true;
  latitude: number;
  longitude: number;
  placeName: string | null;
  accuracyMeters: number | null;
  lowAccuracy: boolean;
  capturedAt: string;
  reverseGeocodeFailed: boolean;
  offline: boolean;
}

export interface DeviceLocationError {
  ok: false;
  code:
    | "UNSUPPORTED"
    | "PERMISSION_DENIED"
    | "TIMEOUT"
    | "UNAVAILABLE"
    | "ABORTED";
  message: string;
}

function getCurrentPositionPromise(
  options: PositionOptions
): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

export function isNearbyCoordinates(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
  thresholdDeg = 0.002
): boolean {
  return (
    Math.abs(lat1 - lat2) < thresholdDeg &&
    Math.abs(lng1 - lng2) < thresholdDeg
  );
}

/**
 * Always requests a fresh device GPS reading using navigator.geolocation.getCurrentPosition
 * with maximumAge: 0. Never returns hardcoded coordinates or previously saved localStorage locations.
 */
export async function detectDeviceLocation(options?: {
  signal?: AbortSignal;
  onStageChange?: (stage: "gps" | "geocoding") => void;
  onCoordinatesCaptured?: (coords: {
    latitude: number;
    longitude: number;
    accuracyMeters: number | null;
    lowAccuracy: boolean;
    capturedAt: string;
  }) => void;
}): Promise<DeviceLocationResult | DeviceLocationError> {
  // Scrub any legacy cached location key from older app versions so stale data never lingers
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem("buscare:last_device_location");
    } catch {
      // Ignore storage errors
    }
  }

  if (options?.signal?.aborted) {
    return {
      ok: false,
      code: "ABORTED",
      message: "Location request cancelled by a newer refresh.",
    };
  }

  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return {
      ok: false,
      code: "UNSUPPORTED",
      message:
        "Unable to detect current location: Geolocation is not supported in this browser. Please enter your location manually.",
    };
  }

  options?.onStageChange?.("gps");

  let position: GeolocationPosition | null = null;
  let lastGeoError: GeolocationPositionError | null = null;

  // 1. Primary request: high-accuracy fresh GPS (maximumAge: 0, works offline via device GNSS)
  try {
    position = await getCurrentPositionPromise({
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 20000,
    });
  } catch (err) {
    lastGeoError = err as GeolocationPositionError;
  }

  if (options?.signal?.aborted) {
    return {
      ok: false,
      code: "ABORTED",
      message: "Location request cancelled by a newer refresh.",
    };
  }

  // 2. Fallback only when high-accuracy failed/timed out (never bypass permission denial),
  //    still enforcing maximumAge: 0 so an old cached position is never returned.
  if (!position && lastGeoError?.code !== 1) {
    try {
      position = await getCurrentPositionPromise({
        enableHighAccuracy: false,
        maximumAge: 0,
        timeout: 10000,
      });
    } catch (err) {
      lastGeoError = err as GeolocationPositionError;
    }
  }

  if (options?.signal?.aborted) {
    return {
      ok: false,
      code: "ABORTED",
      message: "Location request cancelled by a newer refresh.",
    };
  }

  if (!position) {
    const isOnline = navigator.onLine;
    if (lastGeoError?.code === 1) {
      return {
        ok: false,
        code: "PERMISSION_DENIED",
        message:
          "Unable to detect current location: GPS permission denied. Allow location access in your browser/device settings or enter location manually.",
      };
    }
    if (lastGeoError?.code === 3) {
      return {
        ok: false,
        code: "TIMEOUT",
        message: !isOnline
          ? "Unable to detect current location: GPS signal timed out while offline. Move to an open sky area and tap Refresh My Location, or enter manually."
          : "Unable to detect current location: Location request timed out. Ensure device Location Services are enabled and tap Refresh My Location.",
      };
    }
    return {
      ok: false,
      code: "UNAVAILABLE",
      message: !isOnline
        ? "Unable to detect current location: Internet is unavailable and hardware GPS could not obtain a fix. Enter your location manually or retry outdoors."
        : "Unable to detect current location: Device GPS/location services are unavailable. Enable Location Services or enter manually.",
    };
  }

  const latitude = Number(position.coords.latitude.toFixed(6));
  const longitude = Number(position.coords.longitude.toFixed(6));
  const accuracyMeters = Number.isFinite(position.coords.accuracy)
    ? Math.round(position.coords.accuracy)
    : null;
  const lowAccuracy =
    accuracyMeters !== null && accuracyMeters > LOW_ACCURACY_THRESHOLD_METERS;
  const capturedAt = new Date().toISOString();

  options?.onCoordinatesCaptured?.({
    latitude,
    longitude,
    accuracyMeters,
    lowAccuracy,
    capturedAt,
  });

  const isOnline = navigator.onLine;
  let placeName: string | null = null;
  let reverseGeocodeFailed = false;

  if (isOnline) {
    options?.onStageChange?.("geocoding");
    placeName = await reverseGeocodeNominatim(
      latitude,
      longitude,
      options?.signal
    );
    if (!placeName && !options?.signal?.aborted) {
      reverseGeocodeFailed = true;
    }
  } else {
    reverseGeocodeFailed = true;
  }

  if (options?.signal?.aborted) {
    return {
      ok: false,
      code: "ABORTED",
      message: "Location request cancelled by a newer refresh.",
    };
  }

  return {
    ok: true,
    latitude,
    longitude,
    placeName,
    accuracyMeters,
    lowAccuracy,
    capturedAt,
    reverseGeocodeFailed,
    offline: !isOnline,
  };
}
