export type AppMode = "mock" | "api";
export type IdentityAccessLevel = "USER" | "ADMIN";

const configuredMode = (process.env.NEXT_PUBLIC_APP_MODE ?? "mock")
  .trim()
  .toLowerCase();

if (configuredMode !== "mock" && configuredMode !== "api") {
  throw new Error(
    "NEXT_PUBLIC_APP_MODE must be either 'mock' or 'api'.",
  );
}

export const APP_MODE: AppMode = configuredMode;

const configuredApiBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim();

export const API_BASE_URL = (
  configuredApiBaseUrl || "/api/v1"
).replace(/\/+$/, "");

// Only affects presentation in the disposable Next.js development run.
export const ROOM_PREVIEW =
  process.env.NODE_ENV === "development" &&
  APP_MODE === "api" &&
  process.env.NEXT_PUBLIC_ROOM_PREVIEW === "1";

// The isolated preview uses fixed, fictional fields. Never request real details there.
export const ROOM_SAMPLE = {
  bankCode: "DEMO",
  bankName: "Demo",
  accountNumber: "0000000000",
  accountHolderName: "DU LIEU MAU",
};
