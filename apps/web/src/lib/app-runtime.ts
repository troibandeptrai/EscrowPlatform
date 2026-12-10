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