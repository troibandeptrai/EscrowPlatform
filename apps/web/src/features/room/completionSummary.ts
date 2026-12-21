const timestamp = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "Asia/Ho_Chi_Minh",
});

export function completionSummary(createdAt: string, completedAt: string | null) {
  if (!completedAt) return null;
  const end = Date.parse(completedAt);
  const elapsed = end - Date.parse(createdAt);
  if (!Number.isFinite(elapsed) || elapsed < 0) return null;
  const seconds = Math.floor(elapsed / 1000);
  const parts = [
    [Math.floor(seconds / 86400), "ngày"],
    [Math.floor(seconds / 3600) % 24, "giờ"],
    [Math.floor(seconds / 60) % 60, "phút"],
    [seconds % 60, "giây"],
  ] as const;
  const duration = parts
    .filter(([value]) => value > 0)
    .map(([value, unit]) => `${value} ${unit}`)
    .join(" ");
  return { iso: completedAt, label: timestamp.format(end), duration: duration || "Dưới 1 giây" };
}
