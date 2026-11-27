import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  findUserById,
  getIncidentByIdForActor,
  transitionIncidentWorkflow,
} from "@/lib/db";
import {
  WORKFLOW_STATUSES,
  type IncidentPriority,
  type IncidentStatus,
} from "@/lib/types";

const ALLOWED_PRIORITIES: IncidentPriority[] = [
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
];

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const actor = await findUserById(session.userId, session);
    if (!actor) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const incident = await getIncidentByIdForActor(id, actor);
    if (!incident) {
      return NextResponse.json(
        { error: "Incident not found or access denied." },
        { status: 404 }
      );
    }

    return NextResponse.json({ incident });
  } catch (error) {
    console.error("GET /api/incidents/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to load incident details." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const actor = await findUserById(session.userId, session);
    if (!actor) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (actor.role === "PASSENGER") {
      return NextResponse.json(
        { error: "Authorized transport or operations role required." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await getIncidentByIdForActor(id, actor);
    if (!existing) {
      return NextResponse.json(
        { error: "Incident not found or outside your operational scope." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const newStatus = body.status as IncidentStatus | undefined;
    const priority = body.priority as IncidentPriority | undefined;
    const depotId =
      typeof body.depotId === "string" || body.depotId === null
        ? body.depotId
        : undefined;
    const responseTeamId =
      typeof body.responseTeamId === "string" || body.responseTeamId === null
        ? body.responseTeamId
        : undefined;
    const escalated =
      typeof body.escalated === "boolean" ? body.escalated : undefined;
    const busNumber =
      typeof body.busNumber === "string" || body.busNumber === null
        ? body.busNumber
        : undefined;
    const notes = typeof body.notes === "string" ? body.notes.trim() : null;
    const actionLabel =
      typeof body.actionLabel === "string" ? body.actionLabel.trim() : undefined;

    if (newStatus && !WORKFLOW_STATUSES.includes(newStatus)) {
      return NextResponse.json(
        { error: "Invalid workflow status." },
        { status: 400 }
      );
    }
    if (priority && !ALLOWED_PRIORITIES.includes(priority)) {
      return NextResponse.json(
        { error: "Invalid priority level." },
        { status: 400 }
      );
    }

    // Enforce granular role workflow permissions
    if (actor.role === "DEPOT_MANAGER") {
      if (depotId && depotId !== actor.depotId) {
        return NextResponse.json(
          { error: "Depot managers cannot reassign incidents to other depots." },
          { status: 403 }
        );
      }
      if (newStatus && !["TEAM_ASSIGNED", "ASSISTANCE_DISPATCHED", "RESOLVED", "UNDER_REVIEW"].includes(newStatus)) {
        return NextResponse.json(
          { error: "Depot managers can assign teams or update assistance status." },
          { status: 403 }
        );
      }
    }

    if (actor.role === "RESPONSE_TEAM") {
      if (depotId !== undefined || responseTeamId !== undefined) {
        return NextResponse.json(
          { error: "Response teams cannot reassign depots or teams." },
          { status: 403 }
        );
      }
      if (
        newStatus &&
        !["ASSISTANCE_DISPATCHED", "RESOLVED"].includes(newStatus)
      ) {
        return NextResponse.json(
          { error: "Response teams can only update dispatch or resolved status." },
          { status: 403 }
        );
      }
    }

    const updated = await transitionIncidentWorkflow({
      idOrCode: existing.id,
      actor,
      newStatus,
      depotId,
      responseTeamId,
      priority,
      escalated,
      busNumber,
      notes,
      actionLabel,
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Incident not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ incident: updated });
  } catch (error) {
    console.error("PATCH /api/incidents/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update incident workflow." },
      { status: 500 }
    );
  }
}
