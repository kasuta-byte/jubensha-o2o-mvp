import { Centrifuge, type Subscription } from "centrifuge";
import { api } from "./api";
import { realtimeUrl } from './cloud-runtime';
import { UniWebSocket } from './uni-websocket';
import { sessionSnapshot, isCurrentSession, onSessionChange } from './session';
import { onConnectionRecovery } from './connection-recovery';

const REALTIME_URL = realtimeUrl(import.meta.env.VITE_REALTIME_URL);
const clients = new Map<Centrifuge, { session: ReturnType<typeof sessionSnapshot>; disconnect: () => void }>();
onSessionChange(() => { for (const client of [...clients.keys()]) client.disconnect(); });
onConnectionRecovery(() => {
  for (const [client, entry] of clients) {
    if (!isCurrentSession(entry.session)) { client.disconnect(); continue; }
    // App foreground and a network change may arrive during the same handshake.
    // Centrifuge owns its timeout and retry while connecting.
    if (client.state === "connecting") continue;
    entry.disconnect();
    client.connect();
  }
});

export const communityFeedChannel = "community:feed";
export const communityPostChannel = (postId: string) => `community:post:${postId}`;

export interface RealtimePublication {
  type: string;
  [key: string]: unknown;
}

export async function createRealtimeClient(userId: string) {
  const session = sessionSnapshot();
  if (!session.token || session.userId !== userId) throw new Error('请重新登录');
  const { token } = await api.getRealtimeToken(userId);
  if (!isCurrentSession(session)) throw new Error('账号已切换');
  const options: ConstructorParameters<typeof Centrifuge>[1] = { token, getToken: async () => {
    if (!isCurrentSession(session)) throw new Error('账号已切换');
    return (await api.getRealtimeToken(userId)).token;
  } };
  // #ifdef APP-PLUS
  options.websocket = UniWebSocket;
  // #endif
  const client = new Centrifuge(REALTIME_URL, options);
  const disconnect = client.disconnect.bind(client);
  clients.set(client, { session, disconnect });
  client.disconnect = () => { clients.delete(client); disconnect(); };
  client.connect();
  return client;
}

export async function subscribeRealtime(
  client: Centrifuge,
  userId: string,
  channel: string,
  onPublication: (publication: RealtimePublication) => void
): Promise<Subscription> {
  const session = clients.get(client)?.session;
  if (!session || !isCurrentSession(session)) throw new Error('连接已关闭');
  const { token } = await api.getRealtimeSubscriptionToken(userId, channel);
  if (!clients.has(client) || !isCurrentSession(session)) throw new Error('连接已关闭');
  const subscription = client.newSubscription(channel, { token, getToken: async () => {
    if (!isCurrentSession(session)) throw new Error('账号已切换');
    return (await api.getRealtimeSubscriptionToken(userId, channel)).token;
  } });
  const active = () => clients.has(client) && isCurrentSession(session);
  subscription.on("publication", (context) => { if (active()) onPublication(context.data as RealtimePublication); });
  // A fresh subscription may have missed publications while the network was down.
  subscription.on("subscribed", () => { if (active()) onPublication({ type: 'resync' }); });
  subscription.subscribe();
  return subscription;
}
