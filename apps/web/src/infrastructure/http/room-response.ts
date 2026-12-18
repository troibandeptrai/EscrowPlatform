import type { RoomTerms } from "../../domain/models";

export function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Backend trả về ${label} không hợp lệ.`);
  }

  return value as Record<string, unknown>;
}

export function requiredString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Backend response thiếu ${label}.`);
  }

  return value;
}

// Historical terms remain visible. New rooms omit all three fields.
export function roomTerms(value: unknown, amount: number, preview = false): RoomTerms {
  const record = asRecord(value, "room terms");
  const additionalTerms = preview ? record.additionalTerms ?? "" : record.additionalTerms;
  if (typeof additionalTerms !== "string") {
    throw new Error("Backend trả về điều khoản bổ sung không hợp lệ.");
  }
  const terms: RoomTerms = {
    title: requiredString(record.title, "terms.title"),
    description: requiredString(record.description, "terms.description"),
    amount,
    additionalTerms,
  };
  if (record.deliveryConditions !== undefined) {
    terms.deliveryConditions = requiredString(record.deliveryConditions, "terms.deliveryConditions");
  }
  for (const field of ["deliveryPeriodHours", "inspectionPeriodHours"] as const) {
    const hours = record[field];
    if (hours === undefined) continue;
    if (typeof hours !== "number" || !Number.isSafeInteger(hours) || hours < 1) {
      throw new Error("Backend trả về thời hạn giao dịch cũ không hợp lệ.");
    }
    terms[field] = hours;
  }
  return terms;
}
