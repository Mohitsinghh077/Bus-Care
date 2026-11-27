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
import { ResponseDashboardClient } from "@/components/response/ResponseDashboardClient";

export const dynamic = "force-dynamic";

export default async function ResponseDashboardPage() {
  const session = await getSessionUser();
  if (!session) {
    redirect("/login?redirect=/response/dashboard");
  }

  const user = await findUserById(session.userId, session);
  if (!user) {
    redirect("/login?redirect=/response/dashboard");
  }

  if (user.role !== "RESPONSE_TEAM" && user.role !== "SUPER_ADMIN") {
    redirect(getHomeRouteForRole(user.role));
  }

  const [incidents, directory] = await Promise.all([
    listIncidentsForActor({ actor: user }),
    getTransportDirectory(),
  ]);

  const team =
    directory.responseTeams.find((t) => t.id === user.responseTeamId) ||
    directory.responseTeams[0] ||
    null;

  return (
    <AppShell user={user}>
      <ResponseDashboardClient team={team} initialIncidents={incidents} />
    </AppShell>
  );
}
