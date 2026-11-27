import { NextRequest, NextResponse } from "next/server";
import { formatNominatimPlaceName } from "@/lib/geocoding";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const latRaw = request.nextUrl.searchParams.get("lat");
  const lngRaw = request.nextUrl.searchParams.get("lng");

  const lat = latRaw !== null ? Number(latRaw) : NaN;
  const lng = lngRaw !== null ? Number(lngRaw) : NaN;

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return NextResponse.json(
      { error: "Valid latitude and longitude are required." },
      { status: 400 }
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);

  try {
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("lat", lat.toFixed(6));
    url.searchParams.set("lon", lng.toFixed(6));
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("zoom", "18");

    const response = await fetch(url.toString(), {
      method: "GET",
      headers: {
        Accept: "application/json",
        "Accept-Language": "en",
        "User-Agent": "BusCare-Emergency-Portal/1.0 (+https://buscare.app)",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      return NextResponse.json(
        { placeName: null, error: "Upstream reverse geocoding unavailable." },
        { status: 502 }
      );
    }

    const data = await response.json();
    const placeName = formatNominatimPlaceName(data);
    return NextResponse.json(
      { placeName, displayName: data?.display_name ?? null },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      }
    );
  } catch {
    return NextResponse.json(
      { placeName: null, error: "Reverse geocoding request timed out." },
      { status: 504 }
    );
  } finally {
    clearTimeout(timer);
  }
}
