import { levelText } from "../lib/sessionLevel";
import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type FormEvent,
} from "react";
import { usePortalData } from "../lib/queries";
import { useToast } from "./ui";
import type { Item, Mission } from "../lib/types";
import { difficulty, bandNames, bands } from "../lib/rules";
import { formatContractDate, plural } from "../lib/format";
export function Art({
  index = 0,
  extra = "",
}: {
  index?: number;
  extra?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={
        "portal-art art-" + Math.max(0, Math.min(7, index)) + " " + extra
      }
    />
  );
}
export function Banner({
  title,
  sub,
  art = 0,
  children,
}: {
  title: string;
  sub: string;
  art?: number;
  children?: ReactNode;
}) {
  return (
    <section className="portal-banner">
      <Art index={art} />
      <div className="banner-content">
        <span className="kicker">GUILDA DE THAL’MAREN</span>
        <h1>{title}</h1>
        <p>{sub}</p>
        {children}
      </div>
    </section>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="portal-empty">{children}</div>;
}
export function Select({
  name,
  options,
  defaultValue,
  value,
  onChange,
  required = true,
}: {
  name: string;
  options: [string, string][];
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  required?: boolean;
}) {
  return (
    <select
      name={name}
      {...(value === undefined
        ? { defaultValue: defaultValue ?? options[0]?.[0] ?? "" }
        : { value })}
      onChange={onChange && ((e) => onChange(e.target.value))}
      required={required}
    >
      {options.length ? (
        options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))
      ) : (
        <option value="">Nenhuma opção disponível</option>
      )}
    </select>
  );
}
export function FormBox({
  title,
  children,
  submit,
  busy,
  blocked,
  onSubmit,
}: {
  title: string;
  children: ReactNode;
  submit: string;
  /** Operação em andamento: troca o rótulo do botão. */
  busy: boolean;
  /** Motivo do bloqueio: desativa o botão sem fingir que algo está em andamento. */
  blocked?: string;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const reasonId = useId();
  return (
    <section className="dash-card portal-form">
      <h3>{title}</h3>
      <form onSubmit={onSubmit}>
        {children}
        <button
          type="submit"
          className="dash-action"
          disabled={busy || !!blocked}
          aria-describedby={blocked ? reasonId : undefined}
        >
          {busy ? "Processando…" : submit}
        </button>
        {blocked && (
          <small className="ln-ui-reason" id={reasonId}>
            {blocked}
          </small>
        )}
      </form>
    </section>
  );
}
export function Stats({
  items,
}: {
  items: [string, string | number, string][];
}) {
  return (
    <div className="portal-stats">
      {items.map(([label, value, sub]) => (
        <div className="dash-card" key={label}>
          <span className="kicker">{label}</span>
          <strong>{value}</strong>
          <small>{sub}</small>
        </div>
      ))}
    </div>
  );
}
export function Dialog({
  title,
  children,
  onClose,
  action,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  action?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => {
      if (el?.open) el.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="guild-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby="guild-dialog-title"
    >
      <div className="dialog-head">
        <span className="kicker">REGISTROS DE THAL’MAREN</span>
        <button
          className="dialog-close"
          aria-label="Fechar janela"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <h2 id="guild-dialog-title">{title}</h2>
      <div className="dialog-content">{children}</div>
      <div className="dialog-actions">
        <button className="small-action" onClick={onClose}>
          {action ? "Voltar" : "Fechar"}
        </button>
        {action && (
          <button className="dash-action" onClick={action}>
            Confirmar
          </button>
        )}
      </div>
    </dialog>
  );
}
/**
 * Avisos das telas de staff. O resultado das ações vai para o Toast, visível em
 * qualquer ponto da rolagem; falha de consulta e carregamento ficam na página.
 */
export function StaffFeedback({
  page,
  uid,
  role,
  feature,
}: {
  page: string;
  uid: string;
  role: string;
  feature: {
    dialog: { title: string; content: ReactNode; action?: () => void } | null;
    setDialog: (dialog: null) => void;
    error: string;
    notice: string;
    loading: boolean;
  };
}) {
  const { dialog, setDialog, error, notice, loading } = feature;
  // Mesmas consultas em cache; serve para separar o erro de consulta do de ação.
  const { error: queryError } = usePortalData(page, uid, role);
  const actionError = error === queryError ? "" : error;
  const toast = useToast();
  useEffect(() => {
    if (notice) toast({ message: notice });
  }, [notice, toast]);
  useEffect(() => {
    if (actionError) toast({ message: actionError, kind: "error" });
  }, [actionError, toast]);
  const action = dialog?.action;
  return (
    <>
      {dialog && (
        <Dialog
          title={dialog.title}
          onClose={() => setDialog(null)}
          action={
            action &&
            (() => {
              setDialog(null);
              action();
            })
          }
        >
          {dialog.content}
        </Dialog>
      )}
      {queryError && (
        <p role="alert" className="notice error">
          {queryError}
        </p>
      )}
      {loading && (
        <p className="portal-loading" role="status">
          Consultando registros da Guilda…
        </p>
      )}
    </>
  );
}
export function Inscription({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="wood-inscription">
      <span aria-hidden="true">◆</span>
      <div>
        <strong>{title}</strong>
        <small>{children}</small>
      </div>
      <span aria-hidden="true">◆</span>
    </div>
  );
}
export function ItemGlyph({ item }: { item: Item }) {
  const potion = item.category === "Consumíveis",
    shield = /escudo/i.test(item.name),
    armor = item.category === "Armaduras",
    sword = item.category === "Armas";
  return (
    <svg
      viewBox="0 0 120 120"
      className="item-glyph"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="60" cy="60" r="48" strokeOpacity=".25" />
      <circle
        cx="60"
        cy="60"
        r="43"
        strokeOpacity=".14"
        strokeDasharray="2 5"
      />
      {potion ? (
        <>
          <path d="M50 19h20v11H50zM53 30v24C24 71 36 100 60 100s36-29 7-46V30" />
          <path d="M40 77q20-12 40 0c-2 18-38 22-40 0Z" fill="#a35748" />
        </>
      ) : shield ? (
        <>
          <path
            d="M60 17 92 30v29c0 22-13 36-32 44-19-8-32-22-32-44V30Z"
            fill="#66503a"
          />
          <path d="M60 24 85 35v24c0 17-9 29-25 36-16-7-25-19-25-36V35ZM60 40v43M45 56h30" />
          <circle cx="60" cy="59" r="6" fill="#c5a46f" />
        </>
      ) : armor ? (
        <>
          <path
            d="m46 22 14 10 14-10 22 14-9 29-12-7v39H45V58l-12 7-9-29Z"
            fill="#795638"
          />
          <path d="M46 22 60 44l14-22M45 67h30M45 77h30M45 87h30M60 44v53" />
        </>
      ) : sword ? (
        <>
          <path d="m80 16-8 30-29 36-8-8 28-36Z" fill="#b7b5a4" />
          <path d="m78 22-38 51M28 66l24 20-5 6-24-20ZM35 82l-16 20 7 6 16-20" />
        </>
      ) : (
        <>
          <path d="m26 43 34-21 34 21v42l-34 20-34-20Z" fill="#735238" />
          <path d="m26 43 34 20 34-20M60 63v42M43 32l34 21v23" />
        </>
      )}
    </svg>
  );
}
export type BoardBranch = {
  id: string;
  label: string;
  caption: string;
  count: number;
  tone: string;
  symbol: string;
};
export function BoardSymbol({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === "scroll" ? (
        <>
          <path d="M9 5h17v20H9a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4Z" />
          <path d="M9 5v20M13 11h9m-9 5h9m-9 5h5" />
        </>
      ) : name === "shield" ? (
        <>
          <path d="m16 3 10 4v10c0 6-5 10-10 13C11 27 6 23 6 17V7Z" />
          <path d="m11 16 3 3 7-8" />
        </>
      ) : name === "swords" ? (
        <>
          <path d="m5 4 7 2 16 16-5 5L7 11 5 4Zm22 0-7 2-6 6m-3 7-7 7m0-5 7 7m10-13 6-6V4M20 24l5-5" />
        </>
      ) : name === "skull" ? (
        <>
          <path d="M6 14a10 10 0 1 1 20 0c0 5-2 7-5 9v5H11v-5c-3-2-5-4-5-9Z" />
          <circle cx="12" cy="14" r="2" />
          <circle cx="20" cy="14" r="2" />
          <path d="m16 18-1 3h2m-3 3v4m4-4v4" />
        </>
      ) : name === "compass" ? (
        <>
          <circle cx="16" cy="16" r="12" />
          <path d="m21 10-3 8-8 4 4-9 7-3Z" />
        </>
      ) : name === "check" ? (
        <>
          <circle cx="16" cy="16" r="12" />
          <path d="m10 16 4 5 9-10" />
        </>
      ) : name === "alert" ? (
        <>
          <path d="m16 4 13 23H3Z" />
          <path d="M16 12v7m0 4h.01" />
        </>
      ) : (
        <>
          <path d="M5 5h22v16H12l-7 6Z" />
          <path d="M10 11h12m-12 5h8" />
        </>
      )}
    </svg>
  );
}
export function BoardTree({
  title,
  subtitle,
  groups,
  active,
  onChange,
  children,
}: {
  title: string;
  subtitle: string;
  groups: BoardBranch[];
  active: string;
  onChange: (id: string) => void;
  children: ReactNode;
}) {
  const branch = groups.find((g) => g.id === active);
  return (
    <div className="branch-tree">
      <button
        type="button"
        className="tree-root"
        onClick={() => onChange("")}
        aria-label={title + " — fechar ramificações"}
      >
        <BoardSymbol name="scroll" />
        <span>
          <strong>{title}</strong>
          <small>{subtitle}</small>
        </span>
      </button>
      <div className="tree-trunk" aria-hidden="true" />
      <div className={"tree-branches" + (groups.length === 3 ? " three" : "")}>
        {groups.map((g) => (
          <div className={"tree-branch tone-" + g.tone} key={g.id}>
            <button
              type="button"
              className="tree-branch-button"
              aria-expanded={active === g.id}
              aria-controls="tree-branch-content"
              onClick={() => onChange(active === g.id ? "" : g.id)}
            >
              <span className="tree-seal">
                <BoardSymbol name={g.symbol} />
              </span>
              <strong>{g.label}</strong>
              <small>{g.caption}</small>
              <span className="tree-count">
                {g.count
                  ? g.count + " " + plural(g.count, "registro", "registros")
                  : "Nenhum registro"}
              </span>
              <span aria-hidden="true" className="tree-chevron">
                ▼
              </span>
            </button>
          </div>
        ))}
      </div>
      {branch ? (
        <section
          id="tree-branch-content"
          className="tree-expansion"
          key={branch.id}
        >
          <div className="tree-expansion-head">
            <div>
              <h3>{branch.label}</h3>
              <p>
                {branch.count
                  ? branch.count +
                    " " +
                    plural(branch.count, "registro", "registros")
                  : "Nenhum registro"}{" "}
                · Escolha um pergaminho para abrir
              </p>
            </div>
            <button
              type="button"
              className="small-action"
              onClick={() => onChange("")}
            >
              Fechar ramo
            </button>
          </div>
          {children}
        </section>
      ) : (
        <p className="tree-guide">
          Selecione um caminho para revelar os registros da Guilda.
        </p>
      )}
    </div>
  );
}
export function BoardNode({
  title,
  meta,
  art,
  open,
  onClick,
}: {
  title: string;
  meta: string;
  art?: number;
  open: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="tree-node"
      aria-expanded={open}
      onClick={onClick}
    >
      <span className="contract-pin" aria-hidden="true" />
      {art !== undefined && <Art index={art} />}
      <strong>{title}</strong>
      <small>{meta}</small>
      <span className="tree-node-label">
        {open ? "Fechar pergaminho ↑" : "Abrir pergaminho →"}
      </span>
    </button>
  );
}
export function MissionCard({
  m,
  children,
}: {
  m: Mission;
  children?: ReactNode;
}) {
  return (
    <article className="portal-card contract-paper">
      <span className="contract-pin" aria-hidden="true" />
      <div className="contract-letterhead">
        <strong>THAL’MAREN</strong>
        <span>CONTRATO OFICIAL</span>
      </div>
      <Art index={m.art} />
      <div className="portal-card-body">
        <div className="portal-tags">
          <span>{m.theme}</span>
          <span className={"difficulty diff-" + m.difficulty}>
            {difficulty[m.difficulty]}
          </span>
        </div>
        <h3>{m.title}</h3>
        <p className="description">{m.description}</p>
        {m.status === "canceled" && (
          <p className="notice error">Cancelada: {m.cancel_reason}</p>
        )}
        <div className="portal-meta">
          <span>{formatContractDate(m.starts_at)}</span>
          <span>{levelText(m)}</span>
          <span>{m.difficulty} PEG</span>
          <span>{m.duration_minutes} min</span>
        </div>
        <div className="contract-seats">
          <span>
            {m.booked}/{m.capacity} vagas preenchidas
          </span>
          <div aria-hidden="true">
            {Array.from({ length: m.capacity }, (_, i) => (
              <i key={i} className={i < m.booked ? "occupied" : ""} />
            ))}
          </div>
        </div>
        {children}
      </div>
    </article>
  );
}
