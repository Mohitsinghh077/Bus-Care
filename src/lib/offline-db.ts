import Dexie, { type Table } from "dexie";
import {
  derivePriorityFromEmergencyType,
  isUnsyncedStatus,
  type IncidentDTO,
  type IncidentPriority,
  type IncidentStatus,
  type SyncStatus,
} from "./types";

export interface LocalIncidentRecord {
  incidentCode: string;
  serverId?: string;
  userId: string | null;
  busNumber: string | null;
  routeNumber: string | null;
  location: string;
  latitude: number | null;
  longitude: number | null;
  locationAccuracy?: number | null;
  locationCapturedAt?: string | null;
  emergencyType: string;
  description: string;
  passengerCount: number | null;
  contactNumber: string;
  priority?: IncidentPriority;
  status: IncidentStatus;
  syncStatus: SyncStatus;
  retryCount: number;
  nextRetryAt?: string | null;
  authRequired?: boolean;
  lastError?: string | null;
  receivedAt?: string | null;
  syncedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export function getNextRetryDelayMs(retryCount: number): number {
  const safeCount = Math.max(0, Math.min(retryCount, 5));
  return Math.min(60_000, 2000 * 2 ** safeCount);
}

class BusCareOfflineDatabase extends Dexie {
  offlineIncidents!: Table<LocalIncidentRecord, string>;

  constructor() {
    super("BusCareOfflineDB");
    this.version(1).stores({
      offlineIncidents: "incidentCode, syncStatus, createdAt, userId, busNumber",
    });
    this.version(2).stores({
      offlineIncidents: "incidentCode, syncStatus, createdAt, userId, busNumber",
    });
  }
}

let dbInstance: BusCareOfflineDatabase | null = null;

export function getOfflineDb(): BusCareOfflineDatabase | null {
  if (typeof window === "undefined") return null;
  if (!dbInstance) {
    dbInstance = new BusCareOfflineDatabase();
  }
  return dbInstance;
}

export async function saveLocalIncident(
  record: LocalIncidentRecord
): Promise<LocalIncidentRecord> {
  const db = getOfflineDb();
  if (!db) return record;
  await db.offlineIncidents.put(record);
  return record;
}

export async function getPendingLocalIncidents(): Promise<LocalIncidentRecord[]> {
  const db = getOfflineDb();
  if (!db) return [];
  const all = await db.offlineIncidents.toArray();
  return all
    .filter((item) => isUnsyncedStatus(item.syncStatus))
    .sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
}

export async function getDuePendingLocalIncidents(
  nowMs = Date.now()
): Promise<LocalIncidentRecord[]> {
  const pending = await getPendingLocalIncidents();
  return pending.filter((item) => {
    if (!item.nextRetryAt) return true;
    const dueMs = Date.parse(item.nextRetryAt);
    return Number.isNaN(dueMs) || dueMs <= nowMs;
  });
}

export async function getAllLocalIncidents(): Promise<LocalIncidentRecord[]> {
  const db = getOfflineDb();
  if (!db) return [];
  const rows = await db.offlineIncidents.toArray();
  return rows.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function markLocalIncidentsUploading(
  incidentCodes: string[]
): Promise<void> {
  const db = getOfflineDb();
  if (!db || incidentCodes.length === 0) return;
  const now = new Date().toISOString();
  await Promise.all(
    incidentCodes.map(async (code) => {
      const existing = await db.offlineIncidents.get(code);
      if (!existing || existing.syncStatus === "SYNCED") return;
      await db.offlineIncidents.update(code, {
        syncStatus: "UPLOADING",
        authRequired: false,
        updatedAt: now,
      });
    })
  );
}

export async function resetPendingRetrySchedules(): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  const pending = await getPendingLocalIncidents();
  await Promise.all(
    pending.map((item) =>
      db.offlineIncidents.update(item.incidentCode, {
        nextRetryAt: null,
        authRequired: false,
      })
    )
  );
}

export async function markLocalIncidentSynced(
  incidentCode: string,
  serverIncident: IncidentDTO
): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  const existing = await db.offlineIncidents.get(incidentCode);
  const now = new Date().toISOString();
  await db.offlineIncidents.update(incidentCode, {
    serverId: serverIncident.id,
    status: serverIncident.status,
    priority: serverIncident.priority,
    location:
      existing && existing.location && existing.location.startsWith("Place name unavailable")
        ? serverIncident.location || existing.location
        : existing?.location || serverIncident.location,
    syncStatus: "SYNCED",
    nextRetryAt: null,
    authRequired: false,
    lastError: null,
    receivedAt: serverIncident.receivedAt || serverIncident.createdAt,
    syncedAt: now,
    updatedAt: serverIncident.updatedAt || now,
  });
}

export async function markLocalIncidentError(
  incidentCode: string,
  errorMessage: string,
  options?: { authRequired?: boolean; immediate?: boolean }
): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  const existing = await db.offlineIncidents.get(incidentCode);
  if (!existing || existing.syncStatus === "SYNCED") return;

  const nextRetryCount = (existing.retryCount || 0) + 1;
  const delayMs = options?.immediate
    ? 0
    : getNextRetryDelayMs(nextRetryCount - 1);
  const nextRetryAt =
    options?.authRequired || options?.immediate
      ? null
      : new Date(Date.now() + delayMs).toISOString();

  await db.offlineIncidents.update(incidentCode, {
    syncStatus: "FAILED",
    retryCount: nextRetryCount,
    nextRetryAt,
    authRequired: Boolean(options?.authRequired),
    lastError: errorMessage,
    updatedAt: new Date().toISOString(),
  });
}

export function localRecordToDTO(record: LocalIncidentRecord): IncidentDTO {
  return {
    id: record.serverId || record.incidentCode,
    incidentCode: record.incidentCode,
    userId: record.userId,
    busNumber: record.busNumber,
    routeNumber: record.routeNumber,
    location: record.location,
    latitude: record.latitude,
    longitude: record.longitude,
    locationAccuracy: record.locationAccuracy ?? null,
    locationCapturedAt: record.locationCapturedAt ?? null,
    emergencyType: record.emergencyType,
    description: record.description,
    passengerCount: record.passengerCount,
    contactNumber: record.contactNumber,
    priority:
      record.priority || derivePriorityFromEmergencyType(record.emergencyType),
    status: record.status,
    syncStatus: record.syncStatus,
    escalated: false,
    departmentId: null,
    depotId: null,
    responseTeamId: null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    receivedAt: record.receivedAt ?? null,
    syncedAt: record.syncedAt ?? null,
    retryCount: record.retryCount || 0,
    lastError: record.lastError ?? null,
    localOnly: isUnsyncedStatus(record.syncStatus),
  };
}
