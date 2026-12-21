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
    inflight = useRef<Promise<boolean> | null>(null),
    actionPending = useRef(false);
  const request = useCallback(
    async (
      action = "state",
      extra: Record<string, unknown> = {},
    ): Promise<boolean> => {
      if (!supabase) return false;
      const db = supabase;
      if (action === "state" && (inflight.current || actionPending.current))
        return false;
      if (action !== "state") {
        if (actionPending.current) return false;
        actionPending.current = true;
        setBusy(true);
        if (inflight.current) await inflight.current;
      }
      if (!alive.current) {
        actionPending.current = false;
        return false;
      }
      const pending = (async () => {
        try {
          const { data, error } = await db.rpc("guild_vtt", {
            a: action,
            b: { mission_id: missionId, mode, ...extra },
          });
          if (error) throw new Error(error.message);
          if (alive.current) {
            if (action === "sheet") setFullSheet(data.sheet as FullSheet);
            else {
              setRoom(data as Room);
              if (!data.open) setFullSheet(null);
            }
            setError("");
          }
          return true;
        } catch (e) {
          if (alive.current) {
            setError(
              e instanceof Error
                ? e.message
                : "Não foi possível acessar a mesa.",
            );
            if (action === "state") {
              setRoom(null);
              setFullSheet(null);
            }
          }
          return false;
        }
      })();
      inflight.current = pending;
      const ok = await pending;
      if (inflight.current === pending) inflight.current = null;
      if (action !== "state") {
        actionPending.current = false;
        if (alive.current) setBusy(false);
      }
      return ok;
    },
    [missionId, mode],
  );
  useEffect(() => {
    alive.current = true;
    void request();
    const timer = window.setInterval(() => {
      if (!document.hidden) void request();
    }, 5000);
    const resume = () => {
      if (!document.hidden) void request();
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      alive.current = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [request]);
  const gm = mode === "gm",
    movable = room?.tokens.filter((t) => gm || t.mine) || [],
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
    if (active && room?.open && !busy)
      void request("move", { character_id: active.id, x, y });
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
                        at = room.tokens.filter(
                          (t) => t.x === xx && t.y === yy,
                        );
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
                          disabled={tool === "move" && (busy || !active)}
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
                1 casa = 1,5 m · diagonais contam como uma casa · atualização a
                cada 5 s.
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
