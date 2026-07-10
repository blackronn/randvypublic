-- CreateEnum
CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SupportTicketPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "SupportTicketSource" AS ENUM ('CUSTOMER', 'BUSINESS', 'ADMIN', 'SYSTEM');

-- CreateEnum
CREATE TYPE "AdminAuditTargetType" AS ENUM ('BUSINESS', 'USER', 'SUBSCRIPTION', 'PAYMENT', 'SUPPORT_TICKET', 'ABUSE_REPORT', 'NOTIFICATION', 'SYSTEM');

-- CreateEnum
CREATE TYPE "MessageChannel" AS ENUM ('IN_APP', 'PUSH', 'SMS', 'EMAIL', 'SYSTEM');

-- CreateEnum
CREATE TYPE "MessageDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "AbuseReportStatus" AS ENUM ('OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'ADMIN_BROADCAST';

-- AlterEnum
ALTER TYPE "SubscriptionStatus" ADD VALUE 'TRIALING';

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "failure_reason" TEXT,
ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "refund_amount" DECIMAL(10,2),
ADD COLUMN     "refunded_at" TIMESTAMP(3),
ADD COLUMN     "stripe_refund_id" TEXT;

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "next_charge_at" TIMESTAMP(3),
ADD COLUMN     "renewal_locked_until" TIMESTAMP(3),
ADD COLUMN     "trial_end_date" TIMESTAMP(3),
ADD COLUMN     "trial_start_date" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "support_tickets" (
    "id" UUID NOT NULL,
    "business_id" UUID,
    "reporter_user_id" UUID,
    "assignee_admin_id" UUID,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "SupportTicketPriority" NOT NULL DEFAULT 'MEDIUM',
    "source" "SupportTicketSource" NOT NULL DEFAULT 'BUSINESS',
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_notes" (
    "id" UUID NOT NULL,
    "business_id" UUID,
    "support_ticket_id" UUID,
    "author_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" UUID NOT NULL,
    "actor_admin_id" UUID,
    "business_id" UUID,
    "support_ticket_id" UUID,
    "target_type" "AdminAuditTargetType" NOT NULL,
    "target_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target_label" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_logs" (
    "id" UUID NOT NULL,
    "created_by_admin_id" UUID,
    "recipient_user_id" UUID,
    "business_id" UUID,
    "channel" "MessageChannel" NOT NULL,
    "delivery_status" "MessageDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "provider" TEXT,
    "provider_message_id" TEXT,
    "error_message" TEXT,
    "metadata" JSONB,
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "abuse_reports" (
    "id" UUID NOT NULL,
    "reporter_user_id" UUID,
    "target_business_id" UUID NOT NULL,
    "reviewed_by_admin_id" UUID,
    "reason" TEXT NOT NULL,
    "details" TEXT,
    "status" "AbuseReportStatus" NOT NULL DEFAULT 'OPEN',
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "abuse_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "support_tickets_business_id_status_idx" ON "support_tickets"("business_id", "status");

-- CreateIndex
CREATE INDEX "support_tickets_reporter_user_id_idx" ON "support_tickets"("reporter_user_id");

-- CreateIndex
CREATE INDEX "support_tickets_assignee_admin_id_idx" ON "support_tickets"("assignee_admin_id");

-- CreateIndex
CREATE INDEX "support_tickets_status_priority_idx" ON "support_tickets"("status", "priority");

-- CreateIndex
CREATE INDEX "admin_notes_business_id_created_at_idx" ON "admin_notes"("business_id", "created_at");

-- CreateIndex
CREATE INDEX "admin_notes_support_ticket_id_created_at_idx" ON "admin_notes"("support_ticket_id", "created_at");

-- CreateIndex
CREATE INDEX "admin_notes_author_id_created_at_idx" ON "admin_notes"("author_id", "created_at");

-- CreateIndex
CREATE INDEX "admin_audit_logs_actor_admin_id_created_at_idx" ON "admin_audit_logs"("actor_admin_id", "created_at");

-- CreateIndex
CREATE INDEX "admin_audit_logs_business_id_created_at_idx" ON "admin_audit_logs"("business_id", "created_at");

-- CreateIndex
CREATE INDEX "admin_audit_logs_support_ticket_id_created_at_idx" ON "admin_audit_logs"("support_ticket_id", "created_at");

-- CreateIndex
CREATE INDEX "admin_audit_logs_target_type_target_id_created_at_idx" ON "admin_audit_logs"("target_type", "target_id", "created_at");

-- CreateIndex
CREATE INDEX "message_logs_created_by_admin_id_created_at_idx" ON "message_logs"("created_by_admin_id", "created_at");

-- CreateIndex
CREATE INDEX "message_logs_recipient_user_id_created_at_idx" ON "message_logs"("recipient_user_id", "created_at");

-- CreateIndex
CREATE INDEX "message_logs_business_id_created_at_idx" ON "message_logs"("business_id", "created_at");

-- CreateIndex
CREATE INDEX "message_logs_channel_delivery_status_created_at_idx" ON "message_logs"("channel", "delivery_status", "created_at");

-- CreateIndex
CREATE INDEX "abuse_reports_reporter_user_id_created_at_idx" ON "abuse_reports"("reporter_user_id", "created_at");

-- CreateIndex
CREATE INDEX "abuse_reports_target_business_id_status_idx" ON "abuse_reports"("target_business_id", "status");

-- CreateIndex
CREATE INDEX "abuse_reports_reviewed_by_admin_id_created_at_idx" ON "abuse_reports"("reviewed_by_admin_id", "created_at");

-- CreateIndex
CREATE INDEX "abuse_reports_status_created_at_idx" ON "abuse_reports"("status", "created_at");

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_assignee_admin_id_fkey" FOREIGN KEY ("assignee_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_notes" ADD CONSTRAINT "admin_notes_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_notes" ADD CONSTRAINT "admin_notes_support_ticket_id_fkey" FOREIGN KEY ("support_ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_notes" ADD CONSTRAINT "admin_notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_actor_admin_id_fkey" FOREIGN KEY ("actor_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_support_ticket_id_fkey" FOREIGN KEY ("support_ticket_id") REFERENCES "support_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_logs" ADD CONSTRAINT "message_logs_created_by_admin_id_fkey" FOREIGN KEY ("created_by_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_logs" ADD CONSTRAINT "message_logs_recipient_user_id_fkey" FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_logs" ADD CONSTRAINT "message_logs_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "abuse_reports" ADD CONSTRAINT "abuse_reports_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "abuse_reports" ADD CONSTRAINT "abuse_reports_target_business_id_fkey" FOREIGN KEY ("target_business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "abuse_reports" ADD CONSTRAINT "abuse_reports_reviewed_by_admin_id_fkey" FOREIGN KEY ("reviewed_by_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
