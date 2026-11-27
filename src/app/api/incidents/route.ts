import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  createOrDeduplicateIncident,
  findUserById,
  getStorageInfo,
  listIncidentsForActor,
} from "@/lib/db";
import { validateIncidentInput } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const actor = await findUserById(session.userId, session);
    if (!actor) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = request.nextUrl;
    const status = searchParams.get("status");
    const priority = searchParams.get("priority");
    const search = searchParams.get("search");
    const emergencyType = searchParams.get("emergencyType");

    const incidents = await listIncidentsForActor({
      actor,
      status,
      priority,
      search,
      emergencyType,
    });

    const storage = await getStorageInfo();

    return NextResponse.json({
      incidents,
      storageMode: storage.mode,
    });
  } catch (error) {
    console.error("GET /api/incidents error:", error);
    return NextResponse.json(
      { error: "Failed to fetch incidents." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validation = validateIncidentInput(body);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const session = await getSessionUser();
    const actor = session ? await findUserById(session.userId, session) : null;

    if (
      validation.data.userId &&
      (!actor || actor.id !== validation.data.userId)
    ) {
      return NextResponse.json(
        {
          error:
            "Your login session has expired. Please sign in to upload your saved SOS.",
          code: "SESSION_EXPIRED",
        },
        { status: 401 }
      );
    }

    const result = await createOrDeduplicateIncident(
      validation.data,
      actor?.id ?? null,
      actor?.name ?? null
    );

    return NextResponse.json(
      {
        incident: result.incident,
        deduplicated: result.deduplicated,
      },
      { status: result.deduplicated ? 200 : 201 }
    );
  } catch (error) {
    console.error("POST /api/incidents error:", error);
    return NextResponse.json(
      { error: "Failed to record emergency report." },
      { status: 500 }
    );
  }
}
