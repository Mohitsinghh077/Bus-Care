import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { createOrDeduplicateIncident } from "@/lib/db";
import { validateIncidentInput } from "@/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const items = Array.isArray(body?.incidents) ? body.incidents : [];

    if (items.length === 0) {
      return NextResponse.json({ synced: [], failed: [] });
    }

    const session = await getSessionUser();
    const synced = [];
    const failed = [];

    for (const rawItem of items) {
      const validation = validateIncidentInput(rawItem);
      if (!validation.valid) {
        failed.push({
          incidentCode: rawItem?.incidentCode || null,
          error: validation.error,
        });
        continue;
      }

      const result = await createOrDeduplicateIncident(
        validation.data,
        session?.userId ?? null,
        session?.name ?? null
      );
      synced.push({
        incident: result.incident,
        deduplicated: result.deduplicated,
      });
    }

    return NextResponse.json({ synced, failed });
  } catch (error) {
    console.error("POST /api/incidents/sync error:", error);
    return NextResponse.json(
      { error: "Batch synchronization failed." },
      { status: 500 }
    );
  }
}
