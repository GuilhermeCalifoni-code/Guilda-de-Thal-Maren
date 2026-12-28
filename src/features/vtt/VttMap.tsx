import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import "../../styles/lanterna/table.css";
import {
  COLS,
  ROWS,
  parseSpeed,
  pathMeters,
  samePoint,
  stepPoint,
  type Point,
} from "../../vtt-utils.mjs";
import { VttMapArt } from "./VttMapArt";

export type Mark = Point & {
  id: string;
  name: string;
  mine: boolean;
  at: string;
};
type Token = Point & {
  id: string;
  name: string;
  mine: boolean;
  conditions?: string[];
  /** Ciclo 23: quantos efeitos o personagem recebeu (Bênção, Escudo da Fé…). */
  effects?: number;
};
type Tool = "move" | "measure" | "mark";
/** Movimento ainda não confirmado: a origem, as dobras do caminho e a casa de destino. */
type Plan = {
  id: string;
  path: Point[];
  /** Nulo: fora do mapa, e soltar ali cancela. */
  to: Point | null;
  /** Arrastando, onde o ponteiro está, em fração do mapa. Nulo: movimento pelas setas. */
  at: Point | null;
  touch: boolean;
  /** Perto do topo visível: erguido, o boneco sumiria. */
  tight?: boolean;
};
/** O ponteiro que está apertado, do toque até soltar. */
type Grip = {
  pointer: number;
  /** Boneco arrastado; vazio na régua. */
  id: string;
  from: Point;
  x: number;
  y: number;
  startX: number;
  startY: number;
  touch: boolean;
  on: boolean;
};
const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const EDGE = 40;
const metersText = (m: number) => m.toLocaleString("pt-BR") + " m";
const cellsText = (m: number) => {
  const n = Math.round(m / 1.5);
  return n + (n === 1 ? " casa" : " casas");
};
const place = (p: Point) => `casa ${p.x + 1}, ${p.y + 1}`;
const center = (p: Point) => `${p.x * 50 + 25},${p.y * 50 + 25}`;
const spot = (x: number, y: number): CSSProperties => ({
  left: x * 100 + "%",
  top: y * 100 + "%",
});
const cellSpot = (p: Point) => spot((p.x + 0.5) / COLS, (p.y + 0.5) / ROWS);

/** O mapa da mesa: arrastar o boneco, medir e marcar. */
export function VttMap({
  tokens,
  gm,
  activeId,
  speeds,
  marks: saved,
  onSelect,
  onMove,
  onMark,
  onClearMarks,
}: {
  tokens: Token[];
  gm: boolean;
  activeId: string;
  /** Deslocamento escrito na ficha, por personagem que a pessoa pode ver. */
  speeds: Record<string, string | null>;
  /** Ausente: o servidor ainda não guarda marcações, e a ferramenta não aparece. */
  marks?: Mark[];
  onSelect: (id: string) => void;
  /** Falso quando o servidor recusa. */
  onMove: (id: string, to: Point) => Promise<boolean>;
  onMark: (at: Point) => Promise<boolean>;
  /** `all`: o mestre limpa as de todos; sem ele, cada um tira só a sua. */
  onClearMarks: (all: boolean) => Promise<boolean>;
}) {
  const [zoom, setZoom] = useState(1),
    [grid, setGrid] = useState(true),
    [tool, setTool] = useState<Tool>("move"),
    [start, setStart] = useState<Point | null>(null),
    [end, setEnd] = useState<Point | null>(null),
    [cursor, setCursor] = useState(0),
    [said, setSaid] = useState(""),
    // Marcação enviada e ainda sem resposta; nula quando foi retirada.
    [sent, setSent] = useState<Point | null | undefined>(undefined),
    turns = useRef(0);
  // O gesto corre mais rápido que a tela: a referência é a verdade, o estado só desenha.
  const [plan, setPlanState] = useState<Plan | null>(null),
    planRef = useRef<Plan | null>(null),
    grip = useRef<Grip | null>(null),
    swallow = useRef(false),
    spaced = useRef(false),
    map = useRef<HTMLDivElement>(null),
    scroller = useRef<HTMLDivElement>(null),
    frame = useRef(0);
  const setPlan = (next: Plan | null) => {
    planRef.current = next;
    setPlanState(next);
  };
  const canMove = (t: Token) => gm || t.mine,
    active = tokens.find((t) => t.id === activeId),
    planned = plan && tokens.find((t) => t.id === plan.id);

  const letGo = () => {
    cancelAnimationFrame(frame.current);
    grip.current = null;
  };
  /** O clique que vem depois de soltar não é outra ordem. */
  const ignoreClick = () =>
    window.setTimeout(() => (swallow.current = false), 60);
  const cancel = (say = "", held = true) => {
    if (held && grip.current?.on) {
      // A pessoa cancelou sem soltar: o clique vem só quando ela soltar.
      swallow.current = true;
      window.addEventListener("pointerup", ignoreClick, { once: true });
    }
    letGo();
    if (planRef.current) {
      setPlan(null);
      setSaid(say);
    }
  };
  const confirm = () => {
    const p = planRef.current,
      // Onde ele está agora: o mestre pode tê-lo movido no meio do gesto.
      now = tokens.find((t) => t.id === p?.id);
    setPlan(null);
    if (!p?.to || !now) return setSaid("Movimento cancelado.");
    if (samePoint(p.to, now)) return;
    setSaid(
      `Movido para a ${place(p.to)}: ${metersText(pathMeters([...p.path, p.to]))}.`,
    );
    void onMove(p.id, p.to).then(
      (ok) => ok || setSaid("O movimento não foi aceito e o boneco voltou."),
    );
  };
  const focusToken = (id: string) =>
    map.current
      ?.querySelector<HTMLElement>(`[data-token="${CSS.escape(id)}"]`)
      ?.focus({ preventScroll: true });
  const changeTool = (next: Tool) => {
    cancel();
    setTool(next);
    setStart(null);
    setEnd(null);
  };
  useEffect(() => {
    setStart(null);
    setEnd(null);
  }, [activeId]);
  // O boneco saiu da mesa no meio do gesto.
  const lost = !!plan && !planned;
  useEffect(() => {
    if (lost) cancel();
  });
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  /** Casa e posição sob o ponteiro; casa nula fora da parte visível do mapa. */
  const under = (x: number, y: number) => {
    const box = map.current!.getBoundingClientRect(),
      seen = scroller.current!.getBoundingClientRect(),
      fx = (x - box.left) / box.width,
      fy = (y - box.top) / box.height,
      inside =
        fx >= 0 &&
        fx < 1 &&
        fy >= 0 &&
        fy < 1 &&
        x >= seen.left &&
        x <= seen.right &&
        y >= seen.top &&
        y <= seen.bottom;
    return {
      cell: inside
        ? { x: Math.floor(fx * COLS), y: Math.floor(fy * ROWS) }
        : null,
      at: {
        x: Math.min(1, Math.max(0, fx)),
        y: Math.min(1, Math.max(0, fy)),
      },
      tight: y - Math.max(0, seen.top) < 72,
    };
  };
  const follow = () => {
    const g = grip.current;
    if (!g?.on) return;
    const { cell, at, tight } = under(g.x, g.y);
    if (g.id) {
      const p = planRef.current;
      if (p) setPlan({ ...p, to: cell, at, tight });
    } else if (cell) {
      setStart(g.from);
      setEnd(cell);
    }
  };
  /** Perto da borda, o mapa anda sozinho: no celular ele não cabe inteiro na tela. */
  const edge = () => {
    const g = grip.current,
      box = scroller.current;
    if (!g?.on || !box) return;
    const seen = box.getBoundingClientRect(),
      push = (at: number, low: number, high: number) =>
        at < low + EDGE ? -8 : at > high - EDGE ? 8 : 0,
      // Com o mapa maior que a tela, como no celular deitado, a página também anda.
      high = Math.max(0, seen.top),
      low = Math.min(innerHeight, seen.bottom),
      left = box.scrollLeft,
      top = box.scrollTop,
      page = scrollY;
    box.scrollLeft += push(g.x, seen.left, seen.right);
    const down = push(g.y, high, low);
    box.scrollTop += down;
    if (
      box.scrollTop === top &&
      ((down < 0 && seen.top < 0) || (down > 0 && seen.bottom > innerHeight))
    )
      window.scrollBy(0, down);
    if (box.scrollLeft !== left || box.scrollTop !== top || scrollY !== page)
      follow();
    frame.current = requestAnimationFrame(edge);
  };
  const press = (
    e: ReactPointerEvent<HTMLElement>,
    id: string,
    from: Point | null,
  ) => {
    if (grip.current) return cancel("Movimento cancelado.");
    if (e.button !== 0 || !e.isPrimary || !from) return;
    swallow.current = false;
    // O boneco é pequeno: sem a captura, um arraste rápido escaparia dele.
    if (id) e.currentTarget.setPointerCapture(e.pointerId);
    grip.current = {
      pointer: e.pointerId,
      id,
      from,
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      touch: e.pointerType === "touch",
      on: false,
    };
  };
  const drag = (e: ReactPointerEvent<HTMLElement>) => {
    const g = grip.current;
    if (!g || g.pointer !== e.pointerId) return;
    g.x = e.clientX;
    g.y = e.clientY;
    if (!g.on) {
      // Um toque trêmulo não é arraste.
      if (Math.hypot(g.x - g.startX, g.y - g.startY) < (g.touch ? 9 : 5))
        return;
      g.on = true;
      // Na régua, só agora: capturar já no toque roubaria o clique da casa.
      if (!g.id) e.currentTarget.setPointerCapture(e.pointerId);
      if (g.id) {
        onSelect(g.id);
        setSaid("");
        setPlan({
          id: g.id,
          path: [g.from],
          to: g.from,
          at: null,
          touch: g.touch,
        });
      }
      frame.current = requestAnimationFrame(edge);
    }
    follow();
  };
  const drop = (e: ReactPointerEvent) => {
    const g = grip.current;
    if (!g || g.pointer !== e.pointerId) return;
    if (g.on) {
      swallow.current = true;
      // No toque o clique pode nem vir: a espera curta não engole o próximo toque.
      ignoreClick();
      g.x = e.clientX;
      g.y = e.clientY;
      follow();
    }
    letGo();
    if (g.on && g.id) confirm();
  };
  const interrupted = (e: ReactPointerEvent) => {
    // A captura que passa da casa para a grade também avisa, e o gesto continua.
    if (e.type === "lostpointercapture" && e.target !== e.currentTarget) return;
    if (grip.current?.pointer === e.pointerId)
      cancel("Movimento cancelado.", false);
  };
  const gesture = {
    onPointerMove: drag,
    onPointerUp: drop,
    onPointerCancel: interrupted,
    onLostPointerCapture: interrupted,
  };
  /** O navegador ainda manda um clique depois de soltar: ele não é outra ordem. */
  const afterDrag = (e: MouseEvent) => {
    if (!swallow.current) return;
    swallow.current = false;
    if (e.detail === 0) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const bend = () => {
    const p = planRef.current;
    if (!p?.to || samePoint(p.to, p.path.at(-1)!)) return;
    setPlan({ ...p, path: [...p.path, p.to] });
    setSaid("Ponto marcado no caminho.");
  };
  const step = (t: Token, key: string) => {
    const p = planRef.current?.id === t.id ? planRef.current : null,
      to = stepPoint(p?.to ?? t, arrows[key]),
      path = p?.path ?? [{ x: t.x, y: t.y }];
    onSelect(t.id);
    setPlan({ id: t.id, path, to, at: null, touch: false });
    setSaid(`${place(to)}, ${metersText(pathMeters([...path, to]))}`);
  };
  const lift = (t: Token) => {
    // Espaço, no meio do arraste, marca um ponto e não "clica" no boneco.
    if (grip.current) return;
    onSelect(t.id);
    if (planRef.current?.id === t.id) return confirm();
    setPlan({
      id: t.id,
      path: [{ x: t.x, y: t.y }],
      to: { x: t.x, y: t.y },
      at: null,
      touch: false,
    });
  };
  const dragging = !!plan?.at;
  useEffect(() => {
    if (!plan) return;
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel("Movimento cancelado.");
      } else if (dragging && (e.key === " " || e.key === "q")) {
        e.preventDefault();
        spaced.current = e.key === " ";
        bend();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const tokenKey = (e: KeyboardEvent, t: Token) => {
    if (!arrows[e.key] || grip.current) return;
    e.preventDefault();
    step(t, e.key);
  };
  const cellKey = (e: KeyboardEvent<HTMLElement>) => {
    if (!arrows[e.key]) return;
    e.preventDefault();
    const to = stepPoint(
      { x: cursor % COLS, y: Math.floor(cursor / COLS) },
      arrows[e.key],
    );
    setCursor(to.y * COLS + to.x);
    e.currentTarget
      .querySelectorAll<HTMLElement>(".vtt-cell")
      [to.y * COLS + to.x]?.focus();
  };
  // A própria marcação aparece na hora; o servidor confirma depois.
  const ownAt = sent === undefined ? saved?.find((m) => m.mine) : sent,
    marks = saved && [
      ...saved.filter((m) => !m.mine),
      ...(ownAt
        ? [{ id: "own", name: "Você", mine: true, x: ownAt.x, y: ownAt.y }]
        : []),
    ];
  const mark = async (at: Point | null, all = false) => {
    const turn = ++turns.current;
    setSent(at);
    setSaid(
      at
        ? `Marcação na ${place(at)}.`
        : all
          ? "Marcações retiradas."
          : "Marcação retirada.",
    );
    const ok = await (at ? onMark(at) : onClearMarks(all));
    if (turn !== turns.current) return;
    setSent(undefined);
    if (!ok) setSaid("A marcação não foi aceita.");
  };
  const clickCell = (x: number, y: number) => {
    const p = { x, y };
    if (tool === "mark") {
      void mark(ownAt && samePoint(ownAt, p) ? null : p);
    } else if (tool === "measure") {
      if (!start || end) {
        setStart(p);
        setEnd(null);
      } else setEnd(p);
    }
  };

  const route = plan?.to ? [...plan.path, plan.to] : (plan?.path ?? []),
    far = pathMeters(route),
    speed = plan ? parseSpeed(speeds[plan.id]) : null,
    over = speed !== null && far > speed,
    distance =
      metersText(far) +
      " · " +
      cellsText(far) +
      (speed === null
        ? ""
        : over
          ? ` · passa do deslocamento (${metersText(speed)})`
          : ` · deslocamento ${metersText(speed)}`),
    line = tool === "measure" && start ? [start, ...(end ? [end] : [])] : route,
    measured = start && end ? pathMeters([start, end]) : 0;
  return (
    <main className="vtt-map-panel ln-table">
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
        {marks && (
          <button
            type="button"
            aria-pressed={tool === "mark"}
            onClick={() => changeTool("mark")}
          >
            Marcar
          </button>
        )}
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
      <div className="vtt-map-scroll" ref={scroller}>
        <div
          ref={map}
          className={"vtt-map ln-tool-" + tool + (dragging ? " dragging" : "")}
          style={{
            width: Math.round(zoom * 100) + "%",
            minWidth: Math.round(zoom * 480),
          }}
          onClickCapture={afterDrag}
        >
          <VttMapArt />
          <div
            className={"vtt-grid " + (!grid ? "no-lines" : "")}
            role="group"
            aria-label="Mapa tático de 16 por 10 casas"
            onKeyDown={cellKey}
            {...(tool === "measure"
              ? {
                  onPointerDown: (e: ReactPointerEvent<HTMLElement>) =>
                    press(e, "", under(e.clientX, e.clientY).cell),
                  ...gesture,
                }
              : {})}
          >
            {Array.from({ length: COLS * ROWS }, (_, n) => {
              const p = { x: n % COLS, y: Math.floor(n / COLS) },
                here = [
                  ...tokens.filter((t) => samePoint(t, p)).map((t) => t.name),
                  ...(marks || [])
                    .filter((m) => samePoint(m, p))
                    .map((m) => "marcação de " + m.name),
                ];
              return (
                <button
                  key={n}
                  type="button"
                  className={
                    "vtt-cell " +
                    (plan?.to && samePoint(plan.to, p)
                      ? "ln-target " + (over ? "over" : "")
                      : !plan && active && samePoint(active, p)
                        ? "active"
                        : "")
                  }
                  disabled={tool === "move"}
                  tabIndex={n === cursor ? 0 : -1}
                  aria-label={
                    `Casa ${p.x + 1}, ${p.y + 1}` +
                    (here.length ? " · " + here.join(", ") : "")
                  }
                  onFocus={() => setCursor(n)}
                  onClick={() => clickCell(p.x, p.y)}
                />
              );
            })}
          </div>
          {line.length > 0 && (
            <svg
              className={"vtt-measure-layer ln-route" + (over ? " over" : "")}
              viewBox="0 0 800 500"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {line.length > 1 && (
                <>
                  <polyline
                    className="ln-route-back"
                    points={line.map(center).join(" ")}
                  />
                  <polyline points={line.map(center).join(" ")} />
                </>
              )}
              {line.map((p, k) => (
                <circle key={k} cx={p.x * 50 + 25} cy={p.y * 50 + 25} r="6" />
              ))}
            </svg>
          )}
          {marks?.map((m) => (
            <span
              key={m.mine ? `own${m.x},${m.y}` : m.id}
              className={
                "ln-mark" +
                (m.mine ? " mine" : "") +
                (m.y === ROWS - 1 ? " low" : "")
              }
              style={
                {
                  ...cellSpot(m),
                  // Nas beiradas o nome cresce para dentro do mapa.
                  // Marcações na mesma casa: um nome embaixo do outro.
                  "--row": marks
                    .filter((o) => samePoint(o, m))
                    .findIndex((o) => o.id === m.id),
                  "--shift":
                    m.x < 2 ? "-20%" : m.x > COLS - 3 ? "-80%" : "-50%",
                } as CSSProperties
              }
              aria-hidden="true"
            >
              <i />
              <b>{m.mine ? "Você" : m.name}</b>
            </span>
          ))}
          {tokens.map((t) => {
            const moving = plan?.id === t.id,
              held = moving && plan.at,
              // Na mesma casa, os bonecos se espalham em leque sem sair dela.
              peers = tokens.filter((o) => samePoint(o, t)),
              crowd =
                (peers.indexOf(t) - (peers.length - 1) / 2) *
                Math.min(38, 70 / Math.max(1, peers.length - 1)),
              shown = moving ? (plan.to ?? t) : t,
              name = t.name.slice(0, 2).toUpperCase(),
              fx = t.effects
                ? `, com ${t.effects} ${t.effects === 1 ? "efeito" : "efeitos"}`
                : "",
              badge = t.effects ? (
                <i className="ln-token-fx" aria-hidden="true">
                  ✦
                </i>
              ) : null,
              common = {
                className:
                  "vtt-token ln-token" +
                  (t.mine ? " mine" : "") +
                  (canMove(t) ? " movable" : "") +
                  (t.id === activeId ? " active" : "") +
                  (held
                    ? " held" +
                      (plan.touch
                        ? plan.tight
                          ? plan.at!.x < 0.5
                            ? " aside right"
                            : " aside"
                          : " touch"
                        : "")
                    : ""),
                style: {
                  ...(held ? spot(plan.at!.x, plan.at!.y) : cellSpot(shown)),
                  "--crowd": (moving ? 0 : crowd) + "%",
                } as CSSProperties,
                title: t.name,
                "data-token": t.id,
                "data-cell": shown.x + "," + shown.y,
              };
            return canMove(t) ? (
              <button
                key={t.id}
                type="button"
                {...common}
                tabIndex={tool === "move" ? 0 : -1}
                aria-label={`${t.name}${fx}, ${place(shown)}. Arraste ou use as setas para mover.`}
                onPointerDown={(e) => press(e, t.id, { x: t.x, y: t.y })}
                {...gesture}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => tokenKey(e, t)}
                onKeyUp={(e) => {
                  // Há navegador que clica ao soltar o Espaço, já depois do arraste.
                  if (e.key !== " " || !spaced.current) return;
                  spaced.current = false;
                  e.preventDefault();
                }}
                onClick={() => lift(t)}
              >
                {name}
                {badge}
              </button>
            ) : (
              <span
                key={t.id}
                {...common}
                role="img"
                aria-label={`${t.name}${fx}, ${place(t)}`}
              >
                {name}
                {badge}
              </span>
            );
          })}
          {planned && (
            <span
              className="vtt-token ln-token ln-ghost"
              style={cellSpot(plan.path[0])}
              aria-hidden="true"
            >
              {planned.name.slice(0, 2).toUpperCase()}
            </span>
          )}
          {plan?.at && (
            <span
              className={"ln-distance" + (over ? " over" : "")}
              style={
                {
                  left: Math.min(86, Math.max(14, plan.at.x * 100)) + "%",
                  top: plan.at.y * 100 + "%",
                  "--side": plan.tight || plan.at.y < 0.3 ? 1 : -1,
                } as CSSProperties
              }
              aria-hidden="true"
            >
              {plan.to ? `${metersText(far)}` : "Soltar aqui cancela"}
            </span>
          )}
        </div>
      </div>
      {tool === "measure" ? (
        <div className="vtt-measure-readout" aria-live="polite">
          <span>
            {!start ? (
              "Arraste de uma casa a outra, ou toque na origem e no destino."
            ) : !end ? (
              "Agora toque no destino."
            ) : (
              <>
                <strong>{metersText(measured)}</strong> · {cellsText(measured)}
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
      ) : tool === "mark" ? (
        <div className="vtt-measure-readout">
          <span>
            {ownAt
              ? "Toque em outra casa para mudar a sua marcação, ou nela de novo para tirar."
              : "Toque em uma casa: todos na mesa veem a sua marcação por 5 minutos."}
          </span>
          {(gm ? !!marks?.length : !!ownAt) && (
            <button
              className="small-action"
              type="button"
              onClick={() => void mark(null, gm)}
            >
              {gm ? "Limpar marcações" : "Tirar a minha"}
            </button>
          )}
        </div>
      ) : plan && planned ? (
        <div className="ln-plan">
          <p className={over ? "over" : ""}>
            <strong>{planned.name}</strong>:{" "}
            {plan.to ? distance : "solte no mapa para mover."}
          </p>
          {plan.at ? (
            <p className="ln-plan-tip">
              {plan.touch
                ? "Solte fora do mapa para cancelar."
                : "Espaço marca um ponto no caminho. Esc cancela."}
            </p>
          ) : (
            <div
              className="ln-plan-pad"
              role="group"
              aria-label="Mover por setas"
            >
              {(
                [
                  ["ArrowLeft", "←", "Para a esquerda"],
                  ["ArrowUp", "↑", "Para cima"],
                  ["ArrowDown", "↓", "Para baixo"],
                  ["ArrowRight", "→", "Para a direita"],
                ] as const
              ).map(([key, sign, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-label={label}
                  onClick={() => step(planned, key)}
                >
                  {sign}
                </button>
              ))}
              <button type="button" onClick={bend}>
                Marcar ponto
              </button>
              <button
                type="button"
                onClick={() => {
                  cancel("Movimento cancelado.");
                  focusToken(planned.id);
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="go"
                onClick={() => {
                  confirm();
                  focusToken(planned.id);
                }}
              >
                Mover aqui
              </button>
            </div>
          )}
        </div>
      ) : (
        <p className="vtt-map-caption">
          {active && canMove(active)
            ? "Arraste " +
              active.name +
              " até onde quer ir. Tocar no boneco abre as setas."
            : "Nenhum personagem seu nesta mesa."}
        </p>
      )}
      <p className="ln-sr" role="status">
        {said}
      </p>
      <p className="vtt-map-caption">
        1 casa = 1,5 m · diagonais contam como uma casa · o mapa se atualiza
        sozinho.
      </p>
    </main>
  );
}
