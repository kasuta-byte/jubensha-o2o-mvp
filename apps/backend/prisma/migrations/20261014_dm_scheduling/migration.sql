BEGIN;
-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "dmCandidateIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "dmSelectionMode" TEXT NOT NULL DEFAULT 'fixed',
ADD COLUMN     "durationMinutes" INTEGER,
ADD COLUMN     "endsAt" TIMESTAMP(3),
ADD COLUMN     "slot" TEXT,
ALTER COLUMN "dmId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "eveningStartsAt" TEXT NOT NULL DEFAULT '18:00',
ADD COLUMN     "noonStartsAt" TEXT NOT NULL DEFAULT '12:00';

-- CreateTable
CREATE TABLE "DmScriptConfig" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "scriptId" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 720,

    CONSTRAINT "DmScriptConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DmPerformanceRole" (
    "id" TEXT NOT NULL,
    "configId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "summary" TEXT NOT NULL,

    CONSTRAINT "DmPerformanceRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DmCapability" (
    "id" TEXT NOT NULL,
    "dmId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,

    CONSTRAINT "DmCapability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DmMonthlyPlan" (
    "id" TEXT NOT NULL,
    "dmId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "maxBookings" INTEGER NOT NULL,
    "days" JSONB NOT NULL,

    CONSTRAINT "DmMonthlyPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DmBooking" (
    "id" TEXT NOT NULL,
    "dmId" TEXT NOT NULL,
    "carGroupId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "dmRoleId" TEXT NOT NULL,
    "roleName" TEXT NOT NULL,
    "roleSummary" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),

    CONSTRAINT "DmBooking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DmScriptConfig_merchantId_scriptId_key" ON "DmScriptConfig"("merchantId", "scriptId");

-- CreateIndex
CREATE UNIQUE INDEX "DmPerformanceRole_configId_name_key" ON "DmPerformanceRole"("configId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "DmCapability_dmId_roleId_key" ON "DmCapability"("dmId", "roleId");

-- CreateIndex
CREATE UNIQUE INDEX "DmMonthlyPlan_dmId_month_key" ON "DmMonthlyPlan"("dmId", "month");

-- CreateIndex
CREATE INDEX "DmBooking_dmId_startsAt_endsAt_status_idx" ON "DmBooking"("dmId", "startsAt", "endsAt", "status");

-- AddForeignKey
ALTER TABLE "DmScriptConfig" ADD CONSTRAINT "DmScriptConfig_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmScriptConfig" ADD CONSTRAINT "DmScriptConfig_scriptId_fkey" FOREIGN KEY ("scriptId") REFERENCES "Script"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmPerformanceRole" ADD CONSTRAINT "DmPerformanceRole_configId_fkey" FOREIGN KEY ("configId") REFERENCES "DmScriptConfig"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmCapability" ADD CONSTRAINT "DmCapability_dmId_fkey" FOREIGN KEY ("dmId") REFERENCES "DmProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmCapability" ADD CONSTRAINT "DmCapability_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "DmPerformanceRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmMonthlyPlan" ADD CONSTRAINT "DmMonthlyPlan_dmId_fkey" FOREIGN KEY ("dmId") REFERENCES "DmProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmBooking" ADD CONSTRAINT "DmBooking_dmId_fkey" FOREIGN KEY ("dmId") REFERENCES "DmProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmBooking" ADD CONSTRAINT "DmBooking_carGroupId_fkey" FOREIGN KEY ("carGroupId") REFERENCES "CarGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmBooking" ADD CONSTRAINT "DmBooking_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;


CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
ALTER TABLE "DmBooking" ADD CONSTRAINT "DmBooking_valid_interval" CHECK ("startsAt" < "endsAt");
ALTER TABLE "DmBooking" ADD CONSTRAINT "DmBooking_valid_status" CHECK ("status" IN ('held', 'confirmed', 'released'));
ALTER TABLE "DmBooking" ADD CONSTRAINT "DmBooking_held_expiry" CHECK ("status" <> 'held' OR "expiresAt" IS NOT NULL);
CREATE UNIQUE INDEX "DmBooking_one_active_car" ON "DmBooking" ("carGroupId") WHERE "status" IN ('held', 'confirmed');
ALTER TABLE "DmBooking" ADD CONSTRAINT "DmBooking_no_overlap" EXCLUDE USING gist ("dmId" WITH =, tsrange("startsAt", "endsAt", '[)') WITH &&) WHERE ("status" IN ('held', 'confirmed'));
ALTER TABLE "DmScriptConfig" ADD CONSTRAINT "DmScriptConfig_duration" CHECK ("durationMinutes" BETWEEN 600 AND 720);
ALTER TABLE "DmMonthlyPlan" ADD CONSTRAINT "DmMonthlyPlan_quota" CHECK ("maxBookings" >= 0);

COMMIT;
