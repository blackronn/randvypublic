-- Google Calendar server-side sync
CREATE TABLE "google_calendar_connections" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "business_id" UUID NOT NULL,
  "staff_id" UUID,
  "google_email" TEXT,
  "calendar_id" TEXT NOT NULL DEFAULT 'primary',
  "access_token" TEXT NOT NULL,
  "refresh_token" TEXT NOT NULL,
  "scope" TEXT,
  "token_type" TEXT,
  "expiry_date" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "google_calendar_connections_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "google_calendar_oauth_states" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "state" TEXT NOT NULL,
  "user_id" UUID NOT NULL,
  "business_id" UUID NOT NULL,
  "return_url" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "google_calendar_oauth_states_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "google_calendar_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "appointment_id" UUID NOT NULL,
  "connection_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "business_id" UUID NOT NULL,
  "google_event_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "google_calendar_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "google_calendar_connections_user_id_business_id_key"
  ON "google_calendar_connections"("user_id", "business_id");
CREATE INDEX "google_calendar_connections_business_id_idx"
  ON "google_calendar_connections"("business_id");
CREATE INDEX "google_calendar_connections_staff_id_idx"
  ON "google_calendar_connections"("staff_id");

CREATE UNIQUE INDEX "google_calendar_oauth_states_state_key"
  ON "google_calendar_oauth_states"("state");
CREATE INDEX "google_calendar_oauth_states_user_id_business_id_idx"
  ON "google_calendar_oauth_states"("user_id", "business_id");
CREATE INDEX "google_calendar_oauth_states_expires_at_idx"
  ON "google_calendar_oauth_states"("expires_at");

CREATE UNIQUE INDEX "google_calendar_events_appointment_id_connection_id_key"
  ON "google_calendar_events"("appointment_id", "connection_id");
CREATE INDEX "google_calendar_events_user_id_business_id_idx"
  ON "google_calendar_events"("user_id", "business_id");
CREATE INDEX "google_calendar_events_connection_id_idx"
  ON "google_calendar_events"("connection_id");

ALTER TABLE "google_calendar_connections"
  ADD CONSTRAINT "google_calendar_connections_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_calendar_connections"
  ADD CONSTRAINT "google_calendar_connections_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_calendar_connections"
  ADD CONSTRAINT "google_calendar_connections_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "google_calendar_oauth_states"
  ADD CONSTRAINT "google_calendar_oauth_states_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_calendar_oauth_states"
  ADD CONSTRAINT "google_calendar_oauth_states_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "google_calendar_events"
  ADD CONSTRAINT "google_calendar_events_appointment_id_fkey"
  FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_calendar_events"
  ADD CONSTRAINT "google_calendar_events_connection_id_fkey"
  FOREIGN KEY ("connection_id") REFERENCES "google_calendar_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_calendar_events"
  ADD CONSTRAINT "google_calendar_events_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_calendar_events"
  ADD CONSTRAINT "google_calendar_events_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
