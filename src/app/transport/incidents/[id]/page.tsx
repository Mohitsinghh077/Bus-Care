import React from "react";
import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import {
  findUserById,
  getIncidentByIdForActor,
  getTransportDirectory,
} from "@/lib/db";
import { getHomeRouteForRole } from "@/lib/types";
import { AppShell } from "@/components/layout/AppShell";
import { IncidentDetailClient } from "@/components/transport/IncidentDetailClient";

export const dynamic = "force-dynamic";

export default async function TransportIncidentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSessionUser();
  if (!session) {
    redirect(`/login?redirect=/transport/incidents/${id}`);
  }

  const user = await findUserById(session.userId, session);
  if (!user) {
    redirect(`/login?redirect=/transport/incidents/${id}`);
  }

  if (
    user.role !== "TRANSPORT_OFFICER" &&
    user.role !== "DEPOT_MANAGER" &&
    user.role !== "RESPONSE_TEAM" &&
    user.role !== "SUPER_ADMIN"
  ) {
    redirect(getHomeRouteForRole(user.role));
  }

  const [incident, directory] = await Promise.all([
    getIncidentByIdForActor(id, user),
    getTransportDirectory(),
  ]);

  if (!incident) {
    notFound();
  }

  return (
    <AppShell user={user}>
      <IncidentDetailClient
        initialIncident={incident}
        actorRole={user.role}
        depots={directory.depots}
        responseTeams={directory.responseTeams}
      />
    </AppShell>
  );
}
