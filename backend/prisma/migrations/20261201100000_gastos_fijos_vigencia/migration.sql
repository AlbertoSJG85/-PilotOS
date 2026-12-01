-- Gastos fijos con vigencia (2026-12-01). Migración ADITIVA: dos columnas
-- opcionales; los fijos existentes quedan con las dos a NULL y cuentan igual
-- que antes (desde siempre, sin baja).
ALTER TABLE "pilotos"."gastos_fijos" ADD COLUMN IF NOT EXISTS "fecha_inicio" DATE;
ALTER TABLE "pilotos"."gastos_fijos" ADD COLUMN IF NOT EXISTS "fecha_baja" DATE;
