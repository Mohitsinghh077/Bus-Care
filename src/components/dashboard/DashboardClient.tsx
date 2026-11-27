"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  RefreshCw,
  Shield,
  ShieldAlert,
  Siren,
  SignalHigh,
  WifiOff,
  Wrench,
} from "lucide-react";
import { useBusCare } from "@/components/providers/BusCareProvider";
import { mergeServerAndLocalIncidents } from "@/lib/sync-engine";
import {
  IncidentStatusBadge,
  SyncStatusBadge,
} from "@/components/ui/StatusBadge";
import {
  formatRelativeTime,
  isUnsyncedStatus,
  type IncidentDTO,
  type PublicUser,
} from "@/lib/types";

interface DashboardClientProps {
  user: PublicUser;
  initialIncidents: IncidentDTO[];
}

export function DashboardClient({
  user,
  initialIncidents,
}: DashboardClientProps) {
  const { isOnline, isSyncing, pendingCount, failedCount, authRequired, triggerSync } = useBusCare();
  const [incidents, setIncidents] = useState<IncidentDTO[]>(initialIncidents);
  const [loadingFeed, setLoadingFeed] = useState<boolean>(false);

  const refreshAll = useCallback(async () => {
    setLoadingFeed(true);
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
      setLoadingFeed(false);
    }
  }, [initialIncidents]);

  useEffect(() => {
    let active = true;
    mergeServerAndLocalIncidents(initialIncidents).then((merged) => {
      if (active) setIncidents(merged);
    });
    const handler = () => {
      void refreshAll();
    };
    window.addEventListener("buscare:queue-updated", handler);

    let es: EventSource | null = null;
    if (typeof EventSource !== "undefined" && isOnline) {
      es = new EventSource("/api/events/stream");
      es.addEventListener("incident:updated", () => {
        if (active) void refreshAll();
      });
    }

    return () => {
      active = false;
      window.removeEventListener("buscare:queue-updated", handler);
      es?.close();
    };
  }, [initialIncidents, refreshAll, isOnline]);

  const stats = useMemo(() => {
    const total = incidents.length;
    const pendingSyncTotal = Math.max(
      pendingCount,
      incidents.filter((i) => isUnsyncedStatus(i.syncStatus)).length
    );
    const resolved = incidents.filter((i) => i.status === "RESOLVED").length;
    const inProgress = incidents.filter(
      (i) => i.status !== "RESOLVED" && i.status !== "REJECTED"
    ).length;
    return { total, pendingSyncTotal, resolved, inProgress };
  }, [incidents, pendingCount]);

  const recentIncidents = incidents.slice(0, 4);
  const firstName = user.name.split(" ")[0] || "Traveler";

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Greeting Banner (no emoji graphics) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#101C35]">
            Welcome back, {firstName}!
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Your safety is our priority
          </p>
        </div>

        <button
          type="button"
          onClick={refreshAll}
          disabled={loadingFeed}
          className="self-start sm:self-auto inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#101C35] hover:bg-slate-50 shadow-xs"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loadingFeed ? "animate-spin" : ""}`}
          />
          Refresh Feed
        </button>
      </div>

      {/* Top 4 KPI + Quick Action Row matching Reference */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        {/* Total SOS - Deep Navy */}
        <div className="rounded-2xl bg-[#101C35] text-white p-5 shadow-lg shadow-[#101C35]/15 flex flex-col justify-between">
          <div className="flex items-center gap-4">
            <span className="h-12 w-12 shrink-0 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center">
              <Shield className="h-6 w-6 text-white" />
            </span>
            <div>
              <p className="text-xs font-medium text-slate-300">Total SOS</p>
              <p className="text-3xl font-extrabold tabular-nums leading-tight">
                {stats.total}
              </p>
            </div>
          </div>
          <p className="mt-4 text-xs font-medium text-emerald-300">
            +{stats.inProgress} active in dispatch
          </p>
        </div>

        {/* Pending Sync - Warm Coral/Amber */}
        <div className="rounded-2xl bg-[#FF8B4D] text-white p-5 shadow-lg shadow-[#FF8B4D]/20 flex flex-col justify-between">
          <div className="flex items-center gap-4">
            <span className="h-12 w-12 shrink-0 rounded-2xl bg-white/20 border border-white/20 flex items-center justify-center">
              <Clock className="h-6 w-6 text-white" />
            </span>
            <div>
              <p className="text-xs font-medium text-white/90">Pending Sync</p>
              <p className="text-3xl font-extrabold tabular-nums leading-tight">
                {stats.pendingSyncTotal}
              </p>
            </div>
          </div>
          <p className="mt-4 text-xs font-semibold text-white/95">
            {stats.pendingSyncTotal > 0
              ? "Needs attention"
              : "All reports synced"}
          </p>
        </div>

        {/* Resolved - Emerald Green */}
        <div className="rounded-2xl bg-[#16A34A] text-white p-5 shadow-lg shadow-emerald-600/20 flex flex-col justify-between">
          <div className="flex items-center gap-4">
            <span className="h-12 w-12 shrink-0 rounded-2xl bg-white/20 border border-white/20 flex items-center justify-center">
              <CheckCircle2 className="h-6 w-6 text-white" />
            </span>
            <div>
              <p className="text-xs font-medium text-white/90">Resolved</p>
              <p className="text-3xl font-extrabold tabular-nums leading-tight">
                {stats.resolved}
              </p>
            </div>
          </div>
          <p className="mt-4 text-xs font-medium text-white/95">
            Completed assistance
          </p>
        </div>

        {/* Report Emergency Card with photographic transit header */}
        <Link
          href="/report"
          className="group rounded-2xl bg-[#FF6B4A] hover:bg-[#f05635] text-white shadow-lg shadow-[#FF6B4A]/25 hover:shadow-xl hover:-translate-y-0.5 transition-all overflow-hidden flex flex-col justify-between"
        >
          <div className="h-12 w-full overflow-hidden relative">
            <Image
              src="/images/hero-wiesbaden.jpg"
              alt="Transit coach fleet"
              fill
              sizes="(max-width: 1024px) 100vw, 25vw"
              className="object-cover object-center opacity-55 group-hover:scale-105 transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-transparent to-[#FF6B4A]" />
          </div>
          <div className="px-5 pb-5 pt-1 flex flex-col items-center justify-center text-center">
            <span className="h-10 w-10 rounded-xl bg-white/20 border border-white/20 flex items-center justify-center mb-2">
              <Siren className="h-5 w-5 text-white" />
            </span>
            <span className="inline-flex items-center gap-1.5 text-base font-extrabold">
              Report Emergency
              <ArrowRight className="h-4.5 w-4.5 group-hover:translate-x-1 transition-transform" />
            </span>
          </div>
        </Link>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent SOS Requests */}
        <div className="lg:col-span-8 rounded-2xl bg-white border border-slate-200/80 shadow-sm p-5 sm:p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-bold text-[#101C35]">
              Recent SOS Requests
            </h2>
            <Link
              href="/incidents"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#101C35] hover:text-[#FF6B4A]"
            >
              View All
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentIncidents.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
              <ShieldAlert className="h-9 w-9 text-slate-400 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-[#101C35]">
                No emergency reports yet
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                If your bus experiences a breakdown or emergency, tap Report
                Emergency to log an SOS — even offline.
              </p>
              <Link
                href="/report"
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#FF6B4A] px-4 py-2 text-xs font-semibold text-white"
              >
                <Siren className="h-3.5 w-3.5" />
                Report SOS
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentIncidents.map((inc) => (
                <div
                  key={inc.incidentCode}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3.5">
                    <span
                      className={`h-10 w-10 shrink-0 rounded-full flex items-center justify-center ${
                        inc.status === "RESOLVED"
                          ? "bg-emerald-50 text-emerald-600"
                          : inc.status === "ASSISTANCE_DISPATCHED" ||
                            inc.status === "TEAM_ASSIGNED" ||
                            inc.status === "ASSIGNED_TO_DEPOT"
                          ? "bg-sky-50 text-sky-600"
                          : "bg-red-50 text-red-500"
                      }`}
                    >
                      {inc.status === "RESOLVED" ? (
                        <CheckCircle2 className="h-5 w-5" />
                      ) : inc.status === "ASSISTANCE_DISPATCHED" ||
                        inc.status === "TEAM_ASSIGNED" ||
                        inc.status === "ASSIGNED_TO_DEPOT" ? (
                        <Wrench className="h-5 w-5" />
                      ) : (
                        <Siren className="h-5 w-5" />
                      )}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#101C35]">
                          {inc.incidentCode}
                        </span>
                        {isUnsyncedStatus(inc.syncStatus) && (
                          <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            SAVED ON DEVICE
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {inc.busNumber ? `Bus #${inc.busNumber} • ` : ""}
                        {inc.emergencyType} • {inc.location}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <IncidentStatusBadge status={inc.status} />
                    <SyncStatusBadge
                      syncStatus={inc.syncStatus}
                      syncing={isSyncing && isUnsyncedStatus(inc.syncStatus)}
                    />
                    <span className="text-xs text-slate-400 whitespace-nowrap">
                      {formatRelativeTime(inc.createdAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Side Widgets */}
        <div className="lg:col-span-4 space-y-5">
          {/* Network Status Card */}
          <div className="rounded-2xl bg-white border border-slate-200/80 shadow-sm p-5">
            <h3 className="text-sm font-bold text-[#101C35] mb-3">
              Network Status
            </h3>

            <div className="rounded-xl bg-slate-50/80 border border-slate-100 p-4 flex items-center justify-center gap-3.5">
              <span
                className={`h-11 w-11 rounded-xl flex items-center justify-center ${
                  isOnline
                    ? "bg-emerald-100 text-emerald-600"
                    : "bg-red-100 text-red-600"
                }`}
              >
                {isOnline ? (
                  <SignalHigh className="h-6 w-6" />
                ) : (
                  <WifiOff className="h-6 w-6" />
                )}
              </span>
              <div>
                <p
                  className={`text-lg font-extrabold leading-tight ${
                    isOnline ? "text-emerald-600" : "text-red-600"
                  }`}
                >
                  {isOnline ? "Online" : "Offline"}
                </p>
                <p className="text-xs text-slate-500 font-medium">
                  {isSyncing
                    ? "Uploading SOS..."
                    : authRequired
                    ? "Session expired — sign in to sync"
                    : failedCount > 0
                    ? `${failedCount} Sync Failed – Retrying`
                    : stats.pendingSyncTotal > 0
                    ? `${stats.pendingSyncTotal} Pending Synchronization`
                    : isOnline
                    ? "Auto-sync active"
                    : "Offline (SOS saved locally)"}
                </p>
              </div>
            </div>

            {stats.pendingSyncTotal > 0 && (
              <button
                type="button"
                onClick={() => triggerSync(false)}
                disabled={isSyncing || !isOnline}
                className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#101C35] hover:bg-[#1a2c50] disabled:opacity-50 py-2.5 text-xs font-semibold text-white transition-colors"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`}
                />
                {isSyncing ? "Syncing..." : "Sync Queued Reports"}
              </button>
            )}
          </div>

          {/* Safe Journeys Promo Card with Real Bus Photograph */}
          <div className="rounded-2xl bg-[#101C35] text-white p-6 shadow-md relative overflow-hidden">
            <Image
              src="/images/hero-ecitaro.jpg"
              alt=""
              aria-hidden="true"
              fill
              sizes="(max-width: 1024px) 100vw, 25vw"
              className="object-cover object-left opacity-30"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#101C35] via-[#101C35]/90 to-transparent"
            />
            <div className="relative z-10">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 mb-3">
                <Shield className="h-4.5 w-4.5 text-white" />
              </span>
              <h3 className="text-base font-bold leading-snug">
                Safe Journeys.
                <br />
                Stronger Community.
              </h3>
              <p className="mt-2 text-xs text-slate-300 leading-relaxed max-w-[200px]">
                Every report helps dispatchers reach stranded passengers faster.
              </p>
              <Link
                href="/incidents"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF8B70] hover:text-white transition-colors"
              >
                Track Incident Status
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
