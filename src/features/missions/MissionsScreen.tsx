import { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { attendanceText } from "../../lib/attendance";
import type { Profile } from "../../app/roles";
import { selectedRouteId } from "../../app/routes";
import {
  usePortalData,
  useReports,
  useMasterNames,
  useSubscription,
} from "../../lib/queries";
import { guildRpc, invalidateAction } from "../../lib/rpc";
import { supabase } from "../../lib/supabase";
import { useActiveCharacter } from "../../lib/activeCharacter";
import {
  getContractAction,
  contractStatus,
  compatible,
  type ContractAction,
} from "../../lib/contractAction";
import {
  formatContractDate,
  formatPastDate,
  money,
  plural,
} from "../../lib/format";
import { difficulty, bands, bandNames } from "../../lib/rules";
import type { Mission, Reservation, Report, Wait } from "../../lib/types";
import { ShellIcon } from "../../app/shell/Icon";
import { BoardSymbol } from "../../components/portal";
import {
  Button,
  Card,
  Chips,
  ConfirmDialog,
  EmptyState,
  Notice,
  StatusBadge,
  StickyActionBar,
  Skeleton,
  LoadingArea,
  states,
  type BadgeState,
} from "../../components/ui";
import { closedChapter, muralChapters } from "../../lib/muralChapters";
import {
  hasSessionLevel,
  levelRange,
  levelText,
  sheetLink,
  sheetMissing,
} from "../../lib/sessionLevel";
import { RecordError } from "../../components/ui/LanternaRecords";
import { ActiveCharacter } from "../../components/ui/ActiveCharacter";
import {
  effectiveWallet,
  isStaff,
  subscriptionStatus,
} from "../../lib/account";
import { SubscriptionNotice } from "../profile/SubscriptionNotice";
const filters = ["Para mim", "Minhas reservas", "Todos", "Encerrados"] as const;
/** Marco da trilha: o símbolo da dificuldade. */
function Mark({ m }: { m: Mission }) {
  return (
    <span className={"ln-cover-glyph ln-difficulty-" + m.difficulty}>
      <BoardSymbol
        name={
          ["compass", "shield", "swords", "skull"][m.difficulty - 1] || "scroll"
        }
      />
    </span>
  );
}
export function MissionsScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const scope = { uid, role: profile.role },
    client = useQueryClient(),
    location = useLocation(),
    router = useNavigate();
  const {
    data,
    loading,
    error: queryError,
    refresh,
  } = usePortalData("missions", uid, profile.role);
  const reports = useReports(scope);
  const chars = data.characters.filter((c) => c.owner_id === uid);
  const { char, select } = useActiveCharacter(uid, chars);
  const staff = isStaff(profile.role);
  const subscription = useSubscription(scope, !staff);
  const status = subscriptionStatus(
    profile.role,
    subscription.data ?? undefined,
  );
  const wallet = effectiveWallet(
    profile.role,
    data.credits.find((c) => c.owner_id === uid),
    uid,
  );
  const [filter, setFilter] = useState<string>("Para mim"),
    [search, setSearch] = useState(""),
    [filtersOpen, setFiltersOpen] = useState(false),
    [diff, setDiff] = useState(""),
    [band, setBand] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [confirm, setConfirm] = useState<{
      title: string;
      content: string;
      run: () => void;
    } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const reservations = data.reservations.filter((r) => r.owner_id === uid);
  const waitlist = data.waitlist.filter(
    (w) => w.owner_id === uid && w.status === "waiting",
  );
  const resFor = (id: string) =>
    reservations.find((r) => r.mission_id === id && r.status === "reserved") ||
    reservations.find(
      (r) => r.mission_id === id && ["attended", "absent"].includes(r.status),
    );
  const waitFor = (id: string) => waitlist.find((w) => w.mission_id === id);
  const current = data.missions.find(
    (m) => m.id === selectedRouteId(location.pathname),
  );
  useEffect(() => {
    if (window.matchMedia("(max-width: 959px)").matches)
      window.scrollTo({ top: 0, behavior: "instant" });
  }, [location.pathname]);
  const missing =
    current || loading || !selectedRouteId(location.pathname)
      ? null
      : queryError
        ? {
            title: "Contrato indisponível no momento",
            text: "Não conseguimos consultar o mural. Tente novamente em instantes.",
          }
        : {
            title: "Contrato não encontrado",
            text: "Este contrato saiu do mural ou o endereço está incorreto.",
          };
  const reservation = current ? resFor(current.id) : undefined,
    waiting = current ? waitFor(current.id) : undefined;
  const room = useQuery({
    queryKey: ["guild-room-state", uid, current?.id],
    enabled:
      !!supabase &&
      !!current &&
      current.status === "open" &&
      reservation?.status === "reserved",
    queryFn: async () => {
      if (!supabase || !current) return null;
      const result = await supabase.rpc("guild_vtt", {
        a: "state",
        b: { mission_id: current.id, mode: "player" },
      });
      if (result.error) throw new Error(result.error.message);
      return result.data as { open: boolean };
    },
    staleTime: 30000,
    refetchInterval: 30000,
    retry: false,
  });
  const masterNames = useMasterNames(scope);
  const visible = data.missions.filter((m) => {
    const future = m.status === "open" && Date.parse(m.starts_at) > now,
      r = resFor(m.id),
      w = waitFor(m.id);
    if (
      filter === "Para mim" &&
      !(future && compatible(m, char) && r?.status !== "reserved")
    )
      return false;
    if (
      filter === "Minhas reservas" &&
      !(m.status === "open" && (r?.status === "reserved" || !!w))
    )
      return false;
    if (filter === "Todos" && !future) return false;
    if (filter === "Encerrados" && !["closed", "canceled"].includes(m.status))
      return false;
    return (
      (!diff || String(m.difficulty) === diff) &&
      (!band || String(m.band) === band) &&
      (m.title + " " + m.description + " " + m.theme)
        .toLocaleLowerCase("pt-BR")
        .includes(search.toLocaleLowerCase("pt-BR"))
    );
  });
  async function act(
    action: string,
    body: Record<string, unknown>,
    message: string,
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await guildRpc(action, body);
      await invalidateAction(client, uid, profile.role, action);
      setNotice(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir.");
      // A recusa costuma indicar dados velhos na tela (vaga, crédito, fila).
      await invalidateAction(client, uid, profile.role, action);
    } finally {
      setBusy(false);
    }
  }
  const action = current
    ? getContractAction({
        mission: current,
        uid,
        staff,
        subscription: status,
        subscriptionReady: staff || subscription.isSuccess,
        character: char,
        wallet,
        reservation,
        wait: waiting,
        roomOpen: room.data?.open,
        now,
      })
    : null;
  function perform(a: ContractAction, m: Mission, r?: Reservation, w?: Wait) {
    if (a.kind === "reserve" && char) {
      setConfirm({
        title: "Aceitar contrato",
        content:
          char.name +
          " será inscrito em " +
          m.title +
          ". " +
          (wallet?.unlimited
            ? "Créditos ilimitados. Nenhum crédito será consumido."
            : "Será consumido um crédito do ciclo atual."),
        run: () =>
          void act(
            "reserve",
            { mission_id: m.id, character_id: char.id },
            "Seu nome foi inscrito no contrato.",
          ),
      });
    } else if (a.kind === "cancel" && r) {
      setConfirm({
        title: "Cancelar reserva",
        content:
          r.spent === false
            ? "Seu nome será retirado do contrato. Nenhum crédito foi consumido. O cancelamento é permitido até 48 horas antes."
            : "Seu nome será retirado do contrato. O crédito gasto será restituído se pertencer ao ciclo atual. O cancelamento é permitido até 48 horas antes.",
        run: () =>
          void act(
            "cancel",
            { reservation_id: r.id },
            r.spent === false
              ? "Reserva de cortesia cancelada."
              : "Reserva cancelada. Crédito devolvido se pertencente ao ciclo atual.",
          ),
      });
    } else if (a.kind === "wait_join" && char)
      void act(
        "wait_join",
        { mission_id: m.id, character_id: char.id },
        "Nome inscrito na lista de espera. Nenhum crédito foi consumido.",
      );
    else if (a.kind === "wait_leave" && w)
      void act(
        "wait_leave",
        { id: w.id },
        "Seu nome foi retirado da lista de espera.",
      );
  }
  const masterName =
    current?.gm_id === uid
      ? profile.display_name
      : masterNames.data?.find((m) => m.id === current?.gm_id)?.display_name ||
        "Mestre da Guilda";
  const report = (reports.data || ([] as Report[])).find(
    (r: Report) => r.mission_id === current?.id,
  ) as Report | undefined;
  const when = (m: Mission) =>
    m.status === "open"
      ? formatContractDate(m.starts_at)
      : formatPastDate(m.starts_at);
  const slotText = (m: Mission) => {
    const n = Math.max(0, m.capacity - m.booked);
    return n === 0 ? "Nenhuma vaga" : n + " " + plural(n, "vaga", "vagas");
  };
  /** O nível só importa enquanto ainda daria para reservar. */
  const levelOut = (m: Mission, state: string) =>
    ["open", "full"].includes(state) && !!char && !compatible(m, char);
  const cardState = (m: Mission): { state: BadgeState; text: string } => {
    const raw = contractStatus(m, resFor(m.id), waitFor(m.id), now);
    const state: BadgeState =
      m.gm_id === uid && m.status === "open"
        ? "own"
        : !staff &&
            subscription.isSuccess &&
            status !== "active" &&
            ["open", "full"].includes(raw)
          ? "inactive"
          : levelOut(m, raw)
            ? "level"
            : raw;
    return {
      state,
      text:
        state === "level"
          ? "Fora do nível de " + char?.name + " · " + slotText(m)
          : state === "full"
            ? states.full + " · lista de espera aberta"
            : state === "open"
              ? states.open + " · " + slotText(m)
              : states[state],
    };
  };
  const chapters =
    filter === "Encerrados"
      ? closedChapter(visible)
      : muralChapters(visible, now);
  // O servidor antigo não exige a ficha, e então a tela também não.
  const missingSheet =
    char && data.missions.some(hasSessionLevel) ? sheetMissing(char) : "";
  const noneForHero =
    !!char && filter === "Para mim" && !search && !diff && !band;
  const actionView = (a: ContractAction, m: Mission) => (
    <div className="ln-contract-action">
      {a.kind === "link" && a.to ? (
        <Link
          className={"ln-ui-button ln-ui-" + (a.variant || "primary")}
          to={a.to}
        >
          {a.label}
        </Link>
      ) : (
        a.kind !== "none" && (
          <Button
            variant={a.variant || "primary"}
            disabled={busy || a.kind === "disabled"}
            reason={busy ? "Aguarde a conclusão da operação." : a.legend}
            onClick={() => perform(a, m, reservation, waiting)}
          >
            {a.label}
          </Button>
        )
      )}
      {a.canLeaveWait && (
        <Button
          disabled={busy}
          onClick={() =>
            perform({ ...a, kind: "wait_leave" }, m, reservation, waiting)
          }
        >
          Sair da lista de espera
        </Button>
      )}
      {a.legend && a.kind !== "disabled" && !busy && <small>{a.legend}</small>}
      {a.status === "own" && staff && (
        <Link className="ln-r3-link ln-own-link" to="/mestres">
          Abrir no modo mestre →
        </Link>
      )}
    </div>
  );
  return (
    <section
      className={
        "ln-r2 ln-contracts" +
        (selectedRouteId(location.pathname) ? " ln-contract-has-detail" : "")
      }
      aria-label="Contratos"
    >
      <SubscriptionNotice
        role={profile.role}
        status={status}
        ready={subscription.isSuccess}
      />
      {subscription.isError && !staff && (
        <Notice alert>
          Não foi possível consultar a assinatura.{" "}
          <button
            className="ln-text-button"
            onClick={() => void subscription.refetch()}
          >
            Tentar novamente
          </button>
        </Notice>
      )}
      {selectedRouteId(location.pathname) && (
        // No celular o detalhe esconde a lista, e com ela o título da página.
        <h1 className="ln-sr-only ln-contract-mobile-title">Contratos</h1>
      )}
      <div className="ln-contract-list-region">
        <header className="ln-r2-pagehead">
          <div>
            <h1>Contratos</h1>
            <p>Encontre sua próxima aventura.</p>
          </div>
          <ActiveCharacter
            char={char}
            chars={chars}
            select={select}
            wallet={wallet}
          />
        </header>
        {char && missingSheet && (
          <aside className="ln-mural-notice" aria-label="Ficha incompleta">
            <strong>Falta pouco para {char.name} partir</strong>
            <p>
              Preencha {missingSheet} na ficha para reservar. Não é preciso
              esperar a aprovação.
            </p>
            <Link to={sheetLink(char)}>Preencher os PV de {char.name}</Link>
          </aside>
        )}
      </div>
      {error && <Notice alert>{error}</Notice>}
      {queryError && (
        <RecordError error={queryError} retry={() => void refresh()} />
      )}
      {notice && <Notice>{notice}</Notice>}
      {loading && visible.length > 0 && (
        <p className="portal-loading" role="status">
          Consultando registros da Guilda…
        </p>
      )}
      <div className="ln-contract-layout">
        <div className="ln-contract-list-region">
          <div className="ln-contract-filterbar">
            <input
              type="search"
              aria-label="Buscar contratos"
              placeholder="Buscar contratos…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Button
              onClick={() => setFiltersOpen(!filtersOpen)}
              aria-expanded={filtersOpen}
            >
              Filtros{diff || band ? " •" : ""}
            </Button>
          </div>
          {filtersOpen && (
            <Card className="ln-contract-filters">
              <label>
                Dificuldade
                <select value={diff} onChange={(e) => setDiff(e.target.value)}>
                  <option value="">Todas</option>
                  {difficulty.slice(1).map((d, i) => (
                    <option value={i + 1} key={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Faixa de nível
                <select value={band} onChange={(e) => setBand(e.target.value)}>
                  <option value="">Todas</option>
                  {bands.map((b, i) => (
                    <option key={b} value={b}>
                      {b}–{b + 3} · {bandNames[i]}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                variant="ghost"
                onClick={() => {
                  setDiff("");
                  setBand("");
                }}
              >
                Limpar filtros
              </Button>
            </Card>
          )}
          <Chips
            items={filters}
            value={filter}
            onChange={setFilter}
            label="Situação dos contratos"
          />
          <p className="ln-result-count" role="status">
            {visible.length
              ? visible.length +
                " " +
                plural(visible.length, "contrato", "contratos")
              : !loading && !queryError && "Nenhum contrato"}
          </p>
          {loading && !visible.length && (
            <LoadingArea>
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} variant="list" />
              ))}
            </LoadingArea>
          )}
          {chapters.map((chapter, i) => (
            <section
              className="ln-mural-chapter"
              aria-labelledby={"mural-chapter-" + i}
              key={chapter.title}
            >
              <h2 id={"mural-chapter-" + i}>
                {chapter.title}{" "}
                <small>
                  {chapter.missions.length}{" "}
                  {plural(chapter.missions.length, "contrato", "contratos")}
                </small>
              </h2>
              <ul className="ln-contract-grid">
                {chapter.missions.map((m) => {
                  const { state, text } = cardState(m),
                    id = (part: string) => `mural-${part}-${m.id}`;
                  return (
                    <li key={m.id}>
                      <Link
                        to={"/contratos/" + encodeURIComponent(m.id)}
                        className={
                          "ln-contract-card" +
                          (current?.id === m.id ? " ln-contract-selected" : "")
                        }
                        aria-current={current?.id === m.id ? "page" : undefined}
                        aria-labelledby={id("title")}
                        aria-describedby={["when", "facts", "state"]
                          .map(id)
                          .join(" ")}
                      >
                        <Mark m={m} />
                        <div className="ln-mural-text">
                          <span className="ln-mural-when" id={id("when")}>
                            {when(m)}
                          </span>
                          <h3 id={id("title")}>{m.title}</h3>
                          {m.description && (
                            <p className="ln-mural-hook">{m.description}</p>
                          )}
                          <span className="ln-mural-facts" id={id("facts")}>
                            {levelText(m)} · {difficulty[m.difficulty]} ·{" "}
                            {m.difficulty} PEG
                          </span>
                          <span
                            className={"ln-ui-badge ln-ui-state-" + state}
                            id={id("state")}
                          >
                            {text}
                          </span>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {!visible.length && !loading && !queryError && (
            <EmptyState
              title={
                noneForHero
                  ? "Nenhuma jornada para " + char.name + " agora"
                  : "Nenhum contrato nesta seleção"
              }
            >
              <p>
                {noneForHero
                  ? `Quando um mestre publicar um contrato que aceite o nível ${char.level}, ele aparece aqui.`
                  : !char && filter === "Para mim"
                    ? "Escolha ou crie um personagem para encontrar contratos compatíveis."
                    : "Experimente outra busca ou filtro."}
              </p>
              <Button
                onClick={() => {
                  setFilter("Todos");
                  setSearch("");
                  setDiff("");
                  setBand("");
                }}
              >
                Ver todos os contratos
              </Button>
            </EmptyState>
          )}
        </div>
        <aside
          className="ln-contract-detail-region"
          aria-label="Detalhe do contrato"
        >
          {current && action ? (
            <article className="ln-contract-detail">
              <Link className="ln-detail-back" to="/contratos">
                ← Contratos
              </Link>
              <div className="ln-contract-cover ln-contract-cover-large">
                <div className="ln-mural-rule">
                  <Mark m={current} />
                </div>
                <span>{current.theme || "Expedição"}</span>
              </div>
              <div className="ln-contract-detail-body">
                <StatusBadge
                  state={
                    levelOut(current, action.status) ? "level" : action.status
                  }
                />
                <h2>{current.title}</h2>
                <section>
                  <h3 className="ln-sr-only">Sinopse</h3>
                  <p className="ln-preserve">
                    {current.description || "Sem sinopse registrada."}
                  </p>
                </section>
                <dl className="ln-contract-facts">
                  {[
                    ["Quando", when(current)],
                    [
                      "Duração",
                      current.duration_minutes +
                        " " +
                        plural(current.duration_minutes, "minuto", "minutos"),
                    ],
                    [
                      "Mestre",
                      masterName + (current.gm_id === uid ? " (você)" : ""),
                    ],
                    current.session_level == null
                      ? ["Níveis", levelRange(current).join(" a ")]
                      : [
                          "Nível da sessão",
                          current.session_level +
                            " · aceita " +
                            levelRange(current).join(" a "),
                        ],
                    [
                      "Dificuldade",
                      difficulty[current.difficulty] +
                        " · " +
                        current.difficulty +
                        " PEG",
                    ],
                    [
                      "Faixa",
                      bandNames[bands.indexOf(current.band)] ||
                        levelRange(current).join(" a "),
                    ],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
                <section>
                  <h3>Participantes</h3>
                  <div
                    className="ln-contract-seats"
                    role="img"
                    aria-label={
                      current.booked +
                      " de " +
                      current.capacity +
                      " vagas preenchidas"
                    }
                  >
                    {Array.from({ length: current.capacity }, (_, i) => (
                      <span
                        key={i}
                        className={
                          "ln-seat" +
                          (i < current.booked ? " ln-seat-filled" : "")
                        }
                        title={
                          i < current.booked ? "Vaga ocupada" : "Vaga livre"
                        }
                      >
                        {i < current.booked ? (
                          <ShellIcon name="characters" size={23} />
                        ) : (
                          <span>+</span>
                        )}
                      </span>
                    ))}
                  </div>
                  <small>
                    {slotText(current)} · {current.booked}/{current.capacity}{" "}
                    preenchidas
                  </small>
                </section>
                {action.status === "closed" && (
                  <section className="ln-contract-result">
                    <h3>Resultado</h3>
                    <p>{report?.result || "Relatório ainda não disponível."}</p>
                    {report?.narrative && (
                      <p className="ln-preserve">{report.narrative}</p>
                    )}
                    {reservation && (
                      <p>
                        {reservation.peg_awarded || reservation.gold_awarded_cp
                          ? `Recompensas recebidas: ${reservation.peg_awarded} PEG · ${money(reservation.gold_awarded_cp)}`
                          : "Sua participação: " + attendanceText(reservation)}
                      </p>
                    )}
                  </section>
                )}
                {action.status === "canceled" && (
                  <Notice alert>
                    {current.cancel_reason || "Sem motivo informado."}
                  </Notice>
                )}
                {action.status !== "canceled" &&
                  action.kind === "none" &&
                  action.legend && <Notice>{action.legend}</Notice>}
                {action.roomLink && (
                  <Link
                    className="ln-ui-button ln-ui-secondary"
                    to={action.roomLink}
                  >
                    Entrar na mesa
                  </Link>
                )}
                {action.kind !== "none" && (
                  <StickyActionBar className="ln-contract-sticky">
                    {actionView(action, current)}
                  </StickyActionBar>
                )}
                {current.hotmart_url && (
                  <a
                    href={current.hotmart_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Ver na Hotmart ↗
                  </a>
                )}
              </div>
            </article>
          ) : (
            <EmptyState
              title={missing ? missing.title : "Selecione um contrato"}
            >
              <p>
                {missing
                  ? missing.text
                  : "Consulte a sinopse, as vagas e os detalhes da próxima aventura."}
              </p>
              {missing && <Link to="/contratos">Voltar ao mural</Link>}
            </EmptyState>
          )}
        </aside>
      </div>
      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          confirm="Confirmar"
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            const run = confirm.run;
            setConfirm(null);
            run();
          }}
        >
          <p>{confirm.content}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
