"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  CheckCircle2,
  AlertTriangle,
  WifiOff,
  Info,
  X,
} from "lucide-react";
import { getPendingLocalIncidents } from "@/lib/offline-db";
import {
  checkServerConnectivity,
  syncPendingIncidents,
} from "@/lib/sync-engine";

export type ToastType = "success" | "warning" | "error" | "info";

interface ToastItem {
  id: string;
  title: string;
  message?: string;
  type: ToastType;
}

interface BusCareContextValue {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  failedCount: number;
  authRequired: boolean;
  lastSyncError: string | null;
  lastSyncedAt: string | null;
  refreshQueueCount: () => Promise<void>;
  triggerSync: (silent?: boolean) => Promise<number>;
  showToast: (toast: Omit<ToastItem, "id">) => void;
}

const BusCareContext = createContext<BusCareContextValue | null>(null);

export function useBusCare() {
  const ctx = useContext(BusCareContext);
  if (!ctx) {
    throw new Error("useBusCare must be used inside BusCareProvider");
  }
  return ctx;
}

export function BusCareProvider({ children }: { children: React.ReactNode }) {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [failedCount, setFailedCount] = useState<number>(0);
  const [authRequired, setAuthRequired] = useState<boolean>(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const backoffTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const authToastShownRef = useRef<boolean>(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 6000);
    },
    []
  );

  const refreshQueueCount = useCallback(async () => {
    const pending = await getPendingLocalIncidents();
    setPendingCount(pending.length);
    setFailedCount(pending.filter((i) => i.syncStatus === "FAILED").length);
    const needsAuth = pending.some((i) => i.authRequired);
    setAuthRequired(needsAuth);
    const errItem = pending.find((i) => i.lastError);
    setLastSyncError(errItem?.lastError ?? null);
    if (!needsAuth) {
      authToastShownRef.current = false;
    }
  }, []);

  const triggerSync = useCallback(
    async (silent = false, force = false): Promise<number> => {
      const pending = await getPendingLocalIncidents();
      if (pending.length === 0) {
        setPendingCount(0);
        setFailedCount(0);
        setAuthRequired(false);
        setLastSyncError(null);
        return 0;
      }

      setIsSyncing(true);
      try {
        const result = await syncPendingIncidents({ force: !silent || force });
        await refreshQueueCount();

        if (result.syncedCount > 0) {
          setLastSyncedAt(new Date().toISOString());
          showToast({
            type: "success",
            title: "Received by Transport Department",
            message: `${result.syncedCount} emergency SOS report${
              result.syncedCount > 1 ? "s" : ""
            } uploaded and confirmed received.`,
          });
        } else if (result.authRequired && !authToastShownRef.current) {
          authToastShownRef.current = true;
          showToast({
            type: "warning",
            title: "Sign In Required to Sync SOS",
            message:
              "Your session expired. Saved offline SOS reports remain safely on this device and will upload automatically once you sign in.",
          });
        } else if (!silent && result.remainingPending > 0) {
          showToast({
            type: "warning",
            title:
              result.failedCount > 0
                ? "Sync Failed – Retrying"
                : "Pending Synchronization",
            message: `${result.remainingPending} report(s) safely saved on device for automatic retry.`,
          });
        }
        return result.syncedCount;
      } finally {
        setIsSyncing(false);
      }
    },
    [refreshQueueCount, showToast]
  );

  // Register Service Worker & listen for background sync messages
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => reg.update().catch(() => {}))
      .catch((err) => {
        console.warn("Service worker registration skipped:", err);
      });

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === "BUSCARE_SYNC_COMPLETE") {
        void refreshQueueCount();
        setLastSyncedAt(new Date().toISOString());
        if (event.data.syncedCount > 0) {
          showToast({
            type: "success",
            title: "Received by Transport Department",
            message: `${event.data.syncedCount} queued SOS report(s) synced automatically via background sync.`,
          });
        }
      } else if (event.data?.type === "BUSCARE_SYNC_AUTH_REQUIRED") {
        void refreshQueueCount();
        if (!authToastShownRef.current) {
          authToastShownRef.current = true;
          showToast({
            type: "warning",
            title: "Sign In Required to Sync SOS",
            message:
              "Your offline SOS remains saved safely on this device. Sign in to complete upload.",
          });
        }
      }
    };

    navigator.serviceWorker.addEventListener("message", handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    };
  }, [refreshQueueCount, showToast]);

  // Network listeners + initial queue hydration + immediate sync on connectivity return
  useEffect(() => {
    if (typeof window === "undefined") return;

    let active = true;
    getPendingLocalIncidents().then((pending) => {
      if (!active) return;
      setPendingCount(pending.length);
      setFailedCount(pending.filter((i) => i.syncStatus === "FAILED").length);
      setAuthRequired(pending.some((i) => i.authRequired));
      setLastSyncError(pending.find((i) => i.lastError)?.lastError ?? null);
    });

    const handleOnline = async () => {
      const reachable = await checkServerConnectivity();
      if (!active) return;
      setIsOnline(reachable);
      if (reachable) {
        const pending = await getPendingLocalIncidents();
        if (pending.length > 0) {
          await triggerSync(true, true);
        } else {
          showToast({
            type: "info",
            title: "Online",
            message: "Internet connection restored.",
          });
        }
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      showToast({
        type: "warning",
        title: "Offline Mode Active",
        message:
          "GPS still works offline via hardware GNSS. SOS reports will save on this device and sync when online.",
      });
    };

    const handleVisibility = async () => {
      if (document.visibilityState !== "visible") return;
      const reachable = await checkServerConnectivity();
      if (!active) return;
      setIsOnline(reachable);
      if (reachable) {
        const pending = await getPendingLocalIncidents();
        if (pending.length > 0) {
          await triggerSync(true, true);
        }
      }
    };

    const handleQueueUpdated = () => {
      void refreshQueueCount();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("buscare:queue-updated", handleQueueUpdated);

    checkServerConnectivity().then((reachable) => {
      if (!active) return;
      setIsOnline(reachable);
      if (reachable) {
        void triggerSync(true, true);
      }
    });

    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("buscare:queue-updated", handleQueueUpdated);
    };
  }, [refreshQueueCount, showToast, triggerSync]);

  // Exponential backoff retry scheduler when pending reports exist, plus lightweight offline health probe
  useEffect(() => {
    if (backoffTimerRef.current) {
      clearTimeout(backoffTimerRef.current);
      backoffTimerRef.current = null;
    }

    if (pendingCount === 0 && isOnline) {
      return;
    }

    let cancelled = false;

    const scheduleNext = async () => {
      if (cancelled) return;
      const reachable = await checkServerConnectivity();
      if (cancelled) return;
      setIsOnline(reachable);

      let nextDelayMs = 4000;
      if (reachable) {
        const pending = await getPendingLocalIncidents();
        if (pending.length > 0 && !pending.every((p) => p.authRequired)) {
          setIsSyncing(true);
          try {
            const result = await syncPendingIncidents({ force: false });
            await refreshQueueCount();
            if (result.syncedCount > 0) {
              setLastSyncedAt(new Date().toISOString());
              showToast({
                type: "success",
                title: "Received by Transport Department",
                message: `${result.syncedCount} queued SOS report(s) uploaded automatically.`,
              });
            }
            if (result.nextRetryInMs) {
              nextDelayMs = result.nextRetryInMs;
            }
          } finally {
            if (!cancelled) setIsSyncing(false);
          }
        }
      }

      if (!cancelled && (pendingCount > 0 || !reachable)) {
        backoffTimerRef.current = setTimeout(() => {
          void scheduleNext();
        }, nextDelayMs);
      }
    };

    const initialWait = isOnline ? 2000 : 4000;
    backoffTimerRef.current = setTimeout(() => {
      void scheduleNext();
    }, initialWait);

    return () => {
      cancelled = true;
      if (backoffTimerRef.current) {
        clearTimeout(backoffTimerRef.current);
        backoffTimerRef.current = null;
      }
    };
  }, [pendingCount, isOnline, refreshQueueCount, showToast]);

  return (
    <BusCareContext.Provider
      value={{
        isOnline,
        isSyncing,
        pendingCount,
        failedCount,
        authRequired,
        lastSyncError,
        lastSyncedAt,
        refreshQueueCount,
        triggerSync: (silent = false) => triggerSync(silent, !silent),
        showToast,
      }}
    >
      {children}

      {/* Accessible Floating Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100%-2rem)] pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border p-4 shadow-xl backdrop-blur-md transition-all ${
              t.type === "success"
                ? "bg-white/95 border-emerald-200 text-[#101C35]"
                : t.type === "warning"
                ? "bg-amber-50/95 border-amber-200 text-amber-950"
                : t.type === "error"
                ? "bg-red-50/95 border-red-200 text-red-950"
                : "bg-white/95 border-slate-200 text-[#101C35]"
            }`}
          >
            <div className="mt-0.5 shrink-0">
              {t.type === "success" && (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              )}
              {t.type === "warning" && (
                <WifiOff className="h-5 w-5 text-amber-600" />
              )}
              {t.type === "error" && (
                <AlertTriangle className="h-5 w-5 text-red-600" />
              )}
              {t.type === "info" && (
                <Info className="h-5 w-5 text-sky-600" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold leading-tight">{t.title}</p>
              {t.message && (
                <p className="mt-1 text-xs opacity-80 leading-relaxed">
                  {t.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Close notification"
              className="shrink-0 rounded-lg p-1 opacity-60 hover:opacity-100 hover:bg-black/5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </BusCareContext.Provider>
  );
}
