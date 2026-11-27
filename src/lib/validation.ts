import type { IncidentInput } from "./types";

export function validateIncidentInput(
  raw: unknown
): { valid: true; data: IncidentInput } | { valid: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { valid: false, error: "Invalid request payload." };
  }

  const body = raw as Record<string, unknown>;
  const busNumber =
    typeof body.busNumber === "string" && body.busNumber.trim().length > 0
      ? body.busNumber.trim()
      : null;
  const routeNumber =
    typeof body.routeNumber === "string" && body.routeNumber.trim().length > 0
      ? body.routeNumber.trim()
      : null;
  const location = typeof body.location === "string" ? body.location.trim() : "";
  const emergencyType =
    typeof body.emergencyType === "string" ? body.emergencyType.trim() : "";
  const description =
    typeof body.description === "string" ? body.description.trim() : "";
  const contactNumber =
    typeof body.contactNumber === "string" ? body.contactNumber.trim() : "";

  const rawPassenger = body.passengerCount;
  const passengerCount =
    rawPassenger !== undefined && rawPassenger !== null && rawPassenger !== ""
      ? Number(rawPassenger)
      : null;

  if (location.length < 3) {
    return { valid: false, error: "Current location is required." };
  }
  if (!emergencyType) {
    return { valid: false, error: "Emergency type is required." };
  }
  if (description.length < 5) {
    return {
      valid: false,
      error: "Please provide a brief description of the incident.",
    };
  }
  if (
    passengerCount !== null &&
    (!Number.isFinite(passengerCount) || passengerCount < 1 || passengerCount > 200)
  ) {
    return {
      valid: false,
      error: "Passenger count must be between 1 and 200.",
    };
  }
  if (contactNumber.replace(/\D/g, "").length < 7) {
    return { valid: false, error: "Please enter a valid contact phone number." };
  }

  const latitude =
    typeof body.latitude === "number" && Number.isFinite(body.latitude)
      ? body.latitude
      : null;
  const longitude =
    typeof body.longitude === "number" && Number.isFinite(body.longitude)
      ? body.longitude
      : null;
  const locationAccuracy =
    typeof body.locationAccuracy === "number" &&
    Number.isFinite(body.locationAccuracy) &&
    body.locationAccuracy >= 0
      ? Math.round(body.locationAccuracy)
      : null;
  const locationCapturedAt =
    typeof body.locationCapturedAt === "string" &&
    !Number.isNaN(Date.parse(body.locationCapturedAt))
      ? new Date(body.locationCapturedAt).toISOString()
      : null;

  const incidentCode =
    typeof body.incidentCode === "string" && body.incidentCode.trim().length > 0
      ? body.incidentCode.trim()
      : undefined;

  const userId =
    typeof body.userId === "string" && body.userId.trim().length > 0
      ? body.userId.trim()
      : null;

  const clientCreatedAt =
    typeof body.clientCreatedAt === "string" &&
    !Number.isNaN(Date.parse(body.clientCreatedAt))
      ? new Date(body.clientCreatedAt).toISOString()
      : null;

  return {
    valid: true,
    data: {
      incidentCode,
      userId,
      clientCreatedAt,
      busNumber,
      routeNumber,
      location,
      latitude,
      longitude,
      locationAccuracy,
      locationCapturedAt,
      emergencyType,
      description,
      passengerCount:
        passengerCount !== null ? Math.round(passengerCount) : null,
      contactNumber,
    },
  };
}
