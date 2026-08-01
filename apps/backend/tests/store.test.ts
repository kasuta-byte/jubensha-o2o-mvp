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
