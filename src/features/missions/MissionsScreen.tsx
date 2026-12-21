import type { Profile } from "../../app/roles";
import { usePortalFeature } from "../usePortalFeature";
import {
  Art,
  Banner,
  Empty,
  Select,
  FormBox,
  Stats,
  Dialog,
  Inscription,
  ItemGlyph,
  BoardSymbol,
  BoardTree,
  BoardNode,
  MissionCard,
  type BoardBranch,
} from "../../components/portal";
import {
  peg,
  difficulty,
  bands,
  bandNames,
  categories,
  loreCats,
  sheetFields,
  sheetSections,
  reviewLabel,
  price,
  cycle,
} from "../../lib/rules";
import { fmt, money, field, n, localDate } from "../../lib/format";
import type {
  Char,
  Mission,
  Reservation,
  Item,
  Lore,
  Rumor,
  Report,
  Credit,
  Inventory,
  Member,
  Wait,
  Notice,
  Purchase,
  Event,
  Data,
} from "../../lib/types";
export function MissionsScreen({
  uid,
  profile,
  navigate,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const page: string = "missions";
  const {
    data,
    loading,
    busy,
    error,
    search,
    setSearch,
    filter,
    setFilter,
    selected,
    setSelected,
    difficultyFilter,
    setDifficultyFilter,
    bandFilter,
    setBandFilter,
    ask,
    admin,
    staff,
    act,
    char,
    open,
    wallet,
    balance,
    myMissions,
    match,
    feedback,
    picker,
    guide,
    setVtt,
  } = usePortalFeature({ page, uid, profile, navigate });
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
    const groups: BoardBranch[] = difficulty.slice(1).map((label, k) => ({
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
        : data.missions.find((m) => m.id === selected) ||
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
  return <Empty>Área restrita ou indisponível.</Empty>;
}
