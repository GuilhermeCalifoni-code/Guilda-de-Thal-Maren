import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { supabase } from "../../lib/supabase";
import "../../vtt.css";
import {
  QuickSheet,
  SheetDialog,
  type QuickCharacter,
  type FullSheet,
} from "./VttCharacterSheet";
import { VttMapArt } from "./VttMapArt";
import {
  distanceMeters,
  formatRoll,
  pollDelay,
  conditionsList,
  validDiceConfig,
  type Point,
  type Roll,
} from "../../vtt-utils.mjs";
type Token = {
  id: string;
  name: string;
  x: number;
  y: number;
  mine: boolean;
  conditions?: string[];
};
type Message = { id: string; name: string; message: string; at: string };
type Room = {
  open: boolean;
  title: string;
  tokens: Token[];
  rolls: Roll[];
  characters?: QuickCharacter[];
  chat?: Message[];
};
type Mode = "player" | "gm";
/** Sem resposta neste prazo, a mesa avisa e segue: nada fica preso esperando. */
const PATIENCE = 15000;
function answered<T>(pending: PromiseLike<T>): Promise<T> {
  let timer = 0;
  return Promise.race([
    pending,
    new Promise<never>((_, reject) => {
      timer = window.setTimeout(
        () =>
          reject(
            new Error(
              "A mesa demorou a responder. Confira antes de repetir a ação.",
            ),
          ),
        PATIENCE,
      );
    }),
  ]).finally(() => window.clearTimeout(timer));
}
type DiceMode = "normal" | "advantage" | "disadvantage";
export function GuildVtt({
  missionId,
  mode,
  onExit,
}: {
  missionId: string;
  mode: Mode;
  onExit: () => void;
}) {
  const [room, setRoom] = useState<Room | null>(null),
    [selected, setSelected] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [zoom, setZoom] = useState(1),
    [grid, setGrid] = useState(true);
  const [fullSheet, setFullSheet] = useState<FullSheet | null>(null),
    [sheetTab, setSheetTab] = useState("Combate"),
    [tool, setTool] = useState<"move" | "measure">("move"),
    [start, setStart] = useState<Point | null>(null),
    [end, setEnd] = useState<Point | null>(null);
  const [panel, setPanel] = useState<"dice" | "chat">("dice"),
    [draft, setDraft] = useState(""),
    [count, setCount] = useState("1"),
    [modifier, setModifier] = useState("0"),
    [rollMode, setRollMode] = useState<DiceMode>("normal");
  const [conditionsOpen, setConditionsOpen] = useState(false),
    [mobilePanel, setMobilePanel] = useState<"map" | "sheet" | "tools">("map");
  const alive = useRef(true),
    polling = useRef(false),
    actionPending = useRef(false),
    // Ações na fila ou em curso. Uma leitura que cruzou com elas já nasceu velha.
    pendingActions = useRef(0),
    epoch = useRef(0),
    tail = useRef<Promise<unknown>>(Promise.resolve()),
    lastRoom = useRef(""),
    // Aviso de ação recusada: a leitura seguinte não o apaga antes de dar tempo de ler.
    warnedAt = useRef(0),
    pace = useRef({ open: false, failed: false, changedAt: 0 });
  // Destino de cada token que o servidor ainda não confirmou: o mapa já o mostra lá.
  const [moving, setMoving] = useState<Record<string, Point>>({}),
    wanted = useRef(new Map<string, Point>());
  const showRoom = useCallback((next: Room) => {
    const text = JSON.stringify(next);
    pace.current.open = next.open;
    if (text === lastRoom.current) return;
    lastRoom.current = text;
    pace.current.changedAt = Date.now();
    setRoom(next);
    if (!next.open) setFullSheet(null);
  }, []);
  const call = useCallback(
    async (action: string, extra: Record<string, unknown>) => {
      const started = epoch.current,
        stale = () => action === "state" && started !== epoch.current;
      try {
        const { data, error } = await answered(
          supabase!.rpc("guild_vtt", {
            a: action,
            b: { mission_id: missionId, mode, ...extra },
          }),
        );
        if (!alive.current || stale()) return !error;
        if (error) throw error;
        pace.current.failed = false;
        if (action === "sheet") setFullSheet(data.sheet as FullSheet);
        else showRoom(data as Room);
        if (action !== "state" || Date.now() - warnedAt.current > 5000) {
          warnedAt.current = 0;
          setError("");
        }
        return true;
      } catch (e) {
        if (!alive.current || stale()) return false;
        const { message, code } = e as { message?: string; code?: string };
        setError(message || "Não foi possível acessar a mesa.");
        if (action !== "state") warnedAt.current = Date.now();
        else {
          pace.current.failed = true;
          // P0001 é recusa do servidor. Falha de rede não apaga o mapa.
          if (code === "P0001") {
            lastRoom.current = "";
            setRoom(null);
            setFullSheet(null);
          }
        }
        return false;
      }
    },
    [missionId, mode, showRoom],
  );
  /** Uma ação por vez, na ordem dos cliques. `skip` descarta a que já perdeu o sentido. */
  const enqueue = useCallback(
    (
      action: string,
      extra: Record<string, unknown>,
      skip?: () => boolean,
    ): Promise<boolean> => {
      pendingActions.current++;
      const run = tail.current.then(async () => {
        try {
          // Sair da mesa não cancela o que a pessoa já mandou fazer.
          if (skip?.()) return false;
          epoch.current++;
          return await call(action, extra);
        } finally {
          pendingActions.current--;
        }
      });
      tail.current = run;
      return run;
    },
    [call],
  );
  const request = useCallback(
    async (
      action = "state",
      extra: Record<string, unknown> = {},
    ): Promise<boolean> => {
      if (!supabase) return false;
      if (action === "state") {
        if (polling.current || pendingActions.current) return false;
        polling.current = true;
        const ok = await call(action, extra);
        polling.current = false;
        return ok;
      }
      if (actionPending.current) return false;
      actionPending.current = true;
      setBusy(true);
      const ok = await enqueue(action, extra);
      actionPending.current = false;
      if (alive.current) setBusy(false);
      return ok;
    },
    [call, enqueue],
  );
  const move = async (id: string, to: Point) => {
    if (!supabase) return;
    wanted.current.set(id, to);
    setMoving(Object.fromEntries(wanted.current));
    // Cliques seguidos: só o último destino vai ao servidor.
    await enqueue(
      "move",
      { character_id: id, ...to },
      () => wanted.current.get(id) !== to,
    );
    if (wanted.current.get(id) !== to) return;
    wanted.current.delete(id);
    if (alive.current) setMoving(Object.fromEntries(wanted.current));
  };
  useEffect(() => {
    alive.current = true;
    let timer = 0,
      stopped = false;
    const next = () => {
      if (!stopped)
        timer = window.setTimeout(tick, pollDelay(pace.current, Date.now()));
    };
    const tick = async () => {
      if (!document.hidden) await request();
      next();
    };
    void tick();
    const resume = () => {
      if (!document.hidden) void request();
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      stopped = true;
      alive.current = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [request]);
  const gm = mode === "gm",
    tokens =
      room?.tokens.map((t) => (moving[t.id] ? { ...t, ...moving[t.id] } : t)) ||
      [],
    movable = tokens.filter((t) => gm || t.mine),
    active = movable.find((t) => t.id === selected) || movable[0];
  const quick =
    room?.characters?.find((c) => c.id === active?.id) || room?.characters?.[0];
  const openSheet = (tab: string) => {
    if (!quick) return;
    setSheetTab(tab);
    void request("sheet", { character_id: quick.id });
  };
  const clickCell = (x: number, y: number) => {
    if (tool === "measure") {
      const p = { x, y };
      if (!start || end) {
        setStart(p);
        setEnd(null);
      } else setEnd(p);
      return;
    }
    if (active && room?.open && (active.x !== x || active.y !== y))
      void move(active.id, { x, y });
  };
  const changeTool = (next: "move" | "measure") => {
    setTool(next);
    setStart(null);
    setEnd(null);
  };
  const roll = (sides: number) => {
    const config = {
      sides,
      count: Number(count),
      modifier: Number(modifier),
      roll_mode: rollMode,
    };
    if (count.trim() && modifier.trim() && validDiceConfig(config))
      void request("roll", config);
  };
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const msg = draft.trim();
    if (!msg || msg.length > 300 || busy) return;
    if (await request("chat", { message: msg }))
      setDraft((old) => (old === draft ? "" : old));
  };
  const shortcuts = ["Combate", "Habilidades", "Magia", "Equipamentos"];
  const allConditions = active?.conditions || [];
  return (
    <section className="guild-vtt">
      <header className="vtt-heading">
        <button type="button" className="small-action" onClick={onExit}>
          ← Sair da mesa
        </button>
        <div>
          <span className="kicker">
            {gm ? "MESTRE" : "JOGADOR"} · MESA VIRTUAL
          </span>
          <h1>{room?.title || "Mesa da Guilda"}</h1>
          <p>{room?.tokens.length || 0} participantes · D&D 5e</p>
        </div>
        <div className="vtt-status">
          <span role="status">
            <i className={"vtt-live-dot " + (room?.open ? "live" : "")} />
            {room?.open
              ? "Mesa aberta"
              : room
                ? "Aguardando abertura"
                : "Consultando mesa…"}
          </span>
          {gm && room && (
            <button
              type="button"
              className="dash-action"
              disabled={busy}
              onClick={() => {
                if (
                  !room.open ||
                  window.confirm("Fechar a mesa para os participantes?")
                )
                  void request(room.open ? "close" : "open");
              }}
            >
              {room.open ? "Fechar mesa" : "Abrir mesa"}
            </button>
          )}
        </div>
      </header>
      {error && (
        <p className="notice error" role="alert">
          {error}{" "}
          <button
            type="button"
            className="small-action"
            onClick={() => void request()}
          >
            Atualizar
          </button>
        </p>
      )}
      {!room && !error && (
        <p role="status">Consultando a autorização da reserva…</p>
      )}
      {room && !room.open && (
        <div className="vtt-lobby">
          <h2>{gm ? "Prepare sua sessão" : "Aguardando o mestre"}</h2>
          <p>
            {gm
              ? "Abra a mesa para liberar o acesso dos aventureiros reservados."
              : "Sua reserva foi reconhecida. A mesa será liberada quando o mestre abrir a sessão."}
          </p>
          <button
            type="button"
            className="dash-action"
            disabled={busy}
            onClick={() => void request(gm ? "open" : "state")}
          >
            {gm ? "Abrir mesa agora" : "Atualizar acesso"}
          </button>
        </div>
      )}
      {room?.open && (
        <>
          <nav className="vtt-mobile-tabs" aria-label="Painéis da mesa">
            <button
              type="button"
              aria-pressed={mobilePanel === "map"}
              onClick={() => setMobilePanel("map")}
            >
              Mapa
            </button>
            <button
              type="button"
              aria-pressed={mobilePanel === "sheet"}
              onClick={() => setMobilePanel("sheet")}
            >
              Ficha{" "}
              {quick?.hp_current && quick?.hp_max
                ? "· " + quick.hp_current + "/" + quick.hp_max + " PV"
                : ""}
            </button>
            <button
              type="button"
              aria-pressed={mobilePanel === "tools"}
              onClick={() => setMobilePanel("tools")}
            >
              Dados e chat
            </button>
          </nav>
          <div className={"vtt-workspace vtt-mobile-" + mobilePanel}>
            <aside className="vtt-panel vtt-left-rail">
              {quick && (
                <>
                  <QuickSheet
                    key={quick.id}
                    character={quick}
                    busy={busy}
                    act={(a, b) => {
                      if (a === "sheet") setSheetTab("Combate");
                      void request(a, b);
                    }}
                  />
                  <h3>Atalhos da ficha</h3>
                  <div className="vtt-shortcuts">
                    {shortcuts.map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        disabled={busy}
                        onClick={() => openSheet(tab)}
                      >
                        {tab === "Equipamentos" ? "Inventário" : tab}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {active && (
                <>
                  <h3>Condições ({allConditions.length})</h3>
                  <p>
                    {allConditions.length
                      ? conditionsList
                          .filter((c) => allConditions.includes(c.id))
                          .map((c) => c.label)
                          .join(", ")
                      : "Nenhuma condição ativa."}
                  </p>
                  <button
                    type="button"
                    className="small-action"
                    aria-expanded={conditionsOpen}
                    onClick={() => setConditionsOpen((v) => !v)}
                  >
                    {conditionsOpen
                      ? "Fechar condições"
                      : "Gerenciar condições"}
                  </button>
                  {conditionsOpen && (
                    <>
                      <div className="vtt-conditions">
                        {conditionsList.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className={
                              allConditions.includes(c.id) ? "active" : ""
                            }
                            aria-pressed={allConditions.includes(c.id)}
                            disabled={busy}
                            onClick={() =>
                              void request("condition", {
                                character_id: active.id,
                                condition: c.id,
                                enabled: !allConditions.includes(c.id),
                              })
                            }
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                      <p>
                        Marcadores compartilhados. Os efeitos de regras são
                        resolvidos pelo mestre.
                      </p>
                    </>
                  )}
                </>
              )}
              <h3>Aventureiros</h3>
              {room.tokens.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={
                    "vtt-roster " + (active?.id === t.id ? "active" : "")
                  }
                  disabled={!(gm || t.mine)}
                  aria-pressed={active?.id === t.id}
                  onClick={() => {
                    setSelected(t.id);
                    setStart(null);
                    setEnd(null);
                  }}
                >
                  <span className="vtt-avatar">
                    {t.name.slice(0, 2).toUpperCase()}
                  </span>
                  <span>
                    <strong>{t.name}</strong>
                    <small>
                      {t.mine
                        ? "Seu personagem"
                        : gm
                          ? "Participante"
                          : "Aliado"}
                      {t.conditions?.length
                        ? " · " +
                          t.conditions.length +
                          (t.conditions.length === 1
                            ? " condição"
                            : " condições")
                        : ""}
                    </small>
                  </span>
                </button>
              ))}
              {!room.tokens.length && <p>Nenhum participante reservado.</p>}
            </aside>
            <main className="vtt-map-panel">
              <div className="vtt-tools">
                <span>Bosque · mapa de teste</span>
                <button
                  type="button"
                  aria-pressed={tool === "move"}
                  onClick={() => changeTool("move")}
                >
                  Mover
                </button>
                <button
                  type="button"
                  aria-pressed={tool === "measure"}
                  onClick={() => changeTool("measure")}
                >
                  Régua
                </button>
                <button
                  type="button"
                  onClick={() => setGrid(!grid)}
                  aria-pressed={grid}
                >
                  {grid ? "Grade ligada" : "Grade desligada"}
                </button>
                <button
                  type="button"
                  aria-label="Diminuir zoom"
                  onClick={() => setZoom((z) => Math.max(0.75, z - 0.25))}
                >
                  −
                </button>
                <button
                  type="button"
                  aria-label="Redefinir zoom"
                  onClick={() => setZoom(1)}
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  aria-label="Aumentar zoom"
                  onClick={() => setZoom((z) => Math.min(2, z + 0.25))}
                >
                  +
                </button>
              </div>
              <div className="vtt-map-scroll">
                <div
                  className="vtt-map"
                  style={{
                    width: Math.round(zoom * 100) + "%",
                    minWidth: Math.round(zoom * 480),
                  }}
                >
                  <VttMapArt />
                  <div
                    className={"vtt-grid " + (!grid ? "no-lines" : "")}
                    role="group"
                    aria-label="Mapa tático de 16 por 10 casas"
                  >
                    {Array.from({ length: 160 }, (_, n) => {
                      const xx = n % 16,
                        yy = Math.floor(n / 16),
                        at = tokens.filter((t) => t.x === xx && t.y === yy);
                      return (
                        <button
                          key={n}
                          type="button"
                          className={
                            "vtt-cell " +
                            (at.some((t) => t.id === active?.id)
                              ? "active"
                              : "")
                          }
                          disabled={tool === "move" && !active}
                          aria-label={
                            "Casa " +
                            (xx + 1) +
                            ", " +
                            (yy + 1) +
                            (at.length
                              ? " · " + at.map((t) => t.name).join(", ")
                              : "")
                          }
                          onClick={() => clickCell(xx, yy)}
                        >
                          {at.map((t) => (
                            <span
                              className={"vtt-token " + (t.mine ? "mine" : "")}
                              key={t.id}
                              title={t.name}
                            >
                              {t.name.slice(0, 2).toUpperCase()}
                            </span>
                          ))}
                        </button>
                      );
                    })}
                  </div>
                  {start && (
                    <svg
                      className="vtt-measure-layer"
                      viewBox="0 0 800 500"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      <circle
                        cx={start.x * 50 + 25}
                        cy={start.y * 50 + 25}
                        r="7"
                        fill="#f7d69c"
                        stroke="#141619"
                        strokeWidth="2"
                      />
                      {end && (
                        <>
                          <line
                            x1={start.x * 50 + 25}
                            y1={start.y * 50 + 25}
                            x2={end.x * 50 + 25}
                            y2={end.y * 50 + 25}
                            stroke="#f7d69c"
                            strokeWidth="4"
                            strokeDasharray="9 6"
                          />
                          <circle
                            cx={end.x * 50 + 25}
                            cy={end.y * 50 + 25}
                            r="7"
                            fill="#f7d69c"
                            stroke="#141619"
                            strokeWidth="2"
                          />
                        </>
                      )}
                    </svg>
                  )}
                </div>
              </div>
              {tool === "measure" ? (
                <div className="vtt-measure-readout" aria-live="polite">
                  <span>
                    {!start ? (
                      "Clique na casa de origem."
                    ) : !end ? (
                      "Agora clique no destino."
                    ) : (
                      <>
                        <strong>
                          {distanceMeters(start, end).toLocaleString("pt-BR")} m
                        </strong>{" "}
                        ·{" "}
                        {Math.max(
                          Math.abs(end.x - start.x),
                          Math.abs(end.y - start.y),
                        )}{" "}
                        casas
                      </>
                    )}
                  </span>
                  <button
                    className="small-action"
                    type="button"
                    onClick={() => {
                      setStart(null);
                      setEnd(null);
                    }}
                  >
                    Limpar
                  </button>
                </div>
              ) : (
                <p className="vtt-map-caption">
                  {active
                    ? "Clique em uma casa para mover " + active.name + "."
                    : "Selecione um personagem para mover."}
                </p>
              )}
              <p className="vtt-map-caption">
                1 casa = 1,5 m · diagonais contam como uma casa · o mapa se
                atualiza sozinho.
              </p>
            </main>
            <aside className="vtt-panel vtt-dice">
              <nav className="vtt-tabbar" aria-label="Ferramentas da mesa">
                <button
                  type="button"
                  className={panel === "dice" ? "active" : ""}
                  aria-pressed={panel === "dice"}
                  onClick={() => setPanel("dice")}
                >
                  Dados
                </button>
                <button
                  type="button"
                  className={panel === "chat" ? "active" : ""}
                  aria-pressed={panel === "chat"}
                  onClick={() => setPanel("chat")}
                >
                  Chat {room.chat?.length ? "(" + room.chat.length + ")" : ""}
                </button>
              </nav>
              {panel === "dice" ? (
                <>
                  <div className="vtt-roll-config">
                    <label>
                      Quantidade
                      <input
                        min="1"
                        max="10"
                        type="number"
                        value={count}
                        onChange={(e) => setCount(e.target.value)}
                        disabled={rollMode !== "normal"}
                      />
                    </label>
                    <label>
                      Modificador
                      <input
                        min="-50"
                        max="50"
                        type="number"
                        value={modifier}
                        onChange={(e) => setModifier(e.target.value)}
                      />
                    </label>
                  </div>
                  <label className="vtt-roll-mode">
                    Modo{" "}
                    <select
                      value={rollMode}
                      onChange={(e) => {
                        const m = e.target.value as DiceMode;
                        setRollMode(m);
                        if (m !== "normal") setCount("1");
                      }}
                    >
                      <option value="normal">Normal</option>
                      <option value="advantage">Vantagem (d20)</option>
                      <option value="disadvantage">Desvantagem (d20)</option>
                    </select>
                  </label>
                  <div className="vtt-dice-buttons">
                    {[4, 6, 8, 10, 12, 20, 100].map((d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={
                          busy ||
                          !count.trim() ||
                          !modifier.trim() ||
                          !validDiceConfig({
                            sides: d,
                            count: Number(count),
                            modifier: Number(modifier),
                            roll_mode: rollMode,
                          })
                        }
                        onClick={() => roll(d)}
                      >
                        d{d}
                      </button>
                    ))}
                  </div>
                  <h3>Rolagens recentes</h3>
                  {!room.rolls.length && <p>Nenhuma rolagem ainda.</p>}
                  <div className="vtt-rolls" aria-live="polite">
                    {room.rolls.map((r) => (
                      <div key={r.id}>
                        <span>
                          <strong>{r.name}</strong>
                          <small>{formatRoll(r)}</small>
                        </span>
                        <strong>{r.result}</strong>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <h2>Chat da mesa</h2>
                  <p>
                    Mensagens visíveis aos participantes. Últimas 30 mensagens.
                  </p>
                  <div
                    className="vtt-chat-messages"
                    role="log"
                    aria-live="polite"
                  >
                    {!room.chat?.length && <p>Nenhuma mensagem ainda.</p>}
                    {[...(room.chat || [])].reverse().map((m) => (
                      <article className="vtt-chat-message" key={m.id}>
                        <header>
                          <strong>{m.name}</strong>
                          <time dateTime={m.at}>
                            {new Date(m.at).toLocaleTimeString("pt-BR", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </time>
                        </header>
                        <p>{m.message}</p>
                      </article>
                    ))}
                  </div>
                  <form className="vtt-chat-form" onSubmit={send}>
                    <textarea
                      aria-label="Mensagem"
                      rows={2}
                      maxLength={300}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder="Escreva para a mesa…"
                    />
                    <small>{draft.length}/300</small>
                    <button type="submit" disabled={busy || !draft.trim()}>
                      Enviar
                    </button>
                  </form>
                </>
              )}
            </aside>
          </div>
        </>
      )}
      {room?.open &&
        fullSheet &&
        room.characters?.some((c) => c.id === fullSheet.id) && (
          <SheetDialog
            key={fullSheet.id + sheetTab}
            sheet={fullSheet}
            initialTab={sheetTab}
            quick={room.characters.find((c) => c.id === fullSheet.id)}
            onClose={() => setFullSheet(null)}
          />
        )}
    </section>
  );
}
