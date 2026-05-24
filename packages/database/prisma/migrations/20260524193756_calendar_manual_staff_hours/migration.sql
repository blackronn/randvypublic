-- DropForeignKey
ALTER TABLE "appointments" DROP CONSTRAINT "appointments_customer_id_fkey";

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "is_manual" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "walk_in_name" TEXT,
ALTER COLUMN "customer_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "staff" ADD COLUMN     "color" TEXT DEFAULT '#6C47FF';

-- CreateTable
CREATE TABLE "staff_work_hours" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "day_of_week" INTEGER NOT NULL,
    "open_time" TEXT NOT NULL,
    "close_time" TEXT NOT NULL,
    "is_closed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "staff_work_hours_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "staff_work_hours_staff_id_idx" ON "staff_work_hours"("staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_work_hours_staff_id_day_of_week_key" ON "staff_work_hours"("staff_id", "day_of_week");

-- AddForeignKey
ALTER TABLE "staff_work_hours" ADD CONSTRAINT "staff_work_hours_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
