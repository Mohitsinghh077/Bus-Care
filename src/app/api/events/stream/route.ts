import { getSessionUser } from "@/lib/auth";
import { findUserById } from "@/lib/db";
import {
  subscribeRealtimeEvents,
  type BusCareRealtimeEvent,
} from "@/lib/realtime-bus";
import type { PublicUser } from "@/lib/types";

export const dynamic = "force-dynamic";

function isEventRelevantToActor(
  event: BusCareRealtimeEvent,
  actor: PublicUser
): boolean {
  if (actor.role === "SUPER_ADMIN" || actor.role === "TRANSPORT_OFFICER") {
    return true;
  }

  if (event.type === "incident:created") {
    return false;
  }

  if (event.type === "incident:updated") {
    if (actor.role === "DEPOT_MANAGER") {
      return Boolean(actor.depotId && event.depotId === actor.depotId);
    }
    if (actor.role === "RESPONSE_TEAM") {
      return Boolean(
        actor.responseTeamId && event.responseTeamId === actor.responseTeamId
      );
    }
    // Passenger sees updates and refreshes their scoped view
    return true;
  }

  if (event.type === "notification:created") {
    if (event.targetUserId && event.targetUserId === actor.id) return true;
    if (event.targetRole && event.targetRole === actor.role) {
      if (actor.role === "DEPOT_MANAGER" && event.targetDepotId) {
        return event.targetDepotId === actor.depotId;
      }
      if (actor.role === "RESPONSE_TEAM" && event.targetTeamId) {
        return event.targetTeamId === actor.responseTeamId;
      }
      return true;
    }
    return false;
  }

  return false;
}

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return new Response(JSON.stringify({ error: "Authentication required." }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const actor = await findUserById(session.userId, session);
  if (!actor) {
    return new Response(JSON.stringify({ error: "User not found." }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (eventName: string, payload: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(
              `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`
            )
          );
        } catch {
          // Stream closed
        }
      };

      send("connected", {
        role: actor.role,
        timestamp: new Date().toISOString(),
      });

      const unsubscribe = subscribeRealtimeEvents((event) => {
        if (isEventRelevantToActor(event, actor)) {
          send(event.type, event);
        }
      });

      const keepalive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: keepalive ${Date.now()}\n\n`));
        } catch {
          clearInterval(keepalive);
        }
      }, 15000);

      cleanup = () => {
        clearInterval(keepalive);
        unsubscribe();
      };
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
