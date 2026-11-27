"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Phone,
  RefreshCw,
  Truck,
  Users,
  Wrench,
} from "lucide-react";
import type {
  DepotDTO,
  IncidentDTO,
  IncidentStatus,
  PublicUser,
  ResponseTeamDTO,
} from "@/lib/types";
import { useBusCare } from "@/components/providers/BusCareProvider";
import {
  IncidentPriorityBadge,
  IncidentStatusBadge,
} from "@/components/ui/StatusBadge";
import { IncidentMap } from "@/components/transport/IncidentMap";

interface Props {
  user: PublicUser;
  depot: DepotDTO | null;
  responseTeams: ResponseTeamDTO[];
  initialIncidents: IncidentDTO[];
}

export function DepotDashboardClient({
  user,
  depot,
  responseTeams,
  initialIncidents,
}: Props) {
  const { isOnline, showToast } = useBusCare();
  const [incidents, setIncidents] = useState<IncidentDTO[]>(initialIncidents);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialIncidents[0]?.id ?? null
  );
  const [teamByIncident, setTeamByIncident] = useState<Record<string, string>>(
    {}
  );
  const [notesByIncident, setNotesByIncident] = useState<
    Record<string, string>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const availableTeams = useMemo(() => {
    if (user.role === "DEPOT_MANAGER" && user.depotId) {
      return responseTeams.filter((t) => t.depotId === user.depotId);
    }
    return responseTeams;
  }, [responseTeams, user]);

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
      // ignore transient errors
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
      const refresh = () => {
        if (active) void fetchLatest();
      };
      es.addEventListener("incident:updated", refresh);
      es.addEventListener("notification:created", refresh);
    }

    return () => {
      active = false;
      clearInterval(poll);
      es?.close();
    };
  }, [fetchLatest, isOnline]);

  async function handleDepotAction(
    inc: IncidentDTO,
    payload: {
      status: IncidentStatus;
      responseTeamId?: string;
      notes?: string;
      actionLabel: string;
    },
    successTitle: string
  ) {
    setBusyId(inc.id);
    try {
      const res = await fetch(`/api/incidents/${inc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast({
          type: "error",
          title: "Depot Action Failed",
          message: data.error || "Unable to update depot incident.",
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
      setNotesByIncident((prev) => ({ ...prev, [inc.id]: "" }));
      showToast({
        type: "success",
        title: successTitle,
        message: `${inc.incidentCode} updated.`,
      });
    } catch {
      showToast({
        type: "error",
        title: "Network Error",
        message: "Failed to save depot assignment.",
      });
    } finally {
      setBusyId(null);
    }
  }

  const awaitingTeam = incidents.filter(
    (i) => i.status === "ASSIGNED_TO_DEPOT"
  ).length;
  const activeDispatch = incidents.filter(
    (i) =>
      i.status === "TEAM_ASSIGNED" || i.status === "ASSISTANCE_DISPATCHED"
  ).length;
  const resolvedCount = incidents.filter((i) => i.status === "RESOLVED").length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-3xl bg-[#101C35] text-white p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-semibold text-orange-200">
              <Building2 className="h-3.5 w-3.5 text-[#FF6B35]" />
              {depot ? `${depot.name} (${depot.code})` : "Regional Depot Portal"}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Depot Manager Operations Console
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Review incidents routed to your depot, assign available mechanic
              &amp; rescue units, and track field assistance completion.
            </p>
          </div>

          <button
            type="button"
            onClick={async () => {
              setRefreshing(true);
              await fetchLatest();
              setRefreshing(false);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 px-4 py-2.5 text-xs font-semibold text-white transition-colors self-start"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh Depot Queue
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-orange-200 bg-orange-50/50 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-orange-800">
              Awaiting Team Assignment
            </span>
            <Wrench className="h-4 w-4 text-[#FF6B35]" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-orange-900">
            {awaitingTeam}
          </p>
        </div>

        <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-800">
              Active Field Teams
            </span>
            <Truck className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-sky-900">
            {activeDispatch}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800">
              Resolved by Depot
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-emerald-900">
            {resolvedCount}
          </p>
        </div>
      </div>

      <IncidentMap
        incidents={incidents}
        selectedId={selectedId}
        onSelectIncident={(inc) => setSelectedId(inc.id)}
      />

      {/* Depot Incident Queue */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-[#101C35]">
              Assigned Depot Incidents ({incidents.length})
            </h2>
            <p className="text-xs text-slate-500">
              {availableTeams.length} response unit(s) available under this
              depot.
            </p>
          </div>
        </div>

        {incidents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No incidents are currently assigned to your depot.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {incidents.map((inc) => {
              const teamsForDepot = responseTeams.filter(
                (t) => !inc.depotId || t.depotId === inc.depotId
              );
              const selectedTeamId =
                teamByIncident[inc.id] ||
                inc.responseTeamId ||
                teamsForDepot[0]?.id ||
                availableTeams[0]?.id ||
                "";
              const note = notesByIncident[inc.id] || "";
              const busy = busyId === inc.id;

              return (
                <div
                  key={inc.id}
                  onClick={() => setSelectedId(inc.id)}
                  className="p-5 hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <div className="flex flex-col lg:flex-row justify-between gap-4">
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-[#101C35]">
                          {inc.incidentCode}
                        </span>
                        <IncidentStatusBadge status={inc.status} />
                        <IncidentPriorityBadge
                          priority={inc.priority}
                          escalated={inc.escalated}
                        />
                        <span className="text-xs font-semibold text-slate-600">
                          {inc.emergencyType}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#101C35]">
                          <MapPin className="h-3.5 w-3.5 text-[#FF6B35]" />
                          {inc.location}
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          {inc.contactNumber}
                        </span>
                        {inc.responseTeamName ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-sky-700">
                            <Users className="h-3.5 w-3.5" />
                            Assigned: {inc.responseTeamName}
                          </span>
                        ) : null}
                      </div>

                      <p className="text-xs text-slate-600">{inc.description}</p>
                    </div>

                    <div
                      className="lg:w-80 shrink-0 space-y-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {inc.status !== "RESOLVED" &&
                        inc.status !== "REJECTED" && (
                          <>
                            <input
                              type="text"
                              value={note}
                              onChange={(e) =>
                                setNotesByIncident((prev) => ({
                                  ...prev,
                                  [inc.id]: e.target.value,
                                }))
                              }
                              placeholder="Optional depot dispatch note..."
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-[#101C35]"
                            />

                            <div className="flex gap-2">
                              <select
                                value={selectedTeamId}
                                onChange={(e) =>
                                  setTeamByIncident((prev) => ({
                                    ...prev,
                                    [inc.id]: e.target.value,
                                  }))
                                }
                                aria-label="Select response team"
                                className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-[#101C35]"
                              >
                                {teamsForDepot.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name} ({t.vehicleNumber})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={busy || !selectedTeamId}
                                onClick={() =>
                                  handleDepotAction(
                                    inc,
                                    {
                                      status: "TEAM_ASSIGNED",
                                      responseTeamId: selectedTeamId,
                                      notes:
                                        note ||
                                        "Response unit assigned by Depot Manager.",
                                      actionLabel: "Response Team Assigned",
                                    },
                                    "Response Team Assigned"
                                  )
                                }
                                className="rounded-xl bg-[#FF6B35] hover:bg-[#e55a27] disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white shrink-0"
                              >
                                Assign Team
                              </button>
                            </div>
                          </>
                        )}

                      <Link
                        href={`/transport/incidents/${inc.id}`}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-[#101C35]"
                      >
                        Inspect Map &amp; Timeline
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
