import { Centrifuge, type Subscription } from "centrifuge";
import { api } from "./api";

const REALTIME_URL = "ws://127.0.0.1:8000/connection/websocket";

export const communityFeedChannel = "community:feed";
export const communityPostChannel = (postId: string) => `community:post:${postId}`;

export interface RealtimePublication {
  type: string;
  [key: string]: unknown;
}

export async function createRealtimeClient(userId: string) {
  const { token } = await api.getRealtimeToken(userId);
  const client = new Centrifuge(REALTIME_URL, { token });
  client.connect();
  return client;
}

export async function subscribeRealtime(
  client: Centrifuge,
  userId: string,
  channel: string,
  onPublication: (publication: RealtimePublication) => void
): Promise<Subscription> {
  const { token } = await api.getRealtimeSubscriptionToken(userId, channel);
  const subscription = client.newSubscription(channel, { token });
  subscription.on("publication", (context) => onPublication(context.data as RealtimePublication));
  subscription.subscribe();
  return subscription;
}
