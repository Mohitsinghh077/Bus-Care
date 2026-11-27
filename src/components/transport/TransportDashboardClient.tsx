"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Flame,
  MapPin,
  Phone,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Truck,
} from "lucide-react";
import type {
  DepotDTO,
  IncidentDTO,
  IncidentStatus,
  ResponseTeamDTO,
  TransportDepartmentDTO,
} from "@/lib/types";
import { useBusCare } from "@/components/providers/BusCareProvider";
import {
  IncidentPriorityBadge,
  IncidentStatusBadge,
  SyncStatusBadge,
} from "@/components/ui/StatusBadge";
import { IncidentMap } from "@/components/transport/IncidentMap";

interface Props {
  initialIncidents: IncidentDTO[];
  departments: TransportDepartmentDTO[];
  depots: DepotDTO[];
  responseTeams: ResponseTeamDTO[];
}

export function TransportDashboardClient({
  initialIncidents,
  departments,
  depots,
}: Props) {
  const { isOnline, showToast } = useBusCare();
  const [incidents, setIncidents] = useState<IncidentDTO[]>(initialIncidents);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialIncidents[0]?.id ?? null
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [refreshing, setRefreshing] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [depotChoiceByIncident, setDepotChoiceByIncident] = useState<
    Record<string, string>
  >({});

  const dept = departments[0];

  const fetchLatest = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    try {
      const res = await fetch("/api/incidents", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.incidents)) {
        setIncidents(data.incidents);
      }
    } catch {
      // keep existing state if transient error
    }
  }, []);

  useEffect(() => {
    let active = true;
    const poll = setInterval(() => {
      if (active) void fetchLatest();
    }, 10000);

    let es: EventSource | null = null;
    if (typeof EventSource !== "undefined" && isOnline) {
      es = new EventSource("/api/events/stream");
      es.addEventListener("incident:created", (evt) => {
        if (!active) return;
        void fetchLatest();
        try {
          const parsed = JSON.parse((evt as MessageEvent).data);
          showToast({
            type: "error",
            title: "New Incoming SOS Received!",
            message: `Incident ${parsed.incidentCode || ""} arrived in Transport Portal.`,
          });
        } catch {
          showToast({
            type: "error",
            title: "New Incoming SOS Received!",
            message: "A new passenger emergency report arrived.",
          });
        }
      });
      es.addEventListener("incident:updated", () => {
        if (active) void fetchLatest();
      });
    }

    return () => {
      active = false;
      clearInterval(poll);
      es?.close();
    };
  }, [fetchLatest, isOnline, showToast]);

  const metrics = useMemo(() => {
    const total = incidents.length;
    const newIncoming = incidents.filter((i) => i.status === "RECEIVED").length;
    const active = incidents.filter(
      (i) => i.status !== "RESOLVED" && i.status !== "REJECTED"
    ).length;
    const assigned = incidents.filter(
      (i) =>
        i.status === "ASSIGNED_TO_DEPOT" || i.status === "TEAM_ASSIGNED"
    ).length;
    const dispatched = incidents.filter(
      (i) => i.status === "ASSISTANCE_DISPATCHED"
    ).length;
    const resolved = incidents.filter((i) => i.status === "RESOLVED").length;

    return { total, newIncoming, active, assigned, dispatched, resolved };
  }, [incidents]);

  const filteredIncidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return incidents.filter((inc) => {
      if (statusFilter !== "ALL" && inc.status !== statusFilter) return false;
      if (priorityFilter !== "ALL" && inc.priority !== priorityFilter)
        return false;
      if (typeFilter !== "ALL" && inc.emergencyType !== typeFilter)
        return false;
      if (q) {
        const hay = [
          inc.incidentCode,
          inc.busNumber || "",
          inc.contactNumber,
          inc.location,
          inc.description,
          inc.emergencyType,
          inc.depotName || "",
          inc.responseTeamName || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [incidents, search, statusFilter, priorityFilter, typeFilter]);

  async function runOfficerAction(
    incident: IncidentDTO,
    payload: {
      status?: IncidentStatus;
      depotId?: string | null;
      escalated?: boolean;
      priority?: string;
      notes?: string;
      actionLabel?: string;
    },
    successTitle: string
  ) {
    setActionBusyId(incident.id);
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
          title: "Action Failed",
          message: data.error || "Could not update incident.",
        });
        return;
      }

      if (data.incident) {
        setIncidents((prev) =>
          prev.map((item) =>
            item.id === data.incident.id ? data.incident : item
          )
        );
      }
      showToast({
        type: "success",
        title: successTitle,
        message: `Updated ${incident.incidentCode}`,
      });
    } catch {
      showToast({
        type: "error",
        title: "Network Error",
        message: "Could not reach BusCare server.",
      });
    } finally {
      setActionBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-3xl bg-[#101C35] text-white p-6 shadow-xl relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-semibold text-orange-200">
              <Radio className="h-3.5 w-3.5 text-[#FF6B4A] animate-pulse" />
              {dept ? dept.name : "Transport Department Command Portal"}
              <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-white">
                Simulated Dept Integration
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Transport Department SOS Receiver
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Primary command hub receiving verified &amp; synced passenger SOS
              alerts with exact GPS coordinates. Verify emergencies, escalate
              critical threats, and dispatch regional bus depots.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                setRefreshing(true);
                await fetchLatest();
                setRefreshing(false);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 px-4 py-2.5 text-xs font-semibold text-white transition-colors"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh Feed
            </button>
            <Link
              href="/report"
              className="inline-flex items-center gap-2 rounded-xl bg-[#FF6B35] hover:bg-[#e85a27] px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition-colors"
            >
              <Siren className="h-4 w-4" />
              Submit Test SOS
            </Link>
          </div>
        </div>
      </div>

      {/* 6 Required KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Total SOS Reports
            </span>
            <ClipboardCheck className="h-4 w-4 text-[#101C35]" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-[#101C35]">
            {metrics.total}
          </p>
        </div>

        <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-700">
              New Incoming SOS
            </span>
            <ShieldAlert className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-rose-700">
            {metrics.newIncoming}
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-800">
              Active Incidents
            </span>
            <Flame className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-amber-800">
            {metrics.active}
          </p>
        </div>

        <div className="rounded-2xl border border-orange-200 bg-orange-50/50 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-orange-800">
              Assigned Incidents
            </span>
            <Building2 className="h-4 w-4 text-[#FF6B35]" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-orange-800">
            {metrics.assigned}
          </p>
        </div>

        <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-800">
              Assistance Dispatched
            </span>
            <Truck className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-sky-800">
            {metrics.dispatched}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800">
              Resolved Incidents
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-emerald-800">
            {metrics.resolved}
          </p>
        </div>
      </div>

      {/* Live Map Section */}
      <IncidentMap
        incidents={filteredIncidents}
        selectedId={selectedId}
        onSelectIncident={(inc) => setSelectedId(inc.id)}
      />

      {/* Filters Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Incident ID, phone, bus reg, location, depot..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm text-[#101C35] focus:bg-white focus:border-[#FF6B35] focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#101C35] focus:border-[#FF6B35] focus:outline-none"
          >
            <option value="ALL">All Workflow Statuses</option>
            <option value="RECEIVED">Received SOS</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="VERIFIED">Verified</option>
            <option value="ASSIGNED_TO_DEPOT">Assigned to Depot</option>
            <option value="TEAM_ASSIGNED">Team Assigned</option>
            <option value="ASSISTANCE_DISPATCHED">Assistance Dispatched</option>
            <option value="RESOLVED">Resolved</option>
            <option value="REJECTED">Rejected</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="Filter by priority"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#101C35] focus:border-[#FF6B35] focus:outline-none"
          >
            <option value="ALL">All Priorities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by emergency type"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#101C35] focus:border-[#FF6B35] focus:outline-none"
          >
            <option value="ALL">All Emergency Types</option>
            <option value="Medical Emergency">Medical Emergency</option>
            <option value="Accident">Accident</option>
            <option value="Engine Failure">Engine Failure</option>
            <option value="Bus Breakdown">Bus Breakdown</option>
            <option value="Other">Other</option>
          </select>
        </div>
      </div>

      {/* Incoming SOS Table / Cards */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-extrabold text-[#101C35]">
              Incoming SOS Queue ({filteredIncidents.length})
            </h2>
            <p className="text-xs text-slate-500">
              Click any incident to focus it on the map, assign a depot, or
              inspect the complete audit timeline.
            </p>
          </div>
        </div>

        {filteredIncidents.length === 0 ? (
          <div className="p-10 text-center text-slate-500 text-sm">
            No SOS incidents match your current filters.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredIncidents.map((inc) => {
              const isSelected = selectedId === inc.id;
              const selectedDepot =
                depotChoiceByIncident[inc.id] ??
                inc.depotId ??
                depots[0]?.id ??
                "";
              const busy = actionBusyId === inc.id;

              return (
                <div
                  key={inc.id}
                  onClick={() => setSelectedId(inc.id)}
                  className={`p-5 transition-colors cursor-pointer ${
                    isSelected ? "bg-orange-50/35" : "hover:bg-slate-50/70"
                  }`}
                >
                  <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
                    {/* Left Information Grid covering all 10 required fields */}
                    <div className="space-y-3 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-[#101C35]">
                          {inc.incidentCode}
                        </span>
                        <IncidentStatusBadge status={inc.status} />
                        <IncidentPriorityBadge
                          priority={inc.priority}
                          escalated={inc.escalated}
                        />
                        <SyncStatusBadge syncStatus={inc.syncStatus} />
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                          {inc.emergencyType}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                        <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                          <span className="block text-[10px] font-bold uppercase text-slate-400">
                            Bus Registration No.
                          </span>
                          <span className="font-semibold text-[#101C35]">
                            {inc.busNumber || "Not specified"}
                          </span>
                        </div>

                        <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                          <span className="block text-[10px] font-bold uppercase text-slate-400">
                            Passenger Contact
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#101C35]">
                            <Phone className="h-3 w-3 text-[#FF6B35]" />
                            {inc.contactNumber}
                          </span>
                        </div>

                        <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                          <span className="block text-[10px] font-bold uppercase text-slate-400">
                            GPS Latitude / Longitude
                          </span>
                          <span className="font-mono font-semibold text-[#101C35]">
                            {typeof inc.latitude === "number" &&
                            typeof inc.longitude === "number"
                              ? `${inc.latitude.toFixed(6)}, ${inc.longitude.toFixed(6)}`
                              : "GPS unavailable"}
                          </span>
                        </div>

                        <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                          <span className="block text-[10px] font-bold uppercase text-slate-400">
                            Submitted Date &amp; Time
                          </span>
                          <span className="font-semibold text-[#101C35]">
                            {new Date(inc.createdAt).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200/80 bg-white p-3 space-y-1.5">
                        <div className="flex items-start gap-2 text-xs">
                          <MapPin className="h-4 w-4 text-[#FF6B35] shrink-0 mt-0.5" />
                          <span className="font-semibold text-[#101C35]">
                            {inc.location}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 pl-6">
                          {inc.description}
                        </p>
                        {(inc.depotName || inc.responseTeamName) && (
                          <div className="pl-6 pt-1 flex flex-wrap gap-3 text-[11px] font-semibold text-slate-600">
                            {inc.depotName ? (
                              <span className="inline-flex items-center gap-1 text-orange-700">
                                <Building2 className="h-3.5 w-3.5" />
                                Depot: {inc.depotName}
                              </span>
                            ) : null}
                            {inc.responseTeamName ? (
                              <span className="inline-flex items-center gap-1 text-sky-700">
                                <Truck className="h-3.5 w-3.5" />
                                Team: {inc.responseTeamName}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right Controls */}
                    <div
                      className="xl:w-72 shrink-0 flex flex-col gap-2.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex flex-wrap gap-2">
                        {(inc.status === "RECEIVED" ||
                          inc.status === "UNDER_REVIEW") && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              runOfficerAction(
                                inc,
                                {
                                  status: "VERIFIED",
                                  actionLabel: "Incident Verified by Officer",
                                  notes:
                                    "Emergency details verified by Transport Department.",
                                },
                                "Incident Verified"
                              )
                            }
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white transition-colors"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Verify Incident
                          </button>
                        )}

                        {!inc.escalated &&
                          inc.status !== "RESOLVED" &&
                          inc.status !== "REJECTED" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                runOfficerAction(
                                  inc,
                                  {
                                    escalated: true,
                                    priority: "CRITICAL",
                                    actionLabel:
                                      "Incident Escalated to Priority 1",
                                    notes:
                                      "Escalated by Transport Officer for immediate priority dispatch.",
                                  },
                                  "Incident Escalated"
                                )
                              }
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-rose-700 transition-colors"
                            >
                              <AlertOctagon className="h-3.5 w-3.5" />
                              Escalate
                            </button>
                          )}
                      </div>

                      {inc.status !== "RESOLVED" &&
                        inc.status !== "REJECTED" && (
                          <div className="flex gap-2">
                            <select
                              value={selectedDepot}
                              onChange={(e) =>
                                setDepotChoiceByIncident((prev) => ({
                                  ...prev,
                                  [inc.id]: e.target.value,
                                }))
                              }
                              aria-label="Select depot"
                              className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-[#101C35]"
                            >
                              {depots.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.name} ({d.city})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={busy || !selectedDepot}
                              onClick={() =>
                                runOfficerAction(
                                  inc,
                                  {
                                    status: "ASSIGNED_TO_DEPOT",
                                    depotId: selectedDepot,
                                    actionLabel: "Assigned to Depot",
                                    notes: "Dispatched to depot manager queue.",
                                  },
                                  "Assigned to Depot"
                                )
                              }
                              className="rounded-xl bg-[#FF6B35] hover:bg-[#e55a27] disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white shrink-0 transition-colors"
                            >
                              Assign Depot
                            </button>
                          </div>
                        )}

                      <Link
                        href={`/transport/incidents/${inc.id}`}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-[#101C35] transition-colors"
                      >
                        Full Details &amp; Timeline
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
