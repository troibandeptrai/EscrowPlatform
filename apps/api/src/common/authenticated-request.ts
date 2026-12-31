import type { Request } from "express";

export type AccessLevel = "USER" | "ADMIN";

export interface AuthContext {
  principalId: string;
  sessionId: string;
  adminRole?: import("../identity/admin-policy").Role;
  accessLevel: AccessLevel;
}

export type AuthenticatedRequest = Request & {
  auth?: AuthContext;
  cookies?: Record<string, string | undefined>;
};