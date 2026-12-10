import { randomBytes } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export function createRoomCode(): string {
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const bytes = randomBytes(32);
    let suffix = "";
    for (const byte of bytes) {
      if (byte >= 248) continue;
      suffix += ALPHABET[byte % 62];
      if (suffix.length === 5) break;
    }
    if (suffix.length === 5) return `LP-${suffix}`;
  }
  throw new Error("Không thể sinh Room Code hợp lệ.");
}