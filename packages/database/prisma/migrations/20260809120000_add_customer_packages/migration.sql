CREATE TYPE "PackageStaffScope" AS ENUM ('ALL', 'SELECTED');
CREATE TYPE "CustomerPackageStatus" AS ENUM ('ACTIVE', 'EXHAUSTED', 'EXPIRED', 'FROZEN', 'CANCELLED', 'REFUNDED');
CREATE TYPE "PackageLedgerType" AS ENUM ('PACKAGE_SALE', 'SESSION_RESERVED', 'SESSION_CONSUMED', 'RESERVATION_RELEASED', 'MANUAL_DEBIT', 'MANUAL_CREDIT', 'FROZEN', 'UNFROZEN', 'EXTENDED', 'CANCELLED', 'FULL_REFUND', 'PARTIAL_REFUND');
CREATE TYPE "AppointmentPackageUsageStatus" AS ENUM ('RESERVED', 'CONSUMED', 'RELEASED');

CREATE TABLE "package_templates" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "business_id" UUID NOT NULL,
  "name" TEXT NOT NULL, "description" TEXT, "list_price" INTEGER NOT NULL,
  "sale_price" INTEGER NOT NULL, "validity_days" INTEGER NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true, "is_online_purchasable" BOOLEAN NOT NULL DEFAULT false,
  "staff_scope" "PackageStaffScope" NOT NULL DEFAULT 'ALL',
  "deduct_on_no_show" BOOLEAN NOT NULL DEFAULT false, "is_freezable" BOOLEAN NOT NULL DEFAULT false,
  "is_transferable" BOOLEAN NOT NULL DEFAULT false, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL, CONSTRAINT "package_templates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "package_templates_prices_check" CHECK ("list_price" >= 0 AND "sale_price" >= 0),
  CONSTRAINT "package_templates_validity_check" CHECK ("validity_days" > 0)
);
CREATE TABLE "package_template_items" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "template_id" UUID NOT NULL,
  "service_id" UUID NOT NULL, "session_count" INTEGER NOT NULL,
  CONSTRAINT "package_template_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "package_template_items_count_check" CHECK ("session_count" > 0)
);
CREATE TABLE "package_template_staff" (
  "template_id" UUID NOT NULL, "staff_id" UUID NOT NULL,
  CONSTRAINT "package_template_staff_pkey" PRIMARY KEY ("template_id", "staff_id")
);
CREATE TABLE "customer_packages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "business_id" UUID NOT NULL, "template_id" UUID,
  "customer_id" UUID, "manual_customer_id" UUID, "normalized_phone" TEXT,
  "name_snapshot" TEXT NOT NULL, "price_snapshot" INTEGER NOT NULL,
  "staff_scope_snapshot" "PackageStaffScope" NOT NULL, "eligible_staff_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  "deduct_on_no_show" BOOLEAN NOT NULL DEFAULT false, "is_freezable" BOOLEAN NOT NULL DEFAULT false,
  "starts_at" TIMESTAMPTZ(3) NOT NULL, "ends_at" TIMESTAMPTZ(3) NOT NULL,
  "status" "CustomerPackageStatus" NOT NULL DEFAULT 'ACTIVE', "sold_by_staff_id" UUID,
  "checkout_id" UUID, "payment_method" "CheckoutPaymentMethod" NOT NULL,
  "discount" INTEGER NOT NULL DEFAULT 0, "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_packages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_packages_customer_check" CHECK ("customer_id" IS NOT NULL OR "manual_customer_id" IS NOT NULL OR "normalized_phone" IS NOT NULL),
  CONSTRAINT "customer_packages_price_check" CHECK ("price_snapshot" >= 0 AND "discount" >= 0 AND "discount" <= "price_snapshot"),
  CONSTRAINT "customer_packages_dates_check" CHECK ("starts_at" < "ends_at")
);
CREATE TABLE "customer_package_items" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "customer_package_id" UUID NOT NULL,
  "service_id" UUID NOT NULL, "service_name" TEXT NOT NULL, "total_sessions" INTEGER NOT NULL,
  "reserved_sessions" INTEGER NOT NULL DEFAULT 0, "used_sessions" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "customer_package_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_package_items_balance_check" CHECK ("total_sessions" > 0 AND "reserved_sessions" >= 0 AND "used_sessions" >= 0 AND "reserved_sessions" + "used_sessions" <= "total_sessions")
);
CREATE TABLE "package_ledger_entries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "customer_package_id" UUID NOT NULL,
  "customer_package_item_id" UUID, "type" "PackageLedgerType" NOT NULL,
  "appointment_id" UUID, "appointment_service_id" UUID, "delta" INTEGER NOT NULL,
  "previous_balance" INTEGER NOT NULL, "next_balance" INTEGER NOT NULL,
  "actor_user_id" UUID, "actor_staff_id" UUID, "reason" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "package_ledger_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "package_ledger_balance_check" CHECK ("next_balance" = "previous_balance" + "delta")
);
CREATE TABLE "appointment_package_usages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "appointment_service_id" UUID NOT NULL,
  "customer_package_id" UUID NOT NULL, "customer_package_item_id" UUID NOT NULL,
  "status" "AppointmentPackageUsageStatus" NOT NULL DEFAULT 'RESERVED',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "appointment_package_usages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "package_templates_business_id_is_active_idx" ON "package_templates"("business_id", "is_active");
CREATE UNIQUE INDEX "package_template_items_template_id_service_id_key" ON "package_template_items"("template_id", "service_id");
CREATE INDEX "package_template_items_service_id_idx" ON "package_template_items"("service_id");
CREATE INDEX "package_template_staff_staff_id_idx" ON "package_template_staff"("staff_id");
CREATE INDEX "customer_packages_business_id_status_ends_at_idx" ON "customer_packages"("business_id", "status", "ends_at");
CREATE INDEX "customer_packages_business_id_customer_id_idx" ON "customer_packages"("business_id", "customer_id");
CREATE INDEX "customer_packages_business_id_manual_customer_id_idx" ON "customer_packages"("business_id", "manual_customer_id");
CREATE INDEX "customer_packages_business_id_normalized_phone_idx" ON "customer_packages"("business_id", "normalized_phone");
CREATE INDEX "customer_packages_template_id_idx" ON "customer_packages"("template_id");
CREATE INDEX "customer_packages_checkout_id_idx" ON "customer_packages"("checkout_id");
CREATE UNIQUE INDEX "customer_package_items_customer_package_id_service_id_key" ON "customer_package_items"("customer_package_id", "service_id");
CREATE INDEX "customer_package_items_service_id_idx" ON "customer_package_items"("service_id");
CREATE INDEX "package_ledger_entries_customer_package_id_created_at_idx" ON "package_ledger_entries"("customer_package_id", "created_at");
CREATE INDEX "package_ledger_entries_customer_package_item_id_created_at_idx" ON "package_ledger_entries"("customer_package_item_id", "created_at");
CREATE INDEX "package_ledger_entries_appointment_id_idx" ON "package_ledger_entries"("appointment_id");
CREATE INDEX "package_ledger_entries_appointment_service_id_idx" ON "package_ledger_entries"("appointment_service_id");
CREATE UNIQUE INDEX "appointment_package_usages_appointment_service_id_key" ON "appointment_package_usages"("appointment_service_id");
CREATE INDEX "appointment_package_usages_customer_package_id_status_idx" ON "appointment_package_usages"("customer_package_id", "status");
CREATE INDEX "appointment_package_usages_customer_package_item_id_idx" ON "appointment_package_usages"("customer_package_item_id");

ALTER TABLE "package_templates" ADD CONSTRAINT "package_templates_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "package_template_items" ADD CONSTRAINT "package_template_items_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "package_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "package_template_items" ADD CONSTRAINT "package_template_items_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "package_template_staff" ADD CONSTRAINT "package_template_staff_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "package_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "package_template_staff" ADD CONSTRAINT "package_template_staff_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_packages" ADD CONSTRAINT "customer_packages_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "customer_packages" ADD CONSTRAINT "customer_packages_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "package_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "customer_packages" ADD CONSTRAINT "customer_packages_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "customer_packages" ADD CONSTRAINT "customer_packages_manual_customer_id_fkey" FOREIGN KEY ("manual_customer_id") REFERENCES "manual_customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "customer_packages" ADD CONSTRAINT "customer_packages_sold_by_staff_id_fkey" FOREIGN KEY ("sold_by_staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "customer_packages" ADD CONSTRAINT "customer_packages_checkout_id_fkey" FOREIGN KEY ("checkout_id") REFERENCES "checkouts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "customer_package_items" ADD CONSTRAINT "customer_package_items_customer_package_id_fkey" FOREIGN KEY ("customer_package_id") REFERENCES "customer_packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "customer_package_items" ADD CONSTRAINT "customer_package_items_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "package_ledger_entries" ADD CONSTRAINT "package_ledger_entries_customer_package_id_fkey" FOREIGN KEY ("customer_package_id") REFERENCES "customer_packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "package_ledger_entries" ADD CONSTRAINT "package_ledger_entries_customer_package_item_id_fkey" FOREIGN KEY ("customer_package_item_id") REFERENCES "customer_package_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "package_ledger_entries" ADD CONSTRAINT "package_ledger_entries_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "package_ledger_entries" ADD CONSTRAINT "package_ledger_entries_actor_staff_id_fkey" FOREIGN KEY ("actor_staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "appointment_package_usages" ADD CONSTRAINT "appointment_package_usages_appointment_service_id_fkey" FOREIGN KEY ("appointment_service_id") REFERENCES "appointment_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "appointment_package_usages" ADD CONSTRAINT "appointment_package_usages_customer_package_id_fkey" FOREIGN KEY ("customer_package_id") REFERENCES "customer_packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "appointment_package_usages" ADD CONSTRAINT "appointment_package_usages_customer_package_item_id_fkey" FOREIGN KEY ("customer_package_item_id") REFERENCES "customer_package_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION prevent_package_ledger_mutation() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'package_ledger_entries is append-only'; END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "package_ledger_entries_append_only" BEFORE UPDATE OR DELETE ON "package_ledger_entries"
FOR EACH ROW EXECUTE FUNCTION prevent_package_ledger_mutation();
