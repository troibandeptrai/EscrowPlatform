import type { ButtonHTMLAttributes, ReactNode } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  block?: boolean;
}

export function Button({
  children, variant = "primary", size = "md", leadingIcon, trailingIcon, block = false,
  className = "", type = "button", ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`button button--${variant} button--${size}${block ? " button--block" : ""}${className ? ` ${className}` : ""}`}
      {...props}
    >
      {leadingIcon}
      <span>{children}</span>
      {trailingIcon}
    </button>
  );
}
