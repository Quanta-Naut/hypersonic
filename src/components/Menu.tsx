import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

export interface MenuEntry {
  label?: string;
  icon?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
}

function EntryButton({
  entry,
  onClose,
}: {
  entry: MenuEntry;
  onClose: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={entry.disabled}
      className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[0.83rem] transition disabled:opacity-40 ${
        entry.danger
          ? "text-error hover:bg-error/10"
          : "text-primary hover:bg-hover"
      }`}
      onClick={() => {
        onClose();
        entry.onClick?.();
      }}
    >
      {entry.icon && <span className="shrink-0 text-[15px]">{entry.icon}</span>}
      <span className="truncate">{entry.label}</span>
    </button>
  );
}

function MenuList({
  entries,
  onClose,
}: {
  entries: MenuEntry[];
  onClose: () => void;
}) {
  // Dismiss on Escape / outside interaction.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="menu"
      className="max-h-[60vh] overflow-y-auto py-1"
      onClick={(e) => e.stopPropagation()}
    >
      {entries.map((entry, i) =>
        entry.separator ? (
          <div key={i} className="my-1 h-px bg-[rgb(var(--border)_/_0.1)]" />
        ) : (
          <EntryButton key={i} entry={entry} onClose={onClose} />
        ),
      )}
    </div>
  );
}

/** Inline dropdown menu triggered by an icon button. */
export function Menu({
  label,
  entries,
  children,
  className = "",
  align = "right",
  title,
}: {
  label: string;
  entries: MenuEntry[];
  children: ReactNode;
  className?: string;
  align?: "left" | "right";
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        title={title}
        className={`icon-btn ${className}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        {children}
      </button>
      {open && (
        <div
          className={`absolute z-40 mt-1 min-w-44 overflow-hidden rounded-lg border border-edge bg-card py-1 shadow-xl ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          <MenuList
            entries={entries}
            onClose={() => setOpen(false)}
          />
        </div>
      )}
    </div>
  );
}

/** Right-click / long-press menu, rendered at the cursor via a portal. */
export function useContextMenu(getEntries: () => MenuEntry[]) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const open = useCallback(
    (e: { clientX: number; clientY: number; preventDefault?: () => void }) => {
      e.preventDefault?.();
      setPos({ x: e.clientX, y: e.clientY });
    },
    [],
  );

  const close = useCallback(() => setPos(null), []);

  const menu =
    pos == null ? null : (
      <ContextMenuPortal
        x={pos.x}
        y={pos.y}
        entries={getEntries()}
        onClose={close}
      />
    );

  return { open, close, menu };
}

function ContextMenuPortal({
  x,
  y,
  entries,
  onClose,
}: {
  x: number;
  y: number;
  entries: MenuEntry[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [rect, setRect] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    setRect({ w: ref.current.offsetWidth, h: ref.current.offsetHeight });
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const left = rect ? Math.min(x, window.innerWidth - rect.w - 8) : x;
  const top = rect ? Math.min(y, window.innerHeight - rect.h - 8) : y;

  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={{ left, top }}
      className="fixed z-[90] min-w-48 overflow-hidden rounded-lg border border-edge bg-card py-1 shadow-2xl"
    >
      <MenuList entries={entries} onClose={onClose} />
    </div>,
    document.body,
  );
}