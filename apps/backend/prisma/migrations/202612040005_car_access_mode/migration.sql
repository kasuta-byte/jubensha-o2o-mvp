ALTER TABLE "CarGroup" ADD COLUMN "accessMode" TEXT
  CHECK ("accessMode" IN ('public', 'friends_first'));
