import {
  useId,
  useLayoutEffect,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { returnFocus } from "../../lib/returnFocus";
export type ButtonVariant = "primary" | "secondary" | "ghost";
export function Button({
  variant = "secondary",
  reason,
  children,
  className = "",
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  reason?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  const id = useId();
  return (
    <div className={"ln-ui-button-wrap " + className}>
      <button
        type="button"
        {...props}
        className={"ln-ui-button ln-ui-" + variant}
        disabled={disabled}
        aria-describedby={disabled ? id : props["aria-describedby"]}
      >
        {children}
      </button>
      {disabled && (
        <small className="ln-ui-reason" id={id}>
          {reason || "Aguarde a conclusão da operação."}
        </small>
      )}
    </div>
  );
}
export function Chips({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly string[];
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <div className="ln-ui-chips" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          type="button"
          key={item}
          aria-pressed={item === value}
          onClick={() => onChange(item)}
        >
          {item}
        </button>
      ))}
    </div>
  );
}
export const states = {
  reserved: "Você reservou",
  full: "Mesa cheia",
  waiting: "Na lista de espera",
  awaiting: "Aguardando encerramento",
  closed: "Encerrado",
  canceled: "Cancelado",
  approved: "Ficha aprovada",
  pending: "Aguardando revisão",
  changes_requested: "Revisão solicitada",
  open: "Disponível",
  level: "Fora do seu nível",
  own: "Você mestra",
  inactive: "Assinatura inativa",
} as const;
export type BadgeState = keyof typeof states;
export function StatusBadge({ state }: { state: BadgeState }) {
  return (
    <span className={"ln-ui-badge ln-ui-state-" + state}>{states[state]}</span>
  );
}
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={"ln-ui-card " + className}>{children}</section>;
}
export function StatTile({
  label,
  value,
  detail,
  children,
  highlight = false,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
  highlight?: boolean;
}) {
  return (
    <div className={"ln-ui-stat" + (highlight ? " ln-ui-stat-highlight" : "")}>
      <span>{label}</span>
      <strong>{value}</strong>
      {detail != null && <small>{detail}</small>}
      {children}
    </div>
  );
}
export function Tabs({
  items,
  value,
  onChange,
  label,
  panel = "ln-sheet-tabpanel",
}: {
  items: readonly string[];
  value: string;
  onChange: (v: string) => void;
  label: string;
  /** id do painel que as abas controlam. */
  panel?: string;
}) {
  return (
    <div className="ln-ui-chips ln-ui-tabs" role="tablist" aria-label={label}>
      {items.map((item, i) => (
        <button
          key={item}
          type="button"
          role="tab"
          aria-selected={item === value}
          aria-controls={panel}
          tabIndex={item === value ? 0 : -1}
          onClick={() => onChange(item)}
          onKeyDown={(e) => {
            const offset =
              e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (offset) {
              e.preventDefault();
              const next = (i + offset + items.length) % items.length;
              onChange(items[next]);
              (
                e.currentTarget.parentElement?.children[next] as
                  HTMLElement | undefined
              )?.focus();
            }
          }}
        >
          {item}
        </button>
      ))}
    </div>
  );
}
export function Notice({
  children,
  alert = false,
}: {
  children: ReactNode;
  alert?: boolean;
}) {
  return (
    <div
      className={"ln-ui-notice" + (alert ? " ln-ui-alert" : "")}
      role={alert ? "alert" : "status"}
    >
      {children}
    </div>
  );
}
export function StickyActionBar({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={"ln-ui-sticky " + className}>{children}</div>;
}
export function EmptyState({
  title,
  children,
  description,
  action,
}: {
  title: string;
  children?: ReactNode;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="ln-ui-empty">
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {action}
      {children}
    </div>
  );
}
export function ConfirmDialog({
  title,
  children,
  confirm = "Confirmar",
  blocked,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirm?: string;
  /** Por que não dá para confirmar agora. */
  blocked?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  // Layout effect: fecha antes de sair do DOM, quando o foco ainda está aqui.
  useLayoutEffect(() => {
    const d = ref.current,
      opener = document.activeElement;
    d?.showModal();
    return () => {
      d?.close();
      // Depois do commit, que pode desativar o botão ou focar outro elemento.
      queueMicrotask(() => returnFocus(opener));
    };
  }, []);
  return (
    <dialog
      className="ln-ui-dialog"
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 id={id}>{title}</h2>
      <div>{children}</div>
      <div className="ln-ui-dialog-actions">
        <Button onClick={onClose}>Voltar</Button>
        <Button
          variant="primary"
          disabled={!!blocked}
          reason={blocked}
          onClick={onConfirm}
        >
          {confirm}
        </Button>
      </div>
    </dialog>
  );
}
export function Monogram({
  name,
  size = "small",
}: {
  name: string;
  size?: "small" | "large";
}) {
  return (
    <span
      aria-hidden="true"
      className={
        "ln-ui-monogram " + (size === "large" ? "ln-ui-monogram-large" : "")
      }
    >
      {name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase())
        .join("") || "?"}
    </span>
  );
}

export {
  PageHeader,
  FilterChips,
  SideNav,
  Skeleton,
  ToastRegion,
  useToast,
  LoadingArea,
  Sheet,
  guildEmptyStates,
} from "./LanternaFinish";
export type { CountedOption } from "./LanternaFinish";
