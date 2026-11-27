import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { createOrDeduplicateIncident, findUserById } from "@/lib/db";
import { validateIncidentInput } from "@/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const items = Array.isArray(body?.incidents) ? body.incidents : [];

    if (items.length === 0) {
      return NextResponse.json({ synced: [], failed: [] });
    }

    const session = await getSessionUser();
    const actor = session ? await findUserById(session.userId, session) : null;

    const synced = [];
    const failed = [];
    let authRejected = false;

    for (const rawItem of items) {
      const validation = validateIncidentInput(rawItem);
      if (!validation.valid) {
        failed.push({
          incidentCode: rawItem?.incidentCode || null,
          error: validation.error,
        });
        continue;
      }

      if (
        validation.data.userId &&
        (!actor || actor.id !== validation.data.userId)
      ) {
        authRejected = true;
        failed.push({
          incidentCode: validation.data.incidentCode || null,
          error:
            "Session expired or signed out. Please sign in to upload your saved SOS.",
          code: "SESSION_EXPIRED",
        });
        continue;
      }

      const result = await createOrDeduplicateIncident(
        validation.data,
        actor?.id ?? null,
        actor?.name ?? null
      );
      synced.push({
        incident: result.incident,
        deduplicated: result.deduplicated,
      });
    }

    if (authRejected && synced.length === 0) {
      return NextResponse.json(
        {
          error:
            "Session expired. Your SOS reports remain safely saved on this device — please sign in to sync.",
          code: "SESSION_EXPIRED",
          synced,
          failed,
        },
        { status: 401 }
      );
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
