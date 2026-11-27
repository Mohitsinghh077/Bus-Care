import Dexie, { type Table } from "dexie";
import {
  derivePriorityFromEmergencyType,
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
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
}

class BusCareOfflineDatabase extends Dexie {
  offlineIncidents!: Table<LocalIncidentRecord, string>;

  constructor() {
    super("BusCareOfflineDB");
    this.version(1).stores({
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
  return db.offlineIncidents
    .where("syncStatus")
    .equals("PENDING_SYNC")
    .sortBy("createdAt");
}

export async function getAllLocalIncidents(): Promise<LocalIncidentRecord[]> {
  const db = getOfflineDb();
  if (!db) return [];
  const rows = await db.offlineIncidents.toArray();
  return rows.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function markLocalIncidentSynced(
  incidentCode: string,
  serverIncident: IncidentDTO
): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  await db.offlineIncidents.update(incidentCode, {
    serverId: serverIncident.id,
    status: serverIncident.status,
    priority: serverIncident.priority,
    syncStatus: "SYNCED",
    lastError: null,
    updatedAt: serverIncident.updatedAt,
  });
}

export async function markLocalIncidentError(
  incidentCode: string,
  errorMessage: string
): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  const existing = await db.offlineIncidents.get(incidentCode);
  if (!existing) return;
  await db.offlineIncidents.update(incidentCode, {
    retryCount: (existing.retryCount || 0) + 1,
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
    localOnly: record.syncStatus === "PENDING_SYNC",
  };
}
