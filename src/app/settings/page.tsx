import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { findUserById, getStorageInfo } from "@/lib/db";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsClient } from "@/components/settings/SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getSessionUser();
  if (!session) {
    redirect("/login?redirect=/settings");
  }

  const user = await findUserById(session.userId, session);
  if (!user) {
    redirect("/login");
  }

  const storage = await getStorageInfo();

  return (
    <AppShell user={user}>
      <SettingsClient user={user} storageMode={storage.mode} />
    </AppShell>
  );
}
