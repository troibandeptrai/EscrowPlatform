export function createId(prefix: string): string {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi) throw new Error("Trình duyệt không hỗ trợ bộ sinh số ngẫu nhiên an toàn.");
  const random = cryptoApi.randomUUID?.() ?? Array.from(cryptoApi.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${random}`;
}

export function createRoomCode(unavailableCodes: ReadonlySet<string> = new Set<string>()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  // 248 is the largest multiple of 62 below 256; rejecting 248..255 avoids modulo bias.
  for (let attempt = 0; attempt < 256; attempt += 1) {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    let suffix = "";
    for (const byte of bytes) {
      if (byte >= 248) continue;
      suffix += alphabet[byte % 62];
      if (suffix.length === 5) break;
    }
    if (suffix.length !== 5) continue;
    const code = `LP-${suffix}`;
    if (!unavailableCodes.has(code)) return code;
  }
  throw new Error("Không thể cấp mã phòng khả dụng. Hãy thử lại.");
}
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function generateRecoveryCode(): string {
  const bytes = new Uint8Array(17);
  globalThis.crypto.getRandomValues(bytes);
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");
  let encoded = "";
  for (let index = 0; index < bits.length; index += 5) {
    const chunk = bits.slice(index, index + 5).padEnd(5, "0");
    encoded += BASE32[Number.parseInt(chunk, 2)];
  }
  return encoded.slice(0, 26);
}

export async function hashSecret(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
