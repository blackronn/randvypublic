-- FAZ 6 — CALISAN PRIMI
--
-- Prim matrahi diger butun modullerin ciktisindan turer: urun maliyeti
-- (checkout_items.unit_cost), kupon indiriminin satira dagitilmis payi
-- (allocated_discount), tahsilat orani ve paket satisinin prim disi
-- birakilmasi (checkouts.sale_type). Bu yuzden en son faz.
--
-- VERI TASIMA YOK.

CREATE TYPE "CommissionBasis"       AS ENUM ('SERVICE', 'PRODUCT', 'PACKAGE');
CREATE TYPE "CommissionBasisAmount" AS ENUM ('LINE_NET', 'GROSS_PROFIT');
CREATE TYPE "CommissionRateType"    AS ENUM ('PERCENTAGE', 'FIXED_AMOUNT');

CREATE TABLE "staff_commission_rules" (
  "id"               UUID NOT NULL,
  "business_id"      UUID NOT NULL,
  "staff_id"         UUID,
  "service_id"       UUID,
  "basis"            "CommissionBasis" NOT NULL DEFAULT 'SERVICE',
  "basis_amount"     "CommissionBasisAmount" NOT NULL DEFAULT 'LINE_NET',
  "rate_type"        "CommissionRateType" NOT NULL DEFAULT 'PERCENTAGE',
  -- Yuzde ise 1-100, sabit ise KURUS.
  "rate_value"       INTEGER NOT NULL,
  "threshold_amount" INTEGER,
  "is_active"        BOOLEAN NOT NULL DEFAULT true,
  "created_at"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"       TIMESTAMP(3) NOT NULL,
  CONSTRAINT "staff_commission_rules_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "staff_commission_rules_business_id_is_active_idx"
  ON "staff_commission_rules"("business_id", "is_active");
CREATE INDEX "staff_commission_rules_staff_id_idx" ON "staff_commission_rules"("staff_id");

ALTER TABLE "staff_commission_rules" ADD CONSTRAINT "staff_commission_rules_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staff_commission_rules" ADD CONSTRAINT "staff_commission_rules_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staff_commission_rules" ADD CONSTRAINT "staff_commission_rules_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Yuzde 1-100 araliginda olmali; %0 anlamsiz, %150 isletmeyi zarara sokar.
ALTER TABLE "staff_commission_rules" ADD CONSTRAINT "staff_commission_rules_rate_check"
  CHECK (
    "rate_value" > 0
    AND ("rate_type" <> 'PERCENTAGE' OR "rate_value" <= 100)
  );

CREATE TABLE "staff_commission_entries" (
  "id"               UUID NOT NULL,
  "business_id"      UUID NOT NULL,
  "staff_id"         UUID NOT NULL,
  "checkout_id"      UUID,
  "checkout_item_id" UUID,
  "base_amount"      INTEGER NOT NULL,
  -- Ters kayitta negatif olabilir.
  "amount"           INTEGER NOT NULL,
  -- Satis anindaki adisyon toplami. Hak edilen tutar okuma aninda tahsilat
  -- oranindan hesaplanir; defter append-only oldugu icin bir hakedis alani
  -- GUNCELLENEMEZDI.
  "checkout_total"   INTEGER NOT NULL DEFAULT 0,
  "rule_id"          UUID,
  "note"             TEXT,
  "created_at"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_commission_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "staff_commission_entries_business_id_staff_id_created_at_idx"
  ON "staff_commission_entries"("business_id", "staff_id", "created_at");
CREATE INDEX "staff_commission_entries_checkout_id_idx"
  ON "staff_commission_entries"("checkout_id");

ALTER TABLE "staff_commission_entries" ADD CONSTRAINT "staff_commission_entries_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staff_commission_entries" ADD CONSTRAINT "staff_commission_entries_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "staff_commission_payouts" (
  "id"            UUID NOT NULL,
  "business_id"   UUID NOT NULL,
  "staff_id"      UUID NOT NULL,
  "amount"        INTEGER NOT NULL,
  "period_from"   TIMESTAMPTZ(3) NOT NULL,
  "period_to"     TIMESTAMPTZ(3) NOT NULL,
  "expense_id"    UUID,
  "note"          TEXT,
  "created_by_id" UUID,
  "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_commission_payouts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "staff_commission_payouts_business_id_staff_id_created_at_idx"
  ON "staff_commission_payouts"("business_id", "staff_id", "created_at");

ALTER TABLE "staff_commission_payouts" ADD CONSTRAINT "staff_commission_payouts_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staff_commission_payouts" ADD CONSTRAINT "staff_commission_payouts_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "staff_commission_payouts" ADD CONSTRAINT "staff_commission_payouts_amount_check"
  CHECK ("amount" > 0);
ALTER TABLE "staff_commission_payouts" ADD CONSTRAINT "staff_commission_payouts_period_check"
  CHECK ("period_to" >= "period_from");

-- PRIM DEFTERI DEGISTIRILEMEZ.
--
-- Personelin cebine giden paranin kaydi; yanlislik ters kayitla duzeltilir,
-- satir silinerek degil. Paket defteriyle (package_ledger_entries) ayni
-- gerekce. Stok defterine bu tetikleyici KONULMADI cunku stok operasyonel
-- veri; burada ise para var.
CREATE FUNCTION prevent_commission_entry_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'staff_commission_entries is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "staff_commission_entries_append_only"
  BEFORE UPDATE OR DELETE ON "staff_commission_entries"
  FOR EACH ROW EXECUTE FUNCTION prevent_commission_entry_mutation();
