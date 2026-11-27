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
import { DepotDashboardClient } from "@/components/depot/DepotDashboardClient";

export const dynamic = "force-dynamic";

export default async function DepotDashboardPage() {
  const session = await getSessionUser();
  if (!session) {
    redirect("/login?redirect=/depot/dashboard");
  }

  const user = await findUserById(session.userId, session);
  if (!user) {
    redirect("/login?redirect=/depot/dashboard");
  }

  if (user.role !== "DEPOT_MANAGER" && user.role !== "SUPER_ADMIN") {
    redirect(getHomeRouteForRole(user.role));
  }

  const [incidents, directory] = await Promise.all([
    listIncidentsForActor({ actor: user }),
    getTransportDirectory(),
  ]);

  const myDepot =
    directory.depots.find((d) => d.id === user.depotId) || directory.depots[0];

  return (
    <AppShell user={user}>
      <DepotDashboardClient
        user={user}
        depot={myDepot || null}
        responseTeams={directory.responseTeams}
        initialIncidents={incidents}
      />
    </AppShell>
  );
}
