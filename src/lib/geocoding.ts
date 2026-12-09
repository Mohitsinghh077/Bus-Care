export interface ReverseGeocodeResult {
  placeName: string;
  locality?: string;
  city?: string;
  district?: string;
  state?: string;
  country?: string;
}

interface NominatimAddress {
  road?: string;
  pedestrian?: string;
  residential?: string;
  neighbourhood?: string;
  quarter?: string;
  suburb?: string;
  locality?: string;
  hamlet?: string;
  city_district?: string;
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  county?: string;
  state_district?: string;
  state?: string;
  country?: string;
}

interface NominatimResponse {
  display_name?: string;
  name?: string;
  address?: NominatimAddress;
}

export function formatNominatimPlaceName(data: NominatimResponse): string | null {
  const addr = data?.address;
  if (addr) {
    const street = addr.road || addr.pedestrian || addr.residential;
    const localityOrArea =
      addr.neighbourhood ||
      addr.suburb ||
      addr.locality ||
      addr.quarter ||
      addr.hamlet ||
      data.name;

    const cityOrTown =
      addr.city || addr.town || addr.village || addr.municipality;

    const district =
      addr.state_district || addr.county || addr.city_district;

    const parts = [
      street,
      localityOrArea,
      cityOrTown,
      district,
      addr.state,
      addr.country,
    ]
      .map((p) => (typeof p === "string" ? p.trim() : ""))
      .filter(Boolean);

    const uniqueParts: string[] = [];
    for (const part of parts) {
      if (
        !uniqueParts.some(
          (existing) => existing.toLowerCase() === part.toLowerCase()
        )
      ) {
        uniqueParts.push(part);
      }
    }

    if (uniqueParts.length > 0) {
      return uniqueParts.join(", ");
    }
  }

  if (typeof data?.display_name === "string" && data.display_name.trim()) {
    return data.display_name.trim();
  }

  return null;
}

export async function reverseGeocodeNominatim(
  latitude: number,
  longitude: number,
  externalSignal?: AbortSignal
): Promise<string | null> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return null;
  }
  if (externalSignal?.aborted) {
    return null;
  }

  // 1. In browser contexts, use BusCare's /api/geocode/reverse proxy (compliant User-Agent + no-store)
  if (typeof window !== "undefined") {
    const proxyController = new AbortController();
    const proxyTimeout = setTimeout(() => proxyController.abort(), 4000);
    const onAbort = () => proxyController.abort();
    externalSignal?.addEventListener("abort", onAbort, { once: true });

    try {
      const proxyRes = await fetch(
        `/api/geocode/reverse?lat=${encodeURIComponent(
          latitude.toFixed(6)
        )}&lng=${encodeURIComponent(longitude.toFixed(6))}&_t=${Date.now()}`,
        {
          method: "GET",
          cache: "no-store",
          signal: proxyController.signal,
        }
      );
      if (proxyRes.ok) {
        const proxyData = (await proxyRes.json()) as {
          placeName?: string | null;
        };
        if (proxyData.placeName) {
          return proxyData.placeName;
        }
      } else if (proxyRes.status >= 502) {
        // Backend already tried Nominatim and could not reach it (likely offline on dead Wi-Fi)
        return null;
      }
    } catch {
      if (externalSignal?.aborted || (typeof navigator !== "undefined" && !navigator.onLine)) {
        return null;
      }
      // Fall through to direct OpenStreetMap Nominatim request only if not offline
    } finally {
      clearTimeout(proxyTimeout);
      externalSignal?.removeEventListener("abort", onAbort);
    }
  }

  if (externalSignal?.aborted) {
    return null;
  }

  // 2. Direct OpenStreetMap Nominatim endpoint fallback
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onAbort, { once: true });

  try {
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("lat", latitude.toFixed(6));
    url.searchParams.set("lon", longitude.toFixed(6));
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("zoom", "18");

    const response = await fetch(url.toString(), {
      method: "GET",
      headers: {
        Accept: "application/json",
        "Accept-Language": "en",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as NominatimResponse;
    return formatNominatimPlaceName(data);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    externalSignal?.removeEventListener("abort", onAbort);
  }
}

export function isCoordinatePlaceholder(locationText: string): boolean {
  const trimmed = locationText.trim();
  return (
    trimmed.startsWith("GPS Coordinates:") ||
    trimmed === "Place name unavailable" ||
    trimmed === "Place name unavailable offline" ||
    trimmed.startsWith("Place name unavailable")
  );
}
