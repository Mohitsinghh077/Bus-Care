import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  findUserById,
  listNotificationsForActor,
  markNotificationsRead,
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

    const actor = await findUserById(session.userId, session);
    if (!actor) {
      return NextResponse.json({ notifications: [], unreadCount: 0 });
    }

    const notifications = await listNotificationsForActor(actor);
    const unreadCount = notifications.filter((n) => !n.read).length;

    return NextResponse.json(
      {
        notifications,
        unreadCount,
        externalAlertsConfigured: Boolean(
          process.env.SMS_WEBHOOK_URL ||
            (process.env.SMTP_HOST && process.env.SMTP_USER)
        ),
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("[GET /api/notifications] Error:", err);
    return NextResponse.json(
      { error: "Failed to load notifications." },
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

    const body = await request.json().catch(() => ({}));
    const notificationId =
      typeof body?.notificationId === "string" ? body.notificationId : undefined;

    await markNotificationsRead(session.userId, notificationId);

    const actor = await findUserById(session.userId, session);
    const notifications = actor ? await listNotificationsForActor(actor) : [];
    const unreadCount = notifications.filter((n) => !n.read).length;

    return NextResponse.json({ notifications, unreadCount }, { status: 200 });
  } catch (err) {
    console.error("[PATCH /api/notifications] Error:", err);
    return NextResponse.json(
      { error: "Failed to update notifications." },
      { status: 500 }
    );
  }
}
