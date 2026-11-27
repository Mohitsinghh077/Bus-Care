import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { findUserById, listIncidentsForActor } from "@/lib/db";
import { AppShell } from "@/components/layout/AppShell";
import { IncidentsClient } from "@/components/incidents/IncidentsClient";

export const dynamic = "force-dynamic";

export default async function IncidentsPage() {
  const session = await getSessionUser();
  if (!session) {
    redirect("/login?redirect=/incidents");
  }

  const user = await findUserById(session.userId, session);
  if (!user) {
    redirect("/login");
  }

  const initialIncidents = await listIncidentsForActor({ actor: user });

  return (
    <AppShell user={user}>
      <IncidentsClient user={user} initialIncidents={initialIncidents} />
    </AppShell>
  );
}
