import { GuildVtt } from "./GuildVtt";
import {
  useEffect,
  useState,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import { supabase } from "./supabase";
import type { Profile } from "./Home";
type Char = {
  id: string;
  owner_id: string;
  name: string;
  ancestry: string;
  class_name: string;
  bio: string;
  abilities: number[];
  level: number;
  peg: number;
  gold_cp: number;
  background: string;
  subclass: string;
  sheet_notes: string;
  sheet_details: Record<string, string>;
  sheet_review: "pending" | "approved" | "changes_requested";
};
type Mission = {
  id: string;
  gm_id: string;
  title: string;
  description: string;
  starts_at: string;
  duration_minutes: number;
  capacity: number;
  booked: number;
  band: number;
  difficulty: number;
  theme: string;
  hotmart_url: string | null;
  art: number;
  status: string;
  cancel_reason: string | null;
};
type Reservation = {
  id: string;
  mission_id: string;
  owner_id: string;
  character_id: string;
  status: string;
  peg_awarded: number;
  gold_awarded_cp: number;
};
type Item = {
  id: string;
  name: string;
  description: string;
  category: string;
  price_cp: number;
  stock: number;
  discount: number;
  art: number;
};
type Lore = {
  id: string;
  title: string;
  category: string;
  body: string;
  art: number;
};
type Rumor = {
  id: string;
  author_id: string;
  title: string;
  body: string;
  status: string;
  created_at: string;
};
type Report = {
  mission_id: string;
  result: string;
  narrative: string;
  created_at: string;
};
type Credit = {
  owner_id: string;
  cycle: string;
  balance: number;
  unlimited: boolean;
};
type Inventory = { character_id: string; item_id: string; quantity: number };
type Member = { id: string; display_name: string; role: string };
type Wait = {
  id: string;
  owner_id: string;
  mission_id: string;
  character_id: string;
  status: string;
};
type Notice = {
  id: string;
  kind: string;
  message: string;
  target_id: string | null;
  read_at: string | null;
  created_at: string;
};
type Purchase = {
  id: string;
  character_id: string;
  item_id: string;
  price_cp: number;
  created_at: string;
};
type Event = {
  id: number;
  action: string;
  created_at: string;
  actor_id: string;
};
type Data = {
  characters: Char[];
  missions: Mission[];
  reservations: Reservation[];
  items: Item[];
  lore: Lore[];
  rumors: Rumor[];
  reports: Report[];
  credits: Credit[];
  inventory: Inventory[];
  members: Member[];
  events: Event[];
  purchases: Purchase[];
  waitlist: Wait[];
  notifications: Notice[];
};
const empty: Data = {
  characters: [],
  missions: [],
  reservations: [],
  items: [],
  lore: [],
  rumors: [],
  reports: [],
  credits: [],
  inventory: [],
  members: [],
  events: [],
  purchases: [],
  waitlist: [],
  notifications: [],
};
const peg = [
  0, 6, 14, 24, 36, 50, 66, 84, 104, 126, 150, 176, 204, 234, 266, 300, 336,
  374, 414, 456,
];
const difficulty = ["", "Fácil", "Média", "Difícil", "Mortal"];
const bands = [1, 5, 9, 13, 17],
  bandNames = [
    "Iniciantes",
    "Experientes",
    "Especialistas",
    "Veteranos",
    "Lendários",
  ];
const categories = [
    "Armas",
    "Armaduras",
    "Consumíveis",
    "Equipamentos",
    "Itens mágicos",
    "Materiais",
  ],
  loreCats = ["Locais", "NPCs", "Facções", "Bestiário", "História"];
const fmt = (s: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(s));
const money = (cp: number) =>
  new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(
    cp / 100,
  ) + " PO";
const parts = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  timeZone: "America/Sao_Paulo",
}).formatToParts(new Date());
const cycle =
  parts.find((p) => p.type === "year")?.value +
  "-" +
  parts.find((p) => p.type === "month")?.value +
  "-01";
const sheetFields: [string, string, string][] = [
  ["hp_current", "PV atuais", "combat"],
  ["hp_max", "PV máximos", "combat"],
  ["armor_class", "Classe de armadura", "combat"],
  ["initiative", "Iniciativa", "combat"],
  ["speed", "Deslocamento", "combat"],
  ["saving_throws", "Testes de resistência", "abilities"],
  ["skills", "Perícias", "abilities"],
  ["proficiencies", "Proficiências", "abilities"],
  ["languages", "Idiomas", "abilities"],
  ["features", "Características e habilidades", "abilities"],
  ["feats", "Talentos", "abilities"],
  ["spells", "Magias conhecidas e preparadas", "magic"],
  ["spell_slots", "Espaços de magia", "magic"],
  ["equipment", "Equipamento registrado", "gear"],
  ["alignment", "Tendência", "story"],
  ["appearance", "Aparência", "story"],
  ["personality", "Traços de personalidade", "story"],
  ["ideals", "Ideais", "story"],
  ["bonds", "Vínculos", "story"],
  ["flaws", "Defeitos", "story"],
];
const sheetSections: [string, string][] = [
  ["combat", "Combate"],
  ["abilities", "Habilidades"],
  ["magic", "Magias"],
  ["gear", "Equipamentos"],
  ["story", "Personalidade"],
];
const reviewLabel: Record<string, string> = {
  pending: "Aguardando revisão",
  approved: "Ficha aprovada",
  changes_requested: "Revisão solicitada",
};
const field = (d: FormData, k: string) => String(d.get(k) || "").trim();
const n = (d: FormData, k: string) => Number(d.get(k));
const localDate = (s: string) => {
  const d = new Date(s);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
const price = (i: Item) =>
  Math.ceil((Number(i.price_cp) * (100 - i.discount)) / 100);
function Art({ index = 0, extra = "" }: { index?: number; extra?: string }) {
  return (
    <div
      aria-hidden="true"
      className={
        "portal-art art-" + Math.max(0, Math.min(7, index)) + " " + extra
      }
    />
  );
}
function Banner({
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
function Empty({ children }: { children: ReactNode }) {
  return <div className="portal-empty">{children}</div>;
}
function Select({
  name,
  options,
  defaultValue,
  required = true,
}: {
  name: string;
  options: [string, string][];
  defaultValue?: string;
  required?: boolean;
}) {
  return (
    <select
      name={name}
      defaultValue={defaultValue ?? options[0]?.[0] ?? ""}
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
function FormBox({
  title,
  children,
  submit,
  busy,
  onSubmit,
}: {
  title: string;
  children: ReactNode;
  submit: string;
  busy: boolean;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <section className="dash-card portal-form">
      <h3>{title}</h3>
      <form onSubmit={onSubmit}>
        {children}
        <button type="submit" className="dash-action" disabled={busy}>
          {busy ? "Processando…" : submit}
        </button>
      </form>
    </section>
  );
}
function Stats({ items }: { items: [string, string | number, string][] }) {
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
function Dialog({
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
function Inscription({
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
function ItemGlyph({ item }: { item: Item }) {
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
type BoardBranch = {
  id: string;
  label: string;
  caption: string;
  count: number;
  tone: string;
  symbol: string;
};
function BoardSymbol({ name }: { name: string }) {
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
function BoardTree({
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
              <span className="tree-count">{g.count} registro(s)</span>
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
                {branch.count} registro(s) · Escolha um pergaminho para abrir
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
function BoardNode({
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
function MissionCard({ m, children }: { m: Mission; children?: ReactNode }) {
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
          <span>{fmt(m.starts_at)}</span>
          <span>
            Níveis {m.band}–{m.band + 3}
          </span>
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
export function GuildPortal({
  page,
  uid,
  profile,
  navigate,
}: {
  page: string;
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const [data, setData] = useState<Data>(empty),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("Todos"),
    [selected, setSelected] = useState(""),
    [selectedChar, setSelectedChar] = useState(""),
    [showForm, setShowForm] = useState(false),
    [editing, setEditing] = useState(""),
    [dialog, setDialog] = useState<{
      title: string;
      content: ReactNode;
      action?: () => void;
    } | null>(null),
    [difficultyFilter, setDifficultyFilter] = useState(""),
    [bandFilter, setBandFilter] = useState(""),
    [sheetTab, setSheetTab] = useState("combat"),
    [sheetEditing, setSheetEditing] = useState(false);
  const [vtt, setVtt] = useState<{ id: string; mode: "player" | "gm" } | null>(
    null,
  );
  const ask = (title: string, content: ReactNode, action: () => void) =>
    setDialog({ title, content, action });
  const admin = profile.role === "admin" || profile.role === "super_admin",
    staff = admin || profile.role === "gm";
  async function refresh() {
    if (!supabase) {
      setLoading(false);
      setError("Banco indisponível.");
      return;
    }
    setLoading(true);
    try {
      const db = supabase;
      const result = await Promise.all([
        db.from("guild_characters").select("*").order("created_at"),
        db.from("guild_missions").select("*").order("starts_at"),
        db.from("guild_reservations").select("*"),
        db.from("guild_items").select("*").order("name"),
        db
          .from("guild_lore")
          .select("*")
          .order("created_at", { ascending: false }),
        db
          .from("guild_rumors")
          .select("*")
          .order("created_at", { ascending: false }),
        db
          .from("guild_reports")
          .select("*")
          .order("created_at", { ascending: false }),
        db.from("guild_credits").select("*").eq("cycle", cycle),
        db.from("guild_inventory").select("*"),
        admin
          ? db.rpc("guild_member_list")
          : Promise.resolve({ data: [], error: null }),
        admin
          ? db
              .from("guild_events")
              .select("*")
              .order("created_at", { ascending: false })
              .limit(30)
          : Promise.resolve({ data: [], error: null }),
        db
          .from("guild_purchases")
          .select("id,character_id,item_id,price_cp,created_at")
          .order("created_at", { ascending: false })
          .limit(100),
        db.from("guild_waitlist").select("*"),
        db
          .from("guild_notifications")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
      const failure = result.find((r) => r.error);
      if (failure?.error) throw new Error(failure.error.message);
      const [
        characters,
        missions,
        reservations,
        items,
        lore,
        rumors,
        reports,
        credits,
        inventory,
        members,
        events,
        purchases,
        waitlist,
        notifications,
      ] = result.map((r) => r.data || []);
      setData({
        characters,
        missions,
        reservations,
        items,
        lore,
        rumors,
        reports,
        credits,
        inventory,
        members,
        events,
        purchases,
        waitlist,
        notifications,
      } as Data);
    } catch (e) {
      setError((e as Error).message || "Não foi possível consultar a Guilda.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, [uid, profile.role]);
  async function act(
    action: string,
    body: Record<string, unknown>,
    message = "Alteração registrada.",
    form?: HTMLFormElement,
  ) {
    if (busy || !supabase) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error } = await supabase.rpc(
        [
          "sheet_save",
          "sheet_review",
          "wait_join",
          "wait_leave",
          "notifications_read",
        ].includes(action)
          ? "guild_extra"
          : [
                "character_edit",
                "mission_edit",
                "mission_cancel",
                "lore_edit",
                "rumor_edit",
              ].includes(action)
            ? "guild_edit"
            : "guild_action",
        { a: action, b: body },
      );
      if (error)
        throw new Error(
          error.code === "23514" ||
            error.code === "23502" ||
            error.code === "22P02"
            ? "Verifique os campos e valores informados."
            : error.code === "42501"
              ? "Seu cargo não permite esta operação."
              : error.code === "P0001"
                ? error.message
                : "Não foi possível concluir a operação. Tente novamente.",
        );
      form?.reset();
      setEditing("");
      setSheetEditing(false);
      setNotice(message);
      await refresh();
    } catch (e) {
      setError((e as Error).message || "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  }
  function submit(
    e: FormEvent<HTMLFormElement>,
    action: string,
    make: (d: FormData) => Record<string, unknown>,
    message?: string,
  ) {
    e.preventDefault();
    try {
      void act(
        action,
        make(new FormData(e.currentTarget)),
        message,
        e.currentTarget,
      );
    } catch (err) {
      setError((err as Error).message);
    }
  }
  const chars = data.characters.filter((c) => c.owner_id === uid),
    char = chars.find((c) => c.id === selectedChar) || chars[0],
    mine = data.reservations.filter((r) => r.owner_id === uid),
    open = data.missions.filter(
      (m) =>
        m.status === "open" && new Date(m.starts_at).getTime() > Date.now(),
    ),
    wallet = data.credits.find((c) => c.owner_id === uid),
    balance = wallet?.unlimited ? "Ilimitados" : (wallet?.balance ?? 0),
    eligible = chars.filter((c) => c.level < 20 && c.peg >= peg[c.level]),
    myMissions = mine.filter((r) => r.status === "reserved"),
    charOptions = chars.map(
      (c) => [c.id, c.name + " · Nv. " + c.level] as [string, string],
    ),
    match = (s: string) =>
      s.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"));
  const feedback = (
    <>
      {dialog && (
        <Dialog
          title={dialog.title}
          onClose={() => setDialog(null)}
          action={
            dialog.action
              ? () => {
                  const action = dialog.action;
                  setDialog(null);
                  action?.();
                }
              : undefined
          }
        >
          {dialog.content}
        </Dialog>
      )}
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {loading && (
        <p className="portal-loading" role="status">
          Consultando registros da Guilda…
        </p>
      )}
    </>
  );
  const picker = (
    <label>
      Personagem para esta ação
      <select
        disabled={!chars.length || loading}
        value={char?.id || ""}
        onChange={(e) => setSelectedChar(e.target.value)}
      >
        {chars.length ? (
          charOptions.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))
        ) : (
          <option value="">Crie um personagem primeiro</option>
        )}
      </select>
    </label>
  );
  const guide = (
    title: string,
    body: ReactNode,
    action?: { label: string; page: string },
  ) => (
    <aside className="context-guide">
      <span className="guide-mark" aria-hidden="true">
        ◇
      </span>
      <div>
        <strong>{title}</strong>
        <p>{body}</p>
      </div>
      {action && (
        <button
          type="button"
          className="guide-link"
          onClick={() => navigate(action.page)}
        >
          {action.label} →
        </button>
      )}
    </aside>
  );
  const searchbox = (placeholder: string, options: string[]) => (
    <div className="portal-toolbar">
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="portal-tabs">
        {["Todos", ...options].map((o) => (
          <button
            key={o}
            className={filter === o ? "active" : ""}
            onClick={() => setFilter(o)}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  );
  useEffect(() => {
    if (
      page === "missions" &&
      selected &&
      selected !== "none" &&
      window.matchMedia("(max-width:1100px)").matches
    ) {
      document
        .getElementById("opened-contract")
        ?.scrollIntoView({
          block: "start",
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches
            ? "auto"
            : "smooth",
        });
    }
  }, [page, selected]);
  if (vtt)
    return (
      <GuildVtt
        missionId={vtt.id}
        mode={vtt.mode}
        onExit={() => {
          setVtt(null);
          void refresh();
        }}
      />
    );
  if (page === "notifications")
    return (
      <>
        <Banner
          title="Mensageiros da Guilda"
          sub="Contratos, recompensas, vagas abertas e evolução do seu aventureiro."
          art={7}
        />
        {feedback}
        <div className="portal-toolbar">
          <span className="kicker">
            {data.notifications.filter((n) => !n.read_at).length} NÃO LIDAS
          </span>
          <button
            className="small-action"
            disabled={busy || !data.notifications.some((n) => !n.read_at)}
            onClick={() =>
              void act(
                "notifications_read",
                {},
                "Mensagens registradas como lidas.",
              )
            }
          >
            Marcar todas como lidas
          </button>
          <button
            className="small-action"
            onClick={() => void refresh()}
            disabled={loading}
          >
            Atualizar
          </button>
        </div>
        <section className="dash-card">
          {data.notifications.map((n) => (
            <div
              className={"notice-letter " + (!n.read_at ? "unread" : "")}
              key={n.id}
            >
              <span className="letter-seal" aria-hidden="true">
                ◇
              </span>
              <div>
                <strong>{n.message}</strong>
                <small>
                  {fmt(n.created_at)} · {n.read_at ? "Lida" : "Nova mensagem"}
                </small>
              </div>
              <button
                className="small-action"
                onClick={() =>
                  navigate(
                    ["reservation", "cancellation", "vacancy"].includes(n.kind)
                      ? "missions"
                      : "characters",
                  )
                }
              >
                Consultar →
              </button>
            </div>
          ))}
          {!data.notifications.length && !loading && (
            <Empty>Nenhum mensageiro trouxe notícias ainda.</Empty>
          )}
        </section>
      </>
    );
  if (page === "home")
    return (
      <>
        <section className="hall-scene" aria-label="Salão interativo da Guilda">
          <div className="hall-welcome">
            <span className="kicker">O REFÚGIO DOS AVENTUREIROS</span>
            <h1>Bem-vindo à Guilda.</h1>
            <p>
              {profile.display_name}, escolha um local do salão para explorar.
            </p>
          </div>
          <aside className="hall-journal">
            <div className="journal-top">
              <span className="kicker">SEU AVENTUREIRO</span>
              <BoardSymbol name="shield" />
            </div>
            {char ? (
              <>
                <h2>{char.name}</h2>
                <p>
                  {char.ancestry} · {char.class_name}
                </p>
                <div className="journal-level">
                  Nível {char.level} <span>{char.peg} PEG</span>
                </div>
                <div className="journal-money">
                  <span>Ouro</span>
                  <strong>{money(char.gold_cp)}</strong>
                </div>
              </>
            ) : (
              <>
                <h2>Uma história por escrever</h2>
                <p>Registre seu primeiro aventureiro nos alojamentos.</p>
              </>
            )}
            <div className="journal-money">
              <span>Créditos</span>
              <strong>{loading ? "—" : balance}</strong>
            </div>
            {!loading && !error && (
              <div className="journal-next">
                <span className="kicker">PRÓXIMO PASSO</span>
                {!char ? (
                  <>
                    <p>
                      1. Crie seu personagem. Depois, escolha uma missão no
                      mural.
                    </p>
                    <button
                      className="journal-next-action"
                      onClick={() => navigate("characters")}
                    >
                      Criar meu personagem →
                    </button>
                  </>
                ) : eligible.length ? (
                  <>
                    <p>Seu personagem pode subir de nível.</p>
                    <button
                      className="journal-next-action"
                      onClick={() => navigate("characters")}
                    >
                      Evoluir personagem →
                    </button>
                  </>
                ) : myMissions.length ? (
                  <>
                    <p>Você tem {myMissions.length} reserva(s) ativa(s).</p>
                    <button
                      className="journal-next-action"
                      onClick={() => navigate("missions")}
                    >
                      Consultar contratos →
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      {wallet?.unlimited || Number(balance) > 0
                        ? "Escolha um contrato compatível com seu nível."
                        : "Explore os contratos. Para reservar, é necessário ter créditos liberados pela administração."}
                    </p>
                    <button
                      className="journal-next-action"
                      onClick={() => navigate("missions")}
                    >
                      Explorar missões →
                    </button>
                  </>
                )}
                {char && (
                  <button
                    className="journal-link"
                    onClick={() => navigate("characters")}
                  >
                    Consultar minha ficha →
                  </button>
                )}
              </div>
            )}
          </aside>
          <div
            className="hall-map-viewport"
            tabIndex={0}
            aria-label="Mapa do salão. Em telas pequenas, deslize horizontalmente para explorar todos os ambientes."
          >
            <div className="hall-locations" aria-label="Explorar ambientes">
              <div className="hall-atmosphere" aria-hidden="true" />
              {[
                {
                  id: "library",
                  name: "Biblioteca",
                  symbol: "scroll",
                  hint: "Consultar história e NPCs",
                },
                {
                  id: "characters",
                  name: "Alojamentos",
                  symbol: "shield",
                  hint: "Criar e editar personagens",
                },
                {
                  id: "missions",
                  name: "Mural de Missões",
                  symbol: "swords",
                  hint: loading
                    ? "Consultando…"
                    : open.length + " missão(ões) · reservar",
                },
                {
                  id: "archive",
                  name: "Arquivo",
                  symbol: "scroll",
                  hint: "Ler aventuras concluídas",
                },
                {
                  id: "market",
                  name: "Mercado",
                  symbol: "compass",
                  hint: "Comprar equipamentos",
                },
                {
                  id: "rumors",
                  name: "Taverna",
                  symbol: "rumor",
                  hint: "Ler e publicar boatos",
                },
              ].map((loc) => (
                <button
                  key={loc.id}
                  className={"hall-location location-" + loc.id}
                  onClick={() => navigate(loc.id)}
                >
                  <span className="location-emblem">
                    <BoardSymbol name={loc.symbol} />
                  </span>
                  <span className="location-label">
                    <strong>{loc.name}</strong>
                    <small>{loc.hint}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="hall-map-hint">
            Deslize o cenário para explorar os ambientes →
          </div>
          <div className="hall-bottom">
            <div className="hall-dispatch">
              <span className="kicker">NOTÍCIAS DA GUILDA</span>
              {loading ? (
                <p>Consultando os registros…</p>
              ) : error ? (
                <p role="alert">
                  Não foi possível consultar os registros.{" "}
                  <button
                    className="journal-link"
                    onClick={() => void refresh()}
                  >
                    Tentar novamente
                  </button>
                </p>
              ) : data.notifications.some((n) => !n.read_at) ? (
                <button onClick={() => navigate("notifications")}>
                  {data.notifications.filter((n) => !n.read_at).length} nova(s)
                  mensagem(ns) →
                </button>
              ) : eligible.length ? (
                <button onClick={() => navigate("characters")}>
                  Um aventureiro está pronto para evoluir →
                </button>
              ) : open.length ? (
                <button onClick={() => navigate("missions")}>
                  Próximo contrato: {open[0].title} →
                </button>
              ) : data.rumors.length ? (
                <button onClick={() => navigate("rumors")}>
                  {data.rumors[0].title} →
                </button>
              ) : (
                <p>Nenhum novo contrato no mural. Explore os ambientes.</p>
              )}
            </div>
            {staff && (
              <div className="hall-staff">
                <button onClick={() => navigate("master")}>
                  Sala dos Mestres
                </button>
                {admin && (
                  <button onClick={() => navigate("admin")}>
                    Administração
                  </button>
                )}
                {profile.role === "super_admin" && (
                  <button onClick={() => navigate("accounts")}>
                    Gestão de acessos
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      </>
    );
  if (page === "characters")
    return (
      <>
        <Banner
          title="Meus personagens"
          sub="Crie seu personagem, preencha a ficha e acompanhe sua evolução. Cada aventureiro começa no nível 1."
          art={0}
        >
          <button
            className="dash-action"
            onClick={() => setShowForm(!showForm)}
          >
            {showForm ? "Fechar formulário" : "+ Novo personagem"}
          </button>
        </Banner>
        {feedback}
        {!loading && !error && !chars.length && !showForm && (
          <aside className="context-guide">
            <span className="guide-mark" aria-hidden="true">
              ◇
            </span>
            <div>
              <strong>Seu primeiro personagem</strong>
              <p>
                Comece pelo nome, raça, classe e atributos. Depois preencha a
                ficha de regras e envie para revisão do mestre.
              </p>
            </div>
            <button
              type="button"
              className="guide-link"
              onClick={() => setShowForm(true)}
            >
              Criar personagem →
            </button>
          </aside>
        )}
        {showForm && (
          <FormBox
            title="Registrar personagem — nível 1"
            submit="Criar ficha"
            busy={busy}
            onSubmit={(e) =>
              submit(
                e,
                "character_create",
                (d) => ({
                  name: field(d, "name"),
                  ancestry: field(d, "ancestry"),
                  class_name: field(d, "class_name"),
                  bio: field(d, "bio"),
                  abilities: ["FOR", "DES", "CON", "INT", "SAB", "CAR"].map(
                    (k) => n(d, k),
                  ),
                }),
                "Personagem registrado. Selecione sua ficha e preencha os campos de regras para revisão.",
              )
            }
          >
            <div className="portal-form-grid">
              <label>
                Nome
                <input name="name" maxLength={80} required />
              </label>
              <label>
                Raça / ancestralidade
                <input name="ancestry" maxLength={80} required />
              </label>
              <label>
                Classe
                <input name="class_name" maxLength={80} required />
              </label>
              <label>
                História
                <textarea name="bio" maxLength={5000} rows={3} />
              </label>
            </div>
            <p>
              Distribua a matriz padrão 15, 14, 13, 12, 10, 8, usando cada valor
              uma vez.
            </p>
            <div className="ability-grid">
              {["FOR", "DES", "CON", "INT", "SAB", "CAR"].map((k, i) => (
                <label key={k}>
                  {k}
                  <Select
                    name={k}
                    options={[15, 14, 13, 12, 10, 8].map((v) => [
                      String(v),
                      String(v),
                    ])}
                    defaultValue={String([15, 14, 13, 12, 10, 8][i])}
                  />
                </label>
              ))}
            </div>
          </FormBox>
        )}
        <div className="character-layout adventurer-desk game-character">
          <section className="dash-card roster">
            <h3>Meus aventureiros ({chars.length})</h3>
            {chars.length ? (
              chars.map((c) => (
                <button
                  className={
                    "character-row " + (char?.id === c.id ? "chosen" : "")
                  }
                  onClick={() => {
                    setSelectedChar(c.id);
                    setEditing("");
                    setSheetEditing(false);
                  }}
                  key={c.id}
                >
                  <div className="char-icon">
                    {c.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <strong>{c.name}</strong>
                    <small>
                      {c.ancestry} · {c.class_name}
                    </small>
                  </div>
                  <span>Nv. {c.level}</span>
                </button>
              ))
            ) : (
              <Empty>Crie seu primeiro aventureiro.</Empty>
            )}
          </section>
          {char && (
            <>
              <section className="dash-card char-sheet adventurer-record">
                <div className="record-heading">
                  <span>REGISTRO DE AVENTUREIRO</span>
                  <span aria-hidden="true">◆</span>
                </div>
                <div className="portal-tags">
                  <span>Nível {char.level}</span>
                  <span>{char.class_name}</span>
                </div>
                <div className="sheet-heading">
                  <span
                    className="character-insignia"
                    aria-label="Brasão de aventureiro"
                  >
                    <BoardSymbol name="shield" />
                  </span>
                  <div>
                    <h2>{char.name}</h2>
                    <p>
                      {char.ancestry} · {char.class_name}
                      {char.subclass ? " · " + char.subclass : ""}
                    </p>
                    <p>{char.background || "Antecedente não registrado"}</p>
                  </div>
                </div>
                <button
                  className="small-action"
                  onClick={() => setEditing(editing === char.id ? "" : char.id)}
                >
                  {" "}
                  {editing === char.id ? "Fechar edição" : "Editar registro"}
                </button>
                {editing === char.id && (
                  <FormBox
                    title="Registro do aventureiro"
                    submit="Salvar registro"
                    busy={busy}
                    onSubmit={(e) =>
                      submit(
                        e,
                        "character_edit",
                        (d) => ({
                          id: char.id,
                          name: field(d, "name"),
                          bio: field(d, "bio"),
                          background: field(d, "background"),
                          subclass: field(d, "subclass"),
                          sheet_notes: field(d, "sheet_notes"),
                        }),
                        "Registro atualizado.",
                      )
                    }
                  >
                    <label>
                      Nome
                      <input
                        name="name"
                        defaultValue={char.name}
                        required
                        maxLength={80}
                      />
                    </label>
                    <label>
                      Antecedente
                      <input
                        name="background"
                        defaultValue={char.background}
                        maxLength={120}
                      />
                    </label>
                    <label>
                      Subclasse
                      <input
                        name="subclass"
                        defaultValue={char.subclass}
                        maxLength={120}
                      />
                    </label>
                    <label>
                      História
                      <textarea
                        name="bio"
                        defaultValue={char.bio}
                        maxLength={5000}
                        rows={4}
                      />
                    </label>
                    <label>
                      Anotações de ficha (validação pelo mestre)
                      <textarea
                        name="sheet_notes"
                        defaultValue={char.sheet_notes}
                        maxLength={12000}
                        rows={7}
                        placeholder="PV, CA, perícias, magias, habilidades e proficiências"
                      />
                    </label>
                    <p>
                      Nível, ouro, atributos e PEG não são editáveis neste
                      registro.
                    </p>
                  </FormBox>
                )}
                <div className="peg-line">
                  <span>PEG acumulados</span>
                  <strong>
                    {char.peg}
                    {char.level < 20 ? " / " + peg[char.level] : ""}
                  </strong>
                </div>
                <progress
                  max={
                    char.level < 20 ? peg[char.level] : Math.max(1, char.peg)
                  }
                  value={Math.min(
                    char.peg,
                    char.level < 20 ? peg[char.level] : char.peg,
                  )}
                />
                <div className="ability-grid">
                  {["FOR", "DES", "CON", "INT", "SAB", "CAR"].map((k, i) => (
                    <div key={k}>
                      <small>{k}</small>
                      <strong>{char.abilities[i]}</strong>
                      <span>
                        {Math.floor((char.abilities[i] - 10) / 2) >= 0
                          ? "+"
                          : ""}
                        {Math.floor((char.abilities[i] - 10) / 2)}
                      </span>
                    </div>
                  ))}
                </div>
                <details className="game-disclosure">
                  <summary>História do aventureiro</summary>
                  <p className="preserve">
                    {char.bio || "Nenhuma história registrada."}
                  </p>
                </details>
                <div className="sheet-register">
                  <div className="sheet-register-head">
                    <h3>Ficha de regras</h3>
                    <span className="portal-tag">
                      {reviewLabel[char.sheet_review] || "Aguardando revisão"}
                    </span>
                  </div>
                  <p>
                    Campos registrados pelo jogador e revisados pelo mestre. A
                    Guilda controla nível, PEG, ouro e inventário adquirido.
                  </p>
                  <div className="portal-tabs sheet-tabs">
                    {sheetSections.map(([id, label]) => (
                      <button
                        type="button"
                        key={id}
                        className={sheetTab === id ? "active" : ""}
                        onClick={() => setSheetTab(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="sheet-field-grid">
                    {sheetFields
                      .filter((f) => f[2] === sheetTab)
                      .map(([id, label]) => (
                        <div className="sheet-field" key={id}>
                          <span>{label}</span>
                          <p className="preserve">
                            {char.sheet_details?.[id] || "Não registrado"}
                          </p>
                        </div>
                      ))}
                  </div>
                  <button
                    className="small-action"
                    onClick={() => setSheetEditing(!sheetEditing)}
                  >
                    {sheetEditing
                      ? "Fechar ficha"
                      : "Preencher ficha de regras"}
                  </button>
                  {sheetEditing && (
                    <FormBox
                      title="Editar ficha para revisão"
                      busy={busy}
                      submit="Enviar ficha para revisão"
                      onSubmit={(e) =>
                        submit(
                          e,
                          "sheet_save",
                          (d) => ({
                            id: char.id,
                            details: Object.fromEntries(
                              sheetFields.map(([k]) => [k, field(d, k)]),
                            ),
                          }),
                          "Ficha registrada. Aguarde a revisão do mestre.",
                        )
                      }
                    >
                      <p>
                        Informe os valores conforme D&D 5e 2014 e sua ficha
                        aprovada. Não substitui a validação das regras oficiais.
                      </p>
                      {sheetSections.map(([section, label]) => (
                        <fieldset className="sheet-fieldset" key={section}>
                          <legend>{label}</legend>
                          <div className="portal-form-grid">
                            {sheetFields
                              .filter((f) => f[2] === section)
                              .map(([k, l]) => (
                                <label key={k}>
                                  {l}
                                  {section === "combat" || k === "alignment" ? (
                                    <input
                                      name={k}
                                      defaultValue={
                                        char.sheet_details?.[k] || ""
                                      }
                                      maxLength={100}
                                    />
                                  ) : (
                                    <textarea
                                      name={k}
                                      defaultValue={
                                        char.sheet_details?.[k] || ""
                                      }
                                      rows={3}
                                      maxLength={4000}
                                    />
                                  )}
                                </label>
                              ))}
                          </div>
                        </fieldset>
                      ))}
                    </FormBox>
                  )}
                </div>
                <h3>Anotações da ficha</h3>
                <p className="preserve">
                  {char.sheet_notes ||
                    "Registre suas habilidades e características em Editar registro."}
                </p>
                <h3>Mochila</h3>
                <div className="bag-grid">
                  {data.inventory
                    .filter((x) => x.character_id === char.id)
                    .map((x) => {
                      const item = data.items.find((i) => i.id === x.item_id);
                      return (
                        <div className="bag-slot" key={x.item_id}>
                          {item ? (
                            <ItemGlyph item={item} />
                          ) : (
                            <BoardSymbol name="scroll" />
                          )}
                          <strong>{item?.name || "Item"}</strong>
                          <small>× {x.quantity}</small>
                        </div>
                      );
                    })}
                </div>
                {!data.inventory.some((x) => x.character_id === char.id) && (
                  <Empty>Sua mochila ainda está vazia.</Empty>
                )}
              </section>
              <section className="dash-card progression-ledger">
                <h3>Progressão</h3>
                <p>
                  Ouro: <strong>{money(char.gold_cp)}</strong>
                </p>
                <p>
                  Bônus de proficiência: +{2 + Math.floor((char.level - 1) / 4)}
                </p>
                <div
                  className="level-path"
                  aria-label="Progressão do personagem"
                >
                  {Array.from(
                    {
                      length:
                        Math.min(20, char.level + 3) -
                        Math.max(1, char.level - 1) +
                        1,
                    },
                    (_, i) => Math.max(1, char.level - 1) + i,
                  ).map((l) => (
                    <div
                      key={l}
                      className={
                        l === char.level
                          ? "current"
                          : l < char.level
                            ? "passed"
                            : "future"
                      }
                    >
                      <span>{l}</span>
                      <small>
                        {l === char.level ? "Atual" : peg[l - 1] + " PEG"}
                      </small>
                    </div>
                  ))}
                </div>
                {char.level < 20 ? (
                  <>
                    <p>
                      {Math.max(0, peg[char.level] - char.peg)} PEG para o nível{" "}
                      {char.level + 1}.
                    </p>
                    <button
                      className="dash-action"
                      disabled={busy || char.peg < peg[char.level]}
                      onClick={() =>
                        ask(
                          "Evolução disponível",
                          <p>
                            {char.name} poderá avançar para o nível{" "}
                            {char.level + 1}. Revise as escolhas de classe e
                            magias com seu mestre; os PEG permanecem acumulados.
                          </p>,
                          () =>
                            void act(
                              "level_up",
                              { character_id: char.id },
                              "Nível atualizado. Revise as características de classe com seu mestre.",
                            ),
                        )
                      }
                    >
                      Subir nível
                    </button>
                    <p>
                      Ajustes específicos de classe, PV e magias serão validados
                      pelo mestre nesta V0.
                    </p>
                  </>
                ) : (
                  <p>Nível máximo atingido.</p>
                )}
                <h3>Histórico de aventuras</h3>
                {mine
                  .filter(
                    (r) =>
                      r.character_id === char.id &&
                      ["attended", "absent"].includes(r.status),
                  )
                  .map((r) => (
                    <div className="portal-news" key={r.id}>
                      <strong>
                        {
                          data.missions.find((m) => m.id === r.mission_id)
                            ?.title
                        }
                      </strong>
                      <small>
                        +{r.peg_awarded} PEG · {money(r.gold_awarded_cp)}
                      </small>
                    </div>
                  ))}
              </section>
            </>
          )}
        </div>
      </>
    );
  if (page === "missions") {
    const waitingMine = data.waitlist.filter(
      (w) => w.owner_id === uid && w.status === "waiting",
    );
    const collections = [
      { label: "Todos", rows: open, symbol: "compass" },
      {
        label: "Reservadas",
        rows: data.missions.filter((m) =>
          myMissions.some((r) => r.mission_id === m.id),
        ),
        symbol: "shield",
      },
      {
        label: "Lista de espera",
        rows: data.missions.filter((m) =>
          waitingMine.some((w) => w.mission_id === m.id),
        ),
        symbol: "compass",
      },
      {
        label: "Concluídas",
        rows: data.missions.filter((m) => m.status === "closed"),
        symbol: "book",
      },
      {
        label: "Canceladas",
        rows: data.missions.filter((m) => m.status === "canceled"),
        symbol: "skull",
      },
    ];
    const source = collections.find((c) => c.label === filter)?.rows || open;
    const matching = source.filter(
      (m) =>
        match(m.title + " " + m.description + " " + m.theme) &&
        (!bandFilter || m.band === Number(bandFilter)),
    );
    const visible = matching.filter(
      (m) => !difficultyFilter || m.difficulty === Number(difficultyFilter),
    );
    const groups: BoardBranch[] = difficulty
      .slice(1)
      .map((label, k) => ({
        id: String(k + 1),
        label,
        caption: [
          "Expedições iniciais",
          "Desafios moderados",
          "Desafios severos",
          "Risco extremo",
        ][k],
        count: matching.filter((m) => m.difficulty === k + 1).length,
        tone: ["easy", "medium", "hard", "deadly"][k],
        symbol: ["compass", "shield", "swords", "skull"][k],
      }));
    const current =
      selected === "none"
        ? undefined
        : visible.find((m) => m.id === selected) ||
          (!selected ? visible[0] : undefined);
    const pickDifficulty = (id: string) => {
      setDifficultyFilter(id);
      setSelected("");
    };
    const reset = () => {
      setSearch("");
      setBandFilter("");
      setDifficultyFilter("");
      setFilter("Todos");
      setSelected("");
    };
    const stateLabel = (m: Mission) =>
      m.status === "closed"
        ? "Concluída"
        : m.status === "canceled"
          ? "Cancelada"
          : myMissions.some((r) => r.mission_id === m.id)
            ? "Reservada"
            : waitingMine.some((w) => w.mission_id === m.id)
              ? "Na espera"
              : m.booked >= m.capacity
                ? "Mesa cheia"
                : "Disponível";
    const tone = (m: Mission) =>
      m.status === "open" && m.booked < m.capacity
        ? "available"
        : m.status === "open"
          ? "full"
          : "archived";
    return (
      <>
        {feedback}
        <section className="contract-hall" aria-label="Mural de contratos">
          <header className="contract-hall-heading">
            <div className="contract-banner-mark" aria-hidden="true">
              <img src="/assets/guild-mark.webp" alt="" />
            </div>
            <div className="contract-hall-title">
              <span className="kicker">GUILDA DE THAL’MAREN</span>
              <h1>Mural de Contratos</h1>
              <p>Encontre missões, gerencie reservas e entre na sua mesa.</p>
            </div>
            <div className="contract-hall-stats">
              <span>{open.length} em aberto</span>
              <span>{myMissions.length} reservas</span>
              <strong>
                {balance} {wallet?.unlimited ? "" : "créditos"}
              </strong>
              {staff && (
                <button
                  type="button"
                  className="dash-action"
                  onClick={() => navigate("master")}
                >
                  + Afixar contrato
                </button>
              )}
            </div>
          </header>
          <div className="contract-hall-top">
            <nav
              className="contract-hall-tabs"
              aria-label="Situação dos contratos"
            >
              {collections.map((c) => (
                <button
                  type="button"
                  key={c.label}
                  aria-pressed={filter === c.label}
                  className={filter === c.label ? "active" : ""}
                  onClick={() => {
                    setFilter(c.label);
                    setSelected("");
                  }}
                >
                  <BoardSymbol name={c.symbol} />
                  <span>{c.label}</span>
                  <small>{c.rows.length}</small>
                </button>
              ))}
            </nav>
            {picker}
          </div>
          {!loading && !error && !char && (
            <div className="contract-hall-tip">
              <span>
                Para reservar uma missão, você precisa de um personagem.
              </span>
              <button type="button" onClick={() => navigate("characters")}>
                Criar personagem →
              </button>
            </div>
          )}
          {!loading &&
            !error &&
            char &&
            !wallet?.unlimited &&
            Number(balance) === 0 && (
              <div className="contract-hall-tip">
                <span>
                  Sem créditos disponíveis. Solicite a liberação à
                  administração. Ouro é usado no mercado.
                </span>
                {admin && (
                  <button type="button" onClick={() => navigate("admin")}>
                    Gerenciar créditos →
                  </button>
                )}
              </div>
            )}
          <div className="contract-hall-workspace">
            <aside className="contract-filters" aria-label="Filtrar contratos">
              <h2>Filtrar contratos</h2>
              <label className="contract-search-label">
                Buscar
                <input
                  type="search"
                  placeholder="Nome ou tema…"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setSelected("");
                  }}
                />
              </label>
              <fieldset>
                <legend>Dificuldade</legend>
                <button
                  type="button"
                  className={
                    "contract-filter-option " +
                    (!difficultyFilter ? "active" : "")
                  }
                  aria-pressed={!difficultyFilter}
                  onClick={() => pickDifficulty("")}
                >
                  <span className="contract-filter-dot" />
                  Todas <small>{matching.length}</small>
                </button>
                {groups.map((group) => (
                  <button
                    type="button"
                    key={group.id}
                    className={
                      "contract-filter-option tone-" +
                      group.tone +
                      (difficultyFilter === group.id ? " active" : "")
                    }
                    aria-pressed={difficultyFilter === group.id}
                    onClick={() => pickDifficulty(group.id)}
                  >
                    <span className="contract-filter-dot" />
                    {group.label}
                    <small>{group.count}</small>
                  </button>
                ))}
              </fieldset>
              <label>
                Faixa de nível
                <select
                  value={bandFilter}
                  onChange={(e) => {
                    setBandFilter(e.target.value);
                    setSelected("");
                  }}
                >
                  <option value="">Todas as faixas</option>
                  {bands.map((b) => (
                    <option key={b} value={b}>
                      {b}–{b + 3}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="contract-clear" onClick={reset}>
                Limpar filtros
              </button>
              <div className="contract-rules">
                <BoardSymbol name="compass" />
                <strong>Cancelamento até 48h</strong>
                <p>
                  Você pode cancelar sua reserva até 48 horas antes do início. O
                  crédito é devolvido se pertencer ao ciclo atual.
                </p>
              </div>
              <details className="inline-guide">
                <summary>Como participar?</summary>
                <p>
                  Escolha seu personagem, confira a faixa de nível e reserve com
                  um crédito. Mesas cheias permitem lista de espera sem gastar
                  crédito. PEG acumulados permitem evoluir.
                </p>
              </details>
            </aside>
            <div
              className="contract-noticeboard"
              aria-label="Contratos afixados"
            >
              {groups
                .filter(
                  (group) => !difficultyFilter || group.id === difficultyFilter,
                )
                .map((group) => {
                  const contracts = visible.filter(
                    (m) => String(m.difficulty) === group.id,
                  );
                  return (
                    <section
                      className={"contract-row tone-" + group.tone}
                      key={group.id}
                    >
                      <button
                        className="contract-standard"
                        type="button"
                        onClick={() =>
                          pickDifficulty(
                            difficultyFilter === group.id ? "" : group.id,
                          )
                        }
                        aria-pressed={difficultyFilter === group.id}
                      >
                        <span className="standard-seal">
                          <BoardSymbol name={group.symbol} />
                        </span>
                        <strong>{group.label}</strong>
                        <span>{group.id} PEG</span>
                        <small>{group.caption}</small>
                        <small>{contracts.length} contrato(s)</small>
                      </button>
                      <div className="contract-row-papers">
                        {contracts.map((m) => (
                          <button
                            type="button"
                            key={m.id}
                            className={
                              "pinned-contract " +
                              (current?.id === m.id ? "active" : "")
                            }
                            aria-pressed={current?.id === m.id}
                            aria-controls="opened-contract"
                            onClick={() => setSelected(m.id)}
                          >
                            <span
                              className="paper-pin pin-left"
                              aria-hidden="true"
                            />
                            <span
                              className="paper-pin pin-right"
                              aria-hidden="true"
                            />
                            <Art index={m.art} />
                            <div className="pinned-copy">
                              <strong>{m.title}</strong>
                              <span className="pinned-description">
                                {m.description}
                              </span>
                              <small>{fmt(m.starts_at)}</small>
                              <div className="pinned-meta">
                                <span>{m.difficulty} PEG</span>
                                <span>
                                  Nv. {m.band}–{m.band + 3}
                                </span>
                                <span>
                                  {m.booked}/{m.capacity} vagas
                                </span>
                              </div>
                              <span className={"pinned-status " + tone(m)}>
                                {stateLabel(m)}
                              </span>
                            </div>
                            <span className="wax-mark" aria-hidden="true">
                              ◆
                            </span>
                          </button>
                        ))}
                        {!loading && !contracts.length && (
                          <div className="contract-empty-row">
                            <span aria-hidden="true">◇</span>
                            <p>Nenhum contrato nesta seleção.</p>
                          </div>
                        )}
                        {loading && !contracts.length && (
                          <p className="contract-empty-row">
                            Consultando registros…
                          </p>
                        )}
                      </div>
                    </section>
                  );
                })}
            </div>
            <aside
              className="contract-dossier"
              id="opened-contract"
              aria-label="Contrato selecionado"
            >
              {current ? (
                (() => {
                  const m = current;
                  const r = myMissions.find((x) => x.mission_id === m.id);
                  const waiting = data.waitlist.find(
                    (w) =>
                      w.owner_id === uid &&
                      w.mission_id === m.id &&
                      w.status === "waiting",
                  );
                  const can =
                    !!char &&
                    char.level >= m.band &&
                    char.level <= m.band + 3 &&
                    m.booked < m.capacity &&
                    m.status === "open" &&
                    (wallet?.unlimited || Number(balance) > 0);
                  const gm =
                    m.gm_id === uid
                      ? profile.display_name
                      : data.members.find((member) => member.id === m.gm_id)
                          ?.display_name;
                  return (
                    <article className="dossier-paper" key={m.id}>
                      <span className="paper-pin pin-left" aria-hidden="true" />
                      <span
                        className="paper-pin pin-right"
                        aria-hidden="true"
                      />
                      <header className="dossier-head">
                        <span className="dossier-number">
                          CONTRATO Nº {m.id.slice(0, 8).toUpperCase()}
                        </span>
                        <button
                          type="button"
                          className="dossier-close"
                          aria-label="Fechar contrato"
                          onClick={() => setSelected("none")}
                        >
                          ×
                        </button>
                      </header>
                      <div className="dossier-title">
                        <Art index={m.art} />
                        <div>
                          <h2>{m.title}</h2>
                          <p>
                            {m.theme} · {difficulty[m.difficulty]}
                          </p>
                        </div>
                      </div>
                      <div className="dossier-summary">
                        <span>{m.difficulty} PEG</span>
                        <span>
                          Níveis {m.band}–{m.band + 3}
                        </span>
                        <span>
                          {m.booked}/{m.capacity} vagas
                        </span>
                      </div>
                      <section>
                        <h3>Sinopse</h3>
                        <p className="dossier-description">{m.description}</p>
                        {m.status === "canceled" && (
                          <p className="dossier-warning">
                            Cancelada:{" "}
                            {m.cancel_reason || "Sem motivo informado."}
                          </p>
                        )}
                      </section>
                      <section className="dossier-facts">
                        <div>
                          <small>Data e horário (Brasília)</small>
                          <strong>{fmt(m.starts_at)}</strong>
                          <small>{m.duration_minutes} minutos</small>
                        </div>
                        <div>
                          <small>Mestre</small>
                          <strong>{gm || "Mestre da Guilda"}</strong>
                          <small>{stateLabel(m)}</small>
                        </div>
                      </section>
                      <section>
                        <h3>
                          Participantes ({m.booked}/{m.capacity})
                        </h3>
                        <div
                          className="dossier-seats"
                          aria-label={
                            m.booked +
                            " de " +
                            m.capacity +
                            " vagas preenchidas"
                          }
                        >
                          {Array.from({ length: m.capacity }, (_, n) => (
                            <span
                              key={n}
                              className={n < m.booked ? "occupied" : ""}
                              aria-hidden="true"
                            >
                              {n < m.booked ? (
                                <BoardSymbol name="shield" />
                              ) : (
                                "+"
                              )}
                            </span>
                          ))}
                        </div>
                        <small>
                          {m.capacity - m.booked} vaga(s) disponível(is)
                        </small>
                      </section>
                      <div className="dossier-actions">
                        {r ? (
                          <>
                            <span className="portal-tag">
                              Reserva confirmada
                            </span>
                            <button
                              type="button"
                              className="dash-action vtt-enter"
                              onClick={() =>
                                setVtt({ id: m.id, mode: "player" })
                              }
                            >
                              Entrar na mesa virtual →
                            </button>
                            <button
                              className="small-action"
                              disabled={
                                busy ||
                                new Date(m.starts_at).getTime() - Date.now() <
                                  48 * 3600000
                              }
                              onClick={() =>
                                ask(
                                  "Cancelar reserva",
                                  <p>
                                    Seu nome será retirado do contrato. O
                                    crédito gasto será restituído se pertencer
                                    ao ciclo atual. O cancelamento é permitido
                                    até 48 horas antes.
                                  </p>,
                                  () =>
                                    void act(
                                      "cancel",
                                      { reservation_id: r.id },
                                      "Reserva cancelada. Crédito devolvido se pertencente ao ciclo atual.",
                                    ),
                                )
                              }
                            >
                              Cancelar reserva
                            </button>
                          </>
                        ) : (
                          <button
                            className="dash-action"
                            disabled={
                              busy ||
                              !can ||
                              new Date(m.starts_at).getTime() <= Date.now()
                            }
                            onClick={() => {
                              if (char)
                                ask(
                                  "Aceitar contrato",
                                  <p>
                                    {char.name} será inscrito em {m.title}.{" "}
                                    {wallet?.unlimited
                                      ? "Seu plano é ilimitado."
                                      : "Será consumido um crédito do ciclo atual."}
                                  </p>,
                                  () =>
                                    void act(
                                      "reserve",
                                      {
                                        mission_id: m.id,
                                        character_id: char.id,
                                      },
                                      "Seu nome foi inscrito no contrato.",
                                    ),
                                );
                            }}
                          >
                            {m.status === "closed"
                              ? "Encerrada"
                              : m.status === "canceled"
                                ? "Cancelada"
                                : m.booked >= m.capacity
                                  ? "Mesa cheia"
                                  : "Reservar vaga"}
                          </button>
                        )}
                        {waiting ? (
                          <>
                            <span className="portal-tag">
                              Na lista de espera
                            </span>
                            <button
                              className="small-action"
                              disabled={busy}
                              onClick={() =>
                                void act(
                                  "wait_leave",
                                  { id: waiting.id },
                                  "Seu nome foi retirado da lista de espera.",
                                )
                              }
                            >
                              Sair da lista
                            </button>
                          </>
                        ) : (
                          !r &&
                          m.status === "open" &&
                          m.booked >= m.capacity &&
                          char &&
                          char.level >= m.band &&
                          char.level <= m.band + 3 && (
                            <button
                              className="small-action"
                              disabled={busy}
                              onClick={() =>
                                void act(
                                  "wait_join",
                                  { mission_id: m.id, character_id: char.id },
                                  "Nome inscrito na lista de espera. Nenhum crédito foi consumido.",
                                )
                              }
                            >
                              Entrar na lista de espera
                            </button>
                          )
                        )}
                        {!r && m.status === "open" && !can && (
                          <small className="muted-note">
                            {!char
                              ? "Registre um personagem primeiro."
                              : char.level < m.band || char.level > m.band + 3
                                ? "Nível incompatível com o contrato."
                                : m.booked >= m.capacity
                                  ? "Todas as vagas foram preenchidas."
                                  : "Créditos insuficientes no ciclo atual."}
                          </small>
                        )}
                        {m.hotmart_url && (
                          <a
                            className="portal-external"
                            href={m.hotmart_url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Ver na Hotmart ↗
                          </a>
                        )}
                      </div>
                      <div className="dossier-cancel">
                        <strong>Custo: 1 crédito ou plano ilimitado</strong>
                        <p>
                          Cancelamento permitido até 48h antes da sessão, com
                          restituição do crédito do ciclo vigente.
                        </p>
                      </div>
                      <span className="dossier-wax" aria-hidden="true">
                        <BoardSymbol name="shield" />
                      </span>
                    </article>
                  );
                })()
              ) : (
                <div className="dossier-placeholder">
                  <span aria-hidden="true">◇</span>
                  <h2>Leia um contrato</h2>
                  <p>
                    {visible.length
                      ? "Selecione um contrato para consultar os detalhes."
                      : "Nenhuma missão corresponde aos filtros atuais."}
                  </p>
                  {!visible.length && (
                    <button
                      type="button"
                      className="contract-clear"
                      onClick={reset}
                    >
                      Mostrar todos os contratos
                    </button>
                  )}
                </div>
              )}
            </aside>
          </div>
        </section>
      </>
    );
  }
  if (page === "market") {
    const items = data.items.filter(
      (i) =>
        (filter === "Todos" || i.category === filter) &&
        match(i.name + " " + i.description),
    );
    const item = items.find((i) => i.id === selected) || items[0];
    return (
      <>
        <Banner
          title="Mercado de Thal’Maren"
          sub="Escolha um personagem e uma mercadoria. As compras usam o ouro do aventureiro e chegam à sua mochila."
          art={4}
        />
        {feedback}
        {!loading &&
          !error &&
          !char &&
          guide(
            "Sua mochila começa aqui",
            "Crie um personagem para receber ouro das aventuras e adquirir equipamentos.",
            { label: "Criar personagem", page: "characters" },
          )}
        <div className="shop-toolbar">
          {picker}
          <div className="wallet">
            <span className="kicker">SUA BOLSA</span>
            <strong>{money(char?.gold_cp || 0)}</strong>
          </div>
        </div>
        {searchbox("Buscar equipamento…", categories)}
        <section className="shop-scene" aria-label="Balcão do mercado">
          <div className="shop-room">
            <div className="shop-room-sign">
              <span className="kicker">RUA DOS MERCADORES</span>
              <h2>{filter === "Todos" ? "Bazar da Guilda" : filter}</h2>
              <p>Selecione um equipamento para consultar preço e estoque.</p>
            </div>
            <div className="shop-shelf">
              <div className="shop-shelf-title">
                Mercadorias <small>{items.length} registros</small>
              </div>
              {items.length ? (
                <div className="shop-items">
                  {items.map((i) => (
                    <button
                      className={
                        "shop-item " + (item?.id === i.id ? "chosen" : "")
                      }
                      aria-pressed={item?.id === i.id}
                      key={i.id}
                      onClick={() => setSelected(i.id)}
                    >
                      <ItemGlyph item={i} />
                      <span>{i.name}</span>
                      <small>{money(price(i))}</small>
                      {i.discount > 0 && <em>−{i.discount}%</em>}
                    </button>
                  ))}
                </div>
              ) : (
                <Empty>
                  {loading
                    ? "Consultando mercadorias…"
                    : "Nenhuma mercadoria nesta seleção."}
                </Empty>
              )}
            </div>
          </div>
          {item ? (
            <article className="shop-dossier">
              <span className="paper-kicker">REGISTRO DE MERCADORIA</span>
              <div className="shop-inspect-art">
                <ItemGlyph item={item} />
              </div>
              <h2>{item.name}</h2>
              <div className="shop-item-meta">
                <span>{item.category}</span>
                <span>{item.stock} em estoque</span>
              </div>
              <p className="preserve">
                {item.description || "Sem descrição registrada."}
              </p>
              <div className="shop-price">
                {item.discount > 0 && <del>{money(item.price_cp)}</del>}
                <strong>{money(price(item))}</strong>
              </div>
              <button
                className="dash-action"
                disabled={
                  busy || !char || item.stock < 1 || char.gold_cp < price(item)
                }
                onClick={() => {
                  if (char)
                    ask(
                      "Confirmar aquisição",
                      <p>
                        Adquirir {item.name} para {char.name} por{" "}
                        {money(price(item))}? O ouro será descontado e o item
                        entregue ao inventário.
                      </p>,
                      () =>
                        void act(
                          "buy",
                          {
                            item_id: item.id,
                            character_id: char.id,
                            expected_price_cp: price(item),
                          },
                          "O comerciante entregou seu equipamento.",
                        ),
                    );
                }}
              >
                Comprar equipamento
              </button>
              {!char ? (
                <p className="shop-hint">
                  Registre um aventureiro para comprar.
                </p>
              ) : item.stock < 1 ? (
                <p className="shop-hint">Mercadoria esgotada.</p>
              ) : char.gold_cp < price(item) ? (
                <p className="shop-hint">
                  Faltam {money(price(item) - char.gold_cp)}. Participe de
                  missões para conquistar ouro.{" "}
                  <button
                    type="button"
                    className="guide-link"
                    onClick={() => navigate("missions")}
                  >
                    Ver missões →
                  </button>
                </p>
              ) : null}
            </article>
          ) : (
            <div className="shop-dossier">
              <span className="paper-kicker">MERCADO</span>
              <h2>O balcão está vazio</h2>
              <p>Escolha outra categoria ou altere a busca.</p>
            </div>
          )}
        </section>
        <details className="game-disclosure">
          <summary>Histórico de aquisições</summary>
          <section className="dash-card">
            <h3>Minhas aquisições</h3>
            {data.purchases
              .filter((p) => !char || p.character_id === char.id)
              .map((p) => (
                <div key={p.id} className="portal-news">
                  <strong>
                    {data.items.find((i) => i.id === p.item_id)?.name ||
                      "Equipamento"}{" "}
                    · {money(p.price_cp)}
                  </strong>
                  <small>{fmt(p.created_at)}</small>
                </div>
              ))}
            {!data.purchases.some(
              (p) => !char || p.character_id === char.id,
            ) && <Empty>Nenhuma aquisição registrada.</Empty>}
          </section>
        </details>
        <p className="game-footnote">
          Barganha com comerciantes ainda não disponível. Os preços e estoques
          são validados pela Guilda.
        </p>
      </>
    );
  }
  if (page === "library") {
    const entries = data.lore.filter(
      (x) =>
        (filter === "Todos" || x.category === filter) &&
        match(x.title + " " + x.body),
    );
    const entry = entries.find((x) => x.id === selected) || entries[0];
    return (
      <>
        <Banner
          title="Biblioteca do Mundo"
          sub="Escolha uma categoria e um registro no índice para conhecer locais, NPCs, facções, criaturas e a história do mundo."
          art={3}
        />
        {feedback}
        {searchbox("Pesquisar na biblioteca…", loreCats)}
        <div className="portal-split library-book">
          <section className="dash-card library-index">
            <h3>Índice do acervo ({entries.length})</h3>
            {entries.map((x) => (
              <button
                className={"lore-row " + (entry?.id === x.id ? "chosen" : "")}
                onClick={() => setSelected(x.id)}
                key={x.id}
              >
                <Art index={x.art} />
                <div>
                  <span className="portal-tag">{x.category}</span>
                  <strong>{x.title}</strong>
                </div>
              </button>
            ))}
            {!entries.length && !loading && (
              <Empty>Nenhum registro nesta categoria.</Empty>
            )}
          </section>
          {entry && (
            <article className="dash-card lore-entry book-page">
              <span className="paper-kicker">ACERVO DE THAL’MAREN</span>
              <Art index={entry.art} />
              <span className="portal-tag">{entry.category}</span>
              <h2>{entry.title}</h2>
              <p className="preserve">{entry.body}</p>
              {admin && (
                <button
                  className="small-action"
                  onClick={() =>
                    setEditing(editing === entry.id ? "" : entry.id)
                  }
                >
                  Editar verbete
                </button>
              )}
              {admin && editing === entry.id && (
                <FormBox
                  title="Revisar registro"
                  submit="Salvar verbete"
                  busy={busy}
                  onSubmit={(e) =>
                    submit(e, "lore_edit", (d) => ({
                      id: entry.id,
                      title: field(d, "title"),
                      category: field(d, "category"),
                      body: field(d, "body"),
                      art: entry.art,
                    }))
                  }
                >
                  <label>
                    Título
                    <input
                      name="title"
                      required
                      defaultValue={entry.title}
                      maxLength={120}
                    />
                  </label>
                  <label>
                    Categoria
                    <Select
                      name="category"
                      options={loreCats.map((x) => [x, x])}
                      defaultValue={entry.category}
                    />
                  </label>
                  <label>
                    Conteúdo
                    <textarea
                      name="body"
                      required
                      rows={6}
                      maxLength={12000}
                      defaultValue={entry.body}
                    />
                  </label>
                </FormBox>
              )}
            </article>
          )}
        </div>
        {admin && (
          <FormBox
            title="Publicar verbete"
            busy={busy}
            submit="Publicar na biblioteca"
            onSubmit={(e) =>
              submit(e, "lore_create", (d) => ({
                title: field(d, "title"),
                category: field(d, "category"),
                body: field(d, "body"),
                art: n(d, "art"),
              }))
            }
          >
            <div className="portal-form-grid">
              <label>
                Título
                <input required name="title" maxLength={120} />
              </label>
              <label>
                Categoria
                <Select name="category" options={loreCats.map((x) => [x, x])} />
              </label>
              <label>
                Imagem temática
                <Select
                  name="art"
                  options={[
                    "Cidade",
                    "Fortaleza",
                    "Floresta",
                    "Biblioteca",
                    "Mercado",
                    "Aventureiro",
                    "Equipamento",
                    "Arquivo",
                  ].map((x, i) => [String(i), x])}
                  defaultValue="3"
                />
              </label>
            </div>
            <label>
              Conteúdo
              <textarea required name="body" rows={6} maxLength={12000} />
            </label>
          </FormBox>
        )}
      </>
    );
  }
  if (page === "rumors") {
    const matching = data.rumors.filter((x) => match(x.title + " " + x.body));
    const list = matching.filter((r) => r.status === filter);
    const groups: BoardBranch[] = [
      {
        id: "Rumor",
        label: "Rumores",
        caption: "Relatos ainda não verificados",
        tone: "rumor",
        symbol: "rumor",
        count: matching.filter((r) => r.status === "Rumor").length,
      },
      {
        id: "Confirmado",
        label: "Confirmados",
        caption: "Reconhecidos pela Guilda",
        tone: "confirmed",
        symbol: "check",
        count: matching.filter((r) => r.status === "Confirmado").length,
      },
      {
        id: "Contestado",
        label: "Contestados",
        caption: "Relatos em disputa",
        tone: "contested",
        symbol: "alert",
        count: matching.filter((r) => r.status === "Contestado").length,
      },
    ];
    return (
      <>
        <Banner
          title="Quadro de Boatos"
          sub="Publique uma descoberta ou abra um selo para ler relatos. Rumores só se tornam oficiais após validação do Super ADM."
          art={7}
        />
        {feedback}
        <FormBox
          title="Registrar um boato"
          busy={busy}
          submit="Publicar rumor"
          onSubmit={(e) =>
            submit(e, "rumor_create", (d) => ({
              title: field(d, "title"),
              body: field(d, "body"),
            }))
          }
        >
          <label>
            Título
            <input name="title" required maxLength={120} />
          </label>
          <label>
            Relato
            <textarea name="body" rows={4} required maxLength={5000} />
          </label>
        </FormBox>
        <div className="portal-toolbar">
          <input
            aria-label="Buscar relatos"
            placeholder="Buscar relatos…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <section className="physical-board tavern-board branch-board">
          <BoardTree
            title="Ouvimos dizer…"
            subtitle="Relatos dos viajantes"
            groups={groups}
            active={filter === "Todos" ? "" : filter}
            onChange={(id) => {
              setFilter(id || "Todos");
              setSelected("");
              setEditing("");
            }}
          >
            {list.length ? (
              <div className="tree-node-grid">
                {list.map((r) => (
                  <BoardNode
                    key={r.id}
                    title={r.title}
                    meta={fmt(r.created_at)}
                    open={selected === r.id}
                    onClick={() => {
                      setSelected(selected === r.id ? "" : r.id);
                      setEditing("");
                    }}
                  />
                ))}
              </div>
            ) : (
              !loading && (
                <div className="tree-empty">
                  Nenhum relato neste caminho. Os viajantes ainda não deixaram
                  notícias nesta seleção.
                </div>
              )
            )}
            {list.some((r) => r.id === selected) && (
              <div className="tree-selected">
                <div className="tree-selected-close">
                  <button
                    type="button"
                    className="small-action"
                    onClick={() => {
                      setSelected("");
                      setEditing("");
                    }}
                  >
                    Fechar relato ↑
                  </button>
                </div>
                {list
                  .filter((r) => r.id === selected)
                  .map((r) => (
                    <article className="dash-card rumor-scroll" key={r.id}>
                      <span className="contract-pin" aria-hidden="true" />
                      <span className="portal-tag">{r.status}</span>
                      <h3>{r.title}</h3>
                      <p className="preserve">{r.body}</p>
                      <small>
                        {fmt(r.created_at)}
                        {r.author_id === uid ? " · Seu relato" : ""}
                      </small>
                      {r.status === "Rumor" &&
                        (r.author_id === uid ||
                          profile.role === "super_admin") && (
                          <button
                            className="small-action"
                            onClick={() =>
                              setEditing(editing === r.id ? "" : r.id)
                            }
                          >
                            Editar relato
                          </button>
                        )}
                      {editing === r.id && (
                        <FormBox
                          title="Revisar rumor"
                          submit="Salvar relato"
                          busy={busy}
                          onSubmit={(e) =>
                            submit(e, "rumor_edit", (d) => ({
                              id: r.id,
                              title: field(d, "title"),
                              body: field(d, "body"),
                            }))
                          }
                        >
                          <label>
                            Título
                            <input
                              required
                              name="title"
                              maxLength={120}
                              defaultValue={r.title}
                            />
                          </label>
                          <label>
                            Relato
                            <textarea
                              name="body"
                              required
                              maxLength={5000}
                              rows={4}
                              defaultValue={r.body}
                            />
                          </label>
                        </FormBox>
                      )}
                      {profile.role === "super_admin" && (
                        <form
                          className="review-form"
                          onSubmit={(e) =>
                            submit(e, "rumor_review", (d) => ({
                              id: r.id,
                              status: field(d, "status"),
                            }))
                          }
                        >
                          <Select
                            name="status"
                            options={["Rumor", "Confirmado", "Contestado"].map(
                              (x) => [x, x],
                            )}
                            defaultValue={r.status}
                          />
                          <button className="small-action" disabled={busy}>
                            Validar
                          </button>
                        </form>
                      )}
                    </article>
                  ))}
              </div>
            )}
          </BoardTree>
        </section>
      </>
    );
  }
  if (page === "archive")
    return (
      <>
        <Banner
          title="Arquivo da Guilda"
          sub="Pesquise uma expedição concluída para ler seu relatório e conhecer os acontecimentos da Guilda."
          art={7}
        />
        {feedback}
        {searchbox("Pesquisar registros…", [])}
        <section className="chronicle-shelf">
          <Inscription title="Crônicas da Guilda">
            Memórias das expedições concluídas
          </Inscription>
          <div className="portal-grid chronicle-grid">
            {data.reports
              .filter((r) =>
                match(
                  (data.missions.find((m) => m.id === r.mission_id)?.title ||
                    "") +
                    " " +
                    r.narrative,
                ),
              )
              .map((r) => (
                <article
                  className="portal-card chronicle-volume"
                  key={r.mission_id}
                >
                  <Art
                    index={
                      data.missions.find((m) => m.id === r.mission_id)?.art || 7
                    }
                  />
                  <div className="portal-card-body">
                    <span className="portal-tag">{r.result}</span>
                    <h3>
                      {data.missions.find((m) => m.id === r.mission_id)
                        ?.title || "Missão"}
                    </h3>
                    <p className="preserve">{r.narrative}</p>
                    <small>{fmt(r.created_at)}</small>
                  </div>
                </article>
              ))}
          </div>
          {!data.reports.length && !loading && (
            <Empty>
              Os registros surgirão após o encerramento das primeiras missões.
            </Empty>
          )}
        </section>
      </>
    );
  if (page === "master" && staff) {
    const managed = data.missions.filter((m) => admin || m.gm_id === uid),
      mission = managed.find((m) => m.id === selected),
      participants = mission
        ? data.reservations.filter(
            (r) => r.mission_id === mission.id && r.status === "reserved",
          )
        : [];
    return (
      <>
        <Banner
          title="Sala dos Mestres"
          sub="Publique um contrato, acompanhe as reservas e encerre a missão com presença, relatório e recompensas."
          art={1}
        />
        {feedback}
        <details className="inline-guide staff-guide">
          <summary>Como conduzir uma missão pela plataforma?</summary>
          <p>
            1. Publique o contrato com data, vagas, níveis e dificuldade. 2.
            Consulte os participantes em Gerenciar contrato e revise suas
            fichas. 3. Após a sessão, registre o resultado, PEG e ouro de cada
            participante. O encerramento distribui as recompensas e cria o
            relatório no Arquivo; não pode ser repetido.
          </p>
        </details>
        <FormBox
          title="Publicar nova missão"
          busy={busy}
          submit="Publicar contrato"
          onSubmit={(e) =>
            submit(
              e,
              "mission_create",
              (d) => ({
                title: field(d, "title"),
                description: field(d, "description"),
                starts_at: new Date(field(d, "starts_at")).toISOString(),
                duration_minutes: n(d, "duration"),
                capacity: n(d, "capacity"),
                band: n(d, "band"),
                difficulty: n(d, "difficulty"),
                theme: field(d, "theme"),
                hotmart_url: field(d, "hotmart_url"),
                art: n(d, "art"),
              }),
              "Missão publicada no mural.",
            )
          }
        >
          <div className="portal-form-grid">
            <label>
              Título
              <input required name="title" maxLength={120} />
            </label>
            <label>
              Data e horário (fuso do dispositivo)
              <input type="datetime-local" name="starts_at" required />
            </label>
            <label>
              Faixa de nível
              <Select
                name="band"
                options={bands.map((b, i) => [
                  String(b),
                  bandNames[i] + " · " + b + "–" + (b + 3),
                ])}
              />
            </label>
            <label>
              Dificuldade
              <Select
                name="difficulty"
                options={difficulty
                  .slice(1)
                  .map((d, i) => [String(i + 1), d + " · " + (i + 1) + " PEG"])}
              />
            </label>
            <label>
              Vagas
              <input
                type="number"
                name="capacity"
                min={1}
                max={6}
                defaultValue={6}
                required
              />
            </label>
            <label>
              Duração em minutos
              <input
                type="number"
                name="duration"
                min={30}
                max={720}
                defaultValue={240}
                required
              />
            </label>
            <label>
              Tema
              <input
                name="theme"
                required
                defaultValue="Exploração"
                maxLength={80}
              />
            </label>
            <label>
              Arte
              <Select
                name="art"
                options={[
                  ["0", "Cidade"],
                  ["1", "Fortaleza"],
                  ["2", "Floresta"],
                  ["3", "Biblioteca"],
                  ["4", "Mercado"],
                  ["7", "Arquivo"],
                ]}
                defaultValue="1"
              />
            </label>
            <label>
              Link Hotmart (opcional)
              <input
                type="url"
                name="hotmart_url"
                placeholder="https://pay.hotmart.com/…"
              />
            </label>
          </div>
          <label>
            Sinopse
            <textarea name="description" required rows={4} maxLength={5000} />
          </label>
        </FormBox>
        <section className="dash-card review-desk">
          <h3>Registros de aventureiros para revisão</h3>
          <p>
            Confirme as fichas dos participantes conforme as regras adotadas
            pela Guilda. A aprovação é manual.
          </p>
          {data.characters
            .filter(
              (c) =>
                c.sheet_review !== "approved" &&
                (admin ||
                  data.reservations.some(
                    (r) =>
                      r.character_id === c.id &&
                      ["reserved", "attended"].includes(r.status) &&
                      data.missions.some(
                        (m) => m.id === r.mission_id && m.gm_id === uid,
                      ),
                  )),
            )
            .map((c) => (
              <div className="portal-news" key={c.id}>
                <strong>
                  {c.name} · Nível {c.level}
                </strong>
                <small>{reviewLabel[c.sheet_review]}</small>
                <details>
                  <summary>Consultar ficha de regras</summary>
                  <p>
                    {c.ancestry} · {c.class_name} · {c.subclass} ·{" "}
                    {c.background}
                  </p>
                  <p>
                    {c.abilities
                      .map(
                        (v, i) =>
                          ["FOR", "DES", "CON", "INT", "SAB", "CAR"][i] +
                          ": " +
                          v,
                      )
                      .join(" · ")}
                  </p>
                  {sheetFields.map(([k, l]) => (
                    <p className="preserve" key={k}>
                      <strong>{l}</strong>{" "}
                      {c.sheet_details?.[k] || "Não registrado"}
                    </p>
                  ))}
                  <p className="preserve">{c.sheet_notes}</p>
                </details>
                <div className="row-actions">
                  <button
                    className="small-action"
                    disabled={busy}
                    onClick={() =>
                      ask(
                        "Aprovar ficha",
                        <p>Confirma a revisão de {c.name}?</p>,
                        () =>
                          void act(
                            "sheet_review",
                            { id: c.id, status: "approved" },
                            "Ficha aprovada.",
                          ),
                      )
                    }
                  >
                    Aprovar
                  </button>
                  <button
                    className="small-action"
                    disabled={busy}
                    onClick={() =>
                      void act(
                        "sheet_review",
                        { id: c.id, status: "changes_requested" },
                        "Revisão solicitada.",
                      )
                    }
                  >
                    Solicitar revisão
                  </button>
                </div>
              </div>
            ))}
          {!data.characters.some(
            (c) =>
              c.sheet_review !== "approved" &&
              (admin ||
                data.reservations.some(
                  (r) =>
                    r.character_id === c.id &&
                    ["reserved", "attended"].includes(r.status) &&
                    data.missions.some(
                      (m) => m.id === r.mission_id && m.gm_id === uid,
                    ),
                )),
          ) && <Empty>Nenhuma ficha aguardando revisão.</Empty>}
        </section>
        <h2 className="portal-section-title">
          Contratos sob sua responsabilidade
        </h2>
        <div className="portal-grid">
          {managed.map((m) => (
            <MissionCard m={m} key={m.id}>
              {m.status === "open" ? (
                <>
                  <button
                    className="small-action"
                    onClick={() => {
                      setSelected(m.id);
                      setEditing("");
                    }}
                  >
                    Gerenciar contrato
                  </button>
                  <button
                    type="button"
                    className="dash-action"
                    onClick={() => setVtt({ id: m.id, mode: "gm" })}
                  >
                    Abrir painel da mesa virtual
                  </button>
                </>
              ) : (
                <span className="portal-tag">
                  {m.status === "canceled" ? "Cancelada" : "Encerrada"}
                </span>
              )}
            </MissionCard>
          ))}
        </div>
        {mission &&
          mission.status === "open" &&
          new Date(mission.starts_at).getTime() > Date.now() && (
            <section className="dash-card mission-manager">
              <h3>Gerenciar — {mission.title}</h3>
              <p>
                {
                  data.waitlist.filter(
                    (w) =>
                      w.mission_id === mission.id && w.status === "waiting",
                  ).length
                }{" "}
                aventureiro(s) aguardando vaga.
              </p>
              <p>
                {mission.booked} reserva(s) ativa(s).{" "}
                {mission.booked
                  ? "Datas e condições ficam protegidas enquanto houver reservas."
                  : "Contrato disponível para edição."}
              </p>
              <button
                className="small-action"
                disabled={mission.booked > 0}
                onClick={() =>
                  setEditing(editing === mission.id ? "" : mission.id)
                }
              >
                Editar contrato
              </button>
              {editing === mission.id && (
                <FormBox
                  title="Editar contrato"
                  submit="Salvar alterações"
                  busy={busy}
                  onSubmit={(e) =>
                    submit(e, "mission_edit", (d) => ({
                      id: mission.id,
                      title: field(d, "title"),
                      description: field(d, "description"),
                      starts_at: new Date(field(d, "starts_at")).toISOString(),
                      duration_minutes: n(d, "duration"),
                      capacity: n(d, "capacity"),
                      band: n(d, "band"),
                      difficulty: n(d, "difficulty"),
                      theme: field(d, "theme"),
                      hotmart_url: field(d, "hotmart_url"),
                      art: mission.art,
                    }))
                  }
                >
                  <div className="portal-form-grid">
                    <label>
                      Título
                      <input
                        name="title"
                        defaultValue={mission.title}
                        required
                        maxLength={120}
                      />
                    </label>
                    <label>
                      Data e hora local
                      <input
                        type="datetime-local"
                        name="starts_at"
                        defaultValue={localDate(mission.starts_at)}
                        required
                      />
                    </label>
                    <label>
                      Vagas
                      <input
                        type="number"
                        name="capacity"
                        min={1}
                        max={6}
                        defaultValue={mission.capacity}
                        required
                      />
                    </label>
                    <label>
                      Duração
                      <input
                        type="number"
                        name="duration"
                        min={30}
                        max={720}
                        defaultValue={mission.duration_minutes}
                        required
                      />
                    </label>
                    <label>
                      Níveis
                      <Select
                        name="band"
                        options={bands.map((b) => [
                          String(b),
                          b + "–" + (b + 3),
                        ])}
                        defaultValue={String(mission.band)}
                      />
                    </label>
                    <label>
                      Dificuldade
                      <Select
                        name="difficulty"
                        options={difficulty
                          .slice(1)
                          .map((d, i) => [String(i + 1), d])}
                        defaultValue={String(mission.difficulty)}
                      />
                    </label>
                    <label>
                      Tema
                      <input
                        name="theme"
                        defaultValue={mission.theme}
                        maxLength={80}
                      />
                    </label>
                    <label>
                      Hotmart
                      <input
                        type="url"
                        name="hotmart_url"
                        defaultValue={mission.hotmart_url || ""}
                      />
                    </label>
                  </div>
                  <label>
                    Sinopse
                    <textarea
                      name="description"
                      defaultValue={mission.description}
                      required
                      maxLength={5000}
                      rows={4}
                    />
                  </label>
                </FormBox>
              )}
              <FormBox
                title="Cancelar expedição"
                submit="Solicitar cancelamento"
                busy={busy}
                onSubmit={(e) => {
                  e.preventDefault();
                  const reason = field(new FormData(e.currentTarget), "reason");
                  ask(
                    "Cancelar contrato",
                    <p>
                      O contrato será cancelado e as reservas liberadas.
                      Créditos gastos do ciclo atual serão restituídos. Motivo:{" "}
                      {reason}
                    </p>,
                    () =>
                      void act(
                        "mission_cancel",
                        { id: mission.id, reason },
                        "Contrato cancelado e reservas liberadas.",
                      ),
                  );
                }}
              >
                <label>
                  Motivo
                  <textarea name="reason" rows={2} required maxLength={500} />
                </label>
              </FormBox>
            </section>
          )}
        {mission && mission.status === "open" && (
          <FormBox
            title={"Encerrar — " + mission.title}
            busy={busy || new Date(mission.starts_at).getTime() > Date.now()}
            submit="Confirmar encerramento e recompensas"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              const body = {
                mission_id: mission.id,
                result: field(d, "result"),
                narrative: field(d, "narrative"),
                rewards: Object.fromEntries(
                  participants.map((r) => [
                    r.id,
                    {
                      peg: n(d, "peg-" + r.id),
                      gold_cp: Math.round(n(d, "gold-" + r.id) * 100),
                    },
                  ]),
                ),
              };
              ask(
                "Encerrar expedição",
                <p>
                  Confirme a distribuição definitiva de recompensas a{" "}
                  {participants.length} participante(s). Esta operação não pode
                  ser repetida.
                </p>,
                () =>
                  void act(
                    "mission_close",
                    body,
                    "Missão encerrada. PEG e ouro registrados nas fichas.",
                  ),
              );
            }}
          >
            <p>
              O encerramento só fica disponível após o início da sessão.
              Ausência = 0 PEG e 0 ouro.
            </p>
            {participants.length ? (
              participants.map((r) => (
                <div className="participant-row" key={r.id}>
                  <strong>
                    {data.characters.find((c) => c.id === r.character_id)
                      ?.name || "Aventureiro"}
                  </strong>
                  <label>
                    PEG
                    <Select
                      name={"peg-" + r.id}
                      options={Array.from(
                        { length: mission.difficulty + 1 },
                        (_, i) => [
                          String(i),
                          i === 0 ? "0 · Ausente" : String(i),
                        ],
                      )}
                      defaultValue={String(mission.difficulty)}
                    />
                  </label>
                  <label>
                    Ouro (PO)
                    <input
                      name={"gold-" + r.id}
                      type="number"
                      min={0}
                      max={1000000}
                      step=".01"
                      defaultValue={0}
                    />
                  </label>
                </div>
              ))
            ) : (
              <Empty>Nenhum participante reservado.</Empty>
            )}
            <label>
              Resultado
              <Select
                name="result"
                options={[
                  "Sucesso",
                  "Sucesso parcial",
                  "Fracasso",
                  "Interrompida",
                ].map((x) => [x, x])}
              />
            </label>
            <label>
              Relatório narrativo
              <textarea name="narrative" rows={6} required maxLength={10000} />
            </label>
          </FormBox>
        )}
      </>
    );
  }
  if (page === "admin" && admin)
    return (
      <>
        <Banner
          title="Administração"
          sub="Controle operacional, créditos do ciclo, catálogo e acompanhamento de atividades."
          art={0}
        />
        {feedback}
        <details className="inline-guide staff-guide">
          <summary>Como administrar os créditos e o mercado?</summary>
          <p>
            Confirme o pagamento antes de liberar créditos. O saldo vale para o
            ciclo mensal atual. Os produtos usam ouro de personagens, não
            créditos; ofertas e estoque podem ser alterados no catálogo. A
            renovação e confirmação de pagamento ainda são manuais.
          </p>
        </details>
        <Stats
          items={[
            ["MEMBROS", data.members.length, "Perfis consultados"],
            ["CONTRATOS", data.missions.length, "Total registrado"],
            [
              "RESERVAS ATIVAS",
              data.reservations.filter((r) => r.status === "reserved").length,
              "Vagas confirmadas",
            ],
            ["CATÁLOGO", data.items.length, "Produtos disponíveis"],
          ]}
        />
        <div className="portal-admin-grid">
          <FormBox
            title="Definir créditos do ciclo atual"
            submit="Salvar saldo"
            busy={busy || !data.members.length}
            onSubmit={(e) =>
              submit(
                e,
                "credit_set",
                (d) => ({
                  owner_id: field(d, "owner_id"),
                  balance: n(d, "balance"),
                  unlimited: d.get("unlimited") === "on",
                }),
                "Saldo atualizado no ciclo atual.",
              )
            }
          >
            <label>
              Membro
              <Select
                name="owner_id"
                options={data.members.map((m) => [
                  m.id,
                  m.display_name + " · " + m.role,
                ])}
              />
            </label>
            <label>
              Saldo de créditos
              <input
                name="balance"
                type="number"
                min={0}
                max={100}
                defaultValue={2}
                required
              />
            </label>
            <label className="inline-check">
              <input name="unlimited" type="checkbox" /> Plano ilimitado
            </label>
            <p>
              Altera o saldo restante do mês. Confirme manualmente o pagamento
              na Hotmart antes de liberar.
            </p>
          </FormBox>
          <FormBox
            title="Cadastrar item de mercado"
            submit="Adicionar ao catálogo"
            busy={busy}
            onSubmit={(e) =>
              submit(e, "item_create", (d) => ({
                name: field(d, "name"),
                description: field(d, "description"),
                category: field(d, "category"),
                price_cp: Math.round(n(d, "price") * 100),
                stock: n(d, "stock"),
                discount: n(d, "discount"),
              }))
            }
          >
            <label>
              Nome
              <input name="name" required maxLength={100} />
            </label>
            <label>
              Categoria
              <Select name="category" options={categories.map((x) => [x, x])} />
            </label>
            <label>
              Descrição
              <textarea name="description" rows={2} />
            </label>
            <div className="portal-form-grid">
              <label>
                Preço (PO)
                <input
                  name="price"
                  type="number"
                  min=".01"
                  max={1000000}
                  step=".01"
                  required
                />
              </label>
              <label>
                Estoque
                <input
                  name="stock"
                  type="number"
                  min={0}
                  max={1000000}
                  required
                  defaultValue={5}
                />
              </label>
              <label>
                Desconto %
                <input
                  name="discount"
                  type="number"
                  min={0}
                  max={10}
                  defaultValue={0}
                  required
                />
              </label>
            </div>
          </FormBox>
          <FormBox
            title="Atualizar oferta e estoque"
            submit="Salvar oferta"
            busy={busy || !data.items.length}
            onSubmit={(e) =>
              submit(e, "item_offer", (d) => ({
                item_id: field(d, "item_id"),
                stock: n(d, "stock"),
                discount: n(d, "discount"),
              }))
            }
          >
            <label>
              Item
              <Select
                name="item_id"
                options={data.items.map((i) => [
                  i.id,
                  i.name + " · estoque " + i.stock + " · " + i.discount + "%",
                ])}
              />
            </label>
            <label>
              Novo estoque
              <input
                name="stock"
                type="number"
                min={0}
                max={1000000}
                required
              />
            </label>
            <label>
              Desconto (0–10%)
              <input
                name="discount"
                type="number"
                min={0}
                max={10}
                required
                defaultValue={0}
              />
            </label>
          </FormBox>
          <section className="dash-card">
            <h3>Atividades recentes</h3>
            {data.events.map((e) => (
              <div className="portal-news" key={e.id}>
                <strong>
                  {(
                    {
                      character_create: "Personagem criado",
                      mission_create: "Contrato publicado",
                      reserve: "Reserva",
                      cancel: "Cancelamento",
                      mission_close: "Missão encerrada",
                      level_up: "Evolução",
                      buy: "Compra",
                      credit_set: "Créditos atualizados",
                      item_create: "Item criado",
                      item_offer: "Oferta atualizada",
                      lore_create: "Verbete publicado",
                      rumor_create: "Boato publicado",
                      rumor_review: "Boato revisado",
                    } as Record<string, string>
                  )[e.action] || e.action}
                </strong>
                <small>
                  {data.members.find((m) => m.id === e.actor_id)
                    ?.display_name || "Membro"}{" "}
                  · {fmt(e.created_at)}
                </small>
              </div>
            ))}
            {!data.events.length && <Empty>Nenhuma operação registrada.</Empty>}
          </section>
        </div>
      </>
    );
  return <Empty>Área restrita ou indisponível.</Empty>;
}
