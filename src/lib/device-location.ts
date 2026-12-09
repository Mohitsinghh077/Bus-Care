import { reverseGeocodeNominatim } from "./geocoding";

export const LOW_ACCURACY_THRESHOLD_METERS = 250;
const LAST_VERIFIED_BACKUP_KEY = "buscare:last_verified_backup";

export interface BackupLocationSnapshot {
  latitude: number;
  longitude: number;
  placeName: string | null;
  accuracyMeters: number | null;
  capturedAt: string;
}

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

export function getLastVerifiedBackup(): BackupLocationSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_VERIFIED_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BackupLocationSnapshot>;
    if (
      typeof parsed.latitude !== "number" ||
      typeof parsed.longitude !== "number" ||
      !Number.isFinite(parsed.latitude) ||
      !Number.isFinite(parsed.longitude) ||
      typeof parsed.capturedAt !== "string"
    ) {
      return null;
    }
    return {
      latitude: parsed.latitude,
      longitude: parsed.longitude,
      placeName: typeof parsed.placeName === "string" ? parsed.placeName : null,
      accuracyMeters:
        typeof parsed.accuracyMeters === "number" ? parsed.accuracyMeters : null,
      capturedAt: parsed.capturedAt,
    };
  } catch {
    return null;
  }
}

export function saveLastVerifiedBackup(snapshot: BackupLocationSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LAST_VERIFIED_BACKUP_KEY,
      JSON.stringify(snapshot)
    );
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function getCurrentPositionPromise(
  options: PositionOptions
): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

/**
 * On smartphones offline (without cellular/Wi-Fi A-GPS), a single getCurrentPosition()
 * call can fail before the GNSS hardware locks satellites. watchPosition() keeps the
 * hardware receiver active briefly to capture the first valid fix.
 */
function watchPositionOncePromise(
  options: PositionOptions,
  maxWaitMs: number,
  signal?: AbortSignal
): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject({ code: 0, message: "Aborted" });
      return;
    }

    let settled = false;
    let lastErr: GeolocationPositionError | null = null;
    let watchId: number | null = null;

    const cleanup = () => {
      if (watchId !== null) {
        try {
          navigator.geolocation.clearWatch(watchId);
        } catch {}
        watchId = null;
      }
      signal?.removeEventListener("abort", onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject({ code: 0, message: "Aborted" });
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(lastErr || { code: 3, message: "Watch timeout" });
    }, maxWaitMs);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        resolve(pos);
      },
      (err) => {
        lastErr = err;
        if (err.code === 1 && !settled) {
          settled = true;
          clearTimeout(timer);
          cleanup();
          reject(err);
        }
      },
      options
    );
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
 * Always requests a fresh device GPS reading using navigator.geolocation.getCurrentPosition /
 * watchPosition with maximumAge: 0. Never returns hardcoded or cached locations as fresh GPS.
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
  // Scrub any legacy cached auto-location key from older app versions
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
      timeout: 10000,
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

  // 2. Warm GNSS watch fallback for offline mobile receivers (skip if permission denied)
  if (!position && lastGeoError?.code !== 1) {
    try {
      position = await watchPositionOncePromise(
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 10000,
        },
        10000,
        options?.signal
      );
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

  // 3. Standard-accuracy fallback (still maximumAge: 0 so cached positions are never reused)
  if (!position && lastGeoError?.code !== 1) {
    try {
      position = await getCurrentPositionPromise({
        enableHighAccuracy: false,
        maximumAge: 0,
        timeout: 6000,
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
          "GPS permission denied. Allow location access in your browser/device settings or enter location manually.",
      };
    }
    if (lastGeoError?.code === 3) {
      return {
        ok: false,
        code: "TIMEOUT",
        message: !isOnline
          ? "Offline GPS signal timed out. On phones, step near a window/outdoors for satellite lock. Laptops/PCs without a GPS chip require internet — use manual entry or your last verified position below."
          : "Location request timed out. Ensure device Location Services are enabled and tap Refresh My Location.",
      };
    }
    return {
      ok: false,
      code: "UNAVAILABLE",
      message: !isOnline
        ? "Offline device GPS unavailable: this device could not obtain a satellite fix without internet (desktop/laptop browsers rely on Wi-Fi location services). Enter your location manually or load your last verified position below."
        : "Device GPS/location services are unavailable. Enable Windows/device Location Services or enter manually.",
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

  // Record explicit backup snapshot (only offered as an explicit opt-in stale fallback if GPS fails later)
  saveLastVerifiedBackup({
    latitude,
    longitude,
    placeName,
    accuracyMeters,
    capturedAt,
  });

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
