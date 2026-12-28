import { useEffect, useState } from "react";
import {
  breakdownLine,
  isSheetRoll,
  modeText,
  naturalText,
  shownDie,
  type SheetRoll,
} from "../../lib/rollFormat";
import { formatRoll } from "../../vtt-utils.mjs";
import "../../styles/lanterna/dice.css";

const KEY = "thalmaren.vtt.dice-animation";
/** "Animação dos dados", ligada de início e lembrada neste aparelho. */
export function useDiceAnimation(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return window.localStorage.getItem(KEY) !== "off";
    } catch {
      return true;
    }
  });
  const change = (next: boolean) => {
    setOn(next);
    try {
      window.localStorage.setItem(KEY, next ? "on" : "off");
    } catch {
      // Sem armazenamento (navegação privada): vale só nesta visita.
    }
  };
  return [on, change];
}

/** Desenho do dado: icosaedro no d20, e a forma de cada um nos outros. */
export function DieGlyph({ sides }: { sides: number }) {
  const shape: Record<number, string> = {
    4: "50,6 94,86 6,86",
    6: "12,12 88,12 88,88 12,88",
    8: "50,4 94,50 50,96 6,50",
    10: "50,4 92,40 50,96 8,40",
    12: "50,4 93,35 77,90 23,90 7,35",
  };
  return (
    <svg className="ln-die-glyph" viewBox="0 0 100 100" aria-hidden="true">
      {sides === 20 || !shape[sides] ? (
        <>
          <polygon points="50,3 91,27 91,73 50,97 9,73 9,27" />
          <polygon className="ln-die-face" points="50,22 76,66 24,66" />
          <path d="M50 3 50 22M91 27 76 66M9 27 24 66M50 97 24 66M50 97 76 66M9 73 24 66M91 73 76 66M9 27 50 22M91 27 50 22" />
        </>
      ) : (
        <polygon className="ln-die-face" points={shape[sides]} />
      )}
    </svg>
  );
}

/** Quanto o dado gira esperando o servidor antes de parar e só aguardar. */
const SPIN_CAP = 3000;

/**
 * A bandeja: o dado gira desde o clique e cai no número que o servidor mandou. Rolagem dos
 * outros (chega pela leitura da mesa) aparece menor. Sem animação, ou com movimento reduzido,
 * o número só aparece (com movimento reduzido, num esmaecer).
 */
export function DiceTray({
  pending,
  roll,
  mine,
  animate,
  onDamage,
  busy,
}: {
  pending: number | null;
  roll: SheetRoll | null;
  mine: boolean;
  animate: boolean;
  onDamage: (id: string) => void;
  busy: boolean;
}) {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    setWaited(false);
    if (pending == null) return;
    const t = window.setTimeout(() => setWaited(true), SPIN_CAP);
    return () => window.clearTimeout(t);
  }, [pending]);
  if (pending == null && !roll) return null;
  const motion = animate ? "" : " is-still";
  if (pending != null)
    return (
      <div className="ln-dice-tray" data-state="rolling">
        <span
          className={
            "ln-die is-rolling" + (waited ? " is-waiting" : "") + motion
          }
        >
          <DieGlyph sides={pending} />
        </span>
        <p className="ln-dice-tray-text" role="status">
          {waited ? "A mesa está demorando…" : "Rolando…"}
        </p>
      </div>
    );
  const r = roll!,
    die = shownDie(r),
    natural = naturalText(r),
    sheet = isSheetRoll(r);
  return (
    <div
      className={"ln-dice-tray" + (mine ? "" : " is-small")}
      data-state="landed"
      data-roll={r.id}
    >
      <span
        key={r.id}
        className={
          "ln-die is-landing" +
          (r.crit && r.kind !== "damage" && r.kind !== "heal"
            ? " is-crit"
            : "") +
          (r.fumble ? " is-fumble" : "") +
          motion
        }
      >
        <DieGlyph sides={die.sides} />
        <b className="ln-die-value">{die.value}</b>
      </span>
      <div className="ln-dice-tray-text" aria-live="polite">
        <strong>
          {sheet ? r.label : "d" + r.sides} · {r.result}
        </strong>
        <small>
          {r.name}
          {natural && (
            <em className={r.crit ? "ln-natural-crit" : "ln-natural-fumble"}>
              {" "}
              · {natural}
            </em>
          )}
        </small>
        {mine && r.kind === "attack" && r.mine && !r.damage_done && (
          <button
            type="button"
            className="ln-dice-damage"
            disabled={busy}
            onClick={() => onDamage(r.id)}
          >
            Rolar dano{r.crit ? " (crítico: dados em dobro)" : ""}
          </button>
        )}
      </div>
    </div>
  );
}

/** Uma linha do registro: a conta inteira na rolagem pela ficha, a fórmula no dado livre. */
export function RollLine({
  r,
  busy,
  onDamage,
}: {
  r: SheetRoll;
  busy: boolean;
  onDamage: (id: string) => void;
}) {
  if (!isSheetRoll(r))
    return (
      <div>
        <span>
          <strong>{r.name}</strong>
          <small>{formatRoll(r)}</small>
        </span>
        <strong>{r.result}</strong>
      </div>
    );
  const natural = naturalText(r),
    mode = modeText(r);
  return (
    <div
      className={
        "ln-roll-line" + (natural ? (r.crit ? " is-crit" : " is-fumble") : "")
      }
    >
      <span>
        <strong>
          {r.label}
          {natural && (
            <em className={r.crit ? "ln-natural-crit" : "ln-natural-fumble"}>
              {" "}
              {natural}
            </em>
          )}
        </strong>
        <small>
          {r.name}
          {mode && " · " + mode}
          {r.review && r.review !== "approved" && " · ficha em revisão"}
        </small>
        <small className="ln-roll-math">
          {breakdownLine(r.breakdown ?? [], r.result)}
        </small>
        {r.kind === "attack" && r.mine && !r.damage_done && (
          <button
            type="button"
            className="ln-dice-damage"
            disabled={busy}
            onClick={() => onDamage(r.id)}
          >
            Rolar dano
          </button>
        )}
      </span>
      <strong>{r.result}</strong>
    </div>
  );
}
