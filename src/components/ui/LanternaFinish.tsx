import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="ln-finish-pagehead">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="ln-finish-page-action">{action}</div>}
    </header>
  );
}

export type CountedOption = { id: string; label: string; count: number };

type CountedProps = {
  items: readonly CountedOption[];
  value: string;
  onChange: (id: string) => void;
  label: string;
};

/** Use tabs only with a corresponding tabpanel; filtering uses pressed buttons. */
export function FilterChips({
  items,
  value,
  onChange,
  label,
  panelId,
}: CountedProps & { panelId?: string }) {
  const activate = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!panelId || !items.length) return;
    const next =
      e.key === "ArrowRight"
        ? (index + 1) % items.length
        : e.key === "ArrowLeft"
          ? (index - 1 + items.length) % items.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? items.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(items[next].id);
    (e.currentTarget.parentElement?.children[next] as HTMLElement)?.focus();
  };
  return (
    <div
      className="ln-finish-chips"
      role={panelId ? "tablist" : "group"}
      aria-label={label}
    >
      {items.map((item, i) => (
        <button
          key={item.id}
          type="button"
          id={panelId ? panelId + "-tab-" + item.id : undefined}
          role={panelId ? "tab" : undefined}
          aria-controls={panelId}
          aria-selected={panelId ? value === item.id : undefined}
          aria-pressed={panelId ? undefined : value === item.id}
          tabIndex={panelId ? (value === item.id ? 0 : -1) : undefined}
          onClick={() => onChange(item.id)}
          onKeyDown={(e) => activate(e, i)}
        >
          {item.label} <span className="ln-finish-count">{item.count}</span>
        </button>
      ))}
    </div>
  );
}

export function SideNav({ items, value, onChange, label }: CountedProps) {
  return (
    <nav className="ln-finish-sidenav" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-current={value === item.id ? "true" : undefined}
          className={item.count === 0 ? "ln-finish-zero" : undefined}
          onClick={() => onChange(item.id)}
        >
          <span>{item.label}</span>
          <span className="ln-finish-count">{item.count}</span>
        </button>
      ))}
    </nav>
  );
}

export const guildEmptyStates = {
  market: {
    title: "As prateleiras estão vazias.",
    description:
      "Escolha outra categoria ou volte quando chegarem novas mercadorias.",
  },
  library: {
    title: "Este tomo ainda está em branco.",
    description: "Explore outra seção enquanto a Guilda reúne novos registros.",
  },
  rumors: {
    title: "O salão está quieto.",
    description: "Traga à Guilda as notícias que ouviu pelo caminho.",
  },
  chronicles: {
    title: "Nenhuma expedição foi encerrada ainda.",
    description:
      "As crônicas aparecem aqui quando o mestre registra o relatório de uma missão.",
  },
  messages: {
    title: "Nenhuma carta chegou.",
    description: "Os avisos e correspondências da Guilda aparecerão aqui.",
  },
} as const;

export function Skeleton({
  variant = "card",
}: {
  variant?: "card" | "list" | "paragraph";
}) {
  return (
    <div
      className={"ln-finish-skeleton ln-finish-skeleton-" + variant}
      role="status"
      aria-label="Carregando"
    >
      <div aria-hidden="true">
        {variant !== "paragraph" && (
          <span className="ln-finish-skeleton-block" />
        )}
        <div className="ln-finish-skeleton-lines">
          <span />
          <span />
          <span />
        </div>
      </div>
    </div>
  );
}

export function Toast({
  message,
  kind = "success",
  action,
  onDismiss,
}: {
  message: string;
  kind?: "success" | "error";
  action?: { label: string; onClick: () => void };
  onDismiss: () => void;
}) {
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  }, [onDismiss]);
  useEffect(() => {
    const timer = window.setTimeout(() => dismiss.current(), 5_000);
    return () => window.clearTimeout(timer);
  }, [message, kind]);
  return createPortal(
    <div className={"ln-r2 ln-finish-toast ln-finish-toast-" + kind}>
      <div className="ln-finish-toast-copy">
        <p role={kind === "error" ? "alert" : "status"}>{message}</p>
        {action && (
          <button
            type="button"
            className="ln-finish-toast-action"
            onClick={() => {
              action.onClick();
              dismiss.current();
            }}
          >
            {action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        className="ln-finish-close"
        aria-label="Dispensar aviso"
        onClick={onDismiss}
      >
        ×
      </button>
    </div>,
    document.body,
  );
}

const desktopSheet = "(min-width: 1024px)";

/** Mount while open, inside the detail column on desktop. Mobile uses a native modal. */
export function Sheet({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const [desktop, setDesktop] = useState(
    () => window.matchMedia(desktopSheet).matches,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const trigger = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    trigger.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    return () => {
      queueMicrotask(() => {
        if (trigger.current?.isConnected) trigger.current.focus();
      });
    };
  }, []);
  useEffect(() => {
    const media = window.matchMedia(desktopSheet);
    const update = () => setDesktop(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useLayoutEffect(() => {
    const modal = dialog.current;
    if (desktop || !modal) return;
    modal.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      modal.close();
      document.body.style.overflow = overflow;
    };
  }, [desktop]);

  const content = (
    <>
      <header className="ln-finish-sheet-head">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          aria-label="Fechar"
          className="ln-finish-close"
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <div className="ln-finish-sheet-body">{children}</div>
    </>
  );
  if (desktop) {
    return (
      <aside
        className="ln-r2 ln-finish-sheet ln-finish-sheet-desktop"
        aria-labelledby={titleId}
      >
        {content}
      </aside>
    );
  }
  return createPortal(
    <dialog
      ref={dialog}
      className="ln-r2 ln-finish-sheet ln-finish-sheet-mobile"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Tab") return;
        const focusable = [
          ...e.currentTarget.querySelectorAll<HTMLElement>(
            "button:not(:disabled),a[href],input:not(:disabled):not([type=hidden]),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex='-1'])",
          ),
        ].filter(
          (el) =>
            el.tabIndex >= 0 &&
            el.getClientRects().length > 0 &&
            getComputedStyle(el).visibility !== "hidden",
        );
        const first = focusable[0],
          last = focusable.at(-1);
        if (!first || !last) return;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }}
    >
      <div className="ln-finish-sheet-handle" aria-hidden="true" />
      {content}
    </dialog>,
    document.body,
  );
}
