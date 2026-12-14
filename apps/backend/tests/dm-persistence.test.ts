import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaStateStore } from "../src/prisma-store.js";
import { createSeedState } from "../src/seed.js";
import { JubenService } from "../src/services.js";

test("isolated PostgreSQL schema serializes competing writes and preserves DM data", async () => {
  assert.ok(process.env.DATABASE_URL, "local DATABASE_URL required");
  const schema = `dm_test_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.set("schema", schema);
  const prisma = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  const secondClient = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  try {
    const push = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate"], {
      env: { ...process.env, DATABASE_URL: url.toString() }, encoding: "utf8"
    });
    assert.equal(push.status, 0, push.stderr || push.stdout);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}", public`);
      for (const statement of readFileSync("prisma/dm-booking-constraints.sql", "utf8").split(";").filter((entry) => entry.trim())) {
        await tx.$executeRawUnsafe(statement);
      }
    });
    const first = new PrismaStateStore(prisma);
    const second = new PrismaStateStore(secondClient);
    const state = createSeedState();
    state.stores[0].noonStartsAt = "13:00";
    state.dmScriptConfigs.push({ id: "config-test", merchantId: state.merchants[0].id, scriptId: state.scripts[0].id,
      durationMinutes: 660, roles: [{ id: "npc-test", name: "旁白", summary: "串联剧情" }],
      capabilities: [{ dmId: state.dms[0].id, roleIds: ["npc-test"] }] });
    state.dmMonthlyPlans.push({ id: "plan-test", dmId: state.dms[0].id, month: "2030-01", maxBookings: 5,
      days: [{ date: "2030-01-01", slots: ["noon"] }, { date: "2030-01-03", slots: ["noon"] }] });
    await first.save(state);
    const initial = state.users[0].level;
    await Promise.all([
      first.mutate(async (snapshot) => { await new Promise((resolve) => setTimeout(resolve, 30)); snapshot.users[0].level += 1; }),
      second.mutate((snapshot) => { snapshot.users[0].level += 1; })
    ]);
    assert.equal((await first.load()).users[0].level, initial + 2);
    await assert.rejects(first.mutate((snapshot) => { snapshot.users[0].nickname = "lost"; throw new Error("abort"); }), /abort/);
    assert.notEqual((await first.load()).users[0].nickname, "lost");
    const loaded = await first.load();
    assert.equal(loaded.stores[0].noonStartsAt, "13:00");
    assert.deepEqual(loaded.dmScriptConfigs, state.dmScriptConfigs);
    assert.deepEqual(loaded.dmMonthlyPlans, state.dmMonthlyPlans);
    const membershipActor = { operatorUserId: state.merchants[0].ownerUserId, storeId: state.stores[0].id };
    const memberId = state.users.find(user => user.username === "caden")!.id;
    const membershipLevel = await first.mutate(snapshot => new JubenService(snapshot).merchantMemberships.saveLevel({
      ...membershipActor, name: "测试会员", benefits: "报名测试", vipEarlyAccess: true
    }));
    await second.mutate(snapshot => new JubenService(snapshot).merchantMemberships.assign({
      ...membershipActor, targetUserId: memberId, levelId: membershipLevel.id
    }));
    const withMembership = new JubenService(await first.load());
    assert.equal(withMembership.getProfile(memberId).storeMemberships[0]?.name, "测试会员");
    assert.equal(withMembership.merchantMemberships.canAccessVipWindow(memberId, membershipActor.storeId), true);
    const sceneInput = { operatorUserId: state.users.find((user) => user.roles.includes("merchant"))!.id,
      scriptId: state.scripts[0].id, storeId: state.dms[0].residentStoreId, dmSelectionMode: "leader" as const,
      date: "2030-01-03", slot: "noon" as const, dmCandidateIds: [state.dms[0].id], price: 100, vipEnabled: false,
      publicWindowStartsAt: new Date(Date.now() - 3600000).toISOString(), grabEndsAt: new Date(Date.now() + 3600000).toISOString(),
      carpoolEndsAt: "2030-01-03T11:00:00+08:00", roles: state.scripts[0].characters.map(({ name, summary }) => ({ name, summary })) };
    const sceneA = await first.mutate((snapshot) => new JubenService(snapshot).publishSession(sceneInput));
    const sceneB = await second.mutate((snapshot) => new JubenService(snapshot).publishSession(sceneInput));
    const dropScene = await first.mutate(snapshot => {
      const dm = { ...snapshot.dms[0], id: "second-dm", name: "苏苏", userId: "second-dm-account" };
      snapshot.dms.push(dm);
      snapshot.dmMonthlyPlans.push({ ...snapshot.dmMonthlyPlans[0], id: "second-plan", dmId: dm.id });
      snapshot.dmScriptConfigs[0].capabilities.push({ dmId: dm.id, roleIds: ["npc-test"] });
      const service = new JubenService(snapshot);
      const session = service.publishSession({ ...sceneInput, dmCandidateIds: [...sceneInput.dmCandidateIds, dm.id], roles: sceneInput.roles.slice(0, 2) });
      service.setDropWatch({ sessionId: session.id, userId: "user-aurora", enabled: true });
      return session;
    });
    const audience = ["user-aurora", "user-caden"];
    const commands = await Promise.allSettled([first, second].map(store => store.mutate(snapshot => new JubenService(snapshot).releaseDrop({
      operatorUserId: sceneInput.operatorUserId, sessionId: dropScene.id, expectedCarCount: 1,
      scope: "targeted", recipientIds: audience
    }))));
    assert.equal(commands.filter(command => command.status === "fulfilled").length, 1);
    const reloaded = await second.load();
    const drop = reloaded.carGroups.find(car => car.sessionId === dropScene.id && car.dropScope === "targeted")!;
    assert.deepEqual(drop.dropRecipientIds, audience);
    assert.equal(reloaded.reminders.filter(r => r.sessionId === dropScene.id && r.kind === "drop").length, 1);
    assert.equal(new JubenService(reloaded).listDropAlerts("user-aurora")[0].carGroupId, drop.id);
    assert.equal(new JubenService(reloaded).getSessionDetail(dropScene.id, "user-nova").carGroups.length, 1);
    await first.mutate(snapshot => {
      const session = snapshot.sessions.find(entry => entry.id === dropScene.id)!;
      const service = new JubenService(snapshot);
      const privateCar = snapshot.carGroups.find(c => c.id === drop.id)!;
      const publicCar = snapshot.carGroups.find(c => c.id === dropScene.carGroups[0].id)!;
      for (const [car, userId, dmId] of [[privateCar, "user-aurora", "second-dm"], [publicCar, "user-nova", state.dms[0].id]] as const) {
        const { order } = service.lockRole({ sessionId: session.id, carGroupId: car.id, roleId: car.roles[0].id,
          userId, dmId, dmRoleId: "npc-test" });
        service.payOrder({ orderId: order.id, userId });
      }
      service.cancelSession({ operatorUserId: sceneInput.operatorUserId, sessionId: session.id });
    });
    const afterPayment = await second.load();
    const chats = afterPayment.chats.filter(chat => chat.sessionId === dropScene.id);
    assert.equal(chats.length, 2);
    assert.deepEqual(chats.find(chat => chat.carGroupId === drop.id)?.memberIdentities.map(member => member.userId), ["user-aurora"]);
    assert.deepEqual(chats.find(chat => !chat.carGroupId)?.memberIdentities.map(member => member.userId), ["user-nova"]);
    const competing = await Promise.allSettled([
      first.mutate((snapshot) => new JubenService(snapshot).lockRole({ sessionId: sceneA.id, carGroupId: sceneA.carGroups[0].id,
        userId: state.users[0].id, roleId: sceneA.carGroups[0].roles[0].id, dmId: state.dms[0].id, dmRoleId: "npc-test" })),
      second.mutate((snapshot) => new JubenService(snapshot).lockRole({ sessionId: sceneB.id, carGroupId: sceneB.carGroups[0].id,
        userId: state.users[1].id, roleId: sceneB.carGroups[0].roles[0].id, dmId: state.dms[0].id, dmRoleId: "npc-test" }))
    ]);
    assert.equal(competing.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal((await first.load()).dmBookings.filter((booking) => booking.status === "held").length, 1);
    const car = state.carGroups[0];
    await prisma.order.create({ data: { id: "dm-order-a", userId: state.users[0].id, sessionId: car.sessionId,
      carGroupId: car.id, roleId: car.roles[0].id, roleName: car.roles[0].name, createdAt: new Date(), status: "pending_payment" } });
    await prisma.dmBooking.create({ data: { id: "booking-a", dmId: state.dms[0].id, carGroupId: car.id,
      orderId: "dm-order-a", dmRoleId: "npc-test", roleName: "旁白", roleSummary: "串联剧情",
      startsAt: new Date("2030-01-01T04:00:00Z"), endsAt: new Date("2030-01-01T16:00:00Z"),
      status: "held", expiresAt: new Date(Date.now() + 600000) } });
    const savedBooking = (await first.load()).dmBookings.find(booking => booking.id === "booking-a")!;
    assert.equal(savedBooking.roleName, "旁白");
    await first.save(await first.load());
    assert.ok((await first.load()).dmBookings.some(booking => booking.id === savedBooking.id));
    await prisma.carGroup.create({ data: { id: "dm-car-b", sessionId: car.sessionId, carNumber: 2, capacity: 3,
      status: "grabbing", grabEndsAt: new Date(car.grabEndsAt), carpoolEndsAt: new Date(car.carpoolEndsAt), createdAt: new Date() } });
    await prisma.order.create({ data: { id: "dm-order-b", userId: state.users[1].id, sessionId: car.sessionId,
      carGroupId: "dm-car-b", roleId: "role-b", roleName: "玩家", createdAt: new Date(), status: "pending_payment" } });
    await assert.rejects(prisma.dmBooking.create({ data: { id: "booking-b", dmId: state.dms[0].id,
      carGroupId: "dm-car-b", orderId: "dm-order-b", dmRoleId: "npc-test", roleName: "旁白", roleSummary: "串联剧情",
      startsAt: new Date("2030-01-01T10:00:00Z"), endsAt: new Date("2030-01-01T22:00:00Z"), status: "confirmed" } }));
  } finally {
    // Only this newly generated, validated schema is removed; never public/user data.
    assert.match(schema, /^dm_test_[a-f0-9]{32}$/);
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await prisma.$disconnect();
    await secondClient.$disconnect();
  }
});

test("drop migration preserves legacy cars and rejects missing or exposed recipient lists", async () => {
  const prisma = new PrismaClient();
  try {
    await prisma.$transaction(async tx => {
      // Shadow the real table for this connection only.
      await tx.$executeRawUnsafe('CREATE TEMP TABLE "CarGroup" ("id" TEXT PRIMARY KEY, "capacity" INTEGER NOT NULL) ON COMMIT DROP');
      await tx.$executeRawUnsafe('SET LOCAL search_path TO pg_temp');
      await tx.$executeRawUnsafe(`INSERT INTO "CarGroup" VALUES ('legacy', 2)`);
      await tx.$executeRawUnsafe(readFileSync("prisma/migrations/202612120001_car_drops/migration.sql", "utf8"));
      const legacy = await tx.$queryRawUnsafe('SELECT "dropScope", "dropRecipientIds" FROM "CarGroup"');
      assert.deepEqual(legacy, [{ dropScope: null, dropRecipientIds: [] }]);
      await tx.$executeRawUnsafe(`INSERT INTO "CarGroup" VALUES ('target', 2, 'targeted', ARRAY['a','b'])`);
      for (const invalid of ["'targeted', ARRAY['a']", "'public', ARRAY['a','b']", "NULL, ARRAY['a','b']", "'other', ARRAY[]::text[]"]) {
        await tx.$executeRawUnsafe('SAVEPOINT invalid_car');
        await assert.rejects(tx.$executeRawUnsafe(`INSERT INTO "CarGroup" VALUES ('invalid', 2, ${invalid})`), /CarGroup_drop_audience/);
        await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT invalid_car');
      }
    });
  } finally {
    await prisma.$disconnect();
  }
});

test("chat migration preserves legacy chat IDs and allows one additional thread per targeted car", async () => {
  const prisma = new PrismaClient();
  try {
    await prisma.$transaction(async tx => {
      await tx.$executeRawUnsafe('CREATE TEMP TABLE "ChatThread" ("id" TEXT PRIMARY KEY, "sessionId" TEXT NOT NULL, "title" TEXT NOT NULL) ON COMMIT DROP');
      await tx.$executeRawUnsafe('SET LOCAL search_path TO pg_temp');
      await tx.$executeRawUnsafe('CREATE UNIQUE INDEX "ChatThread_sessionId_key" ON "ChatThread" ("sessionId")');
      await tx.$executeRawUnsafe(`INSERT INTO "ChatThread" VALUES ('legacy', 's', '原场次群')`);
      const sql = readFileSync("prisma/migrations/202612120002_drop_chats/migration.sql", "utf8");
      for (const statement of sql.split(";").filter(s => s.trim())) await tx.$executeRawUnsafe(statement);
      await tx.$executeRawUnsafe(`INSERT INTO "ChatThread" VALUES ('target', 's', '定向车群', 'car2')`);
      assert.deepEqual(await tx.$queryRawUnsafe('SELECT "id", "scopeKey" FROM "ChatThread" ORDER BY "id"'), [
        { id: "legacy", scopeKey: "session" }, { id: "target", scopeKey: "car2" }
      ]);
      await tx.$executeRawUnsafe("SAVEPOINT duplicate_thread");
      await assert.rejects(tx.$executeRawUnsafe(`INSERT INTO "ChatThread" ("id","sessionId","title") VALUES ('duplicate','s','重复')`));
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT duplicate_thread");
    });
  } finally { await prisma.$disconnect(); }
});
