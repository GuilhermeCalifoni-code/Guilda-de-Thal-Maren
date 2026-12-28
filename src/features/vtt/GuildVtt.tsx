import {
  lazy,
  Suspense,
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
import { VttMap, type Mark } from "./VttMap";
import { DiceTray, RollLine, useDiceAnimation } from "./VttDice";
import type { PlaySheet, SheetAction } from "./VttRolls";
import type { TableEffect } from "../../lib/effects";
import { tableCombat } from "../../lib/tableCombat";
import type { SheetRoll } from "../../lib/rollFormat";
import {
  pollDelay,
  conditionsList,
  validDiceConfig,
  type Point,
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
  rolls: SheetRoll[];
  characters?: QuickCharacter[];
  chat?: Message[];
  marks?: Mark[];
  /** Ciclo 23: só vem com as rolagens pela ficha ligadas no servidor. */
  effects?: TableEffect[];
  roll_id?: string;
};
type Mode = "player" | "gm";
// Só aparecem com as rolagens pela ficha ligadas: ficam fora do pacote inicial.
const SheetRolls = lazy(() =>
  import("./VttRolls").then((m) => ({ default: m.SheetRolls })),
);
const TableEffects = lazy(() =>
  import("./VttEffects").then((m) => ({ default: m.TableEffects })),
);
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
    [error, setError] = useState("");
  const [fullSheet, setFullSheet] = useState<FullSheet | null>(null),
    [sheetTab, setSheetTab] = useState("Combate");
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
  // Ciclo 23: ficha para rolar, dado girando até a resposta e a última rolagem na bandeja.
  const [play, setPlay] = useState<{ id: string; sheet: PlaySheet } | null>(
      null,
    ),
    [pending, setPending] = useState<number | null>(null),
    [tray, setTray] = useState<{ roll: SheetRoll; mine: boolean } | null>(null),
    [animate, setAnimate] = useDiceAnimation(),
    seen = useRef<Set<string> | null>(null),
    rolling = useRef(false),
    myRoll = useRef("");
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
        if (action === "sheet") {
          // A ficha "quieta" só alimenta os botões de rolar; a outra abre a consulta.
          if (!extra.quiet) setFullSheet(data.sheet as FullSheet);
          else if (data.sheet?.play)
            setPlay({ id: data.sheet.id, sheet: data.sheet.play as PlaySheet });
        } else {
          if (typeof data?.roll_id === "string") myRoll.current = data.roll_id;
          showRoom(data as Room);
        }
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
    if (!supabase) return false;
    wanted.current.set(id, to);
    setMoving(Object.fromEntries(wanted.current));
    // Movimentos seguidos: só o último destino vai ao servidor.
    const ok = await enqueue(
      "move",
      { character_id: id, ...to },
      () => wanted.current.get(id) !== to,
    );
    // Outro movimento já tomou o lugar deste: não é recusa.
    if (wanted.current.get(id) !== to) return true;
    wanted.current.delete(id);
    if (alive.current) setMoving(Object.fromEntries(wanted.current));
    return ok;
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
  const effects = room?.effects,
    playId = effects ? quick?.id : undefined,
    // Efeito recebido muda a conta (CA do Escudo da Fé, uso da Orientação): lê a ficha de novo.
    playSig = effects
      ? JSON.stringify(
          effects
            .filter((e) => e.target_character === playId)
            .map((e) => [e.id, e.uses]),
        )
      : "";
  useEffect(() => {
    if (playId) void enqueue("sheet", { character_id: playId, quiet: true });
  }, [playId, playSig, enqueue]);
  const playSheet = play && play.id === playId ? play.sheet : null;
  // A mesa mostra a CA e a iniciativa que as rolagens usam, com equipamento e efeitos.
  const shown = (c: QuickCharacter) =>
    c.id === playId ? tableCombat(c, playSheet) : c;
  const shownRoll = tray
    ? (room?.rolls.find((r) => r.id === tray.roll.id) ?? tray.roll)
    : null;
  const openSheet = (tab: string) => {
    if (!quick) return;
    setSheetTab(tab);
    void request("sheet", { character_id: quick.id });
  };
  /** O dado gira desde o clique; se a mesa recusar, para. */
  const rollWith = async (
    action: string,
    payload: Record<string, unknown>,
    sides: number,
  ) => {
    rolling.current = true;
    setPending(sides);
    const ok = await request(action, payload);
    if (!ok && alive.current) {
      rolling.current = false;
      setPending(null);
    }
  };
  const roll = (sides: number) => {
    const config = {
      sides,
      count: Number(count),
      modifier: Number(modifier),
      roll_mode: rollMode,
    };
    if (count.trim() && modifier.trim() && validDiceConfig(config))
      void rollWith("roll", config, sides);
  };
  const sheetRoll: SheetAction = (action, payload, sides) =>
    void rollWith(action, payload, sides);
  const damage = (id: string) =>
    void rollWith("roll_damage", { attack_roll_id: id }, 8);
  // Rolagem nova na mesa: a minha cai no dado que está girando; a dos outros aparece menor.
  // O que já estava no registro ao entrar não anima.
  const rolls = room?.rolls;
  useEffect(() => {
    if (!rolls) return;
    if (!seen.current) {
      seen.current = new Set(rolls.map((r) => r.id));
      return;
    }
    const fresh = rolls.filter((r) => !seen.current!.has(r.id));
    for (const r of rolls) seen.current.add(r.id);
    if (!fresh.length) return;
    const mine = rolling.current || fresh[0].id === myRoll.current;
    setTray({ roll: fresh[0], mine });
    if (mine) {
      rolling.current = false;
      setPending(null);
    }
  }, [rolls]);
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const msg = draft.trim();
    if (!msg || msg.length > 300 || busy) return;
    if (await request("chat", { message: msg }))
      setDraft((old) => (old === draft ? "" : old));
  };
  const shortcuts = ["Combate", "Habilidades", "Magia", "Equipamentos"];
  const fxCount = (id: string) =>
    effects?.filter((e) => e.target_character === id).length ?? 0;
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
                    character={shown(quick)}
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
              {effects && active && (
                <Suspense fallback={null}>
                  <TableEffects
                    effects={effects}
                    tokens={room.tokens}
                    activeId={active.id}
                    activeName={active.name}
                    ready={
                      playSheet && quick?.id === active.id
                        ? playSheet.presets_ready
                        : []
                    }
                    gm={gm}
                    busy={busy}
                    act={request}
                  />
                </Suspense>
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
                  onClick={() => setSelected(t.id)}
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
                      {fxCount(t.id)
                        ? " · " +
                          fxCount(t.id) +
                          (fxCount(t.id) === 1 ? " efeito" : " efeitos")
                        : ""}
                    </small>
                  </span>
                </button>
              ))}
              {!room.tokens.length && <p>Nenhum participante reservado.</p>}
            </aside>
            <VttMap
              tokens={tokens.map((t) => ({ ...t, effects: fxCount(t.id) }))}
              gm={gm}
              activeId={active?.id || ""}
              speeds={Object.fromEntries(
                (room.characters || []).map((c) => [c.id, c.speed]),
              )}
              marks={room.marks}
              onSelect={setSelected}
              onMove={move}
              onMark={(at) => enqueue("mark", at)}
              onClearMarks={(all) => enqueue("mark_clear", { all })}
            />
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
                  <DiceTray
                    pending={pending}
                    roll={shownRoll}
                    mine={!!tray?.mine}
                    animate={animate}
                    busy={busy}
                    onDamage={damage}
                  />
                  <label className="ln-dice-toggle">
                    <input
                      type="checkbox"
                      checked={animate}
                      onChange={(e) => setAnimate(e.target.checked)}
                    />
                    Animação dos dados
                  </label>
                  {effects && quick && (
                    <Suspense fallback={null}>
                      <SheetRolls
                        key={quick.id}
                        play={playSheet}
                        name={quick.name}
                        characterId={quick.id}
                        conditions={
                          room.tokens.find((t) => t.id === quick.id)
                            ?.conditions ?? []
                        }
                        busy={busy}
                        onRoll={sheetRoll}
                      />
                    </Suspense>
                  )}
                  {effects && quick && <h3>Dado livre</h3>}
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
                      <RollLine
                        key={r.id}
                        r={r}
                        busy={busy}
                        onDamage={damage}
                      />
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
            quick={room.characters
              .filter((c) => c.id === fullSheet.id)
              .map(shown)
              .at(0)}
            onClose={() => setFullSheet(null)}
          />
        )}
    </section>
  );
}
