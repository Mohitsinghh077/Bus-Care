import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import {
  findUserById,
  getStorageInfo,
  getTransportDirectory,
  listIncidentsForActor,
  listUsers,
} from "@/lib/db";
import { getHomeRouteForRole } from "@/lib/types";
import { AppShell } from "@/components/layout/AppShell";
import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getSessionUser();
  if (!session) {
    redirect("/login?redirect=/admin");
  }

  const user = await findUserById(session.userId, session);
  if (!user) {
    redirect("/login");
  }

  if (user.role !== "SUPER_ADMIN") {
    redirect(getHomeRouteForRole(user.role));
  }

  const [initialIncidents, storage, directory, users] = await Promise.all([
    listIncidentsForActor({ actor: user }),
    getStorageInfo(),
    getTransportDirectory(),
    listUsers(),
  ]);

  return (
    <AppShell user={user}>
      <AdminDashboardClient
        initialIncidents={initialIncidents}
        initialUsers={users}
        initialDepartments={directory.departments}
        initialDepots={directory.depots}
        initialTeams={directory.responseTeams}
        storageMode={storage.mode}
      />
    </AppShell>
  );
}
