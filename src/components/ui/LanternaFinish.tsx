import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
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
      aria-hidden="true"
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

export type ToastMessage = {
  message: string;
  kind?: "success" | "error";
  action?: { label: string; onClick: () => void };
};
const ToastContext = createContext<(message: ToastMessage) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function LoadingArea({ children }: { children: ReactNode }) {
  return (
    <div aria-busy="true" className="ln-loading-area">
      <span className="ln-sr-only">Carregando…</span>
      {children}
    </div>
  );
}

/** The two live regions exist before messages arrive, and survive route changes. */
export function ToastRegion({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastMessage & { id: number }) | null>(
    null,
  );
  const id = useRef(0);
  const [host] = useState(() => {
    const element = document.createElement("div");
    element.className = "ln-toast-host";
    return element;
  });
  useLayoutEffect(() => {
    document.body.appendChild(host);
    return () => host.remove();
  }, [host]);
  const show = useCallback(
    (message: ToastMessage) => setToast({ ...message, id: ++id.current }),
    [],
  );
  return (
    <ToastContext.Provider value={show}>
      {children}
      {createPortal(
        <div className="ln-toast-region">
          {(["success", "error"] as const).map((kind) => (
            <div
              key={kind}
              role={kind === "error" ? "alert" : "status"}
              aria-atomic="true"
              className="ln-toast-live"
            >
              {toast && (toast.kind ?? "success") === kind && (
                <Toast
                  key={toast.id}
                  {...toast}
                  onDismiss={() =>
                    setToast((current) =>
                      current?.id === toast.id ? null : current,
                    )
                  }
                />
              )}
            </div>
          ))}
        </div>,
        host,
      )}
    </ToastContext.Provider>
  );
}

function Toast({
  message,
  kind = "success",
  action,
  onDismiss,
}: ToastMessage & { onDismiss: () => void }) {
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (hover || focus) return;
    const timer = window.setTimeout(
      () => dismiss.current(),
      action ? 8000 : 5000,
    );
    return () => window.clearTimeout(timer);
  }, [hover, focus, action]);
  return (
    <div
      className={"ln-r2 ln-finish-toast ln-finish-toast-" + kind}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocusCapture={() => setFocus(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocus(false);
      }}
    >
      <div className="ln-finish-toast-copy">
        <p>{message}</p>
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
    </div>
  );
}

const desktopSheet = "(min-width: 1024px)";

/** Mount while open, inside the detail column on desktop. Mobile uses a native modal. */
export function Sheet({
  title,
  children,
  onClose,
  returnFocusTo,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  returnFocusTo?: RefObject<HTMLElement | null> | string;
}) {
  const [desktop, setDesktop] = useState(
    () => window.matchMedia(desktopSheet).matches,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useRef(returnFocusTo);
  fallback.current = returnFocusTo;
  const close = useRef(onClose);
  close.current = onClose;
  const trigger = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    trigger.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    return () => {
      queueMicrotask(() => {
        const candidate = trigger.current;
        if (
          candidate?.isConnected &&
          candidate !== document.body &&
          candidate.getClientRects().length
        ) {
          candidate.focus();
          if (document.activeElement === candidate) return;
        }
        const alternate =
          typeof fallback.current === "string"
            ? document.querySelector<HTMLElement>(fallback.current)
            : fallback.current?.current;
        const target = alternate?.isConnected
          ? alternate
          : document.querySelector<HTMLElement>("main");
        if (target) {
          if (target.tabIndex < 0 && !target.hasAttribute("tabindex"))
            target.tabIndex = -1;
          target.focus();
        }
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
    if (desktop) {
      heading.current?.focus();
      const escape = (e: globalThis.KeyboardEvent) => {
        if (
          e.key === "Escape" &&
          !e.defaultPrevented &&
          !document.querySelector("dialog[open]")
        ) {
          e.preventDefault();
          close.current();
        }
      };
      document.addEventListener("keydown", escape);
      return () => document.removeEventListener("keydown", escape);
    }
    if (!modal) return;
    modal.showModal();
    // Keep the existing live regions in the active modal's top layer.
    const toastHost = document.querySelector<HTMLElement>(".ln-toast-host");
    if (toastHost) modal.appendChild(toastHost);
    heading.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      if (toastHost?.parentElement === modal)
        document.body.appendChild(toastHost);
      modal.close();
      document.body.style.overflow = overflow;
    };
  }, [desktop]);

  // Switching a desktop detail keeps the sheet mounted. Treat the new
  // selection as a fresh opening for keyboard focus and focus restoration.
  const previousTitle = useRef(title);
  useLayoutEffect(() => {
    if (previousTitle.current === title) return;
    previousTitle.current = title;
    const active = document.activeElement;
    const sheet = heading.current?.closest(".ln-finish-sheet");
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      !sheet?.contains(active)
    ) {
      trigger.current = active;
    }
    heading.current?.focus();
  }, [title]);

  const content = (
    <>
      <header className="ln-finish-sheet-head">
        <h2 ref={heading} id={titleId} tabIndex={-1}>
          {title}
        </h2>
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
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === heading.current)
        ) {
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
