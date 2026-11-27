import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  createDepot,
  createResponseTeam,
  findUserById,
  getTransportDirectory,
} from "@/lib/db";

export async function GET() {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const directory = await getTransportDirectory();
    const externalAlertsConfigured = Boolean(
      process.env.SMS_WEBHOOK_URL ||
        (process.env.SMTP_HOST && process.env.SMTP_USER)
    );

    return NextResponse.json(
      {
        ...directory,
        externalAlertsConfigured,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("[GET /api/transport/directory] Error:", err);
    return NextResponse.json(
      { error: "Failed to load transport directory." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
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
        { error: "Forbidden: only Super Admin can create depots or teams." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const kind = typeof body?.kind === "string" ? body.kind : "";

    if (kind === "depot") {
      const name = typeof body?.name === "string" ? body.name.trim() : "";
      const code = typeof body?.code === "string" ? body.code.trim() : "";
      const city = typeof body?.city === "string" ? body.city.trim() : "";
      const address =
        typeof body?.address === "string" ? body.address.trim() : "";
      const departmentId =
        typeof body?.departmentId === "string" && body.departmentId.trim()
          ? body.departmentId.trim()
          : undefined;

      if (!name || !code || !city) {
        return NextResponse.json(
          { error: "Depot name, code, and city are required." },
          { status: 400 }
        );
      }

      const depot = await createDepot({
        name,
        code,
        city,
        address: address || `${city} Transport Depot`,
        departmentId,
      });

      return NextResponse.json({ depot }, { status: 201 });
    }

    if (kind === "team") {
      const name = typeof body?.name === "string" ? body.name.trim() : "";
      const code = typeof body?.code === "string" ? body.code.trim() : "";
      const vehicleNumber =
        typeof body?.vehicleNumber === "string"
          ? body.vehicleNumber.trim()
          : "";
      const contactPhone =
        typeof body?.contactPhone === "string"
          ? body.contactPhone.trim()
          : "";
      const specialty =
        typeof body?.specialty === "string" ? body.specialty.trim() : "";
      const depotId =
        typeof body?.depotId === "string" ? body.depotId.trim() : "";

      if (!name || !code || !depotId) {
        return NextResponse.json(
          { error: "Team name, code, and depotId are required." },
          { status: 400 }
        );
      }

      const team = await createResponseTeam({
        name,
        code,
        vehicleNumber: vehicleNumber || "RESP-VAN-01",
        contactPhone: contactPhone || "+91-1800-000-000",
        specialty: specialty || "Emergency Breakdown & Rescue",
        depotId,
      });

      return NextResponse.json({ team }, { status: 201 });
    }

    return NextResponse.json(
      { error: "Invalid creation kind. Use 'depot' or 'team'." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[POST /api/transport/directory] Error:", err);
    return NextResponse.json(
      { error: "Failed to create directory resource." },
      { status: 500 }
    );
  }
}
