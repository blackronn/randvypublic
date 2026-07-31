ALTER TABLE "device_tokens"
ADD COLUMN "session_id" UUID;

-- Bir cihaz tokenı yalnızca tek kurulumu temsil eder. Eski sürümlerde aynı token
-- farklı hesap satırlarında kalmışsa en güncel satırı koru.
DELETE FROM "device_tokens" AS older
USING "device_tokens" AS newer
WHERE older."token" = newer."token"
  AND (
    older."updated_at" < newer."updated_at"
    OR (older."updated_at" = newer."updated_at" AND older."id" < newer."id")
  );

ALTER TABLE "device_tokens"
DROP CONSTRAINT IF EXISTS "device_tokens_user_id_token_key";

ALTER TABLE "device_tokens"
ALTER COLUMN "user_id" DROP NOT NULL;

ALTER TABLE "device_tokens"
DROP CONSTRAINT IF EXISTS "device_tokens_user_id_fkey";

ALTER TABLE "device_tokens"
ADD CONSTRAINT "device_tokens_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "device_tokens_token_key"
ON "device_tokens"("token");

CREATE INDEX "device_tokens_user_id_session_id_is_active_idx"
ON "device_tokens"("user_id", "session_id", "is_active");
