"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Building2,
  CheckCheck,
  ClipboardList,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  ShieldCheck,
  Siren,
  Truck,
  UserCog,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { BusCareLogo } from "@/components/ui/BusCareLogo";
import { useBusCare } from "@/components/providers/BusCareProvider";
import {
  formatRelativeTime,
  type NotificationDTO,
  type PublicUser,
  type UserRole,
} from "@/lib/types";

interface AppShellProps {
  user: PublicUser | null;
  children: React.ReactNode;
}

function formatRoleTitle(role: UserRole): string {
  switch (role) {
    case "TRANSPORT_OFFICER":
      return "Transport Officer";
    case "DEPOT_MANAGER":
      return "Depot Manager";
    case "RESPONSE_TEAM":
      return "Response Team";
    case "SUPER_ADMIN":
      return "Super Admin";
    case "PASSENGER":
    default:
      return "Passenger";
  }
}

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    isOnline,
    isSyncing,
    pendingCount,
    failedCount,
    authRequired,
    triggerSync,
    showToast,
  } = useBusCare();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [notifications, setNotifications] = useState<NotificationDTO[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [externalAlertsConfigured, setExternalAlertsConfigured] =
    useState(false);

  const loadNotifications = useCallback(async () => {
    if (!user || (typeof navigator !== "undefined" && !navigator.onLine)) {
      return;
    }
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setNotifications(data.notifications || []);
      setUnreadCount(Number(data.unreadCount || 0));
      setExternalAlertsConfigured(Boolean(data.externalAlertsConfigured));
    } catch {
      // ignore offline or transient errors
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;

    const initialTimer = setTimeout(() => {
      if (active) void loadNotifications();
    }, 50);

    const pollInterval = setInterval(() => {
      if (active) void loadNotifications();
    }, 15000);

    let eventSource: EventSource | null = null;
    if (typeof EventSource !== "undefined" && isOnline) {
      eventSource = new EventSource("/api/events/stream");
      const handleRealtime = () => {
        if (active) void loadNotifications();
      };
      eventSource.addEventListener("incident:created", handleRealtime);
      eventSource.addEventListener("incident:updated", handleRealtime);
      eventSource.addEventListener("notification:created", handleRealtime);
    }

    return () => {
      active = false;
      clearTimeout(initialTimer);
      clearInterval(pollInterval);
      eventSource?.close();
    };
  }, [user, isOnline, loadNotifications]);

  async function handleMarkRead(notificationId?: string) {
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(notificationId ? { notificationId } : {}),
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnreadCount(Number(data.unreadCount || 0));
      }
    } catch {
      // ignore
    }
  }

  const role = user?.role;

  const navItems = [
    {
      label: "Passenger Dashboard",
      href: "/dashboard",
      icon: LayoutDashboard,
      show: role === "PASSENGER",
    },
    {
      label: "Transport Portal",
      href: "/transport/dashboard",
      icon: ShieldCheck,
      show: role === "TRANSPORT_OFFICER" || role === "SUPER_ADMIN",
    },
    {
      label: "Depot Console",
      href: "/depot/dashboard",
      icon: Building2,
      show: role === "DEPOT_MANAGER" || role === "SUPER_ADMIN",
    },
    {
      label: "Response Dispatch",
      href: "/response/dashboard",
      icon: Truck,
      show: role === "RESPONSE_TEAM" || role === "SUPER_ADMIN",
    },
    {
      label: "Super Admin",
      href: "/admin",
      icon: UserCog,
      show: role === "SUPER_ADMIN",
    },
    {
      label: "Report SOS",
      href: "/report",
      icon: Siren,
      show: !user || role === "PASSENGER" || role === "TRANSPORT_OFFICER" || role === "SUPER_ADMIN",
    },
    {
      label: "My Incidents",
      href: "/incidents",
      icon: ClipboardList,
      show: role === "PASSENGER",
    },
    {
      label: "Sync & Profile",
      href: "/settings",
      icon: Settings,
      show: Boolean(user),
    },
    {
      label: "Public Home",
      href: "/",
      icon: Home,
      show: true,
    },
  ].filter((item) => item.show);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      showToast({
        type: "info",
        title: "Signed out",
        message: "You have been logged out safely.",
      });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const initials = user?.name
    ? user.name
        .split(" ")
        .map((p) => p[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "GU";

  const totalBadgeCount = unreadCount + pendingCount;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#101C35] text-white px-4 py-6 overflow-y-auto">
      <div>
        <div className="px-2 mb-7 flex items-center justify-between">
          <Link href="/" onClick={() => setMobileMenuOpen(false)}>
            <BusCareLogo variant="light" />
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1.5" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== "/" && pathname.startsWith(`${item.href}/`));
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                  active
                    ? "bg-[#FF6B4A] text-white shadow-lg shadow-[#FF6B4A]/25"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4.5 w-4.5 shrink-0" />
                  {item.label}
                </span>
                {item.href === "/incidents" && pendingCount > 0 && (
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                    {pendingCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Sidebar Bottom Photographic Card + Tagline */}
      <div className="mt-8 space-y-4">
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4 relative overflow-hidden">
          <Image
            src="/images/hero-ecitaro.jpg"
            alt=""
            aria-hidden="true"
            fill
            sizes="240px"
            className="object-cover opacity-20"
          />
          <div className="relative z-10">
            <p className="text-sm font-semibold text-white">
              Transport Command
            </p>
            <p className="text-xs text-slate-300 mt-0.5">
              Offline-First SOS Network
            </p>
            <p className="mt-2 text-[11px] text-slate-400">
              Simulated Internal Dept Portal
            </p>
          </div>
        </div>

        {user ? (
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            <LogOut className="h-4 w-4" />
            {loggingOut ? "Signing out..." : "Sign Out"}
          </button>
        ) : (
          <Link
            href="/login"
            className="w-full flex items-center justify-center rounded-xl bg-white/10 px-3.5 py-2.5 text-sm font-medium text-white hover:bg-white/15 transition-colors"
          >
            Sign In
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC]">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#101C35]/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-xl border border-slate-200 p-2 text-[#101C35] hover:bg-slate-100 shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Live Network Indicator Pill */}
            <div
              className={`inline-flex items-center gap-1.5 sm:gap-2 rounded-full px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold border shrink-0 ${
                isOnline
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-red-50 text-red-700 border-red-200"
              }`}
            >
              {isOnline ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <Wifi className="h-3.5 w-3.5 hidden sm:inline" />
                  <span>Online</span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-red-500" />
                  <WifiOff className="h-3.5 w-3.5 hidden sm:inline" />
                  <span>Offline</span>
                </>
              )}
            </div>

            {pendingCount > 0 && (
              <button
                type="button"
                onClick={() => triggerSync(false)}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors shrink-0"
              >
                <RefreshCw
                  className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${
                    isSyncing ? "animate-spin" : ""
                  }`}
                />
                <span>
                  {isSyncing
                    ? "Uploading SOS..."
                    : authRequired
                    ? `${pendingCount} Sign In to Sync`
                    : failedCount > 0
                    ? `${pendingCount} Sync Failed – Retrying`
                    : `${pendingCount} Pending Sync`}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <Link
              href="/report"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#EF4444] hover:bg-red-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors"
            >
              <Siren className="h-3.5 w-3.5" />
              SOS Report
            </Link>

            {/* In-App Notification Center Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  if (!notifOpen) void loadNotifications();
                }}
                aria-label="Toggle notification center"
                className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
              >
                <Bell className="h-4.5 w-4.5" />
                {totalBadgeCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF6B4A] text-[10px] font-bold text-white flex items-center justify-center">
                    {totalBadgeCount > 9 ? "9+" : totalBadgeCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl z-40">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-[#101C35]">
                        Notification Center
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {externalAlertsConfigured
                          ? "In-app + configured external gateway"
                          : "In-app alerts active (SMS/Email unconfigured)"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => handleMarkRead()}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF6B4A] hover:underline"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Mark read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs text-slate-400 hover:text-slate-600"
                      >
                        Close
                      </button>
                    </div>
                  </div>

                  {/* Offline Queue Callout */}
                  {pendingCount > 0 && (
                    <div className="mb-3 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-2">
                      <p className="font-semibold">
                        {pendingCount} SOS report(s) pending local sync
                      </p>
                      <p className="opacity-80">
                        {isOnline
                          ? "Internet recovered — syncing automatically or tap below."
                          : "Stored safely in IndexedDB until internet returns."}
                      </p>
                      {isOnline && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerSync(false);
                            setNotifOpen(false);
                          }}
                          className="w-full rounded-lg bg-[#FF6B4A] py-1.5 font-semibold text-white hover:bg-[#f05635]"
                        >
                          Sync Now
                        </button>
                      )}
                    </div>
                  )}

                  {/* Workflow Notifications List */}
                  {user ? (
                    notifications.length > 0 ? (
                      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                        {notifications.slice(0, 12).map((notif) => (
                          <div
                            key={notif.id}
                            className={`py-2.5 px-2 rounded-lg transition-colors ${
                              notif.read ? "bg-white" : "bg-orange-50/50"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-bold text-[#101C35]">
                                {notif.title}
                              </p>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {formatRelativeTime(notif.createdAt)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-600 leading-snug">
                              {notif.message}
                            </p>
                            <div className="mt-1.5 flex items-center justify-between gap-2">
                              {notif.incidentId &&
                              (role === "TRANSPORT_OFFICER" ||
                                role === "SUPER_ADMIN") ? (
                                <Link
                                  href={`/transport/incidents/${notif.incidentId}`}
                                  onClick={() => {
                                    void handleMarkRead(notif.id);
                                    setNotifOpen(false);
                                  }}
                                  className="text-[11px] font-semibold text-[#FF6B4A] hover:underline"
                                >
                                  Inspect Incident →
                                </Link>
                              ) : (
                                <span className="text-[10px] font-mono text-slate-400">
                                  {notif.incidentCode || ""}
                                </span>
                              )}
                              {!notif.read && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkRead(notif.id)}
                                  className="text-[10px] font-semibold text-slate-500 hover:text-[#101C35]"
                                >
                                  Mark read
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600">
                        No dispatch notifications yet.
                      </div>
                    )
                  ) : (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600">
                      Sign in to receive live transport dispatch notifications.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* User Badge */}
            {user ? (
              <Link
                href="/settings"
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white pl-1.5 pr-3 py-1 hover:bg-slate-50 transition-colors"
              >
                <span className="h-7 w-7 rounded-lg bg-[#101C35] text-white text-xs font-bold flex items-center justify-center">
                  {initials}
                </span>
                <span className="hidden md:block text-left leading-tight">
                  <span className="block text-xs font-semibold text-[#101C35]">
                    {user.name}
                  </span>
                  <span className="flex items-center gap-1.5 text-[10px] font-medium text-slate-500">
                    <span>{formatRoleTitle(user.role)}</span>
                    {user.isDemo && (
                      <span className="rounded bg-amber-100 px-1 py-0.2 text-[9px] font-bold uppercase text-amber-800">
                        Demo Account
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="rounded-xl bg-[#101C35] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1a2c50]"
              >
                Sign In
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
