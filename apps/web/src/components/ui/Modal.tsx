"use client";

import { useEffect, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

export function Modal({ open, title, description, children, onClose, dismissible = true }: {
  open: boolean; title: string; description?: string; children: ReactNode; onClose?: () => void; dismissible?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && dismissible) onClose?.(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dismissible, onClose]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && dismissible) onClose?.(); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal__head">
          <div><h2 id="modal-title">{title}</h2>{description && <p>{description}</p>}</div>
          {dismissible && onClose && <button className="icon-button" aria-label="Đóng hộp thoại" onClick={onClose}><Icon name="x" /></button>}
        </div>
        <div className="modal__body">{children}</div>
      </section>
    </div>
  );
}
