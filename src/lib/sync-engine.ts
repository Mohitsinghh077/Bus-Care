import {
  getAllLocalIncidents,
  getPendingLocalIncidents,
  localRecordToDTO,
  markLocalIncidentError,
  markLocalIncidentSynced,
  saveLocalIncident,
  type LocalIncidentRecord,
} from "./offline-db";
import {
  isCoordinatePlaceholder,
  reverseGeocodeNominatim,
} from "./geocoding";
import {
  derivePriorityFromEmergencyType,
  generateIncidentCode,
  type IncidentDTO,
  type IncidentInput,
} from "./types";

let syncInFlight: Promise<SyncResult> | null = null;

class SOSValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SOSValidationError";
  }
}

export interface SyncResult {
  syncedCount: number;
  failedCount: number;
  remainingPending: number;
}

export interface SubmitSOSResult {
  incident: IncidentDTO;
  mode: "online" | "offline";
  deduplicated?: boolean;
}

export async function checkServerConnectivity(): Promise<boolean> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch("/api/health", {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function triggerBackgroundSyncRegistration(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  void (async () => {
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1000)),
      ]);
      if (!reg) return;
      const syncManager = (
        reg as ServiceWorkerRegistration & {
          sync?: { register: (tag: string) => Promise<void> };
        }
      ).sync;
      if (syncManager) {
        await syncManager.register("buscare-sos-sync");
      }
    } catch {
      // Background Sync unsupported or blocked; window online/retry fallback handles sync
    }
  })();
}

export async function submitSOSReport(
  input: IncidentInput,
  userId: string | null = null
): Promise<SubmitSOSResult> {
  const incidentCode = input.incidentCode || generateIncidentCode();
  const now = new Date().toISOString();

  const localDraft: LocalIncidentRecord = {
    incidentCode,
    userId,
    busNumber: input.busNumber ? input.busNumber.trim().toUpperCase() : null,
    routeNumber: input.routeNumber
      ? input.routeNumber.trim().toUpperCase()
      : null,
    location: input.location.trim(),
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    locationAccuracy:
      typeof input.locationAccuracy === "number" &&
      Number.isFinite(input.locationAccuracy)
        ? Math.round(input.locationAccuracy)
        : null,
    locationCapturedAt: input.locationCapturedAt ?? null,
    emergencyType: input.emergencyType.trim(),
    description: input.description.trim(),
    passengerCount:
      input.passengerCount !== undefined && input.passengerCount !== null
        ? Number(input.passengerCount)
        : null,
    contactNumber: input.contactNumber.trim(),
    priority: derivePriorityFromEmergencyType(input.emergencyType),
    status: "RECEIVED",
    syncStatus: "PENDING_SYNC",
    retryCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  // Persist to IndexedDB immediately so data is never lost even on abrupt refresh/crash
  await saveLocalIncident(localDraft);

  const isOnline = await checkServerConnectivity();
  if (!isOnline) {
    triggerBackgroundSyncRegistration();
    dispatchBusCareEvent("buscare:queue-updated");
    return {
      incident: localRecordToDTO(localDraft),
      mode: "offline",
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let res: Response;
    try {
      res = await fetch("/api/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...input,
          incidentCode,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      if (res.status >= 400 && res.status < 500) {
        throw new SOSValidationError(
          errData.error || "Invalid emergency report details."
        );
      }
      throw new Error("Server temporarily unavailable.");
    }

    const data = (await res.json()) as {
      incident: IncidentDTO;
      deduplicated?: boolean;
    };
    await markLocalIncidentSynced(incidentCode, data.incident);
    dispatchBusCareEvent("buscare:queue-updated");
    return {
      incident: data.incident,
      mode: "online",
      deduplicated: data.deduplicated,
    };
  } catch (error) {
    if (error instanceof SOSValidationError) {
      throw error;
    }

    // Any network drop, timeout, or server outage -> keep safely in IndexedDB for automatic retry
    await markLocalIncidentError(
      incidentCode,
      error instanceof Error ? error.message : "Network unavailable"
    );
    triggerBackgroundSyncRegistration();
    dispatchBusCareEvent("buscare:queue-updated");
    return {
      incident: localRecordToDTO(localDraft),
      mode: "offline",
    };
  }
}

export async function syncPendingIncidents(): Promise<SyncResult> {
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    const pending = await getPendingLocalIncidents();
    if (pending.length === 0) {
      return { syncedCount: 0, failedCount: 0, remainingPending: 0 };
    }

    const online = await checkServerConnectivity();
    if (!online) {
      return {
        syncedCount: 0,
        failedCount: 0,
        remainingPending: pending.length,
      };
    }

    let syncedCount = 0;
    let failedCount = 0;

    try {
      const enrichedPending = await Promise.all(
        pending.map(async (item) => {
          let resolvedLocation = item.location;
          if (
            item.latitude !== null &&
            item.longitude !== null &&
            isCoordinatePlaceholder(item.location)
          ) {
            const placeName = await reverseGeocodeNominatim(
              item.latitude,
              item.longitude
            );
            if (placeName) {
              resolvedLocation = placeName;
              await saveLocalIncident({
                ...item,
                location: placeName,
                updatedAt: new Date().toISOString(),
              });
            }
          }
          return {
            incidentCode: item.incidentCode,
            busNumber: item.busNumber,
            routeNumber: item.routeNumber,
            location: resolvedLocation,
            latitude: item.latitude,
            longitude: item.longitude,
            locationAccuracy: item.locationAccuracy ?? null,
            locationCapturedAt: item.locationCapturedAt ?? null,
            emergencyType: item.emergencyType,
            description: item.description,
            passengerCount: item.passengerCount,
            contactNumber: item.contactNumber,
          };
        })
      );

      const res = await fetch("/api/incidents/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          incidents: enrichedPending,
        }),
      });

      if (!res.ok) {
        throw new Error(`Sync HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        synced: Array<{ incident: IncidentDTO; deduplicated?: boolean }>;
        failed: Array<{ incidentCode: string | null; error: string }>;
      };

      for (const entry of data.synced || []) {
        await markLocalIncidentSynced(entry.incident.incidentCode, entry.incident);
        syncedCount += 1;
      }

      for (const fail of data.failed || []) {
        if (fail.incidentCode) {
          await markLocalIncidentError(fail.incidentCode, fail.error);
        }
        failedCount += 1;
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Sync failed";
      for (const item of pending) {
        await markLocalIncidentError(item.incidentCode, msg);
      }
      failedCount = pending.length;
    }

    const remaining = (await getPendingLocalIncidents()).length;
    dispatchBusCareEvent("buscare:queue-updated", {
      syncedCount,
      remainingPending: remaining,
    });

    return {
      syncedCount,
      failedCount,
      remainingPending: remaining,
    };
  })().finally(() => {
    syncInFlight = null;
  });

  return syncInFlight;
}

export async function mergeServerAndLocalIncidents(
  serverIncidents: IncidentDTO[]
): Promise<IncidentDTO[]> {
  const localRecords = await getAllLocalIncidents();
  const byCode = new Map<string, IncidentDTO>();

  for (const inc of serverIncidents) {
    byCode.set(inc.incidentCode, inc);
  }

  for (const local of localRecords) {
    if (local.syncStatus === "PENDING_SYNC") {
      byCode.set(local.incidentCode, localRecordToDTO(local));
    } else if (!byCode.has(local.incidentCode)) {
      byCode.set(local.incidentCode, localRecordToDTO(local));
    }
  }

  return Array.from(byCode.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

function dispatchBusCareEvent(name: string, detail?: unknown): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(name, { detail }));
}
