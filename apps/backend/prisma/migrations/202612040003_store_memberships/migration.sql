CREATE TABLE "StoreMembershipLevel" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "benefits" TEXT NOT NULL,
    "vipEarlyAccess" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "StoreMembershipLevel_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StoreMembership" (
    "storeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "levelId" TEXT,
    CONSTRAINT "StoreMembership_pkey" PRIMARY KEY ("storeId", "userId")
);

CREATE UNIQUE INDEX "StoreMembershipLevel_storeId_id_key" ON "StoreMembershipLevel"("storeId", "id");
CREATE UNIQUE INDEX "StoreMembershipLevel_storeId_name_key" ON "StoreMembershipLevel"("storeId", "name");
CREATE INDEX "StoreMembership_userId_idx" ON "StoreMembership"("userId");

ALTER TABLE "StoreMembershipLevel" ADD CONSTRAINT "StoreMembershipLevel_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoreMembership" ADD CONSTRAINT "StoreMembership_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoreMembership" ADD CONSTRAINT "StoreMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoreMembership" ADD CONSTRAINT "StoreMembership_storeId_levelId_fkey" FOREIGN KEY ("storeId", "levelId") REFERENCES "StoreMembershipLevel"("storeId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;
