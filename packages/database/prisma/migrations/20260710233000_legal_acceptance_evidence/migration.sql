CREATE TABLE "legal_acceptances" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "business_id" UUID,
    "document_key" TEXT NOT NULL,
    "document_version" TEXT NOT NULL,
    "accepted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "plan_key" TEXT,
    "amount_kurus" INTEGER,
    "currency" TEXT,
    "billing_type" TEXT,
    "payment_reference" TEXT,
    "context" JSONB,

    CONSTRAINT "legal_acceptances_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "legal_acceptances_user_id_document_key_idx"
    ON "legal_acceptances"("user_id", "document_key");

CREATE INDEX "legal_acceptances_business_id_document_key_idx"
    ON "legal_acceptances"("business_id", "document_key");

CREATE INDEX "legal_acceptances_accepted_at_idx"
    ON "legal_acceptances"("accepted_at");
