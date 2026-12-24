import "../../styles/legacy-admin.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase";
import { roleNames, type Role } from "../../app/roles";
import { returnFocus } from "../../lib/returnFocus";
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
export function Accounts({ uid }: { uid: string }) {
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
  const panel = useRef<HTMLElement>(null),
    done = useRef<HTMLParagraphElement>(null),
    opener = useRef<HTMLElement | null>(null);
  // O formulário abre depois da lista: leva a pessoa até ele.
  useEffect(() => {
    if (!selected || !panel.current) return;
    panel.current.focus({ preventScroll: true });
    panel.current.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }, [selected, action]);
  // O aviso fica no topo, longe do formulário que acabou de fechar.
  useEffect(() => {
    if (!success || !done.current) return;
    done.current.focus({ preventScroll: true });
    done.current.scrollIntoView({ block: "center", behavior: "instant" });
  }, [success]);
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
        <h1>Gestão de acessos</h1>
        <p>Provisione membros, atribua cargos e redefina senhas.</p>
      </div>
      {error && !selected && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {success && (
        <p ref={done} tabIndex={-1} role="status" className="notice">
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
            {/* No celular cada linha vira um bloco; os papéis explícitos
                mantêm a tabela para leitores de tela. */}
            <table className="member-table" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader">Membro</th>
                  <th role="columnheader">Cargo</th>
                  <th role="columnheader">Situação</th>
                  <th role="columnheader">Ações</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {visibleAccounts.map((a) => (
                  <tr key={a.id} role="row">
                    <td role="cell">
                      <strong>{a.display_name}</strong>
                      <small>{a.email}</small>
                    </td>
                    <td role="cell" data-label="Cargo">
                      {roleNames[a.role]}
                    </td>
                    <td role="cell" data-label="Situação">
                      {a.confirmed ? "Ativo" : "E-mail pendente"}
                    </td>
                    <td role="cell">
                      <div className="row-actions">
                        <button
                          className="small-action"
                          disabled={busy}
                          onClick={(e) => {
                            opener.current = e.currentTarget;
                            setError("");
                            setSelected({ ...a });
                            setAction("password_reset");
                          }}
                        >
                          Senha
                        </button>
                        {a.id !== uid && (
                          <button
                            className="small-action"
                            disabled={busy}
                            onClick={(e) => {
                              opener.current = e.currentTarget;
                              setError("");
                              setSelected({ ...a });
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
        <section
          ref={panel}
          tabIndex={-1}
          aria-labelledby="edit-account-title"
          className="dash-card edit-account"
          style={{ scrollMarginTop: 88 }}
        >
          <h3 id="edit-account-title">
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
            {error && (
              <p role="alert" className="notice error">
                {error}
              </p>
            )}
            <div className="row-actions">
              <button className="dash-action" disabled={busy}>
                Confirmar alteração
              </button>
              <button
                type="button"
                className="small-action"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setSelected(null);
                  requestAnimationFrame(() => returnFocus(opener.current));
                }}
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
