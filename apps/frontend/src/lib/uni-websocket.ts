// Centrifuge uses the WebSocket constructor and these four event properties.
// App builds have SocketTask, but no browser WebSocket global.
export class UniWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readyState = 0;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: string | ArrayBuffer }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  private task: UniApp.SocketTask;
  private failureTimer?: ReturnType<typeof setTimeout>;

  private finish(code: number, reason: string) {
    if (this.readyState === UniWebSocket.CLOSED) return;
    if (this.failureTimer) clearTimeout(this.failureTimer);
    this.readyState = UniWebSocket.CLOSED;
    this.onclose?.({ code, reason });
  }

  constructor(url: string, protocols?: string | string[]) {
    this.task = uni.connectSocket({ url, protocols: typeof protocols === 'string' ? [protocols] : protocols, complete: () => undefined });
    this.task.onOpen(event => { if (this.readyState !== 0) return; this.readyState = 1; this.onopen?.(event); });
    this.task.onMessage(event => { if (this.readyState === 1) this.onmessage?.(event); });
    this.task.onError(event => {
      if (this.readyState === UniWebSocket.CLOSED) return;
      this.onerror?.(event);
      // Some Android runtimes report only onError for a rejected handshake.
      // Centrifuge schedules its retry on close, so synthesize it if none follows.
      if (this.readyState === UniWebSocket.CONNECTING && !this.failureTimer) {
        this.failureTimer = setTimeout(() => {
          if (this.readyState === UniWebSocket.CONNECTING) this.finish(1006, "");
        }, 100);
      }
    });
    this.task.onClose(event => this.finish(event.code || 1006, event.reason || ""));
  }
  send(data: string | ArrayBuffer) {
    if (this.readyState !== 1) throw new Error('Socket is not open');
    this.task.send({ data, fail: error => this.onerror?.(error) });
  }
  close(code = 1000, reason = '') {
    if (this.readyState >= 2) return;
    this.readyState = 2;
    this.task.close({ code, reason });
  }
}
