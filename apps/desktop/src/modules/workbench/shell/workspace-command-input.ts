import type { JsonValue } from "@lyra/app-runtime";

export const asRecord = (value: JsonValue): Readonly<Record<string, JsonValue>> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Core command input must be an object.");
  }
  return value as Readonly<Record<string, JsonValue>>;
};

export const requiredString = (
  input: Readonly<Record<string, JsonValue>>,
  key: string
): string => {
  const value = input[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Core command field is required: ${key}`);
  }
  return value.trim();
};

export const optionalString = (
  input: Readonly<Record<string, JsonValue>>,
  key: string
): string | undefined => {
  const value = input[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
};

export const toJsonValue = (value: unknown): JsonValue =>
  JSON.parse(JSON.stringify(value)) as JsonValue;

export const optionalNumber = (
  input: Readonly<Record<string, JsonValue>>,
  key: string
): number | undefined => {
  const value = input[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
};
