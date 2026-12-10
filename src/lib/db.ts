import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import {
  hashOpaqueToken,
  readAccountVaultCookie,
  upsertAccountVaultCookie,
} from "./auth";
import type { SessionPayload } from "./jwt";
import { prisma } from "./prisma";
import { publishRealtimeEvent } from "./realtime-bus";
import {
  derivePriorityFromEmergencyType,
  formatStatusLabel,
  generateIncidentCode,
  normalizeIncidentStatus,
  normalizeUserRole,
  type DepotDTO,
  type IncidentActivityDTO,
  type IncidentAssignmentDTO,
  type IncidentDTO,
  type IncidentInput,
  type IncidentPriority,
  type IncidentStatus,
  type NotificationDTO,
  type PublicUser,
  type ResponseTeamDTO,
  type TransportDepartmentDTO,
  type UserRole,
} from "./types";

interface StoredUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  password: string;
  role: string;
  isActive?: boolean;
  isDemo?: boolean;
  tokenVersion?: number;
  departmentId?: string | null;
  depotId?: string | null;
  responseTeamId?: string | null;
  createdAt: string;
  updatedAt?: string;
}

interface StoredResetToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

interface StoredSession {
  id: string;
  userId: string;
  tokenVersion: number;
  rememberMe: boolean;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

interface StoredIncident {
  id: string;
  incidentCode: string;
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
  status: string;
  syncStatus: "PENDING_SYNC" | "SYNCED";
  escalated?: boolean;
  departmentId?: string | null;
  depotId?: string | null;
  responseTeamId?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface StoredNotification {
  id: string;
  title: string;
  message: string;
  type: string;
  incidentId: string | null;
  incidentCode: string | null;
  targetRole: UserRole | null;
  targetUserId: string | null;
  targetDepotId: string | null;
  targetTeamId: string | null;
  readByUserIds: string[];
  createdAt: string;
}

interface FallbackStore {
  departments: TransportDepartmentDTO[];
  depots: DepotDTO[];
  responseTeams: ResponseTeamDTO[];
  users: StoredUser[];
  incidents: StoredIncident[];
  assignments: IncidentAssignmentDTO[];
  activities: IncidentActivityDTO[];
  notifications: StoredNotification[];
  resetTokens?: StoredResetToken[];
  sessions?: StoredSession[];
}

const LOCAL_DATA_DIR = path.join(process.cwd(), ".data");
const TMP_DATA_DIR = path.join(os.tmpdir(), "buscare-data");

const globalForStore = globalThis as unknown as {
  buscareFallbackStore?: FallbackStore;
  buscareFallbackMtimeMs?: number;
};

let activeMode: "postgres" | "fallback" | null = null;
let lastPgCheckAt = 0;
let localImportDone = false;

export type StorageFailureCode =
  | "NO_CLOUD_DB"
  | "DB_UNREACHABLE"
  | "DB_SCHEMA_MISSING";

export class DatabasePersistenceError extends Error {
  code: StorageFailureCode;
  statusCode = 503;

  constructor(code: StorageFailureCode, message: string) {
    super(message);
    this.name = "DatabasePersistenceError";
    this.code = code;
  }
}

export class DuplicateEmailError extends Error {
  statusCode = 409;
  constructor(message = "An account with this email address already exists.") {
    super(message);
    this.name = "DuplicateEmailError";
  }
}

export interface StorageDiagnostics {
  mode: "postgres" | "fallback";
  persistent: boolean;
  databaseConfigured: boolean;
  ephemeralServerless: boolean;
  reason:
    | "POSTGRES_CONNECTED"
    | "LOCAL_FILE_FALLBACK"
    | "VERCEL_EPHEMERAL_NO_DB"
    | "DB_UNREACHABLE";
}

function isLocalhostDbUrl(url: string): boolean {
  return (
    !url ||
    url.includes("localhost") ||
    url.includes("127.0.0.1") ||
    url.includes("::1")
  );
}

function getWritableStorePath(): { dir: string; file: string } | null {
  const candidates =
    process.env.VERCEL === "1"
      ? [TMP_DATA_DIR]
      : [LOCAL_DATA_DIR, TMP_DATA_DIR];

  for (const dir of candidates) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      return { dir, file: path.join(dir, "buscare-store.json") };
    } catch {
      // Try next writable directory (e.g., /tmp when /var/task is read-only on Vercel)
    }
  }
  return null;
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

export const DEFAULT_DEPARTMENT_ID = "dept_state_road_transport";

function createDefaultOrgData() {
  const dept: TransportDepartmentDTO = {
    id: DEFAULT_DEPARTMENT_ID,
    name: "State Road Transport Emergency Cell (Simulated Portal)",
    code: "SRT-EC",
    region: "Statewide Public Transit Corridor",
    hotline: "1800-103-0108",
    isSimulated: true,
    createdAt: hoursAgo(1000),
  };

  const depots: DepotDTO[] = [
    {
      id: "depot_central",
      name: "Central City Bus Depot",
      code: "DEP-CTR-01",
      city: "Bengaluru Central",
      address: "Kempegowda Transit Hub, Bay 12",
      departmentId: DEFAULT_DEPARTMENT_ID,
      createdAt: hoursAgo(980),
    },
    {
      id: "depot_highway",
      name: "NH-44 Express Highway Depot",
      code: "DEP-HWY-02",
      city: "North Corridor",
      address: "KM 24 Express Service Yard",
      departmentId: DEFAULT_DEPARTMENT_ID,
      createdAt: hoursAgo(970),
    },
    {
      id: "depot_east",
      name: "ITPL East Zone Depot",
      code: "DEP-EST-03",
      city: "Whitefield East",
      address: "ITPL Main Rd Maintenance Bay",
      departmentId: DEFAULT_DEPARTMENT_ID,
      createdAt: hoursAgo(960),
    },
  ];

  const responseTeams: ResponseTeamDTO[] = [
    {
      id: "team_alpha",
      name: "Rapid Mechanic Unit Alpha-1",
      code: "RT-ALPHA-01",
      vehicleNumber: "KA-01-SRV-101",
      contactPhone: "+91 98450 90001",
      specialty: "Heavy Engine & Axle Breakdown",
      status: "AVAILABLE",
      depotId: "depot_central",
      createdAt: hoursAgo(950),
    },
    {
      id: "team_bravo",
      name: "Highway Trauma & Tow Squad Bravo-2",
      code: "RT-BRAVO-02",
      vehicleNumber: "KA-01-SRV-204",
      contactPhone: "+91 98450 90002",
      specialty: "Accident & Medical Triage Escort",
      status: "BUSY",
      depotId: "depot_highway",
      createdAt: hoursAgo(940),
    },
    {
      id: "team_charlie",
      name: "East Corridor Mobile Recovery Charlie-3",
      code: "RT-CHARLIE-03",
      vehicleNumber: "KA-01-SRV-309",
      contactPhone: "+91 98450 90003",
      specialty: "Electrical & Shuttle Replacement",
      status: "AVAILABLE",
      depotId: "depot_east",
      createdAt: hoursAgo(930),
    },
  ];

  return { dept, depots, responseTeams };
}

function createInitialSeedData(): FallbackStore {
  const { dept, depots, responseTeams } = createDefaultOrgData();

  const passengerHash = bcrypt.hashSync("BusCare@123", 10);
  const officerHash = bcrypt.hashSync("Transport@123", 10);
  const depotHash = bcrypt.hashSync("Depot@123", 10);
  const teamHash = bcrypt.hashSync("Rescue@123", 10);
  const adminHash = bcrypt.hashSync("Admin@123", 10);

  const users: StoredUser[] = [
    {
      id: "usr_mohit_demo",
      name: "Mohit Sharma",
      email: "mohit@buscare.app",
      phone: "+91 98765 43210",
      password: passengerHash,
      role: "PASSENGER",
      isActive: true,
      isDemo: true,
      tokenVersion: 0,
      createdAt: hoursAgo(720),
    },
    {
      id: "usr_transport_officer",
      name: "Arvind Verma (Transport Officer)",
      email: "officer@transport.buscare.app",
      phone: "+91 98450 80001",
      password: officerHash,
      role: "TRANSPORT_OFFICER",
      isActive: true,
      isDemo: true,
      tokenVersion: 0,
      departmentId: dept.id,
      createdAt: hoursAgo(850),
    },
    {
      id: "usr_depot_central",
      name: "Vikram Nair (Central Depot Mgr)",
      email: "depot.central@transport.buscare.app",
      phone: "+91 98450 80002",
      password: depotHash,
      role: "DEPOT_MANAGER",
      isActive: true,
      isDemo: true,
      tokenVersion: 0,
      departmentId: dept.id,
      depotId: "depot_central",
      createdAt: hoursAgo(840),
    },
    {
      id: "usr_depot_highway",
      name: "Suresh Rao (Highway Depot Mgr)",
      email: "depot.highway@transport.buscare.app",
      phone: "+91 98450 80003",
      password: depotHash,
      role: "DEPOT_MANAGER",
      isActive: true,
      isDemo: true,
      tokenVersion: 0,
      departmentId: dept.id,
      depotId: "depot_highway",
      createdAt: hoursAgo(835),
    },
    {
      id: "usr_team_alpha",
      name: "Alpha-1 Field Lead",
      email: "team.alpha@transport.buscare.app",
      phone: "+91 98450 90001",
      password: teamHash,
      role: "RESPONSE_TEAM",
      isActive: true,
      isDemo: true,
      tokenVersion: 0,
      departmentId: dept.id,
      depotId: "depot_central",
      responseTeamId: "team_alpha",
      createdAt: hoursAgo(830),
    },
    {
      id: "usr_admin_demo",
      name: "Super Admin",
      email: "admin@buscare.app",
      phone: "+91 98450 80000",
      password: adminHash,
      role: "SUPER_ADMIN",
      isActive: true,
      isDemo: true,
      tokenVersion: 0,
      departmentId: dept.id,
      createdAt: hoursAgo(900),
    },
  ];

  const incidents: StoredIncident[] = [
    {
      id: "inc_001",
      incidentCode: "INC-20261124-001",
      userId: "usr_mohit_demo",
      busNumber: "KA-01-AB-1234",
      routeNumber: "42A",
      location: "Silk Board Flyover, Outer Ring Road, Bengaluru, Karnataka, India",
      latitude: 12.9177,
      longitude: 77.6238,
      emergencyType: "Bus Breakdown",
      description:
        "Rear axle suspension fault near Silk Board ramp. Hazard lights active; passengers waiting safely on shoulder.",
      passengerCount: 34,
      contactNumber: "+91 98765 43210",
      priority: "HIGH",
      status: "RECEIVED",
      syncStatus: "SYNCED",
      escalated: false,
      departmentId: dept.id,
      depotId: null,
      responseTeamId: null,
      createdAt: hoursAgo(2),
      updatedAt: hoursAgo(2),
    },
    {
      id: "inc_002",
      incidentCode: "INC-20261123-045",
      userId: "usr_mohit_demo",
      busNumber: "KA-01-CD-5678",
      routeNumber: "500D",
      location: "Marathahalli Bridge Junction, Bengaluru, Karnataka, India",
      latitude: 12.9592,
      longitude: 77.6974,
      emergencyType: "Accident",
      description:
        "Minor side collision at signal. Replacement shuttle requested for passengers.",
      passengerCount: 28,
      contactNumber: "+91 98765 43210",
      priority: "CRITICAL",
      status: "RESOLVED",
      syncStatus: "SYNCED",
      escalated: true,
      departmentId: dept.id,
      depotId: "depot_central",
      responseTeamId: "team_alpha",
      createdAt: hoursAgo(24),
      updatedAt: hoursAgo(18),
    },
    {
      id: "inc_003",
      incidentCode: "INC-20261122-078",
      userId: "usr_mohit_demo",
      busNumber: "KA-01-EF-9012",
      routeNumber: "335E",
      location: "Whitefield ITPL Main Road, Gate 2, Bengaluru, India",
      latitude: 12.9855,
      longitude: 77.7366,
      emergencyType: "Medical Emergency",
      description:
        "Passenger experiencing sudden dizziness and shortness of breath. Ambulance & transport escort dispatched.",
      passengerCount: 41,
      contactNumber: "+91 98450 11223",
      priority: "CRITICAL",
      status: "ASSISTANCE_DISPATCHED",
      syncStatus: "SYNCED",
      escalated: true,
      departmentId: dept.id,
      depotId: "depot_central",
      responseTeamId: "team_alpha",
      createdAt: hoursAgo(6),
      updatedAt: hoursAgo(4),
    },
    {
      id: "inc_004",
      incidentCode: "INC-20261121-033",
      userId: "usr_mohit_demo",
      busNumber: "KA-05-MN-7788",
      routeNumber: "KIA-7",
      location: "Hebbal Flyover Northbound, Airport Express, Bengaluru, India",
      latitude: 13.0358,
      longitude: 77.597,
      emergencyType: "Engine Failure",
      description:
        "Engine overheating warning and coolant leak on airport expressway ramp.",
      passengerCount: 22,
      contactNumber: "+91 99001 44556",
      priority: "HIGH",
      status: "ASSIGNED_TO_DEPOT",
      syncStatus: "SYNCED",
      escalated: false,
      departmentId: dept.id,
      depotId: "depot_central",
      responseTeamId: null,
      createdAt: hoursAgo(9),
      updatedAt: hoursAgo(7),
    },
  ];

  const activities: IncidentActivityDTO[] = [
    {
      id: "act_001",
      incidentId: "inc_001",
      actorId: "usr_mohit_demo",
      actorName: "Mohit Sharma",
      actorRole: "PASSENGER",
      action: "SOS Submitted",
      fromStatus: null,
      toStatus: "RECEIVED",
      notes: "Received by Transport Department Emergency Cell.",
      createdAt: hoursAgo(2),
    },
    {
      id: "act_002",
      incidentId: "inc_003",
      actorId: "usr_transport_officer",
      actorName: "Arvind Verma (Transport Officer)",
      actorRole: "TRANSPORT_OFFICER",
      action: "Verified & Assigned to Central Depot",
      fromStatus: "RECEIVED",
      toStatus: "ASSIGNED_TO_DEPOT",
      notes: "Priority escalated to CRITICAL medical response.",
      createdAt: hoursAgo(5),
    },
    {
      id: "act_003",
      incidentId: "inc_003",
      actorId: "usr_team_alpha",
      actorName: "Alpha-1 Field Lead",
      actorRole: "RESPONSE_TEAM",
      action: "Assistance Dispatched",
      fromStatus: "TEAM_ASSIGNED",
      toStatus: "ASSISTANCE_DISPATCHED",
      notes: "Unit Alpha-1 en route with medical kit and replacement bus.",
      createdAt: hoursAgo(4),
    },
    {
      id: "act_004",
      incidentId: "inc_004",
      actorId: "usr_transport_officer",
      actorName: "Arvind Verma (Transport Officer)",
      actorRole: "TRANSPORT_OFFICER",
      action: "Assigned to Central City Bus Depot",
      fromStatus: "VERIFIED",
      toStatus: "ASSIGNED_TO_DEPOT",
      notes: "Depot manager requested to dispatch recovery mechanic.",
      createdAt: hoursAgo(7),
    },
  ];

  const notifications: StoredNotification[] = [
    {
      id: "notif_001",
      title: "New Incoming SOS: INC-20261124-001",
      message: "Bus Breakdown reported near Silk Board Flyover, Bengaluru.",
      type: "NEW_SOS",
      incidentId: "inc_001",
      incidentCode: "INC-20261124-001",
      targetRole: "TRANSPORT_OFFICER",
      targetUserId: null,
      targetDepotId: null,
      targetTeamId: null,
      readByUserIds: [],
      createdAt: hoursAgo(2),
    },
    {
      id: "notif_002",
      title: "Depot Assignment: INC-20261121-033",
      message: "Engine Failure assigned to Central City Bus Depot.",
      type: "DEPOT_ASSIGNED",
      incidentId: "inc_004",
      incidentCode: "INC-20261121-033",
      targetRole: "DEPOT_MANAGER",
      targetUserId: null,
      targetDepotId: "depot_central",
      targetTeamId: null,
      readByUserIds: [],
      createdAt: hoursAgo(7),
    },
    {
      id: "notif_003",
      title: "Assistance Dispatched: INC-20261122-078",
      message: "Rapid Mechanic Unit Alpha-1 dispatched for Medical Emergency.",
      type: "ASSISTANCE_DISPATCHED",
      incidentId: "inc_003",
      incidentCode: "INC-20261122-078",
      targetRole: "PASSENGER",
      targetUserId: "usr_mohit_demo",
      targetDepotId: null,
      targetTeamId: null,
      readByUserIds: [],
      createdAt: hoursAgo(4),
    },
  ];

  return {
    departments: [dept],
    depots,
    responseTeams,
    users,
    incidents,
    assignments: [],
    activities,
    notifications,
    resetTokens: [],
    sessions: [],
  };
}

function migrateAndRepairStore(raw: Partial<FallbackStore>): {
  store: FallbackStore;
  changed: boolean;
} {
  let changed = false;
  const seed = createInitialSeedData();

  const departments =
    Array.isArray(raw.departments) && raw.departments.length > 0
      ? raw.departments
      : ((changed = true), seed.departments);

  const depots =
    Array.isArray(raw.depots) && raw.depots.length > 0
      ? raw.depots
      : ((changed = true), seed.depots);

  const responseTeams =
    Array.isArray(raw.responseTeams) && raw.responseTeams.length > 0
      ? raw.responseTeams
      : ((changed = true), seed.responseTeams);

  const users = Array.isArray(raw.users) ? [...raw.users] : [...seed.users];
  // Normalize legacy roles (USER -> PASSENGER, ADMIN -> SUPER_ADMIN) & ensure new demo accounts exist
  for (const u of users) {
    const normalized = normalizeUserRole(u.role);
    if (u.role !== normalized) {
      u.role = normalized;
      changed = true;
    }
    if (u.isActive === undefined) {
      u.isActive = true;
      changed = true;
    }
    if (u.tokenVersion === undefined) {
      u.tokenVersion = 0;
      changed = true;
    }
    if (u.isDemo === undefined) {
      u.isDemo = seed.users.some((su) => su.id === u.id);
      changed = true;
    }
  }
  for (const seedUser of seed.users) {
    if (
      !users.some(
        (u) => u.email.toLowerCase() === seedUser.email.toLowerCase()
      )
    ) {
      users.push(seedUser);
      changed = true;
    }
  }

  const incidents = Array.isArray(raw.incidents)
    ? raw.incidents.map((inc) => {
        const normalizedStatus = normalizeIncidentStatus(inc.status);
        const priority =
          inc.priority || derivePriorityFromEmergencyType(inc.emergencyType);
        const departmentId = inc.departmentId ?? DEFAULT_DEPARTMENT_ID;
        if (
          normalizedStatus !== inc.status ||
          !inc.priority ||
          inc.departmentId === undefined
        ) {
          changed = true;
        }
        return {
          ...inc,
          status: normalizedStatus,
          priority,
          escalated: Boolean(inc.escalated),
          departmentId,
          depotId: inc.depotId ?? null,
          responseTeamId: inc.responseTeamId ?? null,
        };
      })
    : ((changed = true), seed.incidents);

  const assignments = Array.isArray(raw.assignments) ? raw.assignments : [];
  const activities = Array.isArray(raw.activities)
    ? raw.activities
    : ((changed = true), seed.activities);
  const notifications = Array.isArray(raw.notifications)
    ? raw.notifications
    : ((changed = true), seed.notifications);

  const resetTokens = Array.isArray(raw.resetTokens) ? raw.resetTokens : [];
  const sessions = Array.isArray(raw.sessions) ? raw.sessions : [];

  return {
    store: {
      departments,
      depots,
      responseTeams,
      users,
      incidents,
      assignments,
      activities,
      notifications,
      resetTokens,
      sessions,
    },
    changed,
  };
}

function readFallbackStore(): FallbackStore {
  const target = getWritableStorePath();
  if (target && fs.existsSync(target.file)) {
    try {
      const mtimeMs = fs.statSync(target.file).mtimeMs;
      if (
        globalForStore.buscareFallbackStore &&
        globalForStore.buscareFallbackMtimeMs === mtimeMs
      ) {
        return globalForStore.buscareFallbackStore;
      }
      const raw = fs.readFileSync(target.file, "utf8");
      const parsed = JSON.parse(raw) as Partial<FallbackStore>;
      const { store, changed } = migrateAndRepairStore(parsed);
      globalForStore.buscareFallbackStore = store;
      if (changed) {
        try {
          fs.writeFileSync(target.file, JSON.stringify(store, null, 2), "utf8");
          globalForStore.buscareFallbackMtimeMs = fs.statSync(target.file).mtimeMs;
        } catch {
          globalForStore.buscareFallbackMtimeMs = mtimeMs;
        }
      } else {
        globalForStore.buscareFallbackMtimeMs = mtimeMs;
      }
      return store;
    } catch {
      // Fall through to memory/seed
    }
  }

  if (globalForStore.buscareFallbackStore) {
    return globalForStore.buscareFallbackStore;
  }

  const seed = createInitialSeedData();
  globalForStore.buscareFallbackStore = seed;
  if (target) {
    try {
      fs.writeFileSync(target.file, JSON.stringify(seed, null, 2), "utf8");
      globalForStore.buscareFallbackMtimeMs = fs.statSync(target.file).mtimeMs;
    } catch {
      // Ignore write failures on ephemeral/read-only filesystems
    }
  }
  return seed;
}

function writeFallbackStore(store: FallbackStore): void {
  globalForStore.buscareFallbackStore = store;
  const target = getWritableStorePath();
  if (!target) return;
  try {
    fs.writeFileSync(target.file, JSON.stringify(store, null, 2), "utf8");
    globalForStore.buscareFallbackMtimeMs = fs.statSync(target.file).mtimeMs;
  } catch {
    // Keep in-memory store intact even if filesystem write fails
  }
}

async function resolveStorageMode(): Promise<"postgres" | "fallback"> {
  const configured = process.env.BUSCARE_STORAGE_MODE || "auto";
  if (configured === "fallback") {
    activeMode = "fallback";
    return "fallback";
  }

  const dbUrl = process.env.DATABASE_URL || "";
  const isVercel = process.env.VERCEL === "1";

  if (configured !== "postgres" && isVercel && isLocalhostDbUrl(dbUrl)) {
    activeMode = "fallback";
    return "fallback";
  }

  if (activeMode === "postgres" && Date.now() - lastPgCheckAt < 15_000) {
    return "postgres";
  }

  const mustUsePostgres =
    configured === "postgres" || (isVercel && !isLocalhostDbUrl(dbUrl));

  lastPgCheckAt = Date.now();

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      await ensurePostgresSeeded();
      activeMode = "postgres";
      return "postgres";
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 450));
      }
    }
  }

  activeMode = "fallback";

  if (mustUsePostgres) {
    const msg =
      lastError instanceof Error ? lastError.message : String(lastError || "");
    const code = (lastError as { code?: string })?.code;
    if (
      code === "P2021" ||
      msg.includes("does not exist") ||
      msg.includes("relation")
    ) {
      throw new DatabasePersistenceError(
        "DB_SCHEMA_MISSING",
        "Database is connected but tables are missing. Run `npx prisma migrate deploy` against your DATABASE_URL."
      );
    }
    throw new DatabasePersistenceError(
      "DB_UNREACHABLE",
      "PostgreSQL database is waking up or unreachable right now. Please retry in a few seconds."
    );
  }

  return "fallback";
}

async function importMissingLocalUsersToPostgres(): Promise<void> {
  if (localImportDone || process.env.VERCEL === "1") return;
  localImportDone = true;

  try {
    const localFile = path.join(LOCAL_DATA_DIR, "buscare-store.json");
    if (!fs.existsSync(localFile)) return;
    const raw = fs.readFileSync(localFile, "utf8");
    const parsed = JSON.parse(raw) as Partial<FallbackStore>;
    if (!Array.isArray(parsed.users) || parsed.users.length === 0) return;

    for (const u of parsed.users) {
      if (!u?.email || !u?.password) continue;
      const normalizedEmail = u.email.trim().toLowerCase();
      await prisma.user.upsert({
        where: { email: normalizedEmail },
        update: {},
        create: {
          fullName: (u.name || "BusCare Passenger").trim(),
          email: normalizedEmail,
          phone: u.phone?.trim() || null,
          passwordHash: u.password,
          role: normalizeUserRole(u.role),
          isActive: u.isActive !== false,
          isDemo: Boolean(u.isDemo),
          tokenVersion: u.tokenVersion ?? 0,
          departmentId: u.departmentId ?? null,
          depotId: u.depotId ?? null,
          responseTeamId: u.responseTeamId ?? null,
        },
      });
    }
  } catch (err) {
    console.warn("[BusCare DB] Skipped local store user import:", err);
  }
}

async function ensurePostgresSeeded(): Promise<void> {
  const deptCount = await prisma.transportDepartment.count();
  const seed = createInitialSeedData();

  if (deptCount === 0) {
    for (const d of seed.departments) {
      await prisma.transportDepartment.upsert({
        where: { code: d.code },
        update: {},
        create: {
          id: d.id,
          name: d.name,
          code: d.code,
          region: d.region,
          hotline: d.hotline,
          isSimulated: d.isSimulated,
        },
      });
    }
    for (const dep of seed.depots) {
      await prisma.depot.upsert({
        where: { code: dep.code },
        update: {},
        create: {
          id: dep.id,
          name: dep.name,
          code: dep.code,
          city: dep.city,
          address: dep.address,
          departmentId: dep.departmentId,
        },
      });
    }
    for (const team of seed.responseTeams) {
      await prisma.responseTeam.upsert({
        where: { code: team.code },
        update: {},
        create: {
          id: team.id,
          name: team.name,
          code: team.code,
          vehicleNumber: team.vehicleNumber,
          contactPhone: team.contactPhone,
          specialty: team.specialty,
          status: team.status,
          depotId: team.depotId,
        },
      });
    }
  }

  const userCount = await prisma.user.count();
  if (userCount === 0) {
    for (const u of seed.users) {
      await prisma.user.upsert({
        where: { email: u.email },
        update: {
          isDemo: Boolean(u.isDemo),
          isActive: u.isActive !== false,
        },
        create: {
          id: u.id,
          fullName: u.name,
          email: u.email,
          phone: u.phone ?? null,
          passwordHash: u.password,
          role: normalizeUserRole(u.role),
          isActive: u.isActive !== false,
          isDemo: Boolean(u.isDemo),
          tokenVersion: u.tokenVersion ?? 0,
          departmentId: u.departmentId ?? null,
          depotId: u.depotId ?? null,
          responseTeamId: u.responseTeamId ?? null,
        },
      });
    }
    for (const inc of seed.incidents) {
      await prisma.incident.upsert({
        where: { incidentCode: inc.incidentCode },
        update: {},
        create: {
          id: inc.id,
          incidentCode: inc.incidentCode,
          userId: inc.userId,
          busNumber: inc.busNumber,
          routeNumber: inc.routeNumber,
          location: inc.location,
          latitude: inc.latitude,
          longitude: inc.longitude,
          emergencyType: inc.emergencyType,
          description: inc.description,
          passengerCount: inc.passengerCount,
          contactNumber: inc.contactNumber,
          priority: inc.priority || "MEDIUM",
          status: normalizeIncidentStatus(inc.status),
          syncStatus: inc.syncStatus,
          escalated: Boolean(inc.escalated),
          departmentId: inc.departmentId ?? null,
          depotId: inc.depotId ?? null,
          responseTeamId: inc.responseTeamId ?? null,
        },
      });
    }
  }

  await importMissingLocalUsersToPostgres();
}

export async function getStorageDiagnostics(): Promise<StorageDiagnostics> {
  const dbUrl = process.env.DATABASE_URL || "";
  const isVercel = process.env.VERCEL === "1";
  const databaseConfigured = Boolean(dbUrl) && (!isVercel || !isLocalhostDbUrl(dbUrl));

  try {
    const mode = await resolveStorageMode();
    const ephemeralServerless = isVercel && mode === "fallback";
    return {
      mode,
      persistent: !ephemeralServerless,
      databaseConfigured,
      ephemeralServerless,
      reason:
        mode === "postgres"
          ? "POSTGRES_CONNECTED"
          : ephemeralServerless
          ? "VERCEL_EPHEMERAL_NO_DB"
          : "LOCAL_FILE_FALLBACK",
    };
  } catch {
    return {
      mode: "fallback",
      persistent: false,
      databaseConfigured,
      ephemeralServerless: isVercel,
      reason: "DB_UNREACHABLE",
    };
  }
}

export async function getStorageInfo(): Promise<{
  mode: "postgres" | "fallback";
  databaseConfigured: boolean;
}> {
  const diag = await getStorageDiagnostics();
  return {
    mode: diag.mode,
    databaseConfigured: diag.databaseConfigured,
  };
}

export async function findUserByEmail(email: string): Promise<StoredUser | null> {
  const normalized = email.trim().toLowerCase();
  const mode = await resolveStorageMode();

  if (mode === "postgres") {
    const u = await prisma.user.findUnique({ where: { email: normalized } });
    if (u) {
      return {
        id: u.id,
        name: u.fullName,
        email: u.email,
        phone: u.phone ?? null,
        password: u.passwordHash,
        role: u.role,
        isActive: u.isActive,
        isDemo: u.isDemo,
        tokenVersion: u.tokenVersion,
        departmentId: u.departmentId,
        depotId: u.depotId,
        responseTeamId: u.responseTeamId,
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      };
    }

    // If user created an account in the encrypted vault before Postgres was linked, migrate seamlessly
    const vaultUsers = await readAccountVaultCookie();
    const vaultMatch = vaultUsers.find(
      (v) => v.email.trim().toLowerCase() === normalized
    );
    if (!vaultMatch) return null;

    const migrated = await prisma.user.upsert({
      where: { email: normalized },
      update: {},
      create: {
        fullName: vaultMatch.name,
        email: normalized,
        phone: vaultMatch.phone,
        passwordHash: vaultMatch.passwordHash,
        role: "PASSENGER",
        isActive: true,
        isDemo: false,
        tokenVersion: vaultMatch.tokenVersion,
      },
    });
    return {
      id: migrated.id,
      name: migrated.fullName,
      email: migrated.email,
      phone: migrated.phone ?? null,
      password: migrated.passwordHash,
      role: migrated.role,
      isActive: migrated.isActive,
      isDemo: migrated.isDemo,
      tokenVersion: migrated.tokenVersion,
      departmentId: migrated.departmentId,
      depotId: migrated.depotId,
      responseTeamId: migrated.responseTeamId,
      createdAt: migrated.createdAt.toISOString(),
      updatedAt: migrated.updatedAt.toISOString(),
    };
  }

  const store = readFallbackStore();
  const localMatch = store.users.find(
    (u) => u.email.toLowerCase() === normalized
  );
  if (localMatch) return localMatch;

  // Recover newly created passenger account from encrypted HTTP-only vault cookie across serverless lambdas
  const vaultUsers = await readAccountVaultCookie();
  const vaultMatch = vaultUsers.find(
    (v) => v.email.trim().toLowerCase() === normalized
  );
  if (!vaultMatch) return null;

  const restoredUser: StoredUser = {
    id: vaultMatch.id,
    name: vaultMatch.name,
    email: vaultMatch.email,
    phone: vaultMatch.phone,
    password: vaultMatch.passwordHash,
    role: "PASSENGER",
    isActive: true,
    isDemo: false,
    tokenVersion: vaultMatch.tokenVersion,
    departmentId: null,
    depotId: null,
    responseTeamId: null,
    createdAt: vaultMatch.createdAt,
    updatedAt: vaultMatch.createdAt,
  };
  store.users.push(restoredUser);
  writeFallbackStore(store);
  return restoredUser;
}

export async function findUserById(
  id: string,
  sessionFallback?: SessionPayload | null
): Promise<PublicUser | null> {
  const mode = await resolveStorageMode();
  if (mode === "postgres") {
    const u = await prisma.user.findUnique({ where: { id } });
    if (!u || !u.isActive) return null;
    if (
      sessionFallback &&
      typeof sessionFallback.tokenVersion === "number" &&
      u.tokenVersion !== sessionFallback.tokenVersion
    ) {
      return null;
    }
    if (sessionFallback?.sessionId) {
      const s = await prisma.userSession.findUnique({
        where: { id: sessionFallback.sessionId },
      });
      if (s && (s.revokedAt !== null || s.expiresAt.getTime() < Date.now())) {
        return null;
      }
    }
    return {
      id: u.id,
      name: u.fullName,
      email: u.email,
      phone: u.phone ?? null,
      role: normalizeUserRole(u.role),
      isActive: u.isActive,
      isDemo: u.isDemo,
      departmentId: u.departmentId,
      depotId: u.depotId,
      responseTeamId: u.responseTeamId,
      createdAt: u.createdAt.toISOString(),
    };
  }
  const store = readFallbackStore();
  const u = store.users.find((user) => user.id === id);
  if (u) {
    if (u.isActive === false) return null;
    if (
      sessionFallback &&
      typeof sessionFallback.tokenVersion === "number" &&
      (u.tokenVersion ?? 0) !== sessionFallback.tokenVersion
    ) {
      return null;
    }
    if (sessionFallback?.sessionId && Array.isArray(store.sessions)) {
      const s = store.sessions.find((row) => row.id === sessionFallback.sessionId);
      if (
        s &&
        (s.revokedAt !== null || new Date(s.expiresAt).getTime() < Date.now())
      ) {
        return null;
      }
    }
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone ?? null,
      role: normalizeUserRole(u.role),
      isActive: true,
      isDemo: Boolean(u.isDemo),
      departmentId: u.departmentId ?? null,
      depotId: u.depotId ?? null,
      responseTeamId: u.responseTeamId ?? null,
      createdAt: u.createdAt,
    };
  }
  const vaultUsers = await readAccountVaultCookie();
  const vaultMatch = vaultUsers.find((v) => v.id === id);
  if (vaultMatch) {
    if (
      sessionFallback &&
      typeof sessionFallback.tokenVersion === "number" &&
      vaultMatch.tokenVersion !== sessionFallback.tokenVersion
    ) {
      return null;
    }
    return {
      id: vaultMatch.id,
      name: vaultMatch.name,
      email: vaultMatch.email,
      phone: vaultMatch.phone,
      role: "PASSENGER",
      isActive: true,
      isDemo: false,
      departmentId: null,
      depotId: null,
      responseTeamId: null,
      createdAt: vaultMatch.createdAt,
    };
  }
  if (sessionFallback && sessionFallback.userId === id) {
    return {
      id: sessionFallback.userId,
      name: sessionFallback.name,
      email: sessionFallback.email,
      role: normalizeUserRole(sessionFallback.role),
      isActive: true,
      isDemo: Boolean(sessionFallback.isDemo),
      departmentId: sessionFallback.departmentId ?? null,
      depotId: sessionFallback.depotId ?? null,
      responseTeamId: sessionFallback.responseTeamId ?? null,
      createdAt: new Date().toISOString(),
    };
  }
  return null;
}

export async function listUsers(): Promise<PublicUser[]> {
  const mode = await resolveStorageMode();
  if (mode === "postgres") {
    const rows = await prisma.user.findMany({ orderBy: { createdAt: "desc" } });
    return rows.map((u) => ({
      id: u.id,
      name: u.fullName,
      email: u.email,
      phone: u.phone ?? null,
      role: normalizeUserRole(u.role),
      isActive: u.isActive,
      isDemo: u.isDemo,
      departmentId: u.departmentId,
      depotId: u.depotId,
      responseTeamId: u.responseTeamId,
      createdAt: u.createdAt.toISOString(),
    }));
  }
  const store = readFallbackStore();
  return store.users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone ?? null,
    role: normalizeUserRole(u.role),
    isActive: u.isActive !== false,
    isDemo: Boolean(u.isDemo),
    departmentId: u.departmentId ?? null,
    depotId: u.depotId ?? null,
    responseTeamId: u.responseTeamId ?? null,
    createdAt: u.createdAt,
  }));
}

export async function updateUserRoleAssignment(
  userId: string,
  updates: {
    role: UserRole;
    departmentId?: string | null;
    depotId?: string | null;
    responseTeamId?: string | null;
  }
): Promise<PublicUser | null> {
  const mode = await resolveStorageMode();
  if (mode === "postgres") {
    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) return null;
    const u = await prisma.user.update({
      where: { id: userId },
      data: {
        role: updates.role,
        departmentId: updates.departmentId ?? null,
        depotId: updates.depotId ?? null,
        responseTeamId: updates.responseTeamId ?? null,
      },
    });
    return {
      id: u.id,
      name: u.fullName,
      email: u.email,
      phone: u.phone ?? null,
      role: u.role,
      isActive: u.isActive,
      isDemo: u.isDemo,
      departmentId: u.departmentId,
      depotId: u.depotId,
      responseTeamId: u.responseTeamId,
      createdAt: u.createdAt.toISOString(),
    };
  }

  const store = readFallbackStore();
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx === -1) return null;
  store.users[idx] = {
    ...store.users[idx],
    role: updates.role,
    departmentId: updates.departmentId ?? null,
    depotId: updates.depotId ?? null,
    responseTeamId: updates.responseTeamId ?? null,
    updatedAt: new Date().toISOString(),
  };
  writeFallbackStore(store);
  const u = store.users[idx];
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone ?? null,
    role: normalizeUserRole(u.role),
    isActive: u.isActive !== false,
    isDemo: Boolean(u.isDemo),
    departmentId: u.departmentId ?? null,
    depotId: u.depotId ?? null,
    responseTeamId: u.responseTeamId ?? null,
    createdAt: u.createdAt,
  };
}

export async function createUser(input: {
  name: string;
  email: string;
  phone?: string | null;
  passwordHash: string;
  role?: UserRole;
  departmentId?: string | null;
  depotId?: string | null;
  responseTeamId?: string | null;
}): Promise<PublicUser> {
  const normalized = input.email.trim().toLowerCase();
  const role: UserRole = input.role || "PASSENGER";
  const mode = await resolveStorageMode();

  if (mode === "postgres") {
    let u;
    try {
      u = await prisma.user.create({
        data: {
          fullName: input.name.trim(),
          email: normalized,
          phone: input.phone?.trim() || null,
          passwordHash: input.passwordHash,
          role,
          isActive: true,
          isDemo: false,
          tokenVersion: 0,
          departmentId: input.departmentId ?? null,
          depotId: input.depotId ?? null,
          responseTeamId: input.responseTeamId ?? null,
        },
      });
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === "P2002") {
        throw new DuplicateEmailError();
      }
      throw err;
    }
    return {
      id: u.id,
      name: u.fullName,
      email: u.email,
      phone: u.phone ?? null,
      role: u.role,
      isActive: u.isActive,
      isDemo: u.isDemo,
      departmentId: u.departmentId,
      depotId: u.depotId,
      responseTeamId: u.responseTeamId,
      createdAt: u.createdAt.toISOString(),
    };
  }

  const store = readFallbackStore();
  const now = new Date().toISOString();
  const newUser: StoredUser = {
    id: `usr_${crypto.randomBytes(6).toString("hex")}`,
    name: input.name.trim(),
    email: normalized,
    phone: input.phone?.trim() || null,
    password: input.passwordHash,
    role,
    isActive: true,
    isDemo: false,
    tokenVersion: 0,
    departmentId: input.departmentId ?? null,
    depotId: input.depotId ?? null,
    responseTeamId: input.responseTeamId ?? null,
    createdAt: now,
    updatedAt: now,
  };
  store.users.push(newUser);
  writeFallbackStore(store);

  if (role === "PASSENGER") {
    await upsertAccountVaultCookie({
      id: newUser.id,
      name: newUser.name,
      email: newUser.email,
      phone: newUser.phone ?? null,
      passwordHash: newUser.password,
      tokenVersion: 0,
      createdAt: newUser.createdAt,
    });
  }

  return {
    id: newUser.id,
    name: newUser.name,
    email: newUser.email,
    phone: newUser.phone ?? null,
    role: normalizeUserRole(newUser.role),
    isActive: true,
    isDemo: false,
    departmentId: newUser.departmentId ?? null,
    depotId: newUser.depotId ?? null,
    responseTeamId: newUser.responseTeamId ?? null,
    createdAt: newUser.createdAt,
  };
}

export async function createSessionRecord(input: {
  userId: string;
  tokenVersion: number;
  rememberMe: boolean;
}): Promise<string> {
  const mode = await resolveStorageMode();
  const ttlMs = input.rememberMe
    ? 30 * 24 * 60 * 60 * 1000
    : 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);

  if (mode === "postgres") {
    const s = await prisma.userSession.create({
      data: {
        userId: input.userId,
        tokenVersion: input.tokenVersion,
        rememberMe: input.rememberMe,
        expiresAt,
      },
    });
    return s.id;
  }

  const store = readFallbackStore();
  const id = `sess_${crypto.randomBytes(8).toString("hex")}`;
  store.sessions = store.sessions || [];
  store.sessions.unshift({
    id,
    userId: input.userId,
    tokenVersion: input.tokenVersion,
    rememberMe: input.rememberMe,
    expiresAt: expiresAt.toISOString(),
    revokedAt: null,
    createdAt: new Date().toISOString(),
  });
  store.sessions = store.sessions.slice(0, 200);
  writeFallbackStore(store);
  return id;
}

export async function revokeSessionRecord(sessionId?: string): Promise<void> {
  if (!sessionId) return;
  const mode = await resolveStorageMode();
  if (mode === "postgres") {
    await prisma.userSession
      .updateMany({
        where: { id: sessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      .catch(() => {});
    return;
  }

  const store = readFallbackStore();
  if (!Array.isArray(store.sessions)) return;
  const s = store.sessions.find((row) => row.id === sessionId);
  if (s && s.revokedAt === null) {
    s.revokedAt = new Date().toISOString();
    writeFallbackStore(store);
  }
}

export async function createPasswordResetTokenRecord(
  email: string
): Promise<{
  user: PublicUser;
  rawToken: string;
  expiresMinutes: number;
} | null> {
  const normalized = email.trim().toLowerCase();
  const expiresMinutes = 20;
  const expiresAt = new Date(Date.now() + expiresMinutes * 60 * 1000);
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashOpaqueToken(rawToken);
  const mode = await resolveStorageMode();

  if (mode === "postgres") {
    const u = await prisma.user.findUnique({ where: { email: normalized } });
    if (!u || !u.isActive) return null;

    await prisma.passwordResetToken.create({
      data: {
        userId: u.id,
        tokenHash,
        expiresAt,
      },
    });

    return {
      user: {
        id: u.id,
        name: u.fullName,
        email: u.email,
        phone: u.phone ?? null,
        role: normalizeUserRole(u.role),
        isActive: u.isActive,
        isDemo: u.isDemo,
        departmentId: u.departmentId,
        depotId: u.depotId,
        responseTeamId: u.responseTeamId,
        createdAt: u.createdAt.toISOString(),
      },
      rawToken,
      expiresMinutes,
    };
  }

  const store = readFallbackStore();
  const u = store.users.find((row) => row.email.toLowerCase() === normalized);
  if (!u || u.isActive === false) return null;

  store.resetTokens = store.resetTokens || [];
  store.resetTokens.unshift({
    id: `prt_${crypto.randomBytes(6).toString("hex")}`,
    userId: u.id,
    tokenHash,
    expiresAt: expiresAt.toISOString(),
    usedAt: null,
    createdAt: new Date().toISOString(),
  });
  store.resetTokens = store.resetTokens.slice(0, 100);
  writeFallbackStore(store);

  return {
    user: {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone ?? null,
      role: normalizeUserRole(u.role),
      isActive: true,
      isDemo: Boolean(u.isDemo),
      departmentId: u.departmentId ?? null,
      depotId: u.depotId ?? null,
      responseTeamId: u.responseTeamId ?? null,
      createdAt: u.createdAt,
    },
    rawToken,
    expiresMinutes,
  };
}

export async function inspectResetTokenStatus(rawToken: string): Promise<{
  valid: boolean;
  reason?: "INVALID" | "EXPIRED" | "USED";
}> {
  const tokenHash = hashOpaqueToken(rawToken.trim());
  const mode = await resolveStorageMode();

  if (mode === "postgres") {
    const row = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });
    if (!row) return { valid: false, reason: "INVALID" };
    if (row.usedAt) return { valid: false, reason: "USED" };
    if (row.expiresAt.getTime() < Date.now()) {
      return { valid: false, reason: "EXPIRED" };
    }
    return { valid: true };
  }

  const store = readFallbackStore();
  const row = (store.resetTokens || []).find((t) => t.tokenHash === tokenHash);
  if (!row) return { valid: false, reason: "INVALID" };
  if (row.usedAt) return { valid: false, reason: "USED" };
  if (new Date(row.expiresAt).getTime() < Date.now()) {
    return { valid: false, reason: "EXPIRED" };
  }
  return { valid: true };
}

export async function consumePasswordResetToken(
  rawToken: string,
  newPasswordHash: string
): Promise<
  | { ok: true; email: string }
  | { ok: false; reason: "INVALID" | "EXPIRED" | "USED" }
> {
  const tokenHash = hashOpaqueToken(rawToken.trim());
  const mode = await resolveStorageMode();

  if (mode === "postgres") {
    const row = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!row) return { ok: false, reason: "INVALID" };
    if (row.usedAt) return { ok: false, reason: "USED" };
    if (row.expiresAt.getTime() < Date.now()) {
      return { ok: false, reason: "EXPIRED" };
    }

    const now = new Date();
    await prisma.$transaction([
      prisma.passwordResetToken.update({
        where: { id: row.id },
        data: { usedAt: now },
      }),
      prisma.user.update({
        where: { id: row.userId },
        data: {
          passwordHash: newPasswordHash,
          tokenVersion: { increment: 1 },
        },
      }),
      prisma.userSession.updateMany({
        where: { userId: row.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);

    return { ok: true, email: row.user.email };
  }

  const store = readFallbackStore();
  store.resetTokens = store.resetTokens || [];
  const row = store.resetTokens.find((t) => t.tokenHash === tokenHash);
  if (!row) return { ok: false, reason: "INVALID" };
  if (row.usedAt) return { ok: false, reason: "USED" };
  if (new Date(row.expiresAt).getTime() < Date.now()) {
    return { ok: false, reason: "EXPIRED" };
  }

  const user = store.users.find((u) => u.id === row.userId);
  if (!user) return { ok: false, reason: "INVALID" };

  const now = new Date().toISOString();
  row.usedAt = now;
  user.password = newPasswordHash;
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  user.updatedAt = now;

  if (Array.isArray(store.sessions)) {
    for (const s of store.sessions) {
      if (s.userId === user.id && s.revokedAt === null) {
        s.revokedAt = now;
      }
    }
  }

  writeFallbackStore(store);

  if (normalizeUserRole(user.role) === "PASSENGER") {
    await upsertAccountVaultCookie({
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone ?? null,
      passwordHash: user.password,
      tokenVersion: user.tokenVersion ?? 0,
      createdAt: user.createdAt,
    });
  }

  return { ok: true, email: user.email };
}

export async function getTransportDirectory(): Promise<{
  departments: TransportDepartmentDTO[];
  depots: DepotDTO[];
  responseTeams: ResponseTeamDTO[];
}> {
  const mode = await resolveStorageMode();
  if (mode === "postgres") {
    const [departments, depots, responseTeams] = await Promise.all([
      prisma.transportDepartment.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.depot.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.responseTeam.findMany({ orderBy: { createdAt: "asc" } }),
    ]);
    return {
      departments: departments.map((d) => ({
        ...d,
        createdAt: d.createdAt.toISOString(),
      })),
      depots: depots.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })),
      responseTeams: responseTeams.map((t) => ({
        ...t,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  }

  const store = readFallbackStore();
  return {
    departments: store.departments,
    depots: store.depots,
    responseTeams: store.responseTeams,
  };
}

export async function createDepot(input: {
  name: string;
  code: string;
  city: string;
  address: string;
  departmentId?: string;
}): Promise<DepotDTO> {
  const deptId = input.departmentId || DEFAULT_DEPARTMENT_ID;
  const mode = await resolveStorageMode();
  if (mode === "postgres") {
    const created = await prisma.depot.create({
      data: {
        name: input.name.trim(),
        code: input.code.trim().toUpperCase(),
        city: input.city.trim(),
        address: input.address.trim(),
        departmentId: deptId,
      },
    });
    return { ...created, createdAt: created.createdAt.toISOString() };
  }
  const store = readFallbackStore();
  const depot: DepotDTO = {
    id: `depot_${crypto.randomBytes(5).toString("hex")}`,
    name: input.name.trim(),
    code: input.code.trim().toUpperCase(),
    city: input.city.trim(),
    address: input.address.trim(),
    departmentId: deptId,
    createdAt: new Date().toISOString(),
  };
  store.depots.push(depot);
  writeFallbackStore(store);
  return depot;
}

export async function createResponseTeam(input: {
  name: string;
  code: string;
  vehicleNumber: string;
  contactPhone: string;
  specialty: string;
  depotId: string;
}): Promise<ResponseTeamDTO> {
  const mode = await resolveStorageMode();
  if (mode === "postgres") {
    const created = await prisma.responseTeam.create({
      data: {
        name: input.name.trim(),
        code: input.code.trim().toUpperCase(),
        vehicleNumber: input.vehicleNumber.trim().toUpperCase(),
        contactPhone: input.contactPhone.trim(),
        specialty: input.specialty.trim(),
        depotId: input.depotId,
        status: "AVAILABLE",
      },
    });
    return { ...created, createdAt: created.createdAt.toISOString() };
  }
  const store = readFallbackStore();
  const team: ResponseTeamDTO = {
    id: `team_${crypto.randomBytes(5).toString("hex")}`,
    name: input.name.trim(),
    code: input.code.trim().toUpperCase(),
    vehicleNumber: input.vehicleNumber.trim().toUpperCase(),
    contactPhone: input.contactPhone.trim(),
    specialty: input.specialty.trim(),
    status: "AVAILABLE",
    depotId: input.depotId,
    createdAt: new Date().toISOString(),
  };
  store.responseTeams.push(team);
  writeFallbackStore(store);
  return team;
}

function hydrateFallbackIncident(
  inc: StoredIncident,
  store: FallbackStore
): IncidentDTO {
  const user = inc.userId
    ? store.users.find((u) => u.id === inc.userId)
    : null;
  const dept = inc.departmentId
    ? store.departments.find((d) => d.id === inc.departmentId)
    : null;
  const depot = inc.depotId
    ? store.depots.find((d) => d.id === inc.depotId)
    : null;
  const team = inc.responseTeamId
    ? store.responseTeams.find((t) => t.id === inc.responseTeamId)
    : null;

  const activities = store.activities
    .filter((a) => a.incidentId === inc.id)
    .sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

  const assignments = store.assignments
    .filter((a) => a.incidentId === inc.id)
    .sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

  return {
    id: inc.id,
    incidentCode: inc.incidentCode,
    userId: inc.userId,
    userName: user?.name || null,
    busNumber: inc.busNumber,
    routeNumber: inc.routeNumber,
    location: inc.location,
    latitude: inc.latitude,
    longitude: inc.longitude,
    locationAccuracy: inc.locationAccuracy ?? null,
    locationCapturedAt: inc.locationCapturedAt ?? null,
    emergencyType: inc.emergencyType,
    description: inc.description,
    passengerCount: inc.passengerCount,
    contactNumber: inc.contactNumber,
    priority: inc.priority || derivePriorityFromEmergencyType(inc.emergencyType),
    status: normalizeIncidentStatus(inc.status),
    syncStatus: inc.syncStatus,
    escalated: Boolean(inc.escalated),
    departmentId: inc.departmentId ?? null,
    departmentName: dept?.name ?? null,
    depotId: inc.depotId ?? null,
    depotName: depot?.name ?? null,
    responseTeamId: inc.responseTeamId ?? null,
    responseTeamName: team?.name ?? null,
    activities,
    assignments,
    createdAt: inc.createdAt,
    updatedAt: inc.updatedAt,
    receivedAt: inc.createdAt,
  };
}

export async function listIncidentsForActor(options: {
  actor: PublicUser;
  status?: string | null;
  priority?: string | null;
  search?: string | null;
  emergencyType?: string | null;
}): Promise<IncidentDTO[]> {
  const { actor } = options;
  const mode = await resolveStorageMode();

  if (mode === "postgres") {
    const where: Record<string, unknown> = {};
    if (actor.role === "PASSENGER") {
      where.userId = actor.id;
    } else if (actor.role === "DEPOT_MANAGER") {
      where.depotId = actor.depotId || "__none__";
    } else if (actor.role === "RESPONSE_TEAM") {
      where.responseTeamId = actor.responseTeamId || "__none__";
    }
    // TRANSPORT_OFFICER & SUPER_ADMIN see all incoming SOS reports

    if (options.status && options.status !== "ALL") {
      where.status = options.status;
    }
    if (options.priority && options.priority !== "ALL") {
      where.priority = options.priority;
    }
    if (options.emergencyType && options.emergencyType !== "ALL") {
      where.emergencyType = options.emergencyType;
    }
    if (options.search && options.search.trim()) {
      const q = options.search.trim();
      where.OR = [
        { incidentCode: { contains: q, mode: "insensitive" } },
        { busNumber: { contains: q, mode: "insensitive" } },
        { routeNumber: { contains: q, mode: "insensitive" } },
        { location: { contains: q, mode: "insensitive" } },
        { contactNumber: { contains: q, mode: "insensitive" } },
      ];
    }

    const rows = await prisma.incident.findMany({
      where,
      include: {
        user: { select: { fullName: true } },
        department: { select: { name: true } },
        depot: { select: { name: true } },
        responseTeam: { select: { name: true } },
        activities: { orderBy: { createdAt: "desc" } },
        assignments: {
          orderBy: { createdAt: "desc" },
          include: {
            assignedBy: { select: { fullName: true } },
            depot: { select: { name: true } },
            responseTeam: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return rows.map((r) => ({
      id: r.id,
      incidentCode: r.incidentCode,
      userId: r.userId,
      userName: r.user?.fullName || null,
      busNumber: r.busNumber,
      routeNumber: r.routeNumber,
      location: r.location,
      latitude: r.latitude,
      longitude: r.longitude,
      locationAccuracy: r.locationAccuracy ?? null,
      locationCapturedAt: r.locationCapturedAt ? r.locationCapturedAt.toISOString() : null,
      emergencyType: r.emergencyType,
      description: r.description,
      passengerCount: r.passengerCount,
      contactNumber: r.contactNumber,
      priority: r.priority,
      status: r.status,
      syncStatus: r.syncStatus,
      escalated: r.escalated,
      departmentId: r.departmentId,
      departmentName: r.department?.name || null,
      depotId: r.depotId,
      depotName: r.depot?.name || null,
      responseTeamId: r.responseTeamId,
      responseTeamName: r.responseTeam?.name || null,
      activities: r.activities.map((a) => ({
        ...a,
        createdAt: a.createdAt.toISOString(),
      })),
      assignments: r.assignments.map((asg) => ({
        id: asg.id,
        incidentId: asg.incidentId,
        assignedById: asg.assignedById,
        assignedByName: asg.assignedBy?.fullName || null,
        departmentId: asg.departmentId,
        depotId: asg.depotId,
        depotName: asg.depot?.name || null,
        responseTeamId: asg.responseTeamId,
        responseTeamName: asg.responseTeam?.name || null,
        notes: asg.notes,
        createdAt: asg.createdAt.toISOString(),
      })),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  const store = readFallbackStore();
  let rows = [...store.incidents];

  if (actor.role === "PASSENGER") {
    rows = rows.filter((r) => r.userId === actor.id);
  } else if (actor.role === "DEPOT_MANAGER") {
    rows = rows.filter((r) => r.depotId === actor.depotId);
  } else if (actor.role === "RESPONSE_TEAM") {
    rows = rows.filter((r) => r.responseTeamId === actor.responseTeamId);
  }

  if (options.status && options.status !== "ALL") {
    rows = rows.filter((r) => normalizeIncidentStatus(r.status) === options.status);
  }
  if (options.priority && options.priority !== "ALL") {
    rows = rows.filter(
      (r) =>
        (r.priority || derivePriorityFromEmergencyType(r.emergencyType)) ===
        options.priority
    );
  }
  if (options.emergencyType && options.emergencyType !== "ALL") {
    rows = rows.filter((r) => r.emergencyType === options.emergencyType);
  }
  if (options.search && options.search.trim()) {
    const q = options.search.trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        r.incidentCode.toLowerCase().includes(q) ||
        (r.busNumber || "").toLowerCase().includes(q) ||
        (r.routeNumber || "").toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.contactNumber.toLowerCase().includes(q) ||
        r.emergencyType.toLowerCase().includes(q)
    );
  }

  rows.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return rows.map((r) => hydrateFallbackIncident(r, store));
}

export async function getIncidentByIdForActor(
  idOrCode: string,
  actor: PublicUser
): Promise<IncidentDTO | null> {
  const all = await listIncidentsForActor({ actor });
  return (
    all.find((i) => i.id === idOrCode || i.incidentCode === idOrCode) || null
  );
}

async function createNotificationRecord(input: {
  title: string;
  message: string;
  type: string;
  incidentId: string | null;
  incidentCode: string | null;
  targetRole: UserRole | null;
  targetUserId?: string | null;
  targetDepotId?: string | null;
  targetTeamId?: string | null;
}): Promise<NotificationDTO> {
  const mode = await resolveStorageMode();
  const now = new Date().toISOString();

  if (mode === "postgres") {
    const n = await prisma.notification.create({
      data: {
        title: input.title,
        message: input.message,
        type: input.type,
        incidentId: input.incidentId,
        incidentCode: input.incidentCode,
        targetRole: input.targetRole,
        targetUserId: input.targetUserId ?? null,
        targetDepotId: input.targetDepotId ?? null,
        targetTeamId: input.targetTeamId ?? null,
      },
    });
    publishRealtimeEvent({
      type: "notification:created",
      notificationId: n.id,
      targetRole: n.targetRole,
      targetUserId: n.targetUserId,
      targetDepotId: n.targetDepotId,
      targetTeamId: n.targetTeamId,
      timestamp: n.createdAt.toISOString(),
    });
    return {
      id: n.id,
      title: n.title,
      message: n.message,
      type: n.type,
      incidentId: n.incidentId,
      incidentCode: n.incidentCode,
      targetRole: n.targetRole,
      targetUserId: n.targetUserId,
      targetDepotId: n.targetDepotId,
      targetTeamId: n.targetTeamId,
      read: false,
      createdAt: n.createdAt.toISOString(),
    };
  }

  const store = readFallbackStore();
  const notif: StoredNotification = {
    id: `notif_${crypto.randomBytes(5).toString("hex")}`,
    title: input.title,
    message: input.message,
    type: input.type,
    incidentId: input.incidentId,
    incidentCode: input.incidentCode,
    targetRole: input.targetRole,
    targetUserId: input.targetUserId ?? null,
    targetDepotId: input.targetDepotId ?? null,
    targetTeamId: input.targetTeamId ?? null,
    readByUserIds: [],
    createdAt: now,
  };
  store.notifications.unshift(notif);
  writeFallbackStore(store);

  publishRealtimeEvent({
    type: "notification:created",
    notificationId: notif.id,
    targetRole: notif.targetRole,
    targetUserId: notif.targetUserId,
    targetDepotId: notif.targetDepotId,
    targetTeamId: notif.targetTeamId,
    timestamp: now,
  });

  return {
    ...notif,
    read: false,
  };
}

export async function createOrDeduplicateIncident(
  input: IncidentInput,
  userId: string | null,
  actorName?: string | null
): Promise<{ incident: IncidentDTO; deduplicated: boolean }> {
  const incidentCode = (input.incidentCode || generateIncidentCode()).trim();
  const priority = derivePriorityFromEmergencyType(input.emergencyType);
  const mode = await resolveStorageMode();

  if (mode === "postgres") {
    const existing = await prisma.incident.findUnique({
      where: { incidentCode },
      include: {
        user: { select: { fullName: true } },
        department: { select: { name: true } },
        depot: { select: { name: true } },
        responseTeam: { select: { name: true } },
      },
    });

    if (existing) {
      return {
        deduplicated: true,
        incident: {
          id: existing.id,
          incidentCode: existing.incidentCode,
          userId: existing.userId,
          userName: existing.user?.fullName || null,
          busNumber: existing.busNumber,
          routeNumber: existing.routeNumber,
          location: existing.location,
          latitude: existing.latitude,
          longitude: existing.longitude,
          locationAccuracy: existing.locationAccuracy ?? null,
          locationCapturedAt: existing.locationCapturedAt ? existing.locationCapturedAt.toISOString() : null,
          emergencyType: existing.emergencyType,
          description: existing.description,
          passengerCount: existing.passengerCount,
          contactNumber: existing.contactNumber,
          priority: existing.priority,
          status: existing.status,
          syncStatus: existing.syncStatus,
          escalated: existing.escalated,
          departmentId: existing.departmentId,
          departmentName: existing.department?.name || null,
          depotId: existing.depotId,
          depotName: existing.depot?.name || null,
          responseTeamId: existing.responseTeamId,
          responseTeamName: existing.responseTeam?.name || null,
          createdAt: existing.createdAt.toISOString(),
          updatedAt: existing.updatedAt.toISOString(),
        },
      };
    }

    const dept = await prisma.transportDepartment.findFirst();
    const activityNotes =
      input.clientCreatedAt && input.clientCreatedAt !== ""
        ? `Location: ${input.location.trim()} (Captured/Saved at ${input.clientCreatedAt})`
        : `Location: ${input.location.trim()}`;

    let created;
    try {
      created = await prisma.incident.create({
        data: {
          incidentCode,
          userId: userId || null,
          busNumber: input.busNumber ? input.busNumber.trim().toUpperCase() : null,
          routeNumber: input.routeNumber
            ? input.routeNumber.trim().toUpperCase()
            : null,
          location: input.location.trim(),
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          locationAccuracy: input.locationAccuracy ?? null,
          locationCapturedAt: input.locationCapturedAt
            ? new Date(input.locationCapturedAt)
            : null,
          emergencyType: input.emergencyType.trim(),
          description: input.description.trim(),
          passengerCount:
            input.passengerCount !== undefined && input.passengerCount !== null
              ? Number(input.passengerCount)
              : null,
          contactNumber: input.contactNumber.trim(),
          priority,
          status: "RECEIVED",
          syncStatus: "SYNCED",
          departmentId: dept?.id ?? null,
          activities: {
            create: {
              actorId: userId || null,
              actorName: actorName || "Passenger SOS",
              actorRole: "PASSENGER",
              action: "SOS Received by Transport Department",
              fromStatus: null,
              toStatus: "RECEIVED",
              notes: activityNotes,
            },
          },
        },
        include: {
          user: { select: { fullName: true } },
          department: { select: { name: true } },
        },
      });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === "P2002") {
        const dup = await prisma.incident.findUnique({
          where: { incidentCode },
          include: {
            user: { select: { fullName: true } },
            department: { select: { name: true } },
            depot: { select: { name: true } },
            responseTeam: { select: { name: true } },
          },
        });
        if (dup) {
          return {
            deduplicated: true,
            incident: {
              id: dup.id,
              incidentCode: dup.incidentCode,
              userId: dup.userId,
              userName: dup.user?.fullName || null,
              busNumber: dup.busNumber,
              routeNumber: dup.routeNumber,
              location: dup.location,
              latitude: dup.latitude,
              longitude: dup.longitude,
              locationAccuracy: dup.locationAccuracy ?? null,
              locationCapturedAt: dup.locationCapturedAt
                ? dup.locationCapturedAt.toISOString()
                : null,
              emergencyType: dup.emergencyType,
              description: dup.description,
              passengerCount: dup.passengerCount,
              contactNumber: dup.contactNumber,
              priority: dup.priority,
              status: dup.status,
              syncStatus: dup.syncStatus,
              escalated: dup.escalated,
              departmentId: dup.departmentId,
              departmentName: dup.department?.name || null,
              depotId: dup.depotId,
              depotName: dup.depot?.name || null,
              responseTeamId: dup.responseTeamId,
              responseTeamName: dup.responseTeam?.name || null,
              createdAt: dup.createdAt.toISOString(),
              updatedAt: dup.updatedAt.toISOString(),
              receivedAt: dup.createdAt.toISOString(),
            },
          };
        }
      }
      throw err;
    }

    await createNotificationRecord({
      title: `New Incoming SOS: ${created.incidentCode}`,
      message: `${created.emergencyType} at ${created.location}`,
      type: "NEW_SOS",
      incidentId: created.id,
      incidentCode: created.incidentCode,
      targetRole: "TRANSPORT_OFFICER",
    });

    publishRealtimeEvent({
      type: "incident:created",
      incidentCode: created.incidentCode,
      incidentId: created.id,
      departmentId: created.departmentId,
      timestamp: created.createdAt.toISOString(),
    });

    return {
      deduplicated: false,
      incident: {
        id: created.id,
        incidentCode: created.incidentCode,
        userId: created.userId,
        userName: created.user?.fullName || null,
        busNumber: created.busNumber,
        routeNumber: created.routeNumber,
        location: created.location,
        latitude: created.latitude,
        longitude: created.longitude,
        locationAccuracy: created.locationAccuracy ?? null,
        locationCapturedAt: created.locationCapturedAt
          ? created.locationCapturedAt.toISOString()
          : null,
        emergencyType: created.emergencyType,
        description: created.description,
        passengerCount: created.passengerCount,
        contactNumber: created.contactNumber,
        priority: created.priority,
        status: created.status,
        syncStatus: created.syncStatus,
        escalated: created.escalated,
        departmentId: created.departmentId,
        departmentName: created.department?.name || null,
        depotId: null,
        responseTeamId: null,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
        receivedAt: created.createdAt.toISOString(),
      },
    };
  }

  const store = readFallbackStore();
  const existing = store.incidents.find(
    (inc) => inc.incidentCode.toLowerCase() === incidentCode.toLowerCase()
  );
  if (existing) {
    return {
      deduplicated: true,
      incident: hydrateFallbackIncident(existing, store),
    };
  }

  const now = new Date().toISOString();
  const defaultDept = store.departments[0]?.id ?? DEFAULT_DEPARTMENT_ID;
  const sender = userId ? store.users.find((u) => u.id === userId) : null;

  const created: StoredIncident = {
    id: `inc_${crypto.randomBytes(6).toString("hex")}`,
    incidentCode,
    userId: userId || null,
    busNumber: input.busNumber ? input.busNumber.trim().toUpperCase() : null,
    routeNumber: input.routeNumber
      ? input.routeNumber.trim().toUpperCase()
      : null,
    location: input.location.trim(),
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    locationAccuracy: input.locationAccuracy ?? null,
    locationCapturedAt: input.locationCapturedAt ?? null,
    emergencyType: input.emergencyType.trim(),
    description: input.description.trim(),
    passengerCount:
      input.passengerCount !== undefined && input.passengerCount !== null
        ? Number(input.passengerCount)
        : null,
    contactNumber: input.contactNumber.trim(),
    priority,
    status: "RECEIVED",
    syncStatus: "SYNCED",
    escalated: false,
    departmentId: defaultDept,
    depotId: null,
    responseTeamId: null,
    createdAt: now,
    updatedAt: now,
  };

  store.incidents.unshift(created);
  store.activities.unshift({
    id: `act_${crypto.randomBytes(5).toString("hex")}`,
    incidentId: created.id,
    actorId: userId || null,
    actorName: sender?.name || actorName || "Passenger SOS",
    actorRole: "PASSENGER",
    action: "SOS Received by Transport Department",
    fromStatus: null,
    toStatus: "RECEIVED",
    notes: `Location: ${created.location}`,
    createdAt: now,
  });
  writeFallbackStore(store);

  await createNotificationRecord({
    title: `New Incoming SOS: ${created.incidentCode}`,
    message: `${created.emergencyType} at ${created.location}`,
    type: "NEW_SOS",
    incidentId: created.id,
    incidentCode: created.incidentCode,
    targetRole: "TRANSPORT_OFFICER",
  });

  publishRealtimeEvent({
    type: "incident:created",
    incidentCode: created.incidentCode,
    incidentId: created.id,
    departmentId: created.departmentId ?? null,
    timestamp: now,
  });

  return {
    deduplicated: false,
    incident: hydrateFallbackIncident(created, store),
  };
}

export async function transitionIncidentWorkflow(options: {
  idOrCode: string;
  actor: PublicUser;
  newStatus?: IncidentStatus;
  depotId?: string | null;
  responseTeamId?: string | null;
  priority?: IncidentPriority;
  escalated?: boolean;
  busNumber?: string | null;
  notes?: string | null;
  actionLabel?: string;
}): Promise<IncidentDTO | null> {
  const mode = await resolveStorageMode();
  const now = new Date().toISOString();

  if (mode === "postgres") {
    const existing = await prisma.incident.findFirst({
      where: {
        OR: [{ id: options.idOrCode }, { incidentCode: options.idOrCode }],
      },
    });
    if (!existing) return null;

    const nextStatus = normalizeIncidentStatus(
      options.newStatus || existing.status
    );
    const nextDepotId =
      options.depotId !== undefined ? options.depotId : existing.depotId;
    const nextTeamId =
      options.responseTeamId !== undefined
        ? options.responseTeamId
        : existing.responseTeamId;

    const updated = await prisma.incident.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        depotId: nextDepotId,
        responseTeamId: nextTeamId,
        priority: options.priority ?? existing.priority,
        escalated: options.escalated ?? existing.escalated,
        busNumber:
          options.busNumber !== undefined
            ? options.busNumber
              ? options.busNumber.trim().toUpperCase()
              : null
            : existing.busNumber,
      },
      include: {
        user: { select: { fullName: true } },
        department: { select: { name: true } },
        depot: { select: { name: true } },
        responseTeam: { select: { name: true } },
      },
    });

    if (options.depotId || options.responseTeamId) {
      await prisma.incidentAssignment.create({
        data: {
          incidentId: existing.id,
          assignedById: options.actor.id,
          departmentId: existing.departmentId,
          depotId: nextDepotId,
          responseTeamId: nextTeamId,
          notes: options.notes || null,
        },
      });
    }

    await prisma.incidentActivity.create({
      data: {
        incidentId: existing.id,
        actorId: options.actor.id,
        actorName: options.actor.name,
        actorRole: options.actor.role,
        action: options.actionLabel || `Status changed to ${formatStatusLabel(nextStatus)}`,
        fromStatus: existing.status,
        toStatus: nextStatus,
        notes: options.notes || null,
      },
    });

    await emitWorkflowNotifications(
      {
        id: updated.id,
        incidentCode: updated.incidentCode,
        userId: updated.userId,
        depotId: updated.depotId,
        depotName: updated.depot?.name || null,
        responseTeamId: updated.responseTeamId,
        responseTeamName: updated.responseTeam?.name || null,
        status: updated.status,
      },
      options.notes
    );

    publishRealtimeEvent({
      type: "incident:updated",
      incidentCode: updated.incidentCode,
      incidentId: updated.id,
      status: updated.status,
      depotId: updated.depotId,
      responseTeamId: updated.responseTeamId,
      timestamp: updated.updatedAt.toISOString(),
    });

    return getIncidentByIdForActor(updated.id, options.actor);
  }

  const store = readFallbackStore();
  const idx = store.incidents.findIndex(
    (inc) =>
      inc.id === options.idOrCode || inc.incidentCode === options.idOrCode
  );
  if (idx === -1) return null;

  const existing = store.incidents[idx];
  const prevStatus = normalizeIncidentStatus(existing.status);
  const nextStatus = options.newStatus || prevStatus;
  const nextDepotId =
    options.depotId !== undefined ? options.depotId : existing.depotId ?? null;
  const nextTeamId =
    options.responseTeamId !== undefined
      ? options.responseTeamId
      : existing.responseTeamId ?? null;

  store.incidents[idx] = {
    ...existing,
    status: nextStatus,
    depotId: nextDepotId,
    responseTeamId: nextTeamId,
    priority:
      options.priority ??
      existing.priority ??
      derivePriorityFromEmergencyType(existing.emergencyType),
    escalated: options.escalated ?? Boolean(existing.escalated),
    busNumber:
      options.busNumber !== undefined
        ? options.busNumber
          ? options.busNumber.trim().toUpperCase()
          : null
        : existing.busNumber,
    updatedAt: now,
  };

  const depotObj = nextDepotId
    ? store.depots.find((d) => d.id === nextDepotId)
    : null;
  const teamObj = nextTeamId
    ? store.responseTeams.find((t) => t.id === nextTeamId)
    : null;

  if (options.depotId || options.responseTeamId) {
    store.assignments.unshift({
      id: `asg_${crypto.randomBytes(5).toString("hex")}`,
      incidentId: existing.id,
      assignedById: options.actor.id,
      assignedByName: options.actor.name,
      departmentId: existing.departmentId ?? null,
      depotId: nextDepotId,
      depotName: depotObj?.name ?? null,
      responseTeamId: nextTeamId,
      responseTeamName: teamObj?.name ?? null,
      notes: options.notes || null,
      createdAt: now,
    });
  }

  store.activities.unshift({
    id: `act_${crypto.randomBytes(5).toString("hex")}`,
    incidentId: existing.id,
    actorId: options.actor.id,
    actorName: options.actor.name,
    actorRole: options.actor.role,
    action:
      options.actionLabel ||
      `Status updated to ${formatStatusLabel(nextStatus)}`,
    fromStatus: prevStatus,
    toStatus: nextStatus,
    notes: options.notes || null,
    createdAt: now,
  });

  writeFallbackStore(store);

  await emitWorkflowNotifications(
    {
      id: existing.id,
      incidentCode: existing.incidentCode,
      userId: existing.userId,
      depotId: nextDepotId,
      depotName: depotObj?.name ?? null,
      responseTeamId: nextTeamId,
      responseTeamName: teamObj?.name ?? null,
      status: nextStatus,
    },
    options.notes
  );

  publishRealtimeEvent({
    type: "incident:updated",
    incidentCode: existing.incidentCode,
    incidentId: existing.id,
    status: nextStatus,
    depotId: nextDepotId,
    responseTeamId: nextTeamId,
    timestamp: now,
  });

  return hydrateFallbackIncident(store.incidents[idx], readFallbackStore());
}

async function emitWorkflowNotifications(
  inc: {
    id: string;
    incidentCode: string;
    userId: string | null;
    depotId: string | null;
    depotName: string | null;
    responseTeamId: string | null;
    responseTeamName: string | null;
    status: IncidentStatus;
  },
  notes?: string | null
) {
  if (inc.status === "ASSIGNED_TO_DEPOT" && inc.depotId) {
    await createNotificationRecord({
      title: `Depot Assigned: ${inc.incidentCode}`,
      message: `Assigned to ${inc.depotName || "Depot"}.${notes ? ` Note: ${notes}` : ""}`,
      type: "DEPOT_ASSIGNED",
      incidentId: inc.id,
      incidentCode: inc.incidentCode,
      targetRole: "DEPOT_MANAGER",
      targetDepotId: inc.depotId,
    });
  }

  if (inc.status === "TEAM_ASSIGNED" && inc.responseTeamId) {
    await createNotificationRecord({
      title: `Response Team Dispatched: ${inc.incidentCode}`,
      message: `Assigned to ${inc.responseTeamName || "Response Team"}.`,
      type: "TEAM_ASSIGNED",
      incidentId: inc.id,
      incidentCode: inc.incidentCode,
      targetRole: "RESPONSE_TEAM",
      targetTeamId: inc.responseTeamId,
    });
  }

  if (
    inc.status === "ASSISTANCE_DISPATCHED" ||
    inc.status === "RESOLVED" ||
    inc.status === "VERIFIED" ||
    inc.status === "ASSIGNED_TO_DEPOT" ||
    inc.status === "TEAM_ASSIGNED"
  ) {
    if (inc.userId) {
      await createNotificationRecord({
        title: `${formatStatusLabel(inc.status)}: ${inc.incidentCode}`,
        message: `Your SOS update: ${formatStatusLabel(inc.status)}${
          inc.responseTeamName ? ` (${inc.responseTeamName})` : ""
        }.`,
        type: inc.status,
        incidentId: inc.id,
        incidentCode: inc.incidentCode,
        targetRole: "PASSENGER",
        targetUserId: inc.userId,
      });
    }
  }
}

export async function listNotificationsForActor(
  actor: PublicUser
): Promise<NotificationDTO[]> {
  const mode = await resolveStorageMode();
  const filterFn = (n: {
    targetRole: UserRole | null;
    targetUserId: string | null;
    targetDepotId: string | null;
    targetTeamId: string | null;
  }) => {
    if (actor.role === "SUPER_ADMIN") return true;
    if (actor.role === "TRANSPORT_OFFICER") {
      return n.targetRole === "TRANSPORT_OFFICER" || n.targetUserId === actor.id;
    }
    if (actor.role === "DEPOT_MANAGER") {
      return (
        (n.targetRole === "DEPOT_MANAGER" &&
          (!n.targetDepotId || n.targetDepotId === actor.depotId)) ||
        n.targetUserId === actor.id
      );
    }
    if (actor.role === "RESPONSE_TEAM") {
      return (
        (n.targetRole === "RESPONSE_TEAM" &&
          (!n.targetTeamId || n.targetTeamId === actor.responseTeamId)) ||
        n.targetUserId === actor.id
      );
    }
    return n.targetUserId === actor.id;
  };

  if (mode === "postgres") {
    const rows = await prisma.notification.findMany({
      orderBy: { createdAt: "desc" },
      take: 40,
    });
    return rows
      .filter((n) =>
        filterFn({
          targetRole: n.targetRole,
          targetUserId: n.targetUserId,
          targetDepotId: n.targetDepotId,
          targetTeamId: n.targetTeamId,
        })
      )
      .slice(0, 20)
      .map((n) => ({
        id: n.id,
        title: n.title,
        message: n.message,
        type: n.type,
        incidentId: n.incidentId,
        incidentCode: n.incidentCode,
        targetRole: n.targetRole,
        targetUserId: n.targetUserId,
        targetDepotId: n.targetDepotId,
        targetTeamId: n.targetTeamId,
        read: n.readByUserIds.includes(actor.id),
        createdAt: n.createdAt.toISOString(),
      }));
  }

  const store = readFallbackStore();
  return store.notifications
    .filter((n) => filterFn(n))
    .slice(0, 20)
    .map((n) => ({
      id: n.id,
      title: n.title,
      message: n.message,
      type: n.type,
      incidentId: n.incidentId,
      incidentCode: n.incidentCode,
      targetRole: n.targetRole,
      targetUserId: n.targetUserId,
      targetDepotId: n.targetDepotId,
      targetTeamId: n.targetTeamId,
      read: n.readByUserIds.includes(actor.id),
      createdAt: n.createdAt,
    }));
}

export async function markNotificationsRead(
  userId: string,
  notificationId?: string
): Promise<void> {
  const mode = await resolveStorageMode();
  if (mode === "postgres") {
    const targets = notificationId
      ? await prisma.notification.findMany({ where: { id: notificationId } })
      : await prisma.notification.findMany({ take: 50 });
    for (const n of targets) {
      if (!n.readByUserIds.includes(userId)) {
        await prisma.notification.update({
          where: { id: n.id },
          data: { readByUserIds: { push: userId } },
        });
      }
    }
    return;
  }

  const store = readFallbackStore();
  for (const n of store.notifications) {
    if (!notificationId || n.id === notificationId) {
      if (!n.readByUserIds.includes(userId)) {
        n.readByUserIds.push(userId);
      }
    }
  }
  writeFallbackStore(store);
}
