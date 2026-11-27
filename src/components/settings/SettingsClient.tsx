"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  RefreshCw,
  Shield,
  Smartphone,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useBusCare } from "@/components/providers/BusCareProvider";
import { getAllLocalIncidents, type LocalIncidentRecord } from "@/lib/offline-db";
import type { PublicUser } from "@/lib/types";

export function SettingsClient({
  user,
  storageMode,
}: {
  user: PublicUser;
  storageMode: "postgres" | "fallback";
}) {
  const { isOnline, isSyncing, pendingCount, failedCount, authRequired, lastSyncedAt, triggerSync } =
    useBusCare();
  const [localRecords, setLocalRecords] = useState<LocalIncidentRecord[]>([]);
  const [swActive, setSwActive] = useState(false);

  useEffect(() => {
    getAllLocalIncidents().then(setLocalRecords);
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        setSwActive(Boolean(reg));
      });
    }
  }, [pendingCount, lastSyncedAt]);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#101C35]">
          Profile &amp; Offline Sync Diagnostics
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Inspect your account details, PWA Service Worker status, and local IndexedDB queue.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Account Card */}
        <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <span className="h-11 w-11 rounded-xl bg-[#101C35] text-white flex items-center justify-center">
              <Shield className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#101C35]">{user.name}</h2>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs pt-2">
            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <span className="text-slate-400 font-semibold">Role</span>
              <p className="font-bold text-[#101C35] mt-0.5">{user.role}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <span className="text-slate-400 font-semibold">Backend Store</span>
              <p className="font-bold text-[#101C35] mt-0.5">
                {storageMode === "postgres" ? "PostgreSQL (Prisma)" : "Dev JSON Fallback"}
              </p>
            </div>
          </div>
        </div>

        {/* PWA & Sync Health */}
        <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#101C35]">
              PWA &amp; Sync Engine
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${
                isOnline
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-red-50 text-red-700"
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {isOnline ? "Online" : "Offline"}
            </span>
          </div>

          <div className="space-y-2.5 text-xs text-slate-600">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-slate-400" />
                Service Worker
              </span>
              <span className="font-semibold text-[#101C35]">
                {swActive ? "Active & Caching" : "Registering / Dev"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2">
                <Database className="h-4 w-4 text-slate-400" />
                IndexedDB Local Records
              </span>
              <span className="font-semibold text-[#101C35]">
                {localRecords.length} total ({pendingCount} pending)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-slate-400" />
                Last Sync
              </span>
              <span className="font-semibold text-[#101C35]">
                {lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString() : "Up to date"}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => triggerSync(false)}
            disabled={isSyncing || pendingCount === 0}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF6B4A] hover:bg-[#f05635] disabled:opacity-50 py-2.5 text-xs font-semibold text-white transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
            {isSyncing
              ? "Uploading SOS..."
              : authRequired
              ? "Sign In Required to Sync Saved SOS"
              : failedCount > 0
              ? `Retry ${pendingCount} Queued Report(s) (Sync Failed)`
              : pendingCount > 0
              ? `Sync ${pendingCount} Pending Report(s)`
              : "Received by Transport Department (All Synced)"}
          </button>
        </div>
      </div>
    </div>
  );
}
