import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { Profile } from "../../app/roles";
import { Button, Notice, PageHeader } from "../../components/ui";
import { field } from "../../lib/format";
import { isAdminRole } from "../../lib/messages";
import { resourceKey, useManageDelivered } from "../../lib/queries";
import { request } from "../accounts/request";

/** O ADM só cria conta de jogador: sem lista de contas, cargo ou senha de terceiros. */
export default function NewPlayerScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
}) {
  const scope = { uid, role: profile.role },
    ready = useManageDelivered(scope);
  // O Super ADM já faz isso, e o resto, na Gestão de acessos.
  if (profile.role === "super_admin") return <Navigate to="/acessos" replace />;
  if (ready === undefined)
    return (
      <p role="status" className="portal-loading">
        Abrindo a criação de conta…
      </p>
    );
  if (!ready || !isAdminRole(profile.role))
    return (
      <Navigate
        to="/"
        replace
        state={{ routeNotice: ready ? "forbidden" : "missing" }}
      />
    );
  return <NewPlayer scope={scope} />;
}
function NewPlayer({ scope }: { scope: { uid: string; role: string } }) {
  const client = useQueryClient(),
    pending = useRef(false),
    done = useRef<HTMLParagraphElement>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [created, setCreated] = useState("");
  useEffect(() => {
    if (created) done.current?.focus();
  }, [created]);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending.current) return;
    const form = e.currentTarget,
      d = new FormData(form),
      name = field(d, "name");
    pending.current = true;
    setBusy(true);
    setError("");
    setCreated("");
    try {
      const r = await request({
        action: "create",
        display_name: name,
        email: field(d, "email"),
        password: d.get("password"),
        role: "player",
      });
      form.reset();
      setCreated(
        `Conta de ${name} criada. Entregue as credenciais de forma privada.` +
          (r.audit === false ? " Registro de auditoria indisponível." : ""),
      );
      void client.invalidateQueries({
        queryKey: resourceKey(scope, "members"),
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="ln-r2 ln-finish ln-r3 ln-new-player">
      <Link className="ln-r3-link" to="/admin">
        ← Administração
      </Link>
      <PageHeader
        title="Criar conta de jogador"
        description="Não existe cadastro público: o acesso do jogador é definido aqui."
      />
      {created && (
        <p
          ref={done}
          tabIndex={-1}
          role="status"
          className="ln-new-player-done"
        >
          {created} O plano é registrado em{" "}
          <Link to="/admin">Administração</Link>.
        </p>
      )}
      <form className="ln-promo-form" onSubmit={create}>
        <div className="ln-promo-fields">
          <label>
            Nome
            <input name="name" required maxLength={80} autoComplete="off" />
          </label>
          <label>
            E-mail
            <input name="email" required type="email" autoComplete="off" />
          </label>
          <label>
            Senha inicial (mínimo de 12 caracteres)
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={72}
            />
          </label>
        </div>
        {error && <Notice alert>{error}</Notice>}
        <div className="ln-promo-actions">
          <Button
            type="submit"
            variant="primary"
            aria-disabled={busy || undefined}
          >
            {busy ? "Criando…" : "Criar jogador"}
          </Button>
        </div>
      </form>
    </section>
  );
}
