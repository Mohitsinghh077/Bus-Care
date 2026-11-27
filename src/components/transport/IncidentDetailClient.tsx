"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowLeft,
  Building2,
  Bus,
  CheckCircle2,
  MapPin,
  Phone,
  ShieldCheck,
  Truck,
  XCircle,
} from "lucide-react";
import type {
  DepotDTO,
  IncidentDTO,
  IncidentStatus,
  ResponseTeamDTO,
  UserRole,
} from "@/lib/types";
import { getHomeRouteForRole } from "@/lib/types";
import { useBusCare } from "@/components/providers/BusCareProvider";
import {
  IncidentPriorityBadge,
  IncidentStatusBadge,
  SyncStatusBadge,
} from "@/components/ui/StatusBadge";
import { IncidentMap } from "@/components/transport/IncidentMap";
import {
  IncidentTimeline,
  IncidentWorkflowStepper,
} from "@/components/transport/IncidentTimeline";

interface Props {
  initialIncident: IncidentDTO;
  actorRole: UserRole;
  depots: DepotDTO[];
  responseTeams: ResponseTeamDTO[];
}

export function IncidentDetailClient({
  initialIncident,
  actorRole,
  depots,
  responseTeams,
}: Props) {
  const { showToast } = useBusCare();
  const [incident, setIncident] = useState<IncidentDTO>(initialIncident);
  const [busNumber, setBusNumber] = useState(initialIncident.busNumber || "");
  const [depotId, setDepotId] = useState(
    initialIncident.depotId || depots[0]?.id || ""
  );
  const [teamId, setTeamId] = useState(
    initialIncident.responseTeamId ||
      responseTeams.find((t) => t.depotId === initialIncident.depotId)?.id ||
      responseTeams[0]?.id ||
      ""
  );
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const visibleTeams = incident.depotId
    ? responseTeams.filter((t) => t.depotId === incident.depotId)
    : responseTeams;

  async function applyTransition(payload: {
    status?: IncidentStatus;
    depotId?: string | null;
    responseTeamId?: string | null;
    escalated?: boolean;
    priority?: string;
    busNumber?: string;
    notes?: string;
    actionLabel?: string;
  }) {
    setBusy(true);
    try {
      const res = await fetch(`/api/incidents/${incident.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast({
          type: "error",
          title: "Update Denied",
          message: data.error || "Unable to update incident.",
        });
        return;
      }

      if (data.incident) {
        setIncident(data.incident);
      }
      setNotes("");
      showToast({
        type: "success",
        title: "Incident Updated",
        message: `${incident.incidentCode} synchronized.`,
      });
    } catch {
      showToast({
        type: "error",
        title: "Network Error",
        message: "Failed to save workflow update.",
      });
    } finally {
      setBusy(false);
    }
  }

  const backHref = getHomeRouteForRole(actorRole);

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#101C35] hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Portal
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <IncidentStatusBadge status={incident.status} />
          <IncidentPriorityBadge
            priority={incident.priority}
            escalated={incident.escalated}
          />
          <SyncStatusBadge syncStatus={incident.syncStatus} />
        </div>
      </div>

      {/* Incident Header Card */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-slate-400">
              Incident Identifier
            </p>
            <h1 className="mt-1 font-mono text-2xl font-extrabold text-[#101C35]">
              {incident.incidentCode}
            </h1>
            <p className="mt-1 text-sm font-medium text-slate-600">
              {incident.emergencyType} • Reported{" "}
              {new Date(incident.createdAt).toLocaleString()}
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs space-y-1">
            <p className="text-slate-500">
              Passenger:{" "}
              <strong className="text-[#101C35]">
                {incident.userName || "Anonymous Guest"}
              </strong>
            </p>
            <p className="inline-flex items-center gap-1.5 font-semibold text-[#101C35]">
              <Phone className="h-3.5 w-3.5 text-[#FF6B35]" />
              {incident.contactNumber}
            </p>
          </div>
        </div>

        <IncidentWorkflowStepper currentStatus={incident.status} />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Original GPS &amp; Location
            </span>
            <p className="flex items-start gap-2 font-semibold text-[#101C35]">
              <MapPin className="h-4 w-4 text-[#FF6B35] shrink-0 mt-0.5" />
              {incident.location}
            </p>
            <p className="font-mono text-xs text-slate-600 pl-6">
              {typeof incident.latitude === "number" &&
              typeof incident.longitude === "number"
                ? `Lat ${incident.latitude.toFixed(6)}, Lng ${incident.longitude.toFixed(6)}`
                : "Exact GPS coordinates not available"}
            </p>
            {(typeof incident.locationAccuracy === "number" ||
              incident.locationCapturedAt) && (
              <p className="font-mono text-[11px] text-slate-500 pl-6">
                {typeof incident.locationAccuracy === "number"
                  ? `Accuracy: ±${incident.locationAccuracy}m`
                  : ""}
                {typeof incident.locationAccuracy === "number" &&
                incident.locationCapturedAt
                  ? " • "
                  : ""}
                {incident.locationCapturedAt
                  ? `GPS Time: ${new Date(
                      incident.locationCapturedAt
                    ).toLocaleString()}`
                  : ""}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Emergency Description
            </span>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              {incident.description}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Assignment Status
            </span>
            <p>
              <span className="text-slate-500">Department:</span>{" "}
              <strong className="text-[#101C35]">
                {incident.departmentName || "State Road Transport Cell"}
              </strong>
            </p>
            <p>
              <span className="text-slate-500">Depot:</span>{" "}
              <strong className="text-[#101C35]">
                {incident.depotName || "Unassigned"}
              </strong>
            </p>
            <p>
              <span className="text-slate-500">Response Team:</span>{" "}
              <strong className="text-[#101C35]">
                {incident.responseTeamName || "Unassigned"}
              </strong>
            </p>
          </div>
        </div>
      </div>

      {/* Role-Scoped Dispatch & Action Panel */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h2 className="text-base font-extrabold text-[#101C35]">
          Dispatch &amp; Workflow Actions
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Response / Verification Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add verification findings, dispatch instructions, or on-site resolution notes..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-[#101C35] focus:bg-white focus:border-[#FF6B35] focus:outline-none"
            />
          </div>

          {(actorRole === "TRANSPORT_OFFICER" || actorRole === "SUPER_ADMIN") && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Bus Registration Number (Officer Reference)
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Bus className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={busNumber}
                    onChange={(e) => setBusNumber(e.target.value)}
                    placeholder="e.g. PB-08-EX-4412"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm text-[#101C35]"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    applyTransition({
                      busNumber: busNumber.trim(),
                      notes: notes || "Updated bus registration reference.",
                      actionLabel: "Updated Bus Registration",
                    })
                  }
                  className="rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 px-3.5 py-2 text-xs font-semibold text-[#101C35]"
                >
                  Save Bus No.
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Transport Officer / Super Admin Actions */}
        {(actorRole === "TRANSPORT_OFFICER" || actorRole === "SUPER_ADMIN") && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                applyTransition({
                  status: "UNDER_REVIEW",
                  notes: notes || "Marked under review by Transport Officer.",
                  actionLabel: "Incident Marked Under Review",
                })
              }
              className="rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 px-3.5 py-2 text-xs font-semibold text-amber-800"
            >
              Mark Under Review
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                applyTransition({
                  status: "VERIFIED",
                  notes: notes || "Incident verified by Transport Officer.",
                  actionLabel: "Incident Verified",
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Verify Incident
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                applyTransition({
                  escalated: true,
                  priority: "CRITICAL",
                  notes: notes || "Escalated to Critical Priority.",
                  actionLabel: "Incident Escalated",
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-3.5 py-2 text-xs font-semibold text-rose-700"
            >
              <AlertOctagon className="h-3.5 w-3.5" />
              Escalate Emergency
            </button>

            <div className="flex items-center gap-2">
              <select
                value={depotId}
                onChange={(e) => setDepotId(e.target.value)}
                aria-label="Choose Depot"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#101C35]"
              >
                {depots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.city})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !depotId}
                onClick={() =>
                  applyTransition({
                    status: "ASSIGNED_TO_DEPOT",
                    depotId,
                    notes: notes || "Assigned to concerned bus depot.",
                    actionLabel: "Assigned to Depot",
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B35] hover:bg-[#e85a27] px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Building2 className="h-3.5 w-3.5" />
                Assign Depot
              </button>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                applyTransition({
                  status: "REJECTED",
                  notes: notes || "Closed as duplicate/invalid report.",
                  actionLabel: "Incident Rejected",
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700"
            >
              <XCircle className="h-3.5 w-3.5" />
              Reject
            </button>
          </div>
        )}

        {/* Depot Manager / Super Admin Actions */}
        {(actorRole === "DEPOT_MANAGER" || actorRole === "SUPER_ADMIN") && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
            <select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              aria-label="Choose Response Team"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#101C35]"
            >
              {visibleTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.vehicleNumber})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !teamId}
              onClick={() =>
                applyTransition({
                  status: "TEAM_ASSIGNED",
                  responseTeamId: teamId,
                  notes: notes || "Response mechanic/team assigned by Depot Manager.",
                  actionLabel: "Response Team Assigned",
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Truck className="h-3.5 w-3.5" />
              Assign Response Team
            </button>
          </div>
        )}

        {/* Response Team / Depot Manager / Super Admin Field Updates */}
        {(actorRole === "RESPONSE_TEAM" ||
          actorRole === "DEPOT_MANAGER" ||
          actorRole === "SUPER_ADMIN") && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                applyTransition({
                  status: "ASSISTANCE_DISPATCHED",
                  notes:
                    notes ||
                    "Emergency rescue unit dispatched and en route to coordinates.",
                  actionLabel: "Assistance Dispatched",
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 px-4 py-2 text-xs font-semibold text-white"
            >
              <Truck className="h-3.5 w-3.5" />
              Mark Assistance Dispatched
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                applyTransition({
                  status: "RESOLVED",
                  notes:
                    notes ||
                    "On-site assistance completed and passengers confirmed safe.",
                  actionLabel: "Incident Resolved",
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Mark Incident Resolved
            </button>
          </div>
        )}
      </div>

      {/* Interactive GPS Map & Complete Audit Timeline */}
      <IncidentMap incidents={[incident]} selectedId={incident.id} />
      <IncidentTimeline activities={incident.activities} />
    </div>
  );
}
