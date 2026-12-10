import { ApiError, apiClient } from "@/infrastructure/http/api-client";
import type { IdentityAccessLevel } from "@/lib/app-runtime";

export interface CurrentIdentity {
  principalId: string;
  accessLevel: IdentityAccessLevel;
}

interface CreateIdentityResponse {
  principalId: string;
  expiresAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseCurrentIdentity(value: unknown): CurrentIdentity {
  if (!isRecord(value)) {
    throw new Error("Backend returned an invalid identity response.");
  }

  const principalId = value.principalId;
  const accessLevel = value.accessLevel;

  if (typeof principalId !== "string" || !principalId.trim()) {
    throw new Error("Backend identity response is missing principalId.");
  }

  if (accessLevel !== "USER" && accessLevel !== "ADMIN") {
    throw new Error("Backend returned an unsupported accessLevel.");
  }

  return { principalId, accessLevel };
}

function parseCreatedIdentity(value: unknown): CurrentIdentity {
  if (!isRecord(value)) {
    throw new Error("Backend returned an invalid identity creation response.");
  }

  const principalId = value.principalId;
  const expiresAt = value.expiresAt;

  if (typeof principalId !== "string" || !principalId.trim()) {
    throw new Error("Backend identity creation response is missing principalId.");
  }

  if (
    typeof expiresAt !== "string"
    || !Number.isFinite(Date.parse(expiresAt))
  ) {
    throw new Error("Backend identity creation response has an invalid expiry.");
  }

  return {
    principalId,
    accessLevel: "USER",
  };
}

class IdentityApi {
  private pendingIdentity: Promise<CurrentIdentity> | null = null;

  private async loadOrCreateIdentity(): Promise<CurrentIdentity> {
    try {
      const current = await apiClient.get<unknown>("/identity");
      return parseCurrentIdentity(current);
    } catch (error) {
      // Only a missing/expired session should create a new anonymous identity.
      // Network failures and server errors must not silently create another identity.
      if (!(error instanceof ApiError) || error.status !== 401) {
        throw error;
      }
    }

    const created = await apiClient.post<CreateIdentityResponse>("/identity");
    return parseCreatedIdentity(created);
  }

  ensureCurrentIdentity(): Promise<CurrentIdentity> {
    if (this.pendingIdentity) {
      return this.pendingIdentity;
    }

    const pending = this.loadOrCreateIdentity();
    this.pendingIdentity = pending;

    void pending.catch(() => {
      if (this.pendingIdentity === pending) {
        this.pendingIdentity = null;
      }
    });

    return pending;
  }

  async logout(): Promise<void> {
    await apiClient.post("/identity/logout");
    this.pendingIdentity = null;
  }
}

export const identityApi = new IdentityApi();