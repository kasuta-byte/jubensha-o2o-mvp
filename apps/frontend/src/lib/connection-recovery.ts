import { sessionSnapshot, isCurrentSession } from './session';

const listeners = new Set<() => void | Promise<unknown>>();
let running: Promise<void> | undefined;
let started = false;
let network = '';

// Register only reads and realtime reconnects. Never register payment/order writes.
export function onConnectionRecovery(listener: () => void | Promise<unknown>) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function recoverConnection(): Promise<void> {
  const session = sessionSnapshot();
  if (!session.token || !session.userId) return Promise.resolve();
  if (running) return running;
  running = Promise.allSettled([...listeners].map(listener => Promise.resolve().then(() => {
    if (isCurrentSession(session) && listeners.has(listener)) return listener();
  }))).then(() => undefined).finally(() => { running = undefined; });
  return running;
}
export function startNetworkRecovery() {
  if (started) return;
  started = true;
  // #ifdef H5
  // Chromium can keep effectiveType="4g" while offline; uni's H5 API then
  // omits the disconnect. The browser's own online event remains authoritative.
  if (typeof window !== 'undefined') {
    window.addEventListener('offline', () => { network = 'none'; });
    window.addEventListener('online', () => { network = 'unknown'; void recoverConnection(); });
  }
  // #endif
  uni.getNetworkType({ success: result => { network = result.networkType; } });
  uni.onNetworkStatusChange(result => {
    const next = result.isConnected ? result.networkType : 'none';
    const changed = network !== next;
    network = next;
    if (result.isConnected && changed) void recoverConnection();
  });
}
