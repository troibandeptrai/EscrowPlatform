import type { HTMLAttributes, ReactNode } from "react";

export function Card({ children, className = "", padding = "md", ...props }: HTMLAttributes<HTMLDivElement> & { children: ReactNode; padding?: "none" | "sm" | "md" | "lg" }) {
  return <div className={`card card--${padding}${className ? ` ${className}` : ""}`} {...props}>{children}</div>;
}
