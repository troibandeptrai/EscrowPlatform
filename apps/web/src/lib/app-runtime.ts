export type AppMode = "mock" | "api";
export type IdentityAccessLevel = "USER" | "ADMIN";

// The main web always uses the identity supplied by the API.
// Only isolated unit tests can opt into the legacy local repository.
export const APP_MODE: AppMode =
  process.env.NODE_ENV === "test" && process.env.NEXT_PUBLIC_APP_MODE === "mock"
    ? "mock" : "api";

const configuredApiBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim();

export const API_BASE_URL = (
  configuredApiBaseUrl || (process.env.NODE_ENV === "development" ? "http://127.0.0.1:4000/api/v1" : "/api/v1")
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
