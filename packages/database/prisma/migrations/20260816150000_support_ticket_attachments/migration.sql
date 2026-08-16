-- Destek kaydina opsiyonel ekran goruntusu eklenebilmesi icin URL listesi.
ALTER TABLE "support_tickets"
ADD COLUMN "attachments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
