import assert from "node:assert/strict";
import test from "node:test";

process.env.USE_PRISMA = "false";

test("realtime routes issue connection and authorized subscription tokens", async () => {
  const { buildApp } = await import("../src/app.js");
  const app = await buildApp();

  const connection = await app.inject({ method: "GET", url: "/api/realtime/token?userId=user-aurora" });
  assert.equal(connection.statusCode, 200, connection.body);
  assert.ok(JSON.parse(connection.body).token);

  const subscription = await app.inject({
    method: "GET",
    url: "/api/realtime/subscription-token?userId=user-aurora&channel=car:session-mirror-car-1"
  });
  assert.equal(subscription.statusCode, 200, subscription.body);
  assert.ok(JSON.parse(subscription.body).token);

  const communityFeed = await app.inject({ method: "GET", url: "/api/realtime/subscription-token?userId=user-aurora&channel=community:feed" });
  assert.equal(communityFeed.statusCode, 200, communityFeed.body);

  const communityPost = await app.inject({ method: "GET", url: "/api/realtime/subscription-token?userId=user-aurora&channel=community:post:community-post-local-seed" });
  assert.equal(communityPost.statusCode, 200, communityPost.body);

  await app.close();
});

test("community API creates a post and toggles a favorite", async () => {
  const { buildApp } = await import("../src/app.js");
  const app = await buildApp();

  const created = await app.inject({
    method: "POST",
    url: "/api/community/posts",
    payload: {
      authorUserId: "user-aurora",
      channel: "local",
      title: "Friday emotional game",
      body: "Looking for two players for a gentle emotional script.",
      images: [],
      topics: ["广州"],
      city: "广州",
      spoilerLevel: "no_spoiler"
    }
  });
  assert.equal(created.statusCode, 200, created.body);
  const post = JSON.parse(created.body) as { id: string };

  const favorite = await app.inject({
    method: "POST",
    url: `/api/community/posts/${post.id}/favorites`,
    payload: { userId: "user-caden" }
  });
  assert.equal(favorite.statusCode, 200, favorite.body);
  assert.equal(JSON.parse(favorite.body).favorited, true);

  await app.close();
});

test("api returns business errors as 400 while testing merchant published session flow", async () => {
  const { buildApp } = await import("../src/app.js");
  const app = await buildApp();

  const post = async (url: string, payload: unknown) => app.inject({ method: "POST", url, payload });

  const registered = await post("/api/auth/register", {
    username: "api_blocked_user",
    password: "123456",
    phone: "13800000981",
    nickname: "Blocked"
  });
  const user = JSON.parse(registered.body).user as { id: string };

  const published = await post("/api/workbench/merchant/sessions", {
    operatorUserId: "user-merchant",
    scriptId: "script-mirror",
    storeId: "store-mist",
    dmId: "dm-river",
    title: "API Error Mapping Session",
    startsAt: "2030-08-01T20:00:00+08:00",
    price: 268,
    vipEnabled: true,
    vipWindowStartsAt: "2030-08-01T10:00:00+08:00",
    publicWindowStartsAt: "2030-08-01T11:00:00+08:00",
    grabEndsAt: "2030-08-01T17:00:00+08:00",
    carpoolEndsAt: "2030-08-01T19:00:00+08:00",
    roles: [
      { name: "A", summary: "vip role" },
      { name: "B", summary: "public role" }
    ]
  });
  const session = JSON.parse(published.body) as { id: string; roles: Array<{ id: string }> };

  const blocked = await post("/api/orders", {
    sessionId: session.id,
    userId: user.id,
    selectedRoleId: session.roles[0].id,
    nowIso: "2030-08-01T10:05:00+08:00"
  });

  assert.equal(blocked.statusCode, 400);
  assert.match(JSON.parse(blocked.body).message, /VIP/);

  await app.close();
});

test("api lists sessions by type query for homepage direct entry sections", async () => {
  const { buildApp } = await import("../src/app.js");
  const app = await buildApp();

  const publishedGrab = await app.inject({
    method: "POST",
    url: "/api/workbench/merchant/sessions",
    payload: {
      operatorUserId: "user-merchant",
      scriptId: "script-mirror",
      storeId: "store-mist",
      dmId: "dm-river",
      title: "Homepage Direct Grab Session",
      startsAt: "2030-09-01T20:00:00+08:00",
      price: 268,
      vipEnabled: false,
      publicWindowStartsAt: "2030-09-01T10:00:00+08:00",
      grabEndsAt: "2030-09-01T17:00:00+08:00",
      carpoolEndsAt: "2030-09-01T19:00:00+08:00",
      roles: [
        { name: "A", summary: "home role" },
        { name: "B", summary: "home role" }
      ]
    }
  });
  assert.equal(publishedGrab.statusCode, 200);

  const grabResponse = await app.inject({ method: "GET", url: "/api/sessions?type=grab&sort=popularity&direction=desc" });
  const carpoolResponse = await app.inject({ method: "GET", url: "/api/sessions?type=carpool&sort=popularity&direction=desc" });

  assert.equal(grabResponse.statusCode, 200);
  assert.equal(carpoolResponse.statusCode, 200);

  const grabSessions = JSON.parse(grabResponse.body) as Array<{ status: string }>;
  const carpoolSessions = JSON.parse(carpoolResponse.body) as Array<{ status: string }>;

  assert.ok(grabSessions.length > 0);
  assert.ok(carpoolSessions.length > 0);
  assert.ok(grabSessions.every((session) => session.status !== "carpooling"));
  assert.ok(carpoolSessions.every((session) => session.status === "carpooling"));

  await app.close();
});

test("merchant creates script and player can update one review rating", async () => {
  const { buildApp } = await import("../src/app.js");
  const app = await buildApp();

  const created = await app.inject({
    method: "POST",
    url: "/api/workbench/merchant/scripts",
    payload: {
      operatorUserId: "user-merchant",
      title: "Moonlit Letters",
      cover: "https://example.com/moonlit.jpg",
      type: "情感",
      subType: "沉浸",
      publisher: "迷雾发行",
      releaseDate: "2030-10-01",
      intro: "A tender emotional script.",
      detail: "Players return to an old mailbox and decide what to keep.",
      relationshipMap: "Old friends, unfinished letters.",
      characters: [
        { name: "Aster", summary: "Keeps the first letter." },
        { name: "River", summary: "Never sent the last one." }
      ]
    }
  });
  assert.equal(created.statusCode, 200, created.body);
  const script = JSON.parse(created.body) as { id: string; title: string; rating: number; reviews: unknown[] };

  assert.equal(script.title, "Moonlit Letters");
  assert.equal(script.rating, 0);
  assert.deepEqual(script.reviews, []);

  const firstReview = await app.inject({
    method: "POST",
    url: `/api/scripts/${script.id}/reviews`,
    payload: {
      userId: "user-caden",
      rating: 5,
      excerpt: "Emotional and clean."
    }
  });
  assert.equal(firstReview.statusCode, 200, firstReview.body);
  const firstDetail = JSON.parse(firstReview.body) as { rating: number; reviews: Array<{ userId: string; rating: number; excerpt: string }> };

  assert.equal(firstDetail.rating, 10);
  assert.equal(firstDetail.reviews.length, 1);
  assert.equal(firstDetail.reviews[0].userId, "user-caden");

  const updatedReview = await app.inject({
    method: "POST",
    url: `/api/scripts/${script.id}/reviews`,
    payload: {
      userId: "user-caden",
      rating: 4,
      excerpt: "Still strong, a little slower."
    }
  });
  assert.equal(updatedReview.statusCode, 200, updatedReview.body);
  const updatedDetail = JSON.parse(updatedReview.body) as { rating: number; reviews: Array<{ userId: string; rating: number; excerpt: string }> };

  assert.equal(updatedDetail.rating, 8);
  assert.equal(updatedDetail.reviews.length, 1);
  assert.equal(updatedDetail.reviews[0].rating, 4);
  assert.equal(updatedDetail.reviews[0].excerpt, "Still strong, a little slower.");

  await app.close();
});

test("api enforces car leader invitations before allowing a second player into the car", async () => {
  const { buildApp } = await import("../src/app.js");
  const app = await buildApp();

  const sessionResponse = await app.inject({ method: "GET", url: "/api/sessions/session-mirror?nowIso=2026-07-10T11:05:00%2B08:00" });
  assert.equal(sessionResponse.statusCode, 200, sessionResponse.body);
  const session = JSON.parse(sessionResponse.body) as {
    id: string;
    carGroups: Array<{ id: string; roles: Array<{ id: string }> }>;
  };
  const firstCar = session.carGroups[0];

  const leaderOrderResponse = await app.inject({
    method: "POST",
    url: "/api/orders",
    payload: {
      sessionId: session.id,
      carGroupId: firstCar.id,
      userId: "user-aurora",
      selectedRoleId: firstCar.roles[0].id,
      nowIso: "2026-07-10T11:05:00+08:00"
    }
  });
  assert.equal(leaderOrderResponse.statusCode, 200, leaderOrderResponse.body);
  const leaderOrder = JSON.parse(leaderOrderResponse.body) as { order: { id: string } };

  const payment = await app.inject({
    method: "POST",
    url: `/api/orders/${leaderOrder.order.id}/pay`,
    payload: { userId: "user-aurora", nowIso: "2026-07-10T11:06:00+08:00" }
  });
  assert.equal(payment.statusCode, 200, payment.body);

  const blocked = await app.inject({
    method: "POST",
    url: "/api/orders",
    payload: {
      sessionId: session.id,
      carGroupId: firstCar.id,
      userId: "user-caden",
      selectedRoleId: firstCar.roles[1].id,
      nowIso: "2026-07-10T11:07:00+08:00"
    }
  });
  assert.equal(blocked.statusCode, 400, blocked.body);
  assert.match(JSON.parse(blocked.body).message, /leader/);

  const invitationResponse = await app.inject({
    method: "POST",
    url: `/api/car-groups/${firstCar.id}/invitations`,
    payload: { inviterUserId: "user-aurora", inviteeUserId: "user-caden", nowIso: "2026-07-10T11:08:00+08:00" }
  });
  assert.equal(invitationResponse.statusCode, 200, invitationResponse.body);
  const invitation = JSON.parse(invitationResponse.body) as { id: string };

  const accepted = await app.inject({
    method: "POST",
    url: `/api/invitations/${invitation.id}/accept`,
    payload: { userId: "user-caden", nowIso: "2026-07-10T11:09:00+08:00" }
  });
  assert.equal(accepted.statusCode, 200, accepted.body);

  const joined = await app.inject({
    method: "POST",
    url: "/api/orders",
    payload: {
      sessionId: session.id,
      carGroupId: firstCar.id,
      userId: "user-caden",
      selectedRoleId: firstCar.roles[1].id,
      nowIso: "2026-07-10T11:10:00+08:00"
    }
  });
  assert.equal(joined.statusCode, 200, joined.body);

  await app.close();
});
