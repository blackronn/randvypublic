-- ISLETME SILME TALEBI + ISLETME DENETIM KAYDI
--
-- NEDEN
-- 1) Isletme sahibi "isletmemi sil" dediginde veri ANINDA anonimlesmesin;
--    admin once talebi gorup onaylasin/reddetsin. Talep ve karar
--    business_deletion_requests tablosunda tutulur.
-- 2) Isletme tarafindaki degisiklikleri (calisma saati, hizmet, profil,
--    adres...) KIM yapti sorusunun cevabi yoktu; admin_audit_logs yalnizca
--    admin eylemlerini tutar. business_audit_logs sahip/personel/admin
--    ayrimiyla isletmenin kendi degisiklik gecmisidir.
--
-- VERI TASIMA YOK.

-- CreateEnum
CREATE TYPE "BusinessDeletionRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BusinessAuditActorRole" AS ENUM ('OWNER', 'STAFF', 'ADMIN', 'SYSTEM');

-- CreateTable
CREATE TABLE "business_deletion_requests" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    -- Talebi acan sahip; hesabi silinirse talep kaybolmasin diye NULL'a duser.
    "requested_by_user_id" UUID,
    "reason" TEXT,
    "status" "BusinessDeletionRequestStatus" NOT NULL DEFAULT 'PENDING',
    "admin_note" TEXT,
    "resolved_by_admin_id" UUID,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "business_deletion_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_audit_logs" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "actor_role" "BusinessAuditActorRole" NOT NULL,
    -- Serbest noktali kalip: 'hours.update', 'service.create', 'deletion.requested'
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    -- Nesne silinse de gecmiste adi okunabilsin.
    "entity_label" TEXT,
    "before" JSONB,
    "after" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "business_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "business_deletion_requests_business_id_status_idx" ON "business_deletion_requests"("business_id", "status");

-- CreateIndex
CREATE INDEX "business_deletion_requests_status_created_at_idx" ON "business_deletion_requests"("status", "created_at");

-- CreateIndex
CREATE INDEX "business_audit_logs_business_id_created_at_idx" ON "business_audit_logs"("business_id", "created_at");

-- CreateIndex
CREATE INDEX "business_audit_logs_actor_user_id_created_at_idx" ON "business_audit_logs"("actor_user_id", "created_at");

-- AddForeignKey
ALTER TABLE "business_deletion_requests" ADD CONSTRAINT "business_deletion_requests_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_deletion_requests" ADD CONSTRAINT "business_deletion_requests_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_deletion_requests" ADD CONSTRAINT "business_deletion_requests_resolved_by_admin_id_fkey" FOREIGN KEY ("resolved_by_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_audit_logs" ADD CONSTRAINT "business_audit_logs_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_audit_logs" ADD CONSTRAINT "business_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
