import { onConnectionRecovery } from "./connection-recovery";
import { createRealtimeClient, subscribeRealtime, type RealtimePublication } from "./realtime";
import { sessionSnapshot, isCurrentSession, onSessionChange } from "./session";

type Listener = (event: RealtimePublication) => void;
const listeners = new Set<Listener>();
let connected = false;
let pending: Promise<void> | undefined;
let started = false;

export function listenUserEvents(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(event: RealtimePublication) {
  if (event.type === "car.dropped") {
    uni.showToast({ title: "有新放车，前往消息页查看", icon: "none" });
  }
  listeners.forEach(listener => listener(event));
}

// One account subscription per app, including before the player first opens Messages.
export async function connectUserEvents() {
  if (!started) {
    started = true;
    onSessionChange(() => {
      // realtime.ts disconnects the previous session's clients before this listener.
      connected = false;
      pending = undefined;
      notify({ type: "session.changed" });
      void connectUserEvents();
    });
    onConnectionRecovery(connectUserEvents);
  }
  if (connected || pending) return pending;
  const session = sessionSnapshot();
  if (!session.token || !session.userId) return;
  pending = (async () => {
    let client: Awaited<ReturnType<typeof createRealtimeClient>> | undefined;
    try {
      client = await createRealtimeClient(session.userId);
      if (!isCurrentSession(session)) { client.disconnect(); return; }
      await subscribeRealtime(client, session.userId, `user:${session.userId}`, event => {
        if (isCurrentSession(session)) notify(event);
      });
      if (isCurrentSession(session)) connected = true;
    } catch {
      client?.disconnect();
      // The message list still works over HTTP. Foreground/network recovery retries.
    } finally {
      if (isCurrentSession(session)) pending = undefined;
    }
  })();
  return pending;
}
