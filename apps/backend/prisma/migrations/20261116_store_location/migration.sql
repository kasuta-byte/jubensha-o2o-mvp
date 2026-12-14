-- Optional GCJ-02 coordinates. Existing stores remain unlocated.
BEGIN;
ALTER TABLE "Store"
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION;

ALTER TABLE "Store" ADD CONSTRAINT "Store_location_pair_range_check" CHECK (
  ("latitude" IS NULL AND "longitude" IS NULL)
  OR (
    "latitude" IS NOT NULL AND "longitude" IS NOT NULL
    AND "latitude" BETWEEN -90 AND 90
    AND "longitude" BETWEEN -180 AND 180
  )
);
COMMIT;
