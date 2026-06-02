-- CreateTable
CREATE TABLE "time_offs" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "staff_id" UUID,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "time_offs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "time_offs_business_id_start_date_end_date_idx" ON "time_offs"("business_id", "start_date", "end_date");

-- CreateIndex
CREATE INDEX "time_offs_staff_id_idx" ON "time_offs"("staff_id");

-- AddForeignKey
ALTER TABLE "time_offs" ADD CONSTRAINT "time_offs_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_offs" ADD CONSTRAINT "time_offs_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
