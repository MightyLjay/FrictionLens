// Helpers for reading typed values out of Prisma Json columns.
import type { DeviceProfile, SuccessCriteria } from '@fl/shared';
import { DeviceProfileSchema, SuccessCriteriaSchema } from '@fl/shared';
import type { Prisma } from './generated/prisma/client';

export function asDeviceProfile(value: unknown): DeviceProfile {
  return DeviceProfileSchema.parse(value);
}

export function asSuccessCriteria(value: unknown): SuccessCriteria {
  const parsed = SuccessCriteriaSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

export function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Converts a value to something Prisma accepts for a Json column (drops undefined, Dates to ISO). */
export function toJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value ?? null)) as T;
}

/** Like toJson, typed for writing to a Json column. */
export function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}
