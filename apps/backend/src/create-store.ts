import "dotenv/config";
import { createSeedState } from "./seed.js";
import { PrismaStateStore } from "./prisma-store.js";
import { InMemoryStateStore, type StateStore } from "./store.js";

export async function createStateStore(): Promise<StateStore> {
  if (process.env.USE_PRISMA === "true") {
    if (!process.env.DATABASE_URL) {
      throw new Error("USE_PRISMA=true requires DATABASE_URL");
    }
    return new PrismaStateStore();
  }

  return new InMemoryStateStore(createSeedState());
}
