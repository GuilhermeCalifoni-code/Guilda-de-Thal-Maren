import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { GuildPortal } from "./GuildPortal";
import "./portal.css";
import "./immersion.css";
import "./game.css";
export type Role = "player" | "gm" | "admin" | "super_admin";
export type Profile = { display_name: string; role: Role };
const roleNames: Record<Role, string> = {
  player: "Jogador",
  gm: "Mestre",
  admin: "ADM",
  super_admin: "Super ADM",
};
const icons: Record<string, ReactNode> = {
  home: (
    <>
      <path d="m3 10 9-7 9 7v10h-6v-6H9v6H3Z" />
    </>
  ),
  missions: (
    <>
      <path d="M6 3h14l-2 3v15H4V7l2-4Z" />
      <path d="M8 9h6m-6 4h6m-6 4h4" />
    </>
  ),
  character: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
    </>
  ),
  market: (
    <>
      <path d="M3 9h18l-2-6H5Z M5 9v12h14V9M9 21v-7h6v7" />
    </>
  ),
  library: (
    <>
      <path d="M3 4h7v16H3ZM14 4h6v16h-6M6 8h1m10 0h1" />
    </>
  ),
  rumors: (
    <>
      <path d="M4 4h16v13H9l-5 4Z" />
      <path d="M8 8h8m-8 4h6" />
    </>
  ),
  archive: (
    <>
      <rect x="3" y="3" width="18" height="5" rx="1" />
      <path d="M5 8v13h14V8m-10 5h6" />
    </>
  ),
  shield: (
    <>
      <path d="m12 3 8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M2 21v-3a7 7 0 0 1 14 0v3m1-16a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5" />
    </>
  ),
  logout: (
    <>
      <path d="M10 3H4v18h6m4-14 5 5-5 5m-5-5h10" />
    </>
  ),
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
};
function I({ name }: { name: string }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name] || icons.home}
    </svg>
  );
}
type Section = {
  id: string;
  label: string;
  icon: string;
  desc: string;
  min?: number;
};
const rank: Record<Role, number> = {
  player: 0,
  gm: 1,
  admin: 2,
  super_admin: 3,
};
const sections: Section[] = [
  {
    id: "home",
    label: "Salão da Guilda",
    icon: "home",
    desc: "Visão geral da sua jornada.",
  },
  {
    id: "notifications",
    label: "Mensageiros",
    icon: "rumors",
    desc: "Avisos da Guilda.",
  },
  {
    id: "missions",
    label: "Mural de missões",
    icon: "missions",
    desc: "Contratos, reservas e expedições.",
  },
  {
    id: "characters",
    label: "Meus personagens",
    icon: "character",
    desc: "Fichas, inventário e evolução por PEG.",
  },
  {
    id: "market",
    label: "Mercado",
    icon: "market",
    desc: "Equipamentos, comércio e negociação.",
  },
  {
    id: "library",
    label: "Biblioteca do mundo",
    icon: "library",
    desc: "Locais, NPCs e histórias de Thal’Maren.",
  },
  {
    id: "rumors",
    label: "Quadro de boatos",
    icon: "rumors",
    desc: "Notícias e acontecimentos do mundo.",
  },
  {
    id: "archive",
    label: "Arquivo da Guilda",
    icon: "archive",
    desc: "Histórico de aventuras e registros.",
  },
  {
    id: "master",
    label: "Sala dos Mestres",
    icon: "shield",
    desc: "Criação e encerramento de missões.",
    min: 1,
  },
  {
    id: "admin",
    label: "Administração",
    icon: "shield",
    desc: "Operação e gestão da Guilda.",
    min: 2,
  },
  {
    id: "accounts",
    label: "Gestão de acessos",
    icon: "users",
    desc: "Contas, senhas e cargos.",
    min: 3,
  },
];
type Account = {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  confirmed: boolean;
};
type Reply = {
  accounts?: Account[];
  hasMore?: boolean;
  ok?: boolean;
  audit?: boolean;
  error?: string;
};
async function request(body: Record<string, unknown>): Promise<Reply> {
  if (!supabase) throw new Error("Serviço indisponível.");
  const { data, error } = await supabase.functions.invoke<Reply>(
    "guild-accounts",
    { body },
  );
  if (error) {
    let msg = "Não foi possível concluir a solicitação.";
    try {
      const e = error as { context?: Response };
      if (e.context) {
        const j = await e.context.json();
        if (typeof j.error === "string") msg = j.error;
      }
    } catch {}
    throw new Error(msg);
  }
  if (!data || data.error) throw new Error(data?.error || "Resposta inválida.");
  return data;
}
function Accounts({ uid }: { uid: string }) {
  const [memberSearch, setMemberSearch] = useState(""),
    [roleFilter, setRoleFilter] = useState(""),
    [audit, setAudit] = useState<
      {
        id: number;
        actor_id: string;
        target_id: string;
        action: string;
        created_at: string;
      }[]
    >([]),
    [auditError, setAuditError] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]),
    [page, setPage] = useState(1),
    [hasMore, setHasMore] = useState(false),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [selected, setSelected] = useState<Account | null>(null),
    [action, setAction] = useState<"role_change" | "password_reset">(
      "password_reset",
    );
  async function load(p: number) {
    setLoading(true);
    setError("");
    try {
      const data = await request({ action: "list", page: p });
      setAccounts(data.accounts || []);
      setHasMore(!!data.hasMore);
      setPage(p);
      if (supabase) {
        const a = await supabase
          .from("account_admin_audit")
          .select("id,actor_id,target_id,action,created_at")
          .order("created_at", { ascending: false })
          .limit(50);
        setAudit(a.data || []);
        setAuditError(!!a.error);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load(1);
  }, []);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget,
      d = new FormData(form);
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const r = await request({
        action: "create",
        display_name: d.get("name"),
        email: d.get("email"),
        password: d.get("password"),
        role: d.get("role"),
      });
      form.reset();
      setSuccess(
        r.audit === false
          ? "Conta criada. Registro de auditoria indisponível."
          : "Conta criada. Entregue as credenciais de forma privada ao membro.",
      );
      await load(1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function update(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected || busy) return;
    const d = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const r = await request({
        action,
        id: selected.id,
        ...(action === "password_reset"
          ? { password: d.get("password") }
          : { role: d.get("role") }),
      });
      setSelected(null);
      setSuccess(
        r.audit === false
          ? "Alteração aplicada. Registro de auditoria indisponível."
          : "Alteração aplicada com sucesso.",
      );
      await load(page);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const visibleAccounts = accounts.filter(
    (a) =>
      (!roleFilter || a.role === roleFilter) &&
      (a.display_name + " " + a.email)
        .toLowerCase()
        .includes(memberSearch.toLowerCase()),
  );
  return (
    <div className="account-page">
      <div className="section-heading">
        <span className="kicker">ADMINISTRAÇÃO PRIVADA</span>
        <h2>Gestão de acessos</h2>
        <p>Provisione membros, atribua cargos e redefina senhas.</p>
      </div>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="notice">
          {success}
        </p>
      )}
      <section className="dash-card">
        <h3>Criar conta</h3>
        <p>Não existe cadastro público. As credenciais são definidas aqui.</p>
        <form onSubmit={create} className="admin-form">
          <label>
            Nome
            <input name="name" required maxLength={80} autoComplete="off" />
          </label>
          <label>
            E-mail
            <input name="email" required type="email" autoComplete="off" />
          </label>
          <label>
            Senha inicial
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={72}
              placeholder="Mínimo de 12 caracteres"
            />
          </label>
          <label>
            Cargo
            <select name="role" defaultValue="player">
              {Object.entries(roleNames).map(([v, n]) => (
                <option value={v} key={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button className="dash-action" type="submit" disabled={busy}>
            {busy ? "Processando…" : "Criar membro"}
          </button>
        </form>
      </section>
      <section className="dash-card">
        <div className="card-top">
          <div>
            <h3>Membros cadastrados</h3>
            <p>Os cargos são consultados diretamente no banco.</p>
          </div>
          <button
            className="small-action"
            onClick={() => void load(page)}
            disabled={loading || busy}
          >
            Atualizar
          </button>
        </div>
        <div className="portal-toolbar">
          <input
            aria-label="Buscar membros nesta página"
            placeholder="Buscar nesta página…"
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
          />
          <label>
            Cargo
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">Todos</option>
              {Object.entries(roleNames).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        {loading ? (
          <p role="status">Carregando membros…</p>
        ) : visibleAccounts.length === 0 ? (
          <p>Nenhum membro nesta seleção.</p>
        ) : (
          <div className="table-scroll">
            <table className="member-table">
              <thead>
                <tr>
                  <th>Membro</th>
                  <th>Cargo</th>
                  <th>Situação</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {visibleAccounts.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <strong>{a.display_name}</strong>
                      <small>{a.email}</small>
                    </td>
                    <td>{roleNames[a.role]}</td>
                    <td>{a.confirmed ? "Ativo" : "E-mail pendente"}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="small-action"
                          disabled={busy}
                          onClick={() => {
                            setSelected(a);
                            setAction("password_reset");
                          }}
                        >
                          Senha
                        </button>
                        {a.id !== uid && (
                          <button
                            className="small-action"
                            disabled={busy}
                            onClick={() => {
                              setSelected(a);
                              setAction("role_change");
                            }}
                          >
                            Cargo
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="pagination">
          <button
            className="small-action"
            disabled={page <= 1 || loading || busy}
            onClick={() => void load(page - 1)}
          >
            Anterior
          </button>
          <span>Página {page}</span>
          <button
            className="small-action"
            disabled={!hasMore || loading || busy}
            onClick={() => void load(page + 1)}
          >
            Próxima
          </button>
        </div>
      </section>
      <section className="dash-card">
        <h3>Registro de alterações administrativas</h3>
        <p>Últimas 50 operações, sem senhas ou credenciais.</p>
        {auditError ? (
          <p role="alert">Não foi possível consultar a auditoria.</p>
        ) : audit.length ? (
          audit.map((a) => (
            <div className="portal-news" key={a.id}>
              <strong>
                {(
                  {
                    create: "Conta criada",
                    password_reset: "Senha redefinida",
                    role_change: "Cargo alterado",
                  } as Record<string, string>
                )[a.action] || a.action}
              </strong>
              <small>
                {new Date(a.created_at).toLocaleString("pt-BR")} · Responsável:{" "}
                {accounts.find((m) => m.id === a.actor_id)?.display_name ||
                  "Super ADM"}{" "}
                · Membro:{" "}
                {accounts.find((m) => m.id === a.target_id)?.display_name ||
                  "Membro fora desta página"}
              </small>
            </div>
          ))
        ) : (
          <p>Nenhuma alteração registrada.</p>
        )}
      </section>
      {selected && (
        <section className="dash-card edit-account">
          <h3>
            {action === "password_reset" ? "Redefinir senha" : "Alterar cargo"}{" "}
            — {selected.display_name}
          </h3>
          <form key={selected.id + action} onSubmit={update}>
            {action === "password_reset" ? (
              <label>
                Nova senha
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={12}
                  maxLength={72}
                />
              </label>
            ) : (
              <label>
                Novo cargo
                <select name="role" defaultValue={selected.role}>
                  {Object.entries(roleNames).map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="row-actions">
              <button className="dash-action" disabled={busy}>
                Confirmar alteração
              </button>
              <button
                type="button"
                className="small-action"
                disabled={busy}
                onClick={() => setSelected(null)}
              >
                Cancelar
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
export function Home({
  session,
  profile,
  onLogout,
  logoutBusy,
  logoutError,
  onSecurity,
}: {
  session: Session;
  profile: Profile;
  onLogout: () => void;
  logoutBusy: boolean;
  logoutError: string;
  onSecurity: () => void;
}) {
  const [tab, setTab] = useState("home"),
    [menu, setMenu] = useState(false);
  const permitted = sections.filter((s) => rank[profile.role] >= (s.min ?? 0));
  const current = permitted.find((s) => s.id === tab) || sections[0];
  const navigate = (id: string) => {
    if (permitted.some((s) => s.id === id)) {
      setTab(id);
      setMenu(false);
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  };
  useEffect(() => {
    if (!menu) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menu]);
  return (
    <div className={"dashboard guild-world game-world room-" + current.id}>
      <header className="game-hud">
        <div className="hud-left">
          {current.id !== "home" ? (
            <button className="hud-back" onClick={() => navigate("home")}>
              <span aria-hidden="true">←</span>
              <span>Voltar ao salão</span>
            </button>
          ) : (
            <span className="hud-realm">
              THAL’MAREN
              <br />
              <small>REFÚGIO DOS AVENTUREIROS</small>
            </span>
          )}
        </div>
        <button
          className="hud-brand"
          onClick={() => navigate("home")}
          aria-label="Voltar ao salão"
        >
          <img src="/assets/guild-mark.webp" alt="Guilda de Thal’Maren" />
        </button>
        <div className="hud-right">
          <button
            className="hud-icon"
            onClick={() => navigate("notifications")}
            title="Mensageiros"
            aria-label="Mensageiros"
          >
            <I name="rumors" />
            <span className="hud-text">Mensagens</span>
          </button>
          <button
            className="hud-icon"
            onClick={() => navigate("characters")}
            title="Personagens"
            aria-label="Meus personagens"
          >
            <I name="character" />
            <span className="hud-text">Personagens</span>
          </button>
          <button
            className="hud-menu-toggle"
            aria-expanded={menu}
            aria-controls="guild-game-menu"
            onClick={() => setMenu(!menu)}
          >
            <I name="menu" />
            <span>Menu</span>
          </button>
        </div>
      </header>
      {current.id !== "home" && (
        <nav className="reader-nav" aria-label="Navegação da Guilda">
          {permitted.map((s) => (
            <button
              key={s.id}
              aria-current={current.id === s.id ? "page" : undefined}
              onClick={() => navigate(s.id)}
            >
              <I name={s.icon} />
              <span>{s.label}</span>
            </button>
          ))}
        </nav>
      )}
      {menu && (
        <>
          <button
            className="game-menu-shade"
            onClick={() => setMenu(false)}
            aria-label="Fechar menu"
          />
          <nav
            className="game-menu"
            id="guild-game-menu"
            aria-label="Locais da Guilda"
          >
            <div className="game-menu-title">
              <div>
                <span className="kicker">GUILDA DE THAL’MAREN</span>
                <h2>Destinos</h2>
              </div>
              <button
                className="hud-icon"
                onClick={() => setMenu(false)}
                aria-label="Fechar menu"
              >
                ×
              </button>
            </div>
            {permitted.map((s) => (
              <button
                key={s.id}
                className={current.id === s.id ? "game-menu-current" : ""}
                aria-current={current.id === s.id ? "page" : undefined}
                onClick={() => navigate(s.id)}
              >
                <I name={s.icon} />
                <span className="menu-destination-label">
                  <strong>{s.label}</strong>
                  <small>{s.desc}</small>
                </span>
              </button>
            ))}
            <div className="game-menu-profile">
              <span className="role-pill">{roleNames[profile.role]}</span>
              <strong>{profile.display_name}</strong>
              <button
                type="button"
                onClick={() => {
                  setMenu(false);
                  onSecurity();
                }}
              >
                <I name="shield" /> Segurança da conta
              </button>
              <button onClick={onLogout} disabled={logoutBusy}>
                <I name="logout" /> Deixar a Guilda
              </button>
              {logoutError && <small role="alert">{logoutError}</small>}
            </div>
          </nav>
        </>
      )}
      <main className="dashboard-main">
        <div className="dash-content">
          <div className="room-stage" key={current.id}>
            {current.id === "accounts" && profile.role === "super_admin" ? (
              <Accounts uid={session.user.id} />
            ) : (
              <GuildPortal
                key={current.id}
                page={current.id}
                uid={session.user.id}
                profile={profile}
                navigate={navigate}
              />
            )}
          </div>
          {current.id !== "home" && (
            <footer className="dash-footer">
              THAL’MAREN · D&D 5e — 2014 · V0.11.0
            </footer>
          )}
        </div>
      </main>
    </div>
  );
}
