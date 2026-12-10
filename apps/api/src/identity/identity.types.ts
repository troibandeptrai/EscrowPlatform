export interface IdentityResult {
  principalId: string;
  sessionId: string;
  token: string;
  expiresAt: Date;
}