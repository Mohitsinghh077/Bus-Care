export type UserRole =
  | "PASSENGER"
  | "TRANSPORT_OFFICER"
  | "DEPOT_MANAGER"
  | "RESPONSE_TEAM"
  | "SUPER_ADMIN";

export type IncidentStatus =
  | "SAVED_OFFLINE"
  | "RECEIVED"
  | "UNDER_REVIEW"
  | "VERIFIED"
  | "ASSIGNED_TO_DEPOT"
  | "TEAM_ASSIGNED"
  | "ASSISTANCE_DISPATCHED"
  | "RESOLVED"
  | "REJECTED";

export type ServerIncidentStatus = Exclude<IncidentStatus, "SAVED_OFFLINE">;

export type IncidentPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type SyncStatus =
  | "PENDING"
  | "PENDING_SYNC"
  | "UPLOADING"
  | "SYNCED"
  | "FAILED";

export function isUnsyncedStatus(status: SyncStatus | string | undefined): boolean {
  return status !== "SYNCED";
}

export const WORKFLOW_STATUSES: IncidentStatus[] = [
  "RECEIVED",
  "UNDER_REVIEW",
  "VERIFIED",
  "ASSIGNED_TO_DEPOT",
  "TEAM_ASSIGNED",
  "ASSISTANCE_DISPATCHED",
  "RESOLVED",
  "REJECTED",
];

export const EMERGENCY_TYPES = [
  "Bus Breakdown",
  "Engine Failure",
  "Accident",
  "Medical Emergency",
  "Other",
] as const;

export type EmergencyType = (typeof EMERGENCY_TYPES)[number];

export interface TransportDepartmentDTO {
  id: string;
  name: string;
  code: string;
  region: string;
  hotline: string;
  isSimulated: boolean;
  createdAt: string;
}

export interface DepotDTO {
  id: string;
  name: string;
  code: string;
  city: string;
  address: string;
  departmentId: string;
  createdAt: string;
}

export interface ResponseTeamDTO {
  id: string;
  name: string;
  code: string;
  vehicleNumber: string;
  contactPhone: string;
  specialty: string;
  status: string;
  depotId: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  isActive?: boolean;
  isDemo?: boolean;
  departmentId?: string | null;
  depotId?: string | null;
  responseTeamId?: string | null;
  createdAt: string;
}

export interface IncidentActivityDTO {
  id: string;
  incidentId: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  fromStatus: IncidentStatus | null;
  toStatus: IncidentStatus;
  notes: string | null;
  createdAt: string;
}

export interface IncidentAssignmentDTO {
  id: string;
  incidentId: string;
  assignedById: string;
  assignedByName?: string | null;
  departmentId: string | null;
  depotId: string | null;
  depotName?: string | null;
  responseTeamId: string | null;
  responseTeamName?: string | null;
  notes: string | null;
  createdAt: string;
}

export interface NotificationDTO {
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
  read: boolean;
  createdAt: string;
}

export interface IncidentDTO {
  id: string;
  incidentCode: string;
  userId: string | null;
  userName?: string | null;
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
  priority: IncidentPriority;
  status: IncidentStatus;
  syncStatus: SyncStatus;
  escalated: boolean;
  departmentId: string | null;
  departmentName?: string | null;
  depotId: string | null;
  depotName?: string | null;
  responseTeamId: string | null;
  responseTeamName?: string | null;
  activities?: IncidentActivityDTO[];
  assignments?: IncidentAssignmentDTO[];
  createdAt: string;
  updatedAt: string;
  receivedAt?: string | null;
  syncedAt?: string | null;
  retryCount?: number;
  lastError?: string | null;
  localOnly?: boolean;
}

export interface IncidentInput {
  incidentCode?: string;
  userId?: string | null;
  clientCreatedAt?: string | null;
  busNumber?: string | null;
  routeNumber?: string | null;
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  locationAccuracy?: number | null;
  locationCapturedAt?: string | null;
  emergencyType: string;
  description: string;
  passengerCount?: number | null;
  contactNumber: string;
}

export function normalizeUserRole(role: string): UserRole {
  if (role === "USER") return "PASSENGER";
  if (role === "ADMIN") return "SUPER_ADMIN";
  if (
    role === "PASSENGER" ||
    role === "TRANSPORT_OFFICER" ||
    role === "DEPOT_MANAGER" ||
    role === "RESPONSE_TEAM" ||
    role === "SUPER_ADMIN"
  ) {
    return role;
  }
  return "PASSENGER";
}

export function normalizeIncidentStatus(status: string): ServerIncidentStatus {
  if (status === "PENDING" || status === "SAVED_OFFLINE") return "RECEIVED";
  if (status === "IN_PROGRESS") return "ASSISTANCE_DISPATCHED";
  if (
    status !== "SAVED_OFFLINE" &&
    WORKFLOW_STATUSES.includes(status as IncidentStatus)
  ) {
    return status as ServerIncidentStatus;
  }
  return "RECEIVED";
}

export function derivePriorityFromEmergencyType(
  emergencyType: string
): IncidentPriority {
  const lower = emergencyType.toLowerCase();
  if (lower.includes("medical") || lower.includes("accident")) {
    return "CRITICAL";
  }
  if (lower.includes("engine")) {
    return "HIGH";
  }
  if (lower.includes("breakdown")) {
    return "MEDIUM";
  }
  return "MEDIUM";
}

export function getHomeRouteForRole(role: UserRole): string {
  switch (role) {
    case "TRANSPORT_OFFICER":
      return "/transport/dashboard";
    case "DEPOT_MANAGER":
      return "/depot/dashboard";
    case "RESPONSE_TEAM":
      return "/response/dashboard";
    case "SUPER_ADMIN":
      return "/admin";
    case "PASSENGER":
    default:
      return "/dashboard";
  }
}

export function formatStatusLabel(status: IncidentStatus): string {
  return status
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function generateIncidentUUID(): string {
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.getRandomValues === "function"
  ) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function generateIncidentCode(): string {
  return generateIncidentUUID();
}

export function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(isoDate).toLocaleDateString();
}
