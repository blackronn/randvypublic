UPDATE "appointments" AS appointment
SET "manual_customer_id" = checkout."manual_customer_id"
FROM "checkouts" AS checkout
WHERE checkout."appointment_id" = appointment."id"
  AND checkout."manual_customer_id" IS NOT NULL
  AND appointment."manual_customer_id" IS NULL;
