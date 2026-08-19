import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { XIcon } from "@/components/icons";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  wide?: boolean;
}

/** Focus-trapped-ish modal with Escape-to-close and a click-outside scrim. */
export function Modal({ open, onClose, title, children, wide }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 cursor-default bg-black/60"
        onClick={onClose}
      />
      <div
        className={`relative max-h-[85vh] w-full overflow-hidden rounded-xl border border-edge bg-card shadow-2xl ${
          wide ? "max-w-2xl" : "max-w-md"
        }`}
      >
        {title && (
          <div className="flex items-center justify-between border-b border-edge px-4 py-3">
            <h2 className="text-base font-semibold text-strong">{title}</h2>
            <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
              <XIcon size={16} />
            </button>
          </div>
        )}
        <div className="max-h-[72vh] overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body,
  );
}