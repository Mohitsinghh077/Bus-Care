"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Truck,
} from "lucide-react";
import type {
  IncidentDTO,
  IncidentStatus,
  ResponseTeamDTO,
} from "@/lib/types";
import { useBusCare } from "@/components/providers/BusCareProvider";
import {
  IncidentPriorityBadge,
  IncidentStatusBadge,
} from "@/components/ui/StatusBadge";
import { IncidentMap } from "@/components/transport/IncidentMap";

interface Props {
  team: ResponseTeamDTO | null;
  initialIncidents: IncidentDTO[];
}

export function ResponseDashboardClient({ team, initialIncidents }: Props) {
  const { isOnline, showToast } = useBusCare();
  const [incidents, setIncidents] = useState<IncidentDTO[]>(initialIncidents);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialIncidents[0]?.id ?? null
  );
  const [notesByIncident, setNotesByIncident] = useState<
    Record<string, string>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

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

  async function handleStatusUpdate(
    inc: IncidentDTO,
    status: IncidentStatus,
    actionLabel: string,
    defaultNote: string
  ) {
    setBusyId(inc.id);
    const note = notesByIncident[inc.id]?.trim() || defaultNote;
    try {
      const res = await fetch(`/api/incidents/${inc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          notes: note,
          actionLabel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast({
          type: "error",
          title: "Update Failed",
          message: data.error || "Unable to update dispatch status.",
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
        title: actionLabel,
        message: `${inc.incidentCode} status updated.`,
      });
    } catch {
      showToast({
        type: "error",
        title: "Network Error",
        message: "Failed to contact server.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-[#101C35] text-white p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-semibold text-sky-200">
              <Truck className="h-3.5 w-3.5 text-[#FF6B35]" />
              {team
                ? `${team.name} • ${team.vehicleNumber}`
                : "Response & Rescue Dispatch"}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Field Response Team Console
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Navigate directly to emergency GPS coordinates, update arrival &amp;
              dispatch status, and confirm passenger assistance completion.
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
            Refresh Missions
          </button>
        </div>
      </div>

      <IncidentMap
        incidents={incidents}
        selectedId={selectedId}
        onSelectIncident={(inc) => setSelectedId(inc.id)}
      />

      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-extrabold text-[#101C35]">
            Assigned Rescue &amp; Breakdown Missions ({incidents.length})
          </h2>
        </div>

        {incidents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No missions are currently assigned to your response team.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {incidents.map((inc) => {
              const busy = busyId === inc.id;
              const note = notesByIncident[inc.id] || "";
              const navUrl =
                typeof inc.latitude === "number" &&
                typeof inc.longitude === "number"
                  ? `https://www.google.com/maps/search/?api=1&query=${inc.latitude},${inc.longitude}`
                  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      inc.location
                    )}`;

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
                        <span className="text-xs font-semibold text-slate-700">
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
                        {typeof inc.latitude === "number" &&
                        typeof inc.longitude === "number" ? (
                          <span className="font-mono text-slate-500">
                            {inc.latitude.toFixed(6)}, {inc.longitude.toFixed(6)}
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
                              placeholder="Field status or ETA note..."
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-[#101C35]"
                            />

                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={
                                  busy ||
                                  inc.status === "ASSISTANCE_DISPATCHED"
                                }
                                onClick={() =>
                                  handleStatusUpdate(
                                    inc,
                                    "ASSISTANCE_DISPATCHED",
                                    "Assistance Dispatched",
                                    "Rescue vehicle departed and en route to passenger GPS."
                                  )
                                }
                                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white"
                              >
                                <Truck className="h-3.5 w-3.5" />
                                Dispatched / En Route
                              </button>

                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleStatusUpdate(
                                    inc,
                                    "RESOLVED",
                                    "Assistance Completed",
                                    "Emergency resolved and passengers assisted on-site."
                                  )
                                }
                                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Mark Resolved
                              </button>
                            </div>
                          </>
                        )}

                      <div className="flex gap-2">
                        <a
                          href={navUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF6B35] hover:bg-[#e55a27] px-3 py-2 text-xs font-semibold text-white"
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          Open GPS Route
                        </a>
                        <Link
                          href={`/transport/incidents/${inc.id}`}
                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-[#101C35]"
                        >
                          Details
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </div>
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
