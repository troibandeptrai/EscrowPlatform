/**
 * Extract the single Room Code from typed input or a generated join URL.
 * The five-character suffix is case-sensitive; only the fixed LP prefix is normalized.
 */
export function isValidRoomCode(value: unknown): value is string {
  return typeof value === "string" && /^LP-[A-Za-z0-9]{5}$/.test(value);
}

export function getRoomCodeCandidate(value: string): string | null {
  const normalized = value.trim();
  if (!normalized) return null;

  const looksLikeUrl = /^[a-z][a-z\d+.-]*:\/\//i.test(normalized) || normalized.startsWith("/");
  let candidate = normalized;
  if (looksLikeUrl) {
    try {
      const parsed = new URL(normalized, "https://escrow-platform.invalid");
      candidate = parsed.searchParams.get("code")?.trim() ?? "";
    } catch {
      return null;
    }
  }

  const match = /^LP-([A-Za-z0-9]{5})$/i.exec(candidate);
  return match ? `LP-${match[1]}` : null;
}