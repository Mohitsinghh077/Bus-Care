export type UserRole =
  | "PASSENGER"
  | "TRANSPORT_OFFICER"
  | "DEPOT_MANAGER"
  | "RESPONSE_TEAM"
  | "SUPER_ADMIN";

export type IncidentStatus =
  | "RECEIVED"
  | "UNDER_REVIEW"
  | "VERIFIED"
  | "ASSIGNED_TO_DEPOT"
  | "TEAM_ASSIGNED"
  | "ASSISTANCE_DISPATCHED"
  | "RESOLVED"
  | "REJECTED";

export type IncidentPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type SyncStatus = "PENDING_SYNC" | "SYNCED";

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
  localOnly?: boolean;
}

export interface IncidentInput {
  incidentCode?: string;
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

export function normalizeIncidentStatus(status: string): IncidentStatus {
  if (status === "PENDING") return "RECEIVED";
  if (status === "IN_PROGRESS") return "ASSISTANCE_DISPATCHED";
  if (WORKFLOW_STATUSES.includes(status as IncidentStatus)) {
    return status as IncidentStatus;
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

export function generateIncidentCode(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  const num = String(Math.floor(100 + Math.random() * 900));
  return `INC-${yyyy}${mm}${dd}-${num}${rand}`;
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
