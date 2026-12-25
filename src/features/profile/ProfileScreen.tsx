import { useState, useEffect, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { Profile } from "../../app/roles";
import { roleNames } from "../../app/roles";
import { useMode } from "../../app/shell/Mode";
import { Button, useToast, Notice } from "../../components/ui";
import {
  useCharacters,
  useReservations,
  useMissions,
  useCredits,
  useSubscription,
  useFeature,
  useTermsAccess,
} from "../../lib/queries";
import type {
  Char,
  Reservation,
  Mission,
  Credit,
  Subscription,
} from "../../lib/types";
import {
  ADMIN_PAYMENT_HELP,
  isStaff,
  PLANS,
  subscriptionLabel,
  subscriptionStatus,
} from "../../lib/account";
import { plural, formatContractDate } from "../../lib/format";
import { supabase } from "../../lib/supabase";
import { supportPath } from "../../lib/messages";
import { AccountSecurity } from "../auth/AccountSecurity";
import { SupportLink } from "../../components/ui/SupportLink";
import { SubscriptionNotice } from "./SubscriptionNotice";
import { ProfileTerms } from "./ProfileTerms";

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={"ln-profile-section ln-profile-" + id}
      aria-labelledby={"title-" + id}
    >
      <h2 id={"title-" + id}>{title}</h2>
      {children}
    </section>
  );
}
const dateMonth = (value: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
const price = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    value,
  );

function SubscriptionCard({
  uid,
  role,
  staff,
  subscription,
  wallet,
  loading,
  error,
}: {
  uid: string;
  role: string;
  staff: boolean;
  subscription?: Subscription;
  wallet?: Credit;
  loading: boolean;
  error: boolean;
}) {
  if (!staff && loading) return <p role="status">Consultando assinatura…</p>;
  if (!staff && error)
    return (
      <Notice alert>
        Não foi possível consultar sua assinatura. Tente recarregar a página.
      </Notice>
    );
  const status = subscription?.status ?? null;
  const blocked = !staff && (status === "past_due" || status === "canceled");
  const plan = staff
    ? PLANS.lendario
    : subscription?.plan
      ? PLANS[subscription.plan]
      : undefined;
  const unlimited = staff || !!wallet?.unlimited;
  const available = Math.max(0, wallet?.balance ?? 0);
  const total = plan?.credits ?? 0;
  return (
    <div className="ln-subscription-card">
      <span className="ln-plan-medallion" aria-hidden="true">
        {plan?.numeral ?? "◇"}
      </span>
      <div className="ln-subscription-details">
        <div className="ln-subscription-title">
          <h3>{plan ? "Plano " + plan.name : "Assinatura"}</h3>
          <span
            className={
              "ln-profile-status ln-profile-status-" +
              (staff
                ? "staff"
                : status === "active"
                  ? "ok"
                  : status === "past_due"
                    ? "warn"
                    : "danger")
            }
          >
            {staff ? "Cortesia da Guilda" : subscriptionLabel(status)}
          </span>
        </div>
        {!staff && !plan && <p>Plano ainda não definido pela administração.</p>}
        {!staff && plan && (
          <p>
            {subscription?.current_period_end &&
              (status === "past_due" ? "Vencimento em " : "Ciclo até ") +
                formatContractDate(subscription.current_period_end) +
                " · "}
            {price(plan.price)} por mês
          </p>
        )}
        {unlimited && !blocked ? (
          <p className="ln-plan-credits">
            <strong>Créditos ilimitados</strong>
          </p>
        ) : (
          <>
            <p className="ln-plan-credits">
              {blocked ? (
                <strong>
                  Créditos bloqueados até regularizar a assinatura
                </strong>
              ) : (
                <>
                  Créditos deste ciclo:{" "}
                  <strong>
                    {total
                      ? available + " de " + total + " disponíveis"
                      : available +
                        " " +
                        plural(available, "disponível", "disponíveis")}
                  </strong>
                </>
              )}
            </p>
            {total > 0 && (
              <div
                className={
                  "ln-credit-diamonds" + (blocked ? " ln-credit-blocked" : "")
                }
                aria-hidden="true"
              >
                {Array.from({ length: total }, (_, i) => (
                  <span
                    key={i}
                    className={
                      !blocked && i < Math.min(available, total)
                        ? "ln-credit-filled"
                        : ""
                    }
                  />
                ))}
              </div>
            )}
          </>
        )}
        {!staff && (
          <>
            <p className="ln-profile-muted">{ADMIN_PAYMENT_HELP}</p>
            <SupportLink uid={uid} role={role} />
          </>
        )}
      </div>
    </div>
  );
}
export function ProfileScreen({
  uid,
  profile,
  email,
  onProfileName,
  onLogout,
  logoutBusy,
  logoutError,
}: {
  uid: string;
  profile: Profile;
  email: string;
  onProfileName: (name: string) => void;
  onLogout: () => void;
  logoutBusy: boolean;
  logoutError: string;
}) {
  const scope = { uid, role: profile.role };
  const staff = isStaff(profile.role);
  const characters = useCharacters(scope),
    reservations = useReservations(scope),
    missions = useMissions(scope, staff),
    credits = useCredits(scope, !staff),
    subscription = useSubscription(scope, !staff);
  const termsOn = !!useTermsAccess(scope),
    supportOn = useFeature(scope, "support");
  const sub = subscription.data ?? undefined;
  const wallet = (credits.data as Credit[] | undefined)?.find(
    (x) => x.owner_id === uid,
  );
  const stats = [
    [
      (characters.data as Char[] | undefined)?.filter((x) => x.owner_id === uid)
        .length,
      "personagem",
      "personagens",
    ],
    [
      (reservations.data as Reservation[] | undefined)?.filter(
        (x) => x.owner_id === uid && x.status === "attended",
      ).length,
      "missão jogada",
      "missões jogadas",
    ],
    ...(staff
      ? [
          [
            (missions.data as Mission[] | undefined)?.filter(
              (x) => x.gm_id === uid && x.status === "closed",
            ).length,
            "mestrada",
            "mestradas",
          ],
        ]
      : []),
  ] as [number | undefined, string, string][];
  const { mode, change } = useMode();
  const toast = useToast();
  const client = useQueryClient();
  const [name, setName] = useState(profile.display_name),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => setName(profile.display_name), [profile.display_name]);
  const hash = useLocation().hash;
  useEffect(() => {
    if (hash)
      document
        .getElementById(hash.slice(1))
        ?.scrollIntoView({ block: "start" });
  }, [hash]);
  const validName = name.trim().length >= 1 && name.trim().length <= 80;
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!supabase || busy || !validName) return;
    setBusy(true);
    setError("");
    try {
      const trimmed = name.trim();
      const result = await supabase
        .from("profiles")
        .update({ display_name: trimmed })
        .eq("id", uid)
        .select("display_name")
        .single();
      if (result.error || !result.data?.display_name)
        throw new Error("Não foi possível salvar seu nome. Tente novamente.");
      onProfileName(result.data.display_name);
      setName(result.data.display_name);
      void client.invalidateQueries({
        queryKey: ["guild-master-names", uid, profile.role],
      });
      void client.invalidateQueries({
        queryKey: ["guild", uid, profile.role, "members"],
      });
      toast({ message: "Nome de exibição salvo." });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Não foi possível salvar o nome.",
      );
    } finally {
      setBusy(false);
    }
  }
  const sections = [
    ["identidade", "Identidade"],
    ["seguranca", "Segurança"],
    ["assinatura", "Assinatura"],
    ...(termsOn ? [["regras", "Regras e privacidade"]] : []),
    ...(supportOn ? [["suporte", "Suporte"]] : []),
    ...(staff ? [["papeis", "Seus papéis"]] : []),
  ];
  return (
    <section className="ln-r2 ln-profile" aria-label="Seu registro na Guilda">
      <SubscriptionNotice
        uid={uid}
        role={profile.role}
        status={subscriptionStatus(profile.role, sub)}
        ready={subscription.isSuccess}
        link={false}
      />
      <header className="ln-profile-heading">
        <h1>Seu registro na Guilda</h1>
        <p>Nome, segurança da conta, assinatura e papéis.</p>
      </header>
      <div className="ln-profile-grid">
        <aside className="ln-profile-sidebar">
          <div className="ln-profile-summary">
            <div className="ln-profile-person">
              <span className="ln-profile-medallion" aria-hidden="true">
                {profile.display_name.trim().charAt(0).toUpperCase() || "A"}
              </span>
              <div>
                <h2>{profile.display_name}</h2>
                {profile.created_at && (
                  <p>Membro da Guilda desde {dateMonth(profile.created_at)}</p>
                )}
                <div className="ln-profile-roles">
                  <span>Jogador</span>
                  {staff && <span>{roleNames[profile.role]}</span>}
                </div>
              </div>
            </div>
            <div className="ln-profile-stats">
              {stats.map(([count, singular, many]) => (
                <div key={many}>
                  <strong>{count ?? "—"}</strong>
                  <small>{plural(count ?? 0, singular, many)}</small>
                </div>
              ))}
            </div>
            <nav className="ln-profile-nav" aria-label="Seções do perfil">
              {sections.map(([id, text]) => (
                <a key={id} href={"#" + id}>
                  {text}
                </a>
              ))}
            </nav>
          </div>
          <div className="ln-profile-signout">
            <Button onClick={onLogout} disabled={logoutBusy}>
              {logoutBusy ? "Saindo…" : "Sair da conta"}
            </Button>
            {logoutError && <Notice alert>{logoutError}</Notice>}
          </div>
        </aside>
        <Section id="identidade" title="Identidade">
          <form onSubmit={save} className="ln-identity-form">
            <label htmlFor="display-name">Nome de exibição</label>
            <div className="ln-identity-row">
              <input
                id="display-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                required
                aria-describedby="name-help"
              />
              <Button
                variant="primary"
                type="submit"
                disabled={busy || !validName}
                reason={busy ? "Salvando…" : "Informe de 1 a 80 caracteres."}
              >
                Salvar
              </Button>
            </div>
            <p id="name-help">
              É como mestres e jogadores veem você nos contratos e na mesa. De 1
              a 80 caracteres.
            </p>
            {error && <Notice alert>{error}</Notice>}
          </form>
          <div className="ln-profile-email">
            <div>
              <span>E-mail de acesso</span>
              <p>{email || "Não informado"}</p>
            </div>
            <small>Para trocar o e-mail, fale com a administração.</small>
            <SupportLink uid={uid} role={profile.role} />
          </div>
        </Section>
        <Section id="seguranca" title="Segurança">
          <AccountSecurity />
        </Section>
        <Section id="assinatura" title="Assinatura">
          <SubscriptionCard
            uid={uid}
            role={profile.role}
            staff={staff}
            subscription={sub}
            wallet={wallet}
            loading={subscription.isPending || credits.isPending}
            error={subscription.isError || credits.isError}
          />
        </Section>
        {termsOn && (
          <Section id="regras" title="Regras e privacidade">
            <ProfileTerms uid={uid} role={profile.role} />
          </Section>
        )}
        {supportOn && (
          <Section id="suporte" title="Suporte">
            <p>
              Dúvida, problema ou pedido? Abra um chamado e acompanhe a resposta
              da administração.
            </p>
            <Link className="ln-r3-link" to={supportPath(profile.role)}>
              Abrir o suporte →
            </Link>
          </Section>
        )}
        {staff && (
          <Section id="papeis" title="Seus papéis">
            <p>
              Você é{" "}
              <strong>
                jogador e {roleNames[profile.role].toLocaleLowerCase("pt-BR")}
              </strong>
              . O modo escolhido muda o menu e as ações; seus personagens e
              contratos são os mesmos nos dois.
            </p>
            <div className="ln-profile-mode-cards">
              {(["player", "master"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => change(m)}
                >
                  <strong>
                    {m === "player" ? "Modo jogador" : "Modo mestre"}
                  </strong>
                  <span>
                    {m === "player"
                      ? "Reserva contratos, cuida dos personagens, usa o Mercado."
                      : "Publica contratos, revisa fichas, abre e encerra mesas."}
                  </span>
                  <small>
                    {mode === m ? "Em uso agora" : "Trocar para este modo"}
                  </small>
                </button>
              ))}
            </div>
            <ul>
              <li>Você não reserva contratos que você mesmo mestra.</li>
              <li>
                Fichas dos seus personagens são revisadas por outro mestre ou
                pela administração.
              </li>
              <li>Você não dá recompensa aos seus próprios personagens.</li>
            </ul>
          </Section>
        )}
      </div>
    </section>
  );
}
