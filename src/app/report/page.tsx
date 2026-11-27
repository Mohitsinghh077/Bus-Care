import React from "react";
import { getSessionUser } from "@/lib/auth";
import { findUserById } from "@/lib/db";
import { AppShell } from "@/components/layout/AppShell";
import { ReportSOSClient } from "@/components/report/ReportSOSClient";

export const dynamic = "force-dynamic";

export default async function ReportPage() {
  const session = await getSessionUser();
  const user = session ? await findUserById(session.userId, session) : null;

  return (
    <AppShell user={user}>
      <ReportSOSClient user={user} />
    </AppShell>
  );
}
