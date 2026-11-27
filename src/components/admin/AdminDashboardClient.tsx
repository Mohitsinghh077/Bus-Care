"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Building2,
  CheckCircle2,
  Database,
  ExternalLink,
  Flame,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Siren,
  Truck,
  UserCog,
} from "lucide-react";
import { useBusCare } from "@/components/providers/BusCareProvider";
import { mergeServerAndLocalIncidents } from "@/lib/sync-engine";
import {
  IncidentPriorityBadge,
  IncidentStatusBadge,
  SyncStatusBadge,
} from "@/components/ui/StatusBadge";
import {
  EMERGENCY_TYPES,
  formatRelativeTime,
  formatStatusLabel,
  WORKFLOW_STATUSES,
  type DepotDTO,
  type IncidentDTO,
  type IncidentStatus,
  type PublicUser,
  type ResponseTeamDTO,
  type TransportDepartmentDTO,
  type UserRole,
} from "@/lib/types";

interface AdminDashboardClientProps {
  initialIncidents: IncidentDTO[];
  initialUsers: PublicUser[];
  initialDepartments: TransportDepartmentDTO[];
  initialDepots: DepotDTO[];
  initialTeams: ResponseTeamDTO[];
  storageMode: "postgres" | "fallback";
}

export function AdminDashboardClient({
  initialIncidents,
  initialUsers,
  initialDepartments,
  initialDepots,
  initialTeams,
  storageMode,
}: AdminDashboardClientProps) {
  const { pendingCount, showToast } = useBusCare();

  const [tab, setTab] = useState<"analytics" | "users" | "infrastructure">(
    "analytics"
  );
  const [incidents, setIncidents] = useState<IncidentDTO[]>(initialIncidents);
  const [users, setUsers] = useState<PublicUser[]>(initialUsers);
  const [departments, setDepartments] =
    useState<TransportDepartmentDTO[]>(initialDepartments);
  const [depots, setDepots] = useState<DepotDTO[]>(initialDepots);
  const [teams, setTeams] = useState<ResponseTeamDTO[]>(initialTeams);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // User Role Editor State
  const [userSavingId, setUserSavingId] = useState<string | null>(null);

  // Create Depot / Team Forms
  const [newDepot, setNewDepot] = useState({
    name: "",
    code: "",
    city: "",
    address: "",
  });
  const [newTeam, setNewTeam] = useState({
    name: "",
    code: "",
    vehicleNumber: "",
    contactPhone: "",
    specialty: "Emergency Breakdown & Rescue",
    depotId: initialDepots[0]?.id || "",
  });
  const [creatingInfra, setCreatingInfra] = useState(false);

  const refreshData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [incRes, usrRes, dirRes] = await Promise.all([
        fetch("/api/incidents", { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/transport/directory", { cache: "no-store" }),
      ]);

      if (incRes.ok) {
        const data = await incRes.json();
        const merged = await mergeServerAndLocalIncidents(data.incidents || []);
        setIncidents(merged);
      }
      if (usrRes.ok) {
        const uData = await usrRes.json();
        if (Array.isArray(uData.users)) setUsers(uData.users);
      }
      if (dirRes.ok) {
        const dData = await dirRes.json();
        if (Array.isArray(dData.departments)) setDepartments(dData.departments);
        if (Array.isArray(dData.depots)) setDepots(dData.depots);
        if (Array.isArray(dData.responseTeams)) setTeams(dData.responseTeams);
      }
    } catch {
      // ignore transient errors
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    mergeServerAndLocalIncidents(initialIncidents).then((merged) => {
      if (active) setIncidents(merged);
    });
    const handler = () => {
      void refreshData();
    };
    window.addEventListener("buscare:queue-updated", handler);
    return () => {
      active = false;
      window.removeEventListener("buscare:queue-updated", handler);
    };
  }, [initialIncidents, refreshData]);

  const stats = useMemo(() => {
    const total = incidents.length;
    const active = incidents.filter(
      (i) => i.status !== "RESOLVED" && i.status !== "REJECTED"
    ).length;
    const pendingSync =
      incidents.filter((i) => i.syncStatus === "PENDING_SYNC").length +
      (pendingCount > 0 && !incidents.some((i) => i.syncStatus === "PENDING_SYNC")
        ? pendingCount
        : 0);
    const resolved = incidents.filter((i) => i.status === "RESOLVED").length;
    const escalated = incidents.filter((i) => i.escalated).length;
    return { total, active, pendingSync, resolved, escalated };
  }, [incidents, pendingCount]);

  const filtered = useMemo(() => {
    return incidents.filter((inc) => {
      if (statusFilter !== "ALL" && inc.status !== statusFilter) return false;
      if (typeFilter !== "ALL" && inc.emergencyType !== typeFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          inc.incidentCode.toLowerCase().includes(q) ||
          (inc.busNumber || "").toLowerCase().includes(q) ||
          inc.location.toLowerCase().includes(q) ||
          inc.contactNumber.toLowerCase().includes(q) ||
          (inc.depotName || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [incidents, statusFilter, typeFilter, search]);

  async function handleStatusChange(
    incidentId: string,
    newStatus: IncidentStatus
  ) {
    setUpdatingId(incidentId);
    try {
      const res = await fetch(`/api/incidents/${incidentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: newStatus,
          actionLabel: `Super Admin set status to ${formatStatusLabel(newStatus)}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast({
          type: "error",
          title: "Update Failed",
          message: data.error || "Unable to update incident.",
        });
        return;
      }
      if (data.incident) {
        setIncidents((prev) =>
          prev.map((i) => (i.id === data.incident.id ? data.incident : i))
        );
      }
      showToast({
        type: "success",
        title: "Status Updated",
        message: `Incident updated to ${formatStatusLabel(newStatus)}`,
      });
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleUserUpdate(
    u: PublicUser,
    updates: {
      role: UserRole;
      departmentId?: string | null;
      depotId?: string | null;
      responseTeamId?: string | null;
    }
  ) {
    setUserSavingId(u.id);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: u.id, ...updates }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast({
          type: "error",
          title: "Role Update Failed",
          message: data.error || "Unable to update user.",
        });
        return;
      }
      if (data.user) {
        setUsers((prev) =>
          prev.map((item) => (item.id === data.user.id ? data.user : item))
        );
      }
      showToast({
        type: "success",
        title: "User Assignment Saved",
        message: `${u.name} updated to ${updates.role.replaceAll("_", " ")}.`,
      });
    } finally {
      setUserSavingId(null);
    }
  }

  async function handleCreateDepot(e: React.FormEvent) {
    e.preventDefault();
    setCreatingInfra(true);
    try {
      const res = await fetch("/api/transport/directory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "depot", ...newDepot }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast({
          type: "error",
          title: "Depot Creation Failed",
          message: data.error || "Invalid depot details.",
        });
        return;
      }
      if (data.depot) {
        setDepots((prev) => [...prev, data.depot]);
        setNewDepot({ name: "", code: "", city: "", address: "" });
        showToast({
          type: "success",
          title: "Depot Created",
          message: `${data.depot.name} added to network.`,
        });
      }
    } finally {
      setCreatingInfra(false);
    }
  }

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    setCreatingInfra(true);
    try {
      const res = await fetch("/api/transport/directory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "team", ...newTeam }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast({
          type: "error",
          title: "Team Creation Failed",
          message: data.error || "Invalid response team details.",
        });
        return;
      }
      if (data.team) {
        setTeams((prev) => [...prev, data.team]);
        setNewTeam((prev) => ({
          ...prev,
          name: "",
          code: "",
          vehicleNumber: "",
          contactPhone: "",
        }));
        showToast({
          type: "success",
          title: "Response Team Added",
          message: `${data.team.name} ready for dispatch.`,
        });
      }
    } finally {
      setCreatingInfra(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Super Admin Header */}
      <div className="rounded-3xl bg-[#101C35] text-white p-6 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-semibold text-emerald-300">
              <Database className="h-3.5 w-3.5" />
              Storage:{" "}
              {storageMode === "postgres"
                ? "PostgreSQL (Prisma)"
                : "Local Persistent Store + Prisma Schema"}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              BusCare Super Admin Governance Console
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Manage transport departments, regional depots, response teams,
              role authorizations, and system-wide emergency analytics.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/transport/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B35] hover:bg-[#e55a27] px-4 py-2.5 text-xs font-semibold text-white"
            >
              <ShieldCheck className="h-4 w-4" />
              Transport SOS Portal
            </Link>
            <button
              type="button"
              onClick={refreshData}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 px-4 py-2.5 text-xs font-semibold text-white"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh All
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("analytics")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              tab === "analytics"
                ? "bg-white text-[#101C35]"
                : "bg-white/10 text-slate-200 hover:bg-white/15"
            }`}
          >
            <Activity className="h-4 w-4" />
            System Analytics &amp; Incidents ({incidents.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("users")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              tab === "users"
                ? "bg-white text-[#101C35]"
                : "bg-white/10 text-slate-200 hover:bg-white/15"
            }`}
          >
            <UserCog className="h-4 w-4" />
            Users &amp; Roles ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("infrastructure")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              tab === "infrastructure"
                ? "bg-white text-[#101C35]"
                : "bg-white/10 text-slate-200 hover:bg-white/15"
            }`}
          >
            <Building2 className="h-4 w-4" />
            Depots &amp; Response Teams ({depots.length} / {teams.length})
          </button>
        </div>
      </div>

      {/* TAB 1: ANALYTICS & ALL INCIDENTS */}
      {tab === "analytics" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">
                Total Incidents
              </p>
              <p className="mt-2 text-2xl font-extrabold text-[#101C35]">
                {stats.total}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
              <p className="text-xs font-semibold text-amber-800">
                Active Open Cases
              </p>
              <p className="mt-2 text-2xl font-extrabold text-amber-900">
                {stats.active}
              </p>
            </div>
            <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-rose-800">Escalated</p>
                <Flame className="h-4 w-4 text-rose-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-rose-900">
                {stats.escalated}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">
                Pending Offline Sync
              </p>
              <p className="mt-2 text-2xl font-extrabold text-[#101C35]">
                {stats.pendingSync}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-emerald-800">
                  Resolved
                </p>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-emerald-900">
                {stats.resolved}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="md:col-span-2 relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ID, bus reg, location, contact, depot..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm text-[#101C35]"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#101C35]"
              >
                <option value="ALL">All Statuses</option>
                {WORKFLOW_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {formatStatusLabel(st)}
                  </option>
                ))}
              </select>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                aria-label="Filter by type"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#101C35]"
              >
                <option value="ALL">All Emergency Types</option>
                {EMERGENCY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-3">Incident</th>
                    <th className="py-3 px-3">Emergency</th>
                    <th className="py-3 px-3">Location &amp; GPS</th>
                    <th className="py-3 px-3">Depot / Team</th>
                    <th className="py-3 px-3">Workflow Status</th>
                    <th className="py-3 px-3">Sync</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((inc) => (
                    <tr key={inc.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3">
                        <div className="font-mono font-bold text-[#101C35]">
                          {inc.incidentCode}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatRelativeTime(inc.createdAt)} • {inc.contactNumber}
                        </div>
                      </td>
                      <td className="py-3 px-3 space-y-1">
                        <div className="font-semibold text-[#101C35]">
                          {inc.emergencyType}
                        </div>
                        <IncidentPriorityBadge
                          priority={inc.priority}
                          escalated={inc.escalated}
                        />
                      </td>
                      <td className="py-3 px-3 max-w-xs">
                        <p className="font-medium text-[#101C35] line-clamp-1">
                          {inc.location}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {inc.latitude !== null && inc.longitude !== null
                            ? `${inc.latitude.toFixed(4)}, ${inc.longitude.toFixed(4)}`
                            : "Manual / No GPS"}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-slate-700">
                          {inc.depotName || "Unassigned"}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {inc.responseTeamName || "No team"}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <IncidentStatusBadge status={inc.status} />
                      </td>
                      <td className="py-3 px-3">
                        <SyncStatusBadge syncStatus={inc.syncStatus} />
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <select
                            disabled={updatingId === inc.id}
                            value={inc.status}
                            onChange={(e) =>
                              handleStatusChange(
                                inc.id,
                                e.target.value as IncidentStatus
                              )
                            }
                            aria-label="Override incident status"
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-[#101C35]"
                          >
                            {WORKFLOW_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {formatStatusLabel(st)}
                              </option>
                            ))}
                          </select>
                          <Link
                            href={`/transport/incidents/${inc.id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#101C35] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1a2c50]"
                          >
                            Inspect
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-8 text-center text-slate-500"
                      >
                        No incidents found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USERS & ROLE ASSIGNMENTS */}
      {tab === "users" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-[#101C35]">
                User Directory &amp; Role-Based Access Control
              </h2>
              <p className="text-xs text-slate-500">
                Assign users to Transport Officer, Depot Manager, Response Team,
                or Passenger roles and link depots/units.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-3">User</th>
                  <th className="py-3 px-3">Role</th>
                  <th className="py-3 px-3">Assigned Depot</th>
                  <th className="py-3 px-3">Assigned Team</th>
                  <th className="py-3 px-3">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const busy = userSavingId === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3">
                        <p className="font-bold text-[#101C35]">{u.name}</p>
                        <p className="text-[11px] text-slate-500">{u.email}</p>
                      </td>
                      <td className="py-3 px-3">
                        <select
                          disabled={busy}
                          value={u.role}
                          onChange={(e) =>
                            handleUserUpdate(u, {
                              role: e.target.value as UserRole,
                              departmentId: u.departmentId,
                              depotId: u.depotId,
                              responseTeamId: u.responseTeamId,
                            })
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#101C35]"
                        >
                          <option value="PASSENGER">PASSENGER</option>
                          <option value="TRANSPORT_OFFICER">
                            TRANSPORT_OFFICER
                          </option>
                          <option value="DEPOT_MANAGER">DEPOT_MANAGER</option>
                          <option value="RESPONSE_TEAM">RESPONSE_TEAM</option>
                          <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                        </select>
                      </td>
                      <td className="py-3 px-3">
                        <select
                          disabled={busy}
                          value={u.depotId || ""}
                          onChange={(e) =>
                            handleUserUpdate(u, {
                              role: u.role,
                              departmentId: u.departmentId,
                              depotId: e.target.value || null,
                              responseTeamId: u.responseTeamId,
                            })
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#101C35]"
                        >
                          <option value="">None</option>
                          {depots.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3">
                        <select
                          disabled={busy}
                          value={u.responseTeamId || ""}
                          onChange={(e) =>
                            handleUserUpdate(u, {
                              role: u.role,
                              departmentId: u.departmentId,
                              depotId: u.depotId,
                              responseTeamId: e.target.value || null,
                            })
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#101C35]"
                        >
                          <option value="">None</option>
                          {teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3 text-slate-500">
                        {new Date(u.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: DEPARTMENTS, DEPOTS & RESPONSE TEAMS */}
      {tab === "infrastructure" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Departments & Depots */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-[#101C35]">
                Departments &amp; Bus Depots
              </h2>
              <Siren className="h-4 w-4 text-[#FF6B35]" />
            </div>

            {departments.map((d) => (
              <div
                key={d.id}
                className="rounded-xl bg-[#101C35] text-white p-4 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">{d.name}</span>
                  <span className="rounded bg-white/15 px-2 py-0.5 text-[10px] font-bold">
                    {d.code}
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  Region: {d.region} • Hotline: {d.hotline}
                </p>
                <p className="text-[11px] text-orange-200">
                  {d.isSimulated
                    ? "Simulated Internal Department Portal"
                    : "External Integration Active"}
                </p>
              </div>
            ))}

            <div className="space-y-2.5">
              {depots.map((d) => (
                <div
                  key={d.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <div className="flex items-center justify-between font-bold text-[#101C35]">
                    <span>{d.name}</span>
                    <span className="font-mono text-slate-500">{d.code}</span>
                  </div>
                  <p className="text-slate-600 mt-0.5">
                    {d.city} • {d.address}
                  </p>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleCreateDepot}
              className="pt-3 border-t border-slate-100 space-y-2.5"
            >
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Add New Bus Depot
              </p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  value={newDepot.name}
                  onChange={(e) =>
                    setNewDepot((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="Depot Name"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  required
                  value={newDepot.code}
                  onChange={(e) =>
                    setNewDepot((p) => ({ ...p, code: e.target.value }))
                  }
                  placeholder="Code (e.g. DEP-EAST)"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  required
                  value={newDepot.city}
                  onChange={(e) =>
                    setNewDepot((p) => ({ ...p, city: e.target.value }))
                  }
                  placeholder="City"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  value={newDepot.address}
                  onChange={(e) =>
                    setNewDepot((p) => ({ ...p, address: e.target.value }))
                  }
                  placeholder="Address"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={creatingInfra}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B35] hover:bg-[#e55a27] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Depot
              </button>
            </form>
          </div>

          {/* Response Teams */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-[#101C35]">
                Field Response &amp; Rescue Units
              </h2>
              <Truck className="h-4 w-4 text-sky-600" />
            </div>

            <div className="space-y-2.5">
              {teams.map((t) => {
                const parentDepot = depots.find((d) => d.id === t.depotId);
                return (
                  <div
                    key={t.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-bold text-[#101C35]">
                      <span>{t.name}</span>
                      <span className="font-mono text-sky-700">
                        {t.vehicleNumber}
                      </span>
                    </div>
                    <p className="text-slate-600 mt-0.5">
                      {t.specialty} • {t.contactPhone}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Depot: {parentDepot?.name || t.depotId}
                    </p>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleCreateTeam}
              className="pt-3 border-t border-slate-100 space-y-2.5"
            >
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Add New Response Team
              </p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  value={newTeam.name}
                  onChange={(e) =>
                    setNewTeam((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="Team Name"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  required
                  value={newTeam.code}
                  onChange={(e) =>
                    setNewTeam((p) => ({ ...p, code: e.target.value }))
                  }
                  placeholder="Code (e.g. RT-DELTA)"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  value={newTeam.vehicleNumber}
                  onChange={(e) =>
                    setNewTeam((p) => ({ ...p, vehicleNumber: e.target.value }))
                  }
                  placeholder="Vehicle Reg No."
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  value={newTeam.contactPhone}
                  onChange={(e) =>
                    setNewTeam((p) => ({ ...p, contactPhone: e.target.value }))
                  }
                  placeholder="Contact Phone"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <select
                  required
                  value={newTeam.depotId}
                  onChange={(e) =>
                    setNewTeam((p) => ({ ...p, depotId: e.target.value }))
                  }
                  className="col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                >
                  {depots.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.city})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={creatingInfra}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Response Team
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
