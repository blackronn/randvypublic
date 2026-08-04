CREATE TABLE "mobile_release_policies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "platform" "DevicePlatform" NOT NULL,
  "minimum_version" TEXT NOT NULL,
  "latest_version" TEXT NOT NULL,
  "store_url" TEXT NOT NULL,
  "force_update_title" TEXT NOT NULL DEFAULT 'Randvy''yi güncelle',
  "force_update_message" TEXT NOT NULL DEFAULT 'Devam etmek için uygulamanın en güncel sürümünü yükle.',
  "recommended_update_enabled" BOOLEAN NOT NULL DEFAULT true,
  "maintenance_mode" BOOLEAN NOT NULL DEFAULT false,
  "updated_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "mobile_release_policies_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mobile_release_policies_platform_key"
ON "mobile_release_policies"("platform");

CREATE INDEX "mobile_release_policies_updated_by_id_idx"
ON "mobile_release_policies"("updated_by_id");

ALTER TABLE "mobile_release_policies"
ADD CONSTRAINT "mobile_release_policies_updated_by_id_fkey"
FOREIGN KEY ("updated_by_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "mobile_release_policies" (
  "platform",
  "minimum_version",
  "latest_version",
  "store_url"
)
VALUES
  ('IOS', '1.0.1', '1.0.1', 'https://apps.apple.com/tr/app/randvy/id6792024039'),
  ('ANDROID', '1.0.0', '1.0.0', 'https://play.google.com/store/apps/details?id=com.randvy.app')
ON CONFLICT ("platform") DO NOTHING;
