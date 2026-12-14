const test = require('node:test');
const assert = require('node:assert/strict');
const { runtime } = require('./auth-runtime.test.cjs');

test('page recovery refreshes visible pages and refreshes again after foreground show', async () => {
  const hooks = {};
  const r = runtime({ '@dcloudio/uni-app': {
    onShow: cb => hooks.show = cb, onHide: cb => hooks.hide = cb, onUnload: cb => hooks.unload = cb
  } });
  let reads = 0;
  r.load('use-page-recovery').usePageRecovery(() => { reads++; });
  const recovery = r.load('connection-recovery');
  hooks.show(); await recovery.recoverConnection(); assert.equal(reads, 1);
  hooks.hide(); await recovery.recoverConnection(); assert.equal(reads, 1);
  // App foreground fires before the page is subscribed again.
  hooks.show(); await Promise.resolve(); assert.equal(reads, 2);
  hooks.unload(); await recovery.recoverConnection(); assert.equal(reads, 2);
});

test('SocketTask adapter forwards text, lifecycle and close without a browser WebSocket', () => {
  const r = runtime(); const events = {}, sent = [], closed = [];
  r.uni.connectSocket = options => { assert.equal(options.url, 'wss://example.test/ws'); return { onOpen: cb => events.open = cb, onMessage: cb => events.message = cb, onError: cb => events.error = cb, onClose: cb => events.close = cb, send: x => sent.push(x), close: x => closed.push(x) }; };
  const { UniWebSocket } = r.load('uni-websocket');
  const ws = new UniWebSocket('wss://example.test/ws');
  let message, close; ws.onmessage = x => message = x.data; ws.onclose = x => close = x;
  events.open({}); assert.equal(ws.readyState, 1); ws.send('hello'); assert.equal(sent[0].data, 'hello');
  events.message({ data: 'reply' }); assert.equal(message, 'reply');
  ws.close(1000, 'done'); assert.equal(ws.readyState, 2); assert.equal(closed[0].code, 1000);
  events.close({ code: 1000, reason: 'done' }); assert.equal(ws.readyState, 3); assert.equal(close.code, 1000);
});
test('Android handshake error without onClose is reported as a single connection loss so the client can retry', async () => {
  const r = runtime(), events = {}, closed = [];
  r.uni.connectSocket = () => ({
    onOpen: cb => events.open = cb, onMessage() {}, onError: cb => events.error = cb, onClose: cb => events.close = cb,
    close() {}
  });
  const ws = new (r.load("uni-websocket").UniWebSocket)("ws://127.0.0.1");
  ws.onclose = event => closed.push(event);
  events.error({ errMsg: "handshake failed" });
  await new Promise(resolve => setTimeout(resolve, 160));
  assert.equal(ws.readyState, 3);
  events.close({ code: 1006 });
  events.open({});
  assert.deepEqual(closed.map(event => event.code), [1006]);
  assert.equal(ws.readyState, 3);
});
test('restoration runs only registered readonly refreshes and coalesces duplicate events', async () => {
  const r = runtime(), recovery = r.load('connection-recovery');
  let reads = 0, finish;
  const stop = recovery.onConnectionRecovery(() => { reads++; return new Promise(resolve => { finish = resolve; }); });
  const first = recovery.recoverConnection(); const second = recovery.recoverConnection();
  await Promise.resolve(); assert.equal(reads, 1); finish(); await Promise.all([first, second]);
  stop(); await recovery.recoverConnection(); assert.equal(reads, 1);
  r.storage.clear(); recovery.onConnectionRecovery(() => { reads++; });
  await recovery.recoverConnection(); assert.equal(reads, 1);
});
test('network recovery handles mobile/wifi transitions and skips unchanged callbacks', async () => {
  const r = runtime(), recovery = r.load('connection-recovery'); let handler, reads = 0;
  r.uni.onNetworkStatusChange = cb => { handler = cb; }; r.uni.getNetworkType = () => {};
  recovery.onConnectionRecovery(() => { reads++; }); recovery.startNetworkRecovery(); recovery.startNetworkRecovery();
  handler({ isConnected: false, networkType: 'none' });
  handler({ isConnected: true, networkType: '4g' }); await recovery.recoverConnection(); assert.equal(reads, 1);
  handler({ isConnected: true, networkType: '4g' }); await Promise.resolve(); assert.equal(reads, 1);
  handler({ isConnected: true, networkType: 'wifi' }); await recovery.recoverConnection(); assert.equal(reads, 2);
});

test('browser online event recovers even when Network Information API keeps reporting 4g', async () => {
  const events = {}, r = runtime({}, { addEventListener: (name, callback) => { events[name] = callback; } });
  r.uni.onNetworkStatusChange = () => {};
  r.uni.getNetworkType = ({success}) => success({networkType:'4g'});
  const recovery = r.load('connection-recovery'); let reads = 0;
  recovery.onConnectionRecovery(() => {reads++;}); recovery.startNetworkRecovery();
  assert.equal(typeof events.online, 'function');
  events.offline(); events.online();
  await recovery.recoverConnection();
  assert.equal(reads,1);
});
test('foreground user notifications share one connection and stop delivering after switching accounts', async () => {
  const subscriptions = [], alerts = [];
  class Centrifuge {
    connect() {}
    disconnect() {}
    newSubscription(channel) {
      const events = {};
      subscriptions.push({ channel, events });
      return { on(name, fn) { events[name] = fn; }, subscribe() {} };
    }
  }
  const r = runtime({ centrifuge: { Centrifuge } });
  const session = r.load('session');
  r.uni.showToast = toast => alerts.push(toast.title);
  const api = r.load('api').api;
  api.getRealtimeToken = api.getRealtimeSubscriptionToken = async () => ({ token: "test" });
  const events = r.load('user-events');
  const seen = [];
  const detach = events.listenUserEvents(event => seen.push(event.type));
  await Promise.all([events.connectUserEvents(), events.connectUserEvents()]);
  assert.equal(subscriptions.length, 1);
  subscriptions[0].events.publication({ data: { type: "car.dropped" } });
  assert.equal(alerts.length, 1);
  session.saveSession("another", "new");
  await events.connectUserEvents();
  assert.equal(subscriptions.length, 2);
  assert.equal(subscriptions[1].channel, "user:new");
  subscriptions[0].events.publication({ data: { type: "car.dropped" } });
  assert.equal(alerts.length, 1);
  assert.deepEqual(seen, ["car.dropped", "session.changed"]);
  detach();
  subscriptions[1].events.publication({ data: { type: "car.dropped" } });
  assert.equal(alerts.length, 2);
  assert.equal(seen.length, 2);
  session.clearSession();
  await events.connectUserEvents();
  assert.equal(subscriptions.length, 2);
});

test('foreground recovery preserves an in-flight handshake but logout cancels it', async () => {
  let connects = 0, disconnects = 0;
  class Centrifuge {
    connect() { this.state = 'connecting'; connects++; }
    disconnect() { this.state = 'disconnected'; disconnects++; }
  }
  const r = runtime({ centrifuge: { Centrifuge } });
  const realtime = r.load('realtime');
  const handshake = realtime.createRealtimeClient('old-user');
  r.requests[0].success({ statusCode: 200, data: { token: 'test' } });
  const client = await handshake;
  await r.load('connection-recovery').recoverConnection();
  assert.equal(client.state, 'connecting');
  assert.equal(connects, 1);
  assert.equal(disconnects, 0);
  r.load('session').clearSession();
  assert.equal(disconnects, 1);
  assert.equal(client.state, 'disconnected');
});

test('realtime resubscribes with readonly resync and logout disconnects all clients', async () => {
  const events = {}; let connects = 0, disconnects = 0, resyncs = 0;
  class Centrifuge {
    constructor(url, options) { this.options = options; }
    connect() { connects++; }
    disconnect() { disconnects++; }
    newSubscription() { return { on: (name, cb) => { events[name] = cb; }, subscribe() {} }; }
  }
  const r = runtime({ centrifuge: { Centrifuge } }), realtime = r.load('realtime');
  const pending = realtime.createRealtimeClient('old-user');
  r.requests[0].success({ statusCode: 200, data: { token: 'connection-jwt' } });
  const client = await pending;
  const subscribe = realtime.subscribeRealtime(client, 'old-user', 'chat:x', () => { resyncs++; });
  r.requests[1].success({ statusCode: 200, data: { token: 'subscription-jwt' } }); await subscribe;
  assert.equal(typeof events.subscribed, 'function'); events.subscribed({}); events.subscribed({}); assert.equal(resyncs, 2);
  await r.load('connection-recovery').recoverConnection(); assert.equal(connects, 2);
  r.load('session').clearSession(); assert.equal(disconnects, 2);
  events.publication({ data: { type: 'new_message' } }); assert.equal(resyncs, 2);
  await r.load('connection-recovery').recoverConnection(); assert.equal(connects, 2);
});
