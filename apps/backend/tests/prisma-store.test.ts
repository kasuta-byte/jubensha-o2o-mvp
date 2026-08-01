import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { createSeedState } from "../src/seed.js";
import { PrismaStateStore } from "../src/prisma-store.js";
import { JubenService } from "../src/services.js";

test("prisma store round-trips car groups and invitations", async () => {
  const store = new PrismaStateStore();
  const state = createSeedState();
  state.carGroups[0].leaderUserId = "user-aurora";
  state.invitations.push({
    id: "invitation-round-trip",
    carGroupId: state.carGroups[0].id,
    inviterUserId: "user-aurora",
    inviteeUserId: "user-caden",
    status: "accepted",
    reservedAt: "2030-07-14T10:00:00.000Z",
    acceptedAt: "2030-07-14T10:01:00.000Z",
    createdAt: "2030-07-14T10:00:00.000Z"
  });

  try {
    await store.save(state);
    const loaded = await store.load();

    assert.equal(loaded.carGroups.length, state.carGroups.length);
    assert.equal(loaded.carGroups[0].leaderUserId, "user-aurora");
    assert.equal(loaded.carGroups[0].roles.length, state.carGroups[0].roles.length);
    assert.equal(loaded.invitations[0].status, "accepted");
    assert.equal(loaded.invitations[0].inviteeUserId, "user-caden");
  } finally {
    await store.close();
  }
});

test("prisma store preserves community posts and interactions", async () => {
  const store = new PrismaStateStore();
  const state = createSeedState();
  state.communityPosts.push({
    id: "post-test",
    authorUserId: "user-aurora",
    channel: "local",
    title: "Test",
    body: "A community test post.",
    images: [],
    topics: ["组局"],
    city: "广州",
    spoilerLevel: "no_spoiler",
    createdAt: "2030-01-01T00:00:00.000Z",
    updatedAt: "2030-01-01T00:00:00.000Z"
  });
  state.communityLikes.push({ postId: "post-test", userId: "user-caden" });

  try {
    await store.save(state);
    const loaded = await store.load();

    assert.ok(loaded.communityPosts.some((post) => post.id === "post-test"));
    assert.ok(loaded.communityLikes.some((like) => like.postId === "post-test" && like.userId === "user-caden"));
  } finally {
    await store.close();
  }
});

test("prisma store round-trips deduplicated community activities and read state", async () => {
  const store = new PrismaStateStore();
  const state = createSeedState();
  const service = new JubenService(state);
  const post = state.communityPosts[0];

  service.toggleCommunityLike(post.id, "user-caden");
  service.toggleCommunityLike(post.id, "user-caden");
  service.toggleCommunityLike(post.id, "user-caden");

  try {
    await store.save(state);
    const loaded = await store.load();
    assert.equal(loaded.communityActivities.filter((activity) => activity.type === "like").length, 1);

    const loadedService = new JubenService(loaded);
    loadedService.markCommunityActivitiesRead({ userId: "user-aurora", activityIds: [loaded.communityActivities[0].id] });
    await store.save(loaded);
    const reread = await store.load();
    assert.ok(reread.communityActivities[0].readAt);
  } finally {
    await store.close();
  }
});
