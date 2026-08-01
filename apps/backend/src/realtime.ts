import { webcrypto } from "node:crypto";
import { SignJWT } from "jose";

if (!globalThis.crypto) {
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
}

export type RealtimeChannel =
  | `user:${string}`
  | `chat:${string}`
  | `car:${string}`
  | `session:${string}`
  | "community:feed"
  | `community:post:${string}`;

export interface RealtimeEvent {
  type: string;
  [key: string]: unknown;
}

function secretKey() {
  return new TextEncoder().encode(process.env.CENTRIFUGO_JWT_SECRET ?? "local-development-realtime-secret");
}

export function userChannel(userId: string): RealtimeChannel {
  return `user:${userId}`;
}

export function chatChannel(chatId: string): RealtimeChannel {
  return `chat:${chatId}`;
}

export function carChannel(carGroupId: string): RealtimeChannel {
  return `car:${carGroupId}`;
}

export function communityFeedChannel(): RealtimeChannel {
  return "community:feed";
}

export function communityPostChannel(postId: string): RealtimeChannel {
  return `community:post:${postId}`;
}

export async function createConnectionToken(userId: string) {
  return new SignJWT({
    sub: userId,
    name: userId
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(secretKey());
}

export async function createSubscriptionToken(userId: string, channel: RealtimeChannel) {
  return new SignJWT({ sub: userId, channel })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(secretKey());
}

export class RealtimeGateway {
  private readonly enabled = process.env.REALTIME_ENABLED !== "false";
  private readonly baseUrl = (process.env.CENTRIFUGO_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");

  async publish(channel: RealtimeChannel, data: RealtimeEvent) {
    if (!this.enabled) return;

    try {
      const response = await fetch(`${this.baseUrl}/api/publish`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": process.env.CENTRIFUGO_API_KEY ?? ""
        },
        body: JSON.stringify({ channel, data })
      });
      if (!response.ok) {
        console.warn(`Centrifugo publish failed: ${response.status}`);
      }
    } catch (error) {
      console.warn(`Centrifugo unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
