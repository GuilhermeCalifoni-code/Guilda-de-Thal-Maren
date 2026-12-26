import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import type { Profile } from "../../app/roles";
import { ShellIcon } from "../../app/shell/Icon";
import {
  useCharacters,
  useMissions,
  useReservations,
  useReportCount,
  useRumors,
  useCredits,
  useMasterNames,
  useSubscription,
  useFeature,
} from "../../lib/queries";
import { formatContractDate, money, plural } from "../../lib/format";
import {
  effectiveWallet,
  isStaff,
  subscriptionStatus,
} from "../../lib/account";
import { SubscriptionNotice } from "../profile/SubscriptionNotice";
import { useActiveCharacter } from "../../lib/activeCharacter";
import { compatible } from "../../lib/contractAction";
import { nextTable, watchRoom } from "../../lib/nextTable";
import { rescheduled } from "../../lib/reschedule";
import { firstSteps, planStep } from "../../lib/firstSteps";
import { peg } from "../../lib/rules";
import { supabase } from "../../lib/supabase";
import type {
  Char,
  Mission,
  Reservation,
  Rumor,
  Credit,
} from "../../lib/types";

export function HomeScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const scope = { uid, role: profile.role };
  const characters = useCharacters(scope),
    missions = useMissions(scope),
    reservations = useReservations(scope),
    reports = useReportCount(scope),
    rumors = useRumors(scope),
    credits = useCredits(scope);
  const chars = ((characters.data || []) as Char[]).filter(
    (c) => c.owner_id === uid,
  );
  const { char } = useActiveCharacter(uid, chars);
  const activeReservations = (
    (reservations.data || []) as Reservation[]
  ).filter((r) => r.owner_id === uid && r.status === "reserved");
  const reserved = new Set(activeReservations.map((r) => r.mission_id));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const future = ((missions.data || []) as Mission[]).filter(
    (m) => m.status === "open" && new Date(m.starts_at).getTime() > now,
  );
  const table = nextTable((missions.data || []) as Mission[], reserved, now),
    next = table?.mission,
    moved =
      next &&
      rescheduled(
        next,
        (missions.data || []) as Mission[],
        reserved,
        uid,
        true,
        now,
      );
  const room = useQuery({
    queryKey: ["guild-room-state", uid, next?.id],
    enabled: !!supabase && !!next,
    queryFn: async () => {
      if (!supabase || !next) return null;
      const result = await supabase.rpc("guild_vtt", {
        a: "state",
        b: { mission_id: next.id, mode: "player" },
      });
      if (result.error) throw new Error(result.error.message);
      return result.data as { open: boolean };
    },
    staleTime: 30000,
    refetchInterval: next && watchRoom(next, now) ? 30000 : false,
    retry: false,
  });
  const masterNames = useMasterNames(scope);
  const subscription = useSubscription(scope, !isStaff(profile.role));
  const plan = subscriptionStatus(profile.role, subscription.data ?? undefined);
  const noPlan =
    !isStaff(profile.role) && subscription.isSuccess && plan !== "active";
  const support = useFeature(scope, "support", noPlan);
  const upcomingHours = next
    ? Math.max(0, Math.floor((Date.parse(next.starts_at) - now) / 3600000))
    : 0;
  // Sem personagem não há nível a comparar: conta o que o mural tem aberto.
  const openCount = future.filter(
    (m) =>
      (!char || compatible(m, char)) &&
      m.gm_id !== uid &&
      m.booked < m.capacity &&
      !reserved.has(m.id),
  ).length;
  const wallet = effectiveWallet(
    profile.role,
    ((credits.data || []) as Credit[]).find((c) => c.owner_id === uid),
    uid,
  );
  const balance = wallet?.balance ?? 0;
  const reportCount = reports.data ?? 0;
  const rumorCount = ((rumors.data || []) as Rumor[]).filter(
    (r) => r.status === "Rumor",
  ).length;
  const nextPeg = char ? (peg[char.level] ?? peg.at(-1) ?? 0) : 0;
  const priorPeg = char ? (peg[Math.max(0, char.level - 1)] ?? 0) : 0;
  const progress = char
    ? Math.min(
        1,
        Math.max(0, (char.peg - priorPeg) / Math.max(1, nextPeg - priorPeg)),
      )
    : 0;
  const dataQueries = [
    characters,
    missions,
    reservations,
    reports,
    rumors,
    credits,
  ];
  const loading = dataQueries.some((q) => q.isPending);
  const error = dataQueries.some((q) => q.isError);
  // Sem dados, a tela não afirma nada: nem "crie seu primeiro", nem "nenhum".
  const live = (
    text: string,
    ...queries: { data: unknown; isError: boolean }[]
  ) =>
    queries.some((q) => q.isError && q.data === undefined)
      ? "Não foi possível consultar"
      : queries.some((q) => q.data === undefined)
        ? "Consultando…"
        : text;
  // Só com tudo lido: quem já joga não pode ver "primeiros passos" por uma falha.
  const steps =
    characters.data && missions.data && reservations.data
      ? firstSteps(
          chars,
          missions.data as Mission[],
          (reservations.data as Reservation[]).filter(
            (r) => r.owner_id === uid,
          ),
          noPlan ? planStep(plan, support) : undefined,
        )
      : [];
  const step = steps.find((item) => !item.done);
  const tableUnknown =
    !next &&
    [missions, reservations].some((q) => q.isError && q.data === undefined);
  const destinations = [
    {
      id: "characters",
      name: "Personagens",
      url: "/personagens",
      live: live(
        char ? char.name + " · Nível " + char.level : "Crie seu personagem",
        characters,
      ),
    },
    {
      id: "missions",
      name: "Contratos",
      url: "/contratos",
      live: live(
        openCount === 0
          ? "Nenhum contrato aberto" + (char ? " para você" : "")
          : `${openCount} ${plural(openCount, "contrato aberto", "contratos abertos")}${char ? " para você" : ""}`,
        missions,
        characters,
        reservations,
      ),
    },
    {
      id: "archive",
      name: "Crônicas",
      url: "/cronicas",
      live: live(
        reportCount === 0
          ? "Nenhuma aventura registrada"
          : `${reportCount} ${plural(reportCount, "aventura registrada", "aventuras registradas")}`,
        reports,
      ),
    },
    {
      id: "market",
      name: "Mercado",
      url: "/mercado",
      live: live(
        char
          ? "Sua bolsa: " + money(char.gold_cp)
          : "Equipamentos e mercadorias",
        characters,
      ),
    },
    {
      id: "rumors",
      name: "Boatos",
      url: "/boatos",
      live: live(
        rumorCount === 0
          ? "Nenhum boato novo"
          : `${rumorCount} ${plural(rumorCount, "boato novo", "boatos novos")}`,
        rumors,
      ),
    },
    {
      id: "library",
      name: "Biblioteca",
      url: "/biblioteca",
      live: "Lugares, NPCs e história",
    },
  ];
  return (
    <>
      <SubscriptionNotice
        uid={uid}
        role={profile.role}
        status={plan}
        ready={subscription.isSuccess}
      />
      <section className="ln-hall" aria-label="Salão interativo da Guilda">
        <h1 className="ln-sr-only">Salão da Guilda</h1>
        <div className="ln-hall-scene" aria-hidden="true" />
        <aside className="ln-next-table" aria-label="Sua próxima mesa">
          {error && (
            <p role="alert" className="ln-hall-error">
              Não foi possível carregar todos os registros.{" "}
              <button
                className="ln-text-button"
                onClick={() => dataQueries.forEach((q) => void q.refetch())}
              >
                Tentar novamente
              </button>
            </p>
          )}
          {loading && !next ? (
            <p role="status">Consultando registros…</p>
          ) : next ? (
            <>
              <p className="ln-panel-kicker">
                <ShellIcon name="clock" size={16} />{" "}
                {table?.phase === "ongoing"
                  ? "Sua mesa · em andamento"
                  : table?.phase === "awaiting"
                    ? "Sua última mesa · aguardando encerramento"
                    : `Sua próxima mesa · em ${upcomingHours < 24 ? "" : Math.floor(upcomingHours / 24) + "d "}${upcomingHours % 24}h`}
              </p>
              <h2>{next.title}</h2>
              <p className="ln-next-meta">
                <ShellIcon name="calendar" size={17} />
                {formatContractDate(next.starts_at)} (horário de Brasília)
              </p>
              {moved && (
                <div className="ln-next-moved">
                  <p>
                    <strong>Remarcado</strong> · antes era {moved.from}
                  </p>
                  <p className="ln-next-reason">Motivo: {moved.reason}</p>
                  {moved.clash && (
                    <p className="ln-rescheduled-clash">
                      Atenção: a nova data bate com outra mesa sua.
                    </p>
                  )}
                </div>
              )}
              <p className="ln-next-meta">
                <ShellIcon name="characters" size={17} />
                {next.gm_id === uid
                  ? profile.display_name
                  : masterNames.data?.find((m) => m.id === next.gm_id)
                      ?.display_name || "Mestre da Guilda"}
              </p>
              <Link
                className="ln-primary-link"
                to={
                  room.data?.open
                    ? "/mesa/" + encodeURIComponent(next.id)
                    : "/contratos/" + encodeURIComponent(next.id)
                }
              >
                {room.data?.open ? "Entrar na mesa" : "Ver contrato"}{" "}
                <ShellIcon name="arrow" size={18} />
              </Link>
            </>
          ) : step ? (
            <>
              <p className="ln-panel-kicker">
                <ShellIcon name="characters" size={16} /> Primeiros passos
              </p>
              <h2>Sua entrada na Guilda</h2>
              <ol className="ln-first-steps">
                {steps.map((item) => (
                  <li
                    key={item.title}
                    className={item.done ? "ln-step-done" : undefined}
                    aria-current={item === step ? "step" : undefined}
                  >
                    {item.title}
                    {item.done && <span className="ln-sr-only"> (feito)</span>}
                  </li>
                ))}
              </ol>
              <Link className="ln-primary-link" to={step.to}>
                {step.action} <ShellIcon name="arrow" size={18} />
              </Link>
              <Link className="ln-steps-help" to="/como-funciona">
                Como funciona a Guilda
              </Link>
            </>
          ) : (
            <>
              <p className="ln-panel-kicker">
                <ShellIcon name="clock" size={16} /> Sua próxima mesa
              </p>
              <h2>
                {tableUnknown
                  ? "Agenda indisponível no momento"
                  : "Nenhuma mesa marcada"}
              </h2>
              <Link className="ln-primary-link" to="/contratos">
                Ver contratos <ShellIcon name="arrow" size={18} />
              </Link>
            </>
          )}
        </aside>
        <div className="ln-hall-places" aria-label="Locais da Guilda">
          {destinations.map((d) => (
            <Link key={d.id} to={d.url} className={"ln-place ln-place-" + d.id}>
              <span className="ln-emblem">
                <ShellIcon name={d.id} size={24} />
              </span>
              <span className="ln-place-plaque">
                <strong>{d.name}</strong>
                <small>{d.live}</small>
              </span>
            </Link>
          ))}
        </div>
        {characters.isError && !characters.data ? (
          <button
            type="button"
            className="ln-character-pill"
            onClick={() => void characters.refetch()}
          >
            <span className="ln-peg-ring" aria-hidden="true">
              !
            </span>
            <span>
              <strong>Não foi possível carregar seus personagens</strong>
              <small>Tentar novamente</small>
            </span>
          </button>
        ) : (
          <Link
            className="ln-character-pill"
            to={
              char
                ? "/personagens/" + encodeURIComponent(char.id)
                : "/personagens"
            }
          >
            <span className="ln-peg-ring">
              <svg
                width="48"
                height="48"
                viewBox="0 0 48 48"
                aria-hidden="true"
              >
                <circle
                  cx="24"
                  cy="24"
                  r="20"
                  stroke="var(--ln-line-strong)"
                  fill="none"
                  strokeWidth="3"
                />
                <circle
                  cx="24"
                  cy="24"
                  r="20"
                  stroke="var(--ln-brass)"
                  fill="none"
                  strokeWidth="3"
                  pathLength="100"
                  strokeDasharray={progress * 100 + " 100"}
                  transform="rotate(-90 24 24)"
                  strokeLinecap="round"
                />
              </svg>
              <span>{char ? char.level : characters.data ? "+" : "…"}</span>
            </span>
            <span>
              <strong>
                {char
                  ? char.name
                  : characters.data
                    ? "Crie seu primeiro personagem"
                    : "Consultando personagens…"}
              </strong>
              {char && (
                <small>
                  {char.peg}/{nextPeg} PEG · {money(char.gold_cp)}
                  {wallet?.unlimited
                    ? " · Créditos ilimitados"
                    : credits.data
                      ? ` · ${balance} ${plural(balance, "crédito", "créditos")}`
                      : ""}
                </small>
              )}
            </span>
            <ShellIcon name="arrow" size={18} />
          </Link>
        )}
      </section>
    </>
  );
}
