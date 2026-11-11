"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import shared from "../styles/page.module.css";
import styles from "./field-agents.module.css";

type Props = {
  title: string;
  description?: ReactNode;
  compact?: boolean;
  /** Bloque la fermeture (Echap, clic exterieur) pendant un envoi. */
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
};

export default function Dialog({ title, description, compact, busy, onClose, children }: Props) {
  const titleId = useId();
  const close = useRef(onClose);
  const locked = useRef(busy);
  close.current = onClose;
  locked.current = busy;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !locked.current) close.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      previousFocus?.focus?.();
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className={shared.modalBackdrop} role="presentation" onMouseDown={() => { if (!locked.current) close.current(); }}>
      <div
        className={`${shared.modalCard} ${styles.dialog} ${compact ? styles.dialogCompact : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className={styles.dialogHead}>
          <div>
            <h3 id={titleId}>{title}</h3>
            {description && <p className={shared.mutedText}>{description}</p>}
          </div>
          <button type="button" className={styles.iconButton} aria-label="Fermer" disabled={busy} onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}
