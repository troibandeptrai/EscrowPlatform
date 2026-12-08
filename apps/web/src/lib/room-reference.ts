/**
 * Extract possible room identifiers from a raw room code or invitation URL.
 * A room code is a lookup key, not an authorization credential. The backend
 * must still create/authorize the participant after the invitee joins.
 */
export function getRoomReferenceCandidates(value: string): string[] {
  const normalized = value.trim();
  if (!normalized) return [];

  const candidates = new Set<string>([normalized]);
  try {
    const parsed = new URL(normalized);
    for (const key of ["code", "invite", "token"]) {
      const candidate = parsed.searchParams.get(key);
      if (candidate) candidates.add(candidate.trim());
    }
    const lastSegment = parsed.pathname.split("/").filter(Boolean).pop();
    if (lastSegment && lastSegment.toLowerCase() !== "join") candidates.add(lastSegment);
  } catch {
    const withoutQuery = normalized.split("?")[0];
    const lastSegment = withoutQuery.split("/").filter(Boolean).pop();
    if (lastSegment) candidates.add(lastSegment);
  }
  return [...candidates].filter(Boolean);
}
