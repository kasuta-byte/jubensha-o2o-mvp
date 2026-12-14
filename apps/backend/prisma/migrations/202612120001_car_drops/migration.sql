ALTER TABLE "CarGroup"
  ADD COLUMN "dropScope" TEXT,
  ADD COLUMN "dropRecipientIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD CONSTRAINT "CarGroup_drop_audience" CHECK (
    (("dropScope" IS NULL OR "dropScope" = 'public') AND cardinality("dropRecipientIds") = 0)
    OR ("dropScope" IS NOT NULL AND "dropScope" = 'targeted' AND cardinality("dropRecipientIds") BETWEEN "capacity" AND 50)
  );
