import assert from "node:assert/strict";
import test from "node:test";
import { createSeedState } from "../src/seed.js";
import { InMemoryStateStore } from "../src/store.js";

test("in memory store persists saved mutations across loads", async () => {
  const store = new InMemoryStateStore(createSeedState());
  const state = await store.load();
  state.users[0].nickname = "Changed";

  await store.save(state);
  const reloaded = await store.load();

  assert.equal(reloaded.users[0].nickname, "Changed");
});

test("in memory store isolates unsaved loaded state", async () => {
  const store = new InMemoryStateStore(createSeedState());
  const state = await store.load();
  state.users[0].nickname = "Unsaved";

  const reloaded = await store.load();

  assert.notEqual(reloaded.users[0].nickname, "Unsaved");
});

test("atomic mutations preserve both concurrent writers", async () => {
  const store = new InMemoryStateStore(createSeedState());
  const initial = (await store.load()).users[0].level;
  await Promise.all([
    store.mutate(async (state) => { await new Promise((resolve) => setTimeout(resolve, 10)); state.users[0].level += 1; }),
    store.mutate((state) => { state.users[0].level += 1; })
  ]);
  assert.equal((await store.load()).users[0].level, initial + 2);
});

test("failed mutation rolls back and does not poison the write queue", async () => {
  const store = new InMemoryStateStore(createSeedState());
  const initial = (await store.load()).users[0].level;
  await assert.rejects(store.mutate((state) => { state.users[0].level = 999; throw new Error("abort"); }), /abort/);
  await store.mutate((state) => { state.users[0].level += 1; });
  assert.equal((await store.load()).users[0].level, initial + 1);
});
