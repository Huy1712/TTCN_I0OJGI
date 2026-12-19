-- Appointment booking upgrade. Existing appointment rows are preserved.
BEGIN;
ALTER TYPE "AppointmentStatus" ADD VALUE IF NOT EXISTS 'IN_PROGRESS';
ALTER TYPE "AppointmentStatus" ADD VALUE IF NOT EXISTS 'REJECTED';
ALTER TYPE "AppointmentStatus" ADD VALUE IF NOT EXISTS 'NO_SHOW';
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'AT_STORE';

ALTER TABLE "appointments"
  ADD COLUMN IF NOT EXISTS "code" VARCHAR(24),
  ADD COLUMN IF NOT EXISTS "service_code" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "duration_minutes" INTEGER,
  ADD COLUMN IF NOT EXISTS "end_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "time_zone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "idempotency_key" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "request_hash" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "product_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "source_order_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "source_order_item_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "custom_order_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "shape" "NailShape",
  ADD COLUMN IF NOT EXISTS "length" "NailLength",
  ADD COLUMN IF NOT EXISTS "item_name_snapshot" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "item_price" DECIMAL(12,0) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "service_fee" DECIMAL(12,0) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "counter_item_amount" DECIMAL(12,0) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "counter_due" DECIMAL(12,0) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "stock_state" VARCHAR(16) NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "appointments" SET "code" = 'LH' || "id" WHERE "code" IS NULL;
UPDATE "appointments" SET "service_code" = 'CONSULT' WHERE "service_code" IS NULL;
UPDATE "appointments" SET "duration_minutes" = 30 WHERE "duration_minutes" IS NULL;
UPDATE "appointments" SET "end_at" = "appointment_date" + INTERVAL '30 minutes' WHERE "end_at" IS NULL;
ALTER TABLE "appointments" ALTER COLUMN "code" SET NOT NULL, ALTER COLUMN "service_code" SET NOT NULL, ALTER COLUMN "duration_minutes" SET NOT NULL, ALTER COLUMN "end_at" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "appointments_code_key" ON "appointments"("code");
CREATE UNIQUE INDEX IF NOT EXISTS "appointments_user_id_idempotency_key_key" ON "appointments"("user_id", "idempotency_key");
CREATE INDEX IF NOT EXISTS "appointments_status_appointment_date_idx" ON "appointments"("status", "appointment_date");
CREATE INDEX IF NOT EXISTS "appointments_user_id_appointment_date_idx" ON "appointments"("user_id", "appointment_date");

CREATE TABLE IF NOT EXISTS "appointment_slots" (
  "id" SERIAL NOT NULL,
  "resource_id" VARCHAR(50) NOT NULL,
  "slot_start" TIMESTAMP(3) NOT NULL,
  "appointment_id" INTEGER NOT NULL,
  CONSTRAINT "appointment_slots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "appointment_slots_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "appointment_slots_resource_id_slot_start_key" ON "appointment_slots"("resource_id", "slot_start");
CREATE INDEX IF NOT EXISTS "appointment_slots_appointment_id_idx" ON "appointment_slots"("appointment_id");

CREATE TABLE IF NOT EXISTS "appointment_history" (
  "id" SERIAL NOT NULL,
  "appointment_id" INTEGER NOT NULL,
  "actor_id" INTEGER,
  "from_status" "AppointmentStatus",
  "to_status" "AppointmentStatus" NOT NULL,
  "action" VARCHAR(30) NOT NULL,
  "reason" VARCHAR(200),
  "old_start" TIMESTAMP(3),
  "new_start" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "appointment_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "appointment_history_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "appointment_history_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "appointment_history_appointment_id_created_at_idx" ON "appointment_history"("appointment_id", "created_at");

CREATE TABLE IF NOT EXISTS "appointment_receipts" (
  "id" SERIAL NOT NULL,
  "appointment_id" INTEGER NOT NULL,
  "service_amount" DECIMAL(12,0) NOT NULL,
  "product_amount" DECIMAL(12,0) NOT NULL DEFAULT 0,
  "total_amount" DECIMAL(12,0) NOT NULL,
  "method" VARCHAR(20) NOT NULL DEFAULT 'AT_STORE',
  "collected_by_id" INTEGER NOT NULL,
  "collected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "appointment_receipts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "appointment_receipts_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "appointment_receipts_collected_by_id_fkey" FOREIGN KEY ("collected_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "appointment_receipts_total_check" CHECK ("total_amount" = "service_amount" + "product_amount")
);
CREATE UNIQUE INDEX IF NOT EXISTS "appointment_receipts_appointment_id_key" ON "appointment_receipts"("appointment_id");

DO $$ BEGIN
  ALTER TABLE "appointments" ADD CONSTRAINT "appointments_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "appointments" ADD CONSTRAINT "appointments_source_order_id_fkey" FOREIGN KEY ("source_order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "appointments" ADD CONSTRAINT "appointments_source_order_item_id_fkey" FOREIGN KEY ("source_order_item_id") REFERENCES "order_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "appointments" ADD CONSTRAINT "appointments_custom_order_id_fkey" FOREIGN KEY ("custom_order_id") REFERENCES "custom_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMIT;
