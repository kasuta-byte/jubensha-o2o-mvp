ALTER TABLE "Script" ADD COLUMN "storeId" TEXT, ADD COLUMN "metadata" JSONB;
ALTER TABLE "CommunityPost" ADD COLUMN "scriptId" TEXT;

CREATE INDEX "Script_storeId_idx" ON "Script"("storeId");
CREATE INDEX "CommunityPost_scriptId_idx" ON "CommunityPost"("scriptId");

ALTER TABLE "Script" ADD CONSTRAINT "Script_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CommunityPost" ADD CONSTRAINT "CommunityPost_scriptId_fkey" FOREIGN KEY ("scriptId") REFERENCES "Script"("id") ON DELETE SET NULL ON UPDATE CASCADE;
