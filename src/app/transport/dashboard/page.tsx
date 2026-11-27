import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import {
  findUserById,
  getTransportDirectory,
  listIncidentsForActor,
} from "@/lib/db";
import { getHomeRouteForRole } from "@/lib/types";
import { AppShell } from "@/components/layout/AppShell";
import { TransportDashboardClient } from "@/components/transport/TransportDashboardClient";

export const dynamic = "force-dynamic";

export default async function TransportDashboardPage() {
  const session = await getSessionUser();
  if (!session) {
    redirect("/login?redirect=/transport/dashboard");
  }

  const user = await findUserById(session.userId, session);
  if (!user) {
    redirect("/login?redirect=/transport/dashboard");
  }

  if (user.role !== "TRANSPORT_OFFICER" && user.role !== "SUPER_ADMIN") {
    redirect(getHomeRouteForRole(user.role));
  }

  const [incidents, directory] = await Promise.all([
    listIncidentsForActor({ actor: user }),
    getTransportDirectory(),
  ]);

  return (
    <AppShell user={user}>
      <TransportDashboardClient
        initialIncidents={incidents}
        departments={directory.departments}
        depots={directory.depots}
        responseTeams={directory.responseTeams}
      />
    </AppShell>
  );
}
