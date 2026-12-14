-- Keep existing session chat IDs and messages. Targeted cars use their car ID as the scope.
ALTER TABLE "ChatThread" ADD COLUMN "scopeKey" TEXT NOT NULL DEFAULT 'session';
CREATE UNIQUE INDEX "ChatThread_sessionId_scopeKey_key" ON "ChatThread" ("sessionId", "scopeKey");
ALTER TABLE "ChatThread" DROP CONSTRAINT IF EXISTS "ChatThread_sessionId_key";
DROP INDEX IF EXISTS "ChatThread_sessionId_key";
