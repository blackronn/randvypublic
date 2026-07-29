ALTER TABLE "businesses"
ADD COLUMN "whatsapp_confirmation_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "whatsapp_reminder_enabled" BOOLEAN NOT NULL DEFAULT false;
