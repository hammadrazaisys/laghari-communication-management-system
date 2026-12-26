-- Additive, non-destructive enum value for neutral reversal of serialized ADJUSTMENT_IN / OPENING_IN
ALTER TYPE "DeviceStatus" ADD VALUE IF NOT EXISTS 'REMOVED';
