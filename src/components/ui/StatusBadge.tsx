import React from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Users,
  XCircle,
} from "lucide-react";
import {
  formatStatusLabel,
  type IncidentPriority,
  type IncidentStatus,
  type SyncStatus,
} from "@/lib/types";

export function IncidentStatusBadge({
  status,
}: {
  status: IncidentStatus | string;
}) {
  switch (status) {
    case "SAVED_OFFLINE":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 border border-amber-200">
          <HardDrive className="h-3.5 w-3.5" />
          Saved on Device
        </span>
      );
    case "RECEIVED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 border border-rose-200">
          <ShieldAlert className="h-3.5 w-3.5" />
          Received by Dept
        </span>
      );
    case "UNDER_REVIEW":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 border border-amber-200">
          <Eye className="h-3.5 w-3.5" />
          Under Review
        </span>
      );
    case "VERIFIED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 border border-indigo-200">
          <ShieldCheck className="h-3.5 w-3.5" />
          Verified
        </span>
      );
    case "ASSIGNED_TO_DEPOT":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-700 border border-orange-200">
          <Building2 className="h-3.5 w-3.5" />
          Assigned to Depot
        </span>
      );
    case "TEAM_ASSIGNED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-700 border border-cyan-200">
          <Users className="h-3.5 w-3.5" />
          Team Assigned
        </span>
      );
    case "ASSISTANCE_DISPATCHED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 border border-sky-200">
          <Truck className="h-3.5 w-3.5" />
          Assistance Dispatched
        </span>
      );
    case "RESOLVED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Resolved
        </span>
      );
    case "REJECTED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 border border-slate-200">
          <XCircle className="h-3.5 w-3.5" />
          Rejected
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 border border-amber-200">
          <ShieldAlert className="h-3.5 w-3.5" />
          {formatStatusLabel(status as IncidentStatus)}
        </span>
      );
  }
}

export function IncidentPriorityBadge({
  priority,
  escalated = false,
}: {
  priority: IncidentPriority | string;
  escalated?: boolean;
}) {
  const baseClass =
    priority === "CRITICAL"
      ? "bg-red-600 text-white border-red-700"
      : priority === "HIGH"
      ? "bg-orange-50 text-orange-700 border-orange-200"
      : priority === "MEDIUM"
      ? "bg-amber-50 text-amber-700 border-amber-200"
      : "bg-slate-100 text-slate-700 border-slate-200";

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${baseClass}`}
      >
        {priority === "CRITICAL" ? (
          <Flame className="h-3 w-3" />
        ) : (
          <AlertTriangle className="h-3 w-3" />
        )}
        {priority}
      </span>
      {escalated ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-800">
          Escalated
        </span>
      ) : null}
    </span>
  );
}

export function SyncStatusBadge({
  syncStatus,
  syncing = false,
}: {
  syncStatus: SyncStatus | string;
  syncing?: boolean;
}) {
  if (syncStatus === "SYNCED") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        Received by Transport Department
      </span>
    );
  }
  if (syncStatus === "UPLOADING" || syncing) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600">
        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
        Uploading SOS
      </span>
    );
  }
  if (syncStatus === "FAILED") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        Sync Failed – Retrying
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600">
      <Clock className="h-3.5 w-3.5 shrink-0" />
      Pending Synchronization
    </span>
  );
}
