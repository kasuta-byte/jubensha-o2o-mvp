CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
ALTER TABLE "DmBooking" ADD CONSTRAINT "DmBooking_valid_interval" CHECK ("startsAt" < "endsAt");
ALTER TABLE "DmBooking" ADD CONSTRAINT "DmBooking_valid_status" CHECK ("status" IN ('held', 'confirmed', 'released'));
ALTER TABLE "DmBooking" ADD CONSTRAINT "DmBooking_held_expiry" CHECK ("status" <> 'held' OR "expiresAt" IS NOT NULL);
CREATE UNIQUE INDEX "DmBooking_one_active_car" ON "DmBooking" ("carGroupId") WHERE "status" IN ('held', 'confirmed');
ALTER TABLE "DmBooking" ADD CONSTRAINT "DmBooking_no_overlap" EXCLUDE USING gist ("dmId" WITH =, tsrange("startsAt", "endsAt", '[)') WITH &&) WHERE ("status" IN ('held', 'confirmed'));
ALTER TABLE "DmScriptConfig" ADD CONSTRAINT "DmScriptConfig_duration" CHECK ("durationMinutes" BETWEEN 600 AND 720);
ALTER TABLE "DmMonthlyPlan" ADD CONSTRAINT "DmMonthlyPlan_quota" CHECK ("maxBookings" >= 0);
