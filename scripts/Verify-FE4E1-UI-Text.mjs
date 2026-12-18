import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const text = readFileSync(new URL("../apps/web/src/features/join/JoinRoomPanel.tsx", import.meta.url), "utf8");

// Detect this specific corruption of UTF-8 Vietnamese by legacy codepage 437.
assert.doesNotMatch(text, /[\u2500-\u257f]|\u00df[\u2551\u2557]|\uFFFD/u);
for (const expected of [
  "Trang chủ",
  "Nhập mã phòng",
  "Được mời vào một giao dịch?",
  "Tiếp tục",
  "Không tìm thấy phòng hoặc mã phòng không còn hiệu lực.",
]) {
  assert.ok(text.includes(expected), `Missing Vietnamese text: ${expected}`);
}
console.log("PASS: Vietnamese join page UTF-8 text");
