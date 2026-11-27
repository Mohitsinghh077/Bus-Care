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
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const retryAttemptRef = useRef<number>(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    []
  );

  const refreshQueueCount = useCallback(async () => {
    const pending = await getPendingLocalIncidents();
    setPendingCount(pending.length);
  }, []);

  const triggerSync = useCallback(
    async (silent = false): Promise<number> => {
      const pending = await getPendingLocalIncidents();
      if (pending.length === 0) {
        setPendingCount(0);
        return 0;
      }

      setIsSyncing(true);
      try {
        const result = await syncPendingIncidents();
        setPendingCount(result.remainingPending);

        if (result.syncedCount > 0) {
          retryAttemptRef.current = 0;
          setLastSyncedAt(new Date().toISOString());
          showToast({
            type: "success",
            title: "Offline Reports Synced",
            message: `${result.syncedCount} emergency report${
              result.syncedCount > 1 ? "s" : ""
            } uploaded to BusCare.`,
          });
        } else if (!silent && result.remainingPending > 0) {
          showToast({
            type: "warning",
            title: "Sync Deferred",
            message: `${result.remainingPending} report(s) safely queued for automatic retry.`,
          });
        }
        return result.syncedCount;
      } finally {
        setIsSyncing(false);
      }
    },
    [showToast]
  );

  // Register Service Worker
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
        refreshQueueCount();
        setLastSyncedAt(new Date().toISOString());
        if (event.data.syncedCount > 0) {
          showToast({
            type: "success",
            title: "Background Sync Completed",
            message: `${event.data.syncedCount} queued SOS report(s) synced automatically.`,
          });
        }
      }
    };

    navigator.serviceWorker.addEventListener("message", handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    };
  }, [refreshQueueCount, showToast]);

  // Network listeners + initial queue hydration + automatic retry loop fallback
  useEffect(() => {
    if (typeof window === "undefined") return;

    let active = true;
    getPendingLocalIncidents().then((pending) => {
      if (active) setPendingCount(pending.length);
    });

    const handleOnline = async () => {
      const reachable = await checkServerConnectivity();
      setIsOnline(reachable);
      if (reachable) {
        const pending = await getPendingLocalIncidents();
        if (pending.length > 0) {
          await triggerSync(true);
        } else {
          showToast({
            type: "info",
            title: "Back Online",
            message: "Network connection restored.",
          });
        }
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      showToast({
        type: "warning",
        title: "Offline Mode Active",
        message: "SOS reports will be saved locally and synced automatically later.",
      });
    };

    const handleVisibility = async () => {
      if (document.visibilityState !== "visible") return;
      const reachable = await checkServerConnectivity();
      setIsOnline(reachable);
      if (reachable) {
        const pending = await getPendingLocalIncidents();
        if (pending.length > 0) {
          await triggerSync(true);
        }
      }
    };

    const handleQueueUpdated = () => {
      refreshQueueCount();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("buscare:queue-updated", handleQueueUpdated);

    // Initial check & sync on load
    checkServerConnectivity().then((reachable) => {
      if (!active) return;
      setIsOnline(reachable);
      if (reachable) {
        void triggerSync(true);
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

  // Continuous fallback polling loop while pending items exist or while offline
  useEffect(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    if (pendingCount === 0 && isOnline) {
      retryAttemptRef.current = 0;
      return;
    }

    let cancelled = false;
    const intervalId = setInterval(async () => {
      if (cancelled) return;
      const reachable = await checkServerConnectivity();
      if (cancelled) return;
      setIsOnline(reachable);

      if (reachable) {
        const pending = await getPendingLocalIncidents();
        if (pending.length > 0) {
          await triggerSync(true);
        }
      }
    }, 2000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [pendingCount, isOnline, triggerSync]);

  return (
    <BusCareContext.Provider
      value={{
        isOnline,
        isSyncing,
        pendingCount,
        lastSyncedAt,
        refreshQueueCount,
        triggerSync,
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
