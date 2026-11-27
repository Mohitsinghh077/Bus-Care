import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  findUserById,
  listUsers,
  updateUserRoleAssignment,
} from "@/lib/db";
import { normalizeUserRole, type UserRole } from "@/lib/types";

const ALLOWED_ROLES: UserRole[] = [
  "PASSENGER",
  "TRANSPORT_OFFICER",
  "DEPOT_MANAGER",
  "RESPONSE_TEAM",
  "SUPER_ADMIN",
];

export async function GET() {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const actor = await findUserById(session.userId, session);
    if (!actor || actor.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Super Admin access required." },
        { status: 403 }
      );
    }

    const users = await listUsers();
    return NextResponse.json({ users }, { status: 200 });
  } catch (err) {
    console.error("[GET /api/admin/users] Error:", err);
    return NextResponse.json(
      { error: "Failed to fetch users." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const actor = await findUserById(session.userId, session);
    if (!actor || actor.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Super Admin access required." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const userId = typeof body?.userId === "string" ? body.userId.trim() : "";
    const rawRole = typeof body?.role === "string" ? body.role.trim() : "";

    if (!userId || !rawRole) {
      return NextResponse.json(
        { error: "userId and role are required." },
        { status: 400 }
      );
    }

    const normalizedRole = normalizeUserRole(rawRole);
    if (!ALLOWED_ROLES.includes(normalizedRole)) {
      return NextResponse.json({ error: "Invalid role." }, { status: 400 });
    }

    const updated = await updateUserRoleAssignment(userId, {
      role: normalizedRole,
      departmentId:
        body?.departmentId === undefined ? undefined : body.departmentId,
      depotId: body?.depotId === undefined ? undefined : body.depotId,
      responseTeamId:
        body?.responseTeamId === undefined ? undefined : body.responseTeamId,
    });

    if (!updated) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    return NextResponse.json({ user: updated }, { status: 200 });
  } catch (err) {
    console.error("[PATCH /api/admin/users] Error:", err);
    return NextResponse.json(
      { error: "Failed to update user role assignment." },
      { status: 500 }
    );
  }
}
