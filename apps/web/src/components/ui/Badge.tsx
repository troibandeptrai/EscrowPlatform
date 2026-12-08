import type { ReactNode } from "react";

export function Badge({ children, tone = "neutral", dot = false }: { children: ReactNode; tone?: "neutral" | "info" | "warning" | "success" | "danger"; dot?: boolean }) {
  return <span className={`badge badge--${tone}`}>{dot && <i className="badge__dot" />}{children}</span>;
}
