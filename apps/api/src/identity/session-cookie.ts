export const SESSION_COOKIE_NAME = process.env.NODE_ENV === "production"
  ? "__Host-escrow_session"
  : "escrow_session";

export const SESSION_TTL_DAYS = (() => {
  const configured = Number(process.env.SESSION_TTL_DAYS ?? "30");
  if (!Number.isInteger(configured) || configured < 1 || configured > 90) {
    throw new Error("SESSION_TTL_DAYS must be an integer from 1 to 90.");
  }
  return configured;
})();