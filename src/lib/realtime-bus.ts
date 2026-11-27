import { EventEmitter } from "node:events";

export type BusCareRealtimeEvent =
  | {
      type: "incident:created";
      incidentCode: string;
      incidentId: string;
      departmentId: string | null;
      timestamp: string;
    }
  | {
      type: "incident:updated";
      incidentCode: string;
      incidentId: string;
      status: string;
      depotId: string | null;
      responseTeamId: string | null;
      timestamp: string;
    }
  | {
      type: "notification:created";
      notificationId: string;
      targetRole: string | null;
      targetUserId: string | null;
      targetDepotId: string | null;
      targetTeamId: string | null;
      timestamp: string;
    };

const globalForBus = globalThis as unknown as {
  buscareRealtimeEmitter?: EventEmitter;
};

function getEmitter(): EventEmitter {
  if (!globalForBus.buscareRealtimeEmitter) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalForBus.buscareRealtimeEmitter = emitter;
  }
  return globalForBus.buscareRealtimeEmitter;
}

export function publishRealtimeEvent(event: BusCareRealtimeEvent): void {
  getEmitter().emit("buscare-event", event);
}

export function subscribeRealtimeEvents(
  listener: (event: BusCareRealtimeEvent) => void
): () => void {
  const emitter = getEmitter();
  emitter.on("buscare-event", listener);
  return () => {
    emitter.off("buscare-event", listener);
  };
}
