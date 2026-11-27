"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  Filter,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Siren,
  Users,
  X,
} from "lucide-react";
import { useBusCare } from "@/components/providers/BusCareProvider";
import { mergeServerAndLocalIncidents } from "@/lib/sync-engine";
import {
  IncidentStatusBadge,
  SyncStatusBadge,
} from "@/components/ui/StatusBadge";
import {
  formatRelativeTime,
  formatStatusLabel,
  isUnsyncedStatus,
  WORKFLOW_STATUSES,
  type IncidentDTO,
  type PublicUser,
} from "@/lib/types";
import {
  IncidentTimeline,
  IncidentWorkflowStepper,
} from "@/components/transport/IncidentTimeline";

interface IncidentsClientProps {
  user: PublicUser;
  initialIncidents: IncidentDTO[];
}

const PAGE_SIZE = 6;

export function IncidentsClient({
  user,
  initialIncidents,
}: IncidentsClientProps) {
  const { isOnline, isSyncing, triggerSync } = useBusCare();

  const [incidents, setIncidents] = useState<IncidentDTO[]>(initialIncidents);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [syncFilter, setSyncFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<IncidentDTO | null>(null);

  const loadIncidents = useCallback(async () => {
    setLoading(true);
    try {
      let serverRows = initialIncidents;
      if (navigator.onLine) {
        const res = await fetch("/api/incidents", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.incidents)) {
            serverRows = data.incidents;
          }
        }
      }
      const merged = await mergeServerAndLocalIncidents(serverRows);
      setIncidents(merged);
    } catch {
      const merged = await mergeServerAndLocalIncidents(initialIncidents);
      setIncidents(merged);
    } finally {
      setLoading(false);
    }
  }, [initialIncidents]);

  useEffect(() => {
    let active = true;
    mergeServerAndLocalIncidents(initialIncidents).then((merged) => {
      if (active) setIncidents(merged);
    });
    const handler = () => {
      void loadIncidents();
    };
    window.addEventListener("buscare:queue-updated", handler);

    let es: EventSource | null = null;
    if (typeof EventSource !== "undefined" && isOnline) {
      es = new EventSource("/api/events/stream");
      es.addEventListener("incident:updated", () => {
        if (active) void loadIncidents();
      });
    }

    return () => {
      active = false;
      window.removeEventListener("buscare:queue-updated", handler);
      es?.close();
    };
  }, [initialIncidents, loadIncidents, isOnline]);

  const filtered = useMemo(() => {
    return incidents.filter((inc) => {
      if (statusFilter !== "ALL" && inc.status !== statusFilter) return false;
      if (syncFilter === "PENDING_SYNC" && !isUnsyncedStatus(inc.syncStatus)) {
        return false;
      }
      if (syncFilter === "SYNCED" && inc.syncStatus !== "SYNCED") {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matches =
          inc.incidentCode.toLowerCase().includes(q) ||
          (inc.busNumber || "").toLowerCase().includes(q) ||
          (inc.routeNumber || "").toLowerCase().includes(q) ||
          inc.emergencyType.toLowerCase().includes(q) ||
          inc.location.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [incidents, statusFilter, syncFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#101C35]">
            Incident Tracking
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {user.role === "SUPER_ADMIN" || user.role === "TRANSPORT_OFFICER"
              ? "Tracking all fleet-wide emergency reports and synchronization states"
              : "Track your submitted SOS requests, dispatch assignment, and live updates"}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadIncidents}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#101C35] hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <Link
            href="/report"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B4A] hover:bg-[#f05635] px-4 py-2 text-xs font-semibold text-white shadow-sm"
          >
            <Siren className="h-3.5 w-3.5" />
            New SOS
          </Link>
        </div>
      </div>

      {/* Search & Filter Card */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4.5 w-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by Incident ID, Bus Number, Route, or Location..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-4 py-2.5 text-sm text-[#101C35] focus:bg-white focus:border-[#FF6B4A] focus:outline-none focus:ring-2 focus:ring-[#FF6B4A]/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
              <Filter className="h-3.5 w-3.5 text-slate-500" />
              <select
                aria-label="Filter by incident status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-transparent text-xs font-semibold text-[#101C35] focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                {WORKFLOW_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {formatStatusLabel(st)}
                  </option>
                ))}
              </select>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
              <select
                aria-label="Filter by sync status"
                value={syncFilter}
                onChange={(e) => {
                  setSyncFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-transparent text-xs font-semibold text-[#101C35] focus:outline-none"
              >
                <option value="ALL">All Sync States</option>
                <option value="SYNCED">Synced</option>
                <option value="PENDING_SYNC">Pending Sync</option>
              </select>
            </div>
          </div>
        </div>

        {/* Desktop Table */}
        {paged.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 py-12 px-4 text-center">
            <ClipboardList className="h-10 w-10 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-bold text-[#101C35]">
              No matching incidents found
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Try clearing your search filters or submit a new emergency report.
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-3">Incident ID</th>
                    <th className="py-3.5 px-3">Location</th>
                    <th className="py-3.5 px-3">Type</th>
                    <th className="py-3.5 px-3">Status</th>
                    <th className="py-3.5 px-3">Submitted At</th>
                    <th className="py-3.5 px-3">Sync Status</th>
                    <th className="py-3.5 px-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paged.map((inc) => (
                    <tr
                      key={inc.incidentCode}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3.5 px-3 font-mono text-xs font-bold text-[#101C35]">
                        {inc.incidentCode}
                      </td>
                      <td className="py-3.5 px-3 max-w-[220px]">
                        <span className="font-semibold text-[#101C35] line-clamp-1">
                          {inc.location}
                        </span>
                        {inc.busNumber && (
                          <span className="block text-xs text-slate-400">
                            Bus {inc.busNumber}
                            {inc.routeNumber ? ` • Route ${inc.routeNumber}` : ""}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-slate-700 font-medium">
                        {inc.emergencyType}
                      </td>
                      <td className="py-3.5 px-3">
                        <IncidentStatusBadge status={inc.status} />
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-500">
                        {formatRelativeTime(inc.createdAt)}
                      </td>
                      <td className="py-3.5 px-3">
                        <SyncStatusBadge
                          syncStatus={inc.syncStatus}
                          syncing={
                            isSyncing && isUnsyncedStatus(inc.syncStatus)
                          }
                        />
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelected(inc)}
                          className="rounded-lg border border-slate-200 bg-white hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#101C35] transition-colors"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {paged.map((inc) => (
                <div
                  key={inc.incidentCode}
                  className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-bold text-[#101C35]">
                        {inc.incidentCode}
                      </p>
                      <p className="text-sm font-bold text-[#101C35] mt-0.5">
                        {inc.emergencyType}
                        {inc.busNumber ? ` • ${inc.busNumber}` : ""}
                      </p>
                    </div>
                    <IncidentStatusBadge status={inc.status} />
                  </div>
                  <p className="text-xs text-slate-500 line-clamp-2">
                    {inc.location}
                  </p>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <SyncStatusBadge
                      syncStatus={inc.syncStatus}
                      syncing={isSyncing && isUnsyncedStatus(inc.syncStatus)}
                    />
                    <button
                      type="button"
                      onClick={() => setSelected(inc)}
                      className="rounded-lg bg-[#101C35] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      View Details
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>
                Showing {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filtered.length)} of{" "}
                {filtered.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 disabled:opacity-40"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="px-2 font-semibold text-[#101C35]">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 disabled:opacity-40"
                  aria-label="Next page"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Detailed Incident View Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[#101C35]/60 backdrop-blur-xs"
            onClick={() => setSelected(null)}
          />
          <div className="relative z-10 w-full max-w-2xl rounded-3xl bg-white border border-slate-200 shadow-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs font-bold text-[#FF6B4A]">
                  {selected.incidentCode}
                </p>
                <h2 className="text-xl font-extrabold text-[#101C35] mt-0.5">
                  {selected.emergencyType}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <IncidentStatusBadge status={selected.status} />
              <SyncStatusBadge
                syncStatus={selected.syncStatus}
                syncing={isSyncing && isUnsyncedStatus(selected.syncStatus)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl bg-slate-50 p-4 border border-slate-200/70 text-xs">
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-slate-400" />
                <div>
                  <p className="text-slate-400 font-semibold">Contact</p>
                  <p className="font-bold text-[#101C35]">
                    {selected.contactNumber}
                  </p>
                </div>
              </div>
              {selected.busNumber && (
                <div>
                  <p className="text-slate-400 font-semibold">Bus / Route</p>
                  <p className="text-sm font-bold text-[#101C35] mt-0.5">
                    {selected.busNumber}
                    {selected.routeNumber ? ` (${selected.routeNumber})` : ""}
                  </p>
                </div>
              )}
              {selected.passengerCount !== null && (
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-slate-400" />
                  <div>
                    <p className="text-slate-400 font-semibold">Passengers</p>
                    <p className="font-bold text-[#101C35]">
                      {selected.passengerCount}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Original Location &amp; GPS Coordinates
              </p>
              <div className="flex items-start gap-2 text-sm text-[#101C35]">
                <MapPin className="h-4 w-4 text-[#FF6B4A] shrink-0 mt-0.5" />
                <span>{selected.location}</span>
              </div>
              {selected.latitude !== null && selected.longitude !== null && (
                <div className="pl-6 space-y-1">
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-600">
                    <span>Lat: {selected.latitude.toFixed(6)}</span>
                    <span>Lng: {selected.longitude.toFixed(6)}</span>
                    {typeof selected.locationAccuracy === "number" && (
                      <span>Acc: ±{selected.locationAccuracy}m</span>
                    )}
                  </div>
                  {selected.locationCapturedAt && (
                    <p className="text-[11px] font-mono text-slate-500">
                      GPS Captured:{" "}
                      {new Date(selected.locationCapturedAt).toLocaleString()}
                    </p>
                  )}
                  <a
                    href={`https://maps.google.com/?q=${selected.latitude},${selected.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline"
                  >
                    Open GPS Pin ({selected.latitude.toFixed(6)},{" "}
                    {selected.longitude.toFixed(6)})
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Incident Description
              </p>
              <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 rounded-xl p-3.5 border border-slate-100">
                {selected.description}
              </p>
            </div>

            {selected.syncStatus === "SYNCED" ? (
              <>
                <IncidentWorkflowStepper currentStatus={selected.status} />
                {(selected.depotName || selected.responseTeamName) && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-900 space-y-1">
                    {selected.depotName ? (
                      <p>
                        Assigned Depot: <strong>{selected.depotName}</strong>
                      </p>
                    ) : null}
                    {selected.responseTeamName ? (
                      <p>
                        Assigned Response Unit:{" "}
                        <strong>{selected.responseTeamName}</strong>
                      </p>
                    ) : null}
                  </div>
                )}
                {selected.activities && selected.activities.length > 0 ? (
                  <IncidentTimeline activities={selected.activities} />
                ) : null}
              </>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 space-y-1">
                <p className="font-semibold">
                  Your SOS has been saved on this device. It has NOT reached the
                  Transport Department yet.
                </p>
                <p>
                  It is stored safely in IndexedDB and will sync automatically
                  when internet connectivity returns.
                </p>
                {selected.lastError && (
                  <p className="font-semibold text-red-700 pt-1">
                    Last sync notice: {selected.lastError}
                  </p>
                )}
              </div>
            )}

            <div className="text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="space-y-0.5">
                <p>
                  Incident Timestamp:{" "}
                  <strong className="text-[#101C35]">
                    {new Date(selected.createdAt).toLocaleString()}
                  </strong>
                </p>
                {selected.syncStatus === "SYNCED" &&
                  (selected.receivedAt || selected.createdAt) && (
                    <p>
                      Dept Received:{" "}
                      <strong className="text-emerald-700">
                        {new Date(
                          selected.receivedAt || selected.createdAt
                        ).toLocaleString()}
                      </strong>
                    </p>
                  )}
              </div>
              {isUnsyncedStatus(selected.syncStatus) && isOnline && (
                <button
                  type="button"
                  onClick={async () => {
                    await triggerSync(false);
                    await loadIncidents();
                    setSelected(null);
                  }}
                  className="rounded-lg bg-[#FF6B4A] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {selected.syncStatus === "FAILED" ? "Retry Sync" : "Sync Now"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
