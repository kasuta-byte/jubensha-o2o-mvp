import "dotenv/config";
import { createSeedState } from "./seed.js";
import { PrismaStateStore } from "./prisma-store.js";

const store = new PrismaStateStore();

try {
  await store.save(createSeedState({ includeAiExamples: false }));
  console.log("Prisma database seeded from createSeedState().");
} finally {
  await store.close();
}
