ALTER TABLE "CommunityPost"
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION,
  ADD COLUMN "locationName" TEXT,
  ADD COLUMN "locationAddress" TEXT;

ALTER TABLE "CommunityPost" ADD CONSTRAINT "CommunityPost_location_check" CHECK (
  ("latitude" IS NULL AND "longitude" IS NULL AND "locationName" IS NULL AND "locationAddress" IS NULL)
  OR
  ("latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "locationName" IS NOT NULL
   AND "latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180
   AND length(btrim("locationName")) > 0)
);
