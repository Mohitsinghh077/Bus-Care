import {
  getAllLocalIncidents,
  getDuePendingLocalIncidents,
  getNextRetryDelayMs,
  getPendingLocalIncidents,
  localRecordToDTO,
  markLocalIncidentError,
  markLocalIncidentSynced,
  markLocalIncidentsUploading,
  resetPendingRetrySchedules,
  saveLocalIncident,
  type LocalIncidentRecord,
} from "./offline-db";
import {
  isCoordinatePlaceholder,
  reverseGeocodeNominatim,
} from "./geocoding";
import {
  derivePriorityFromEmergencyType,
  generateIncidentUUID,
  isUnsyncedStatus,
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
  nextRetryInMs: number | null;
  authRequired: boolean;
  lastError: string | null;
}

export interface SubmitSOSResult {
  incident: IncidentDTO;
  mode: "online" | "offline";
  deduplicated?: boolean;
  authRequired?: boolean;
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
      // Background Sync unsupported or blocked; window online/backoff retry fallback handles sync
    }
  })();
}

export async function submitSOSReport(
  input: IncidentInput,
  userId: string | null = null
): Promise<SubmitSOSResult> {
  const incidentCode = input.incidentCode || generateIncidentUUID();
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
    status: "SAVED_OFFLINE",
    syncStatus: "PENDING",
    retryCount: 0,
    nextRetryAt: null,
    authRequired: false,
    lastError: null,
    receivedAt: null,
    syncedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  // Persist to IndexedDB immediately so SOS is never lost on refresh, crash, or offline drop
  await saveLocalIncident(localDraft);
  dispatchBusCareEvent("buscare:queue-updated");

  const isOnline = await checkServerConnectivity();
  if (!isOnline) {
    triggerBackgroundSyncRegistration();
    return {
      incident: localRecordToDTO(localDraft),
      mode: "offline",
    };
  }

  // Transition local record to UPLOADING while sending
  await markLocalIncidentsUploading([incidentCode]);
  dispatchBusCareEvent("buscare:queue-updated");

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    let res: Response;
    try {
      res = await fetch("/api/incidents", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...input,
          incidentCode,
          userId,
          clientCreatedAt: now,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      if (res.status === 401) {
        const msg =
          errData.error ||
          "Your login session expired. SOS saved safely on this device — sign in to upload.";
        await markLocalIncidentError(incidentCode, msg, { authRequired: true });
        triggerBackgroundSyncRegistration();
        dispatchBusCareEvent("buscare:queue-updated");
        const latest = (await getAllLocalIncidents()).find(
          (r) => r.incidentCode === incidentCode
        );
        return {
          incident: localRecordToDTO(latest || localDraft),
          mode: "offline",
          authRequired: true,
        };
      }
      if (res.status >= 400 && res.status < 500) {
        throw new SOSValidationError(
          errData.error || "Invalid emergency report details."
        );
      }
      throw new Error(errData.error || "Transport server temporarily unavailable.");
    }

    const data = (await res.json()) as {
      incident?: IncidentDTO;
      deduplicated?: boolean;
    };
    if (!data?.incident?.id || data.incident.syncStatus !== "SYNCED") {
      throw new Error("Server did not confirm Transport Department receipt.");
    }

    await markLocalIncidentSynced(incidentCode, data.incident);
    dispatchBusCareEvent("buscare:queue-updated");
    const syncedDto: IncidentDTO = {
      ...data.incident,
      receivedAt: data.incident.receivedAt || data.incident.createdAt,
      syncedAt: new Date().toISOString(),
    };
    return {
      incident: syncedDto,
      mode: "online",
      deduplicated: data.deduplicated,
    };
  } catch (error) {
    if (error instanceof SOSValidationError) {
      throw error;
    }

    // Any network drop, timeout, or server error -> retain in IndexedDB with exponential backoff retry
    await markLocalIncidentError(
      incidentCode,
      error instanceof Error ? error.message : "Network unavailable"
    );
    triggerBackgroundSyncRegistration();
    dispatchBusCareEvent("buscare:queue-updated");
    const latest = (await getAllLocalIncidents()).find(
      (r) => r.incidentCode === incidentCode
    );
    return {
      incident: localRecordToDTO(latest || localDraft),
      mode: "offline",
    };
  }
}

export async function syncPendingIncidents(options?: {
  force?: boolean;
}): Promise<SyncResult> {
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    if (options?.force) {
      await resetPendingRetrySchedules();
    }

    const allPending = await getPendingLocalIncidents();
    if (allPending.length === 0) {
      return {
        syncedCount: 0,
        failedCount: 0,
        remainingPending: 0,
        nextRetryInMs: null,
        authRequired: false,
        lastError: null,
      };
    }

    const duePending = options?.force
      ? allPending
      : await getDuePendingLocalIncidents();

    if (duePending.length === 0) {
      const nextRetryInMs = computeNextRetryInMs(allPending);
      return {
        syncedCount: 0,
        failedCount: 0,
        remainingPending: allPending.length,
        nextRetryInMs,
        authRequired: allPending.some((i) => i.authRequired),
        lastError: allPending.find((i) => i.lastError)?.lastError ?? null,
      };
    }

    const online = await checkServerConnectivity();
    if (!online) {
      return {
        syncedCount: 0,
        failedCount: 0,
        remainingPending: allPending.length,
        nextRetryInMs: 4000,
        authRequired: allPending.some((i) => i.authRequired),
        lastError: "Waiting for internet connection.",
      };
    }

    let syncedCount = 0;
    let failedCount = 0;
    let authRequired = false;
    let lastError: string | null = null;

    await markLocalIncidentsUploading(duePending.map((item) => item.incidentCode));
    dispatchBusCareEvent("buscare:queue-updated");

    try {
      const enrichedPending = await Promise.all(
        duePending.map(async (item) => {
          let resolvedLocation = item.location;
          // Optionally enrich placeholder place name WITHOUT modifying original latitude/longitude/timestamp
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
                syncStatus: "UPLOADING",
                location: placeName,
                updatedAt: new Date().toISOString(),
              });
            }
          }
          return {
            incidentCode: item.incidentCode,
            userId: item.userId,
            clientCreatedAt: item.createdAt,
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

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      let res: Response;
      try {
        res = await fetch("/api/incidents/sync", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            incidents: enrichedPending,
          }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      if (res.status === 401) {
        const errBody = await res.json().catch(() => ({}));
        const authErrorMessage: string =
          errBody.error ||
          "Session expired — please sign in again to upload your saved SOS reports.";
        authRequired = true;
        lastError = authErrorMessage;
        for (const item of duePending) {
          await markLocalIncidentError(item.incidentCode, authErrorMessage, {
            authRequired: true,
          });
        }
        failedCount = duePending.length;
      } else if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Sync failed (HTTP ${res.status})`);
      } else {
        const data = (await res.json()) as {
          synced: Array<{ incident: IncidentDTO; deduplicated?: boolean }>;
          failed: Array<{
            incidentCode: string | null;
            error: string;
            code?: string;
          }>;
        };

        for (const entry of data.synced || []) {
          if (entry?.incident?.id) {
            await markLocalIncidentSynced(
              entry.incident.incidentCode,
              entry.incident
            );
            syncedCount += 1;
          }
        }

        for (const fail of data.failed || []) {
          const isAuthFail = fail.code === "SESSION_EXPIRED";
          if (isAuthFail) authRequired = true;
          lastError = fail.error;
          if (fail.incidentCode) {
            await markLocalIncidentError(fail.incidentCode, fail.error, {
              authRequired: isAuthFail,
            });
          }
          failedCount += 1;
        }
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Sync failed";
      lastError = msg;
      for (const item of duePending) {
        await markLocalIncidentError(item.incidentCode, msg);
      }
      failedCount = duePending.length;
      triggerBackgroundSyncRegistration();
    }

    const remainingList = await getPendingLocalIncidents();
    const nextRetryInMs =
      remainingList.length > 0 ? computeNextRetryInMs(remainingList) : null;

    dispatchBusCareEvent("buscare:queue-updated", {
      syncedCount,
      failedCount,
      remainingPending: remainingList.length,
      authRequired,
    });

    return {
      syncedCount,
      failedCount,
      remainingPending: remainingList.length,
      nextRetryInMs,
      authRequired: authRequired || remainingList.some((i) => i.authRequired),
      lastError,
    };
  })().finally(() => {
    syncInFlight = null;
  });

  return syncInFlight;
}

function computeNextRetryInMs(pending: LocalIncidentRecord[]): number | null {
  if (pending.length === 0) return null;
  let minDelay = 60_000;
  for (const item of pending) {
    if (item.nextRetryAt) {
      const delta = Date.parse(item.nextRetryAt) - Date.now();
      minDelay = Math.min(minDelay, Math.max(1000, delta));
    } else {
      minDelay = Math.min(minDelay, getNextRetryDelayMs(item.retryCount || 0));
    }
  }
  return minDelay;
}

export async function mergeServerAndLocalIncidents(
  serverIncidents: IncidentDTO[]
): Promise<IncidentDTO[]> {
  const localRecords = await getAllLocalIncidents();
  const byCode = new Map<string, IncidentDTO>();

  for (const inc of serverIncidents) {
    byCode.set(inc.incidentCode, {
      ...inc,
      receivedAt: inc.receivedAt || inc.createdAt,
    });
  }

  for (const local of localRecords) {
    if (isUnsyncedStatus(local.syncStatus)) {
      byCode.set(local.incidentCode, localRecordToDTO(local));
    } else {
      const serverMatch = byCode.get(local.incidentCode);
      if (serverMatch) {
        byCode.set(local.incidentCode, {
          ...serverMatch,
          locationAccuracy:
            serverMatch.locationAccuracy ?? local.locationAccuracy ?? null,
          locationCapturedAt:
            serverMatch.locationCapturedAt ?? local.locationCapturedAt ?? null,
          receivedAt:
            local.receivedAt || serverMatch.receivedAt || serverMatch.createdAt,
          syncedAt: local.syncedAt ?? null,
        });
      } else {
        byCode.set(local.incidentCode, localRecordToDTO(local));
      }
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
