-- Existing date-only rows represent complete Europe/Istanbul calendar days.
-- Convert them to absolute instants before changing the column types.
ALTER TABLE "time_offs"
  ADD COLUMN "is_all_day" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "time_offs"
  ALTER COLUMN "start_date" TYPE TIMESTAMPTZ(3)
    USING ("start_date"::timestamp AT TIME ZONE 'Europe/Istanbul'),
  ALTER COLUMN "end_date" TYPE TIMESTAMPTZ(3)
    USING (("end_date"::timestamp + INTERVAL '1 day' - INTERVAL '1 millisecond')
      AT TIME ZONE 'Europe/Istanbul');
