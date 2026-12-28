import { useId, useState } from "react";
import "../../styles/lanterna/sheet-build.css";
import { plural } from "../../lib/format";
import type { Spell } from "../../lib/srd/spells";
import { schools } from "../../lib/srd/spells";

export const circleName = (level: number) =>
  level === 0 ? "Truque" : level + "º círculo";
const fold = (sp: string) =>
  sp
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");

/** "Faltam 2 truques", "Tudo escolhido" ou "1 a mais do que a classe permite". */
export function leftText(
  chosen: number,
  allowed: number,
  one: string,
  many: string,
) {
  if (chosen === allowed) return "Tudo escolhido";
  if (chosen > allowed)
    return (
      chosen -
      allowed +
      " a mais do que a classe permite: tire " +
      plural(chosen - allowed, one, many)
    );
  return (
    (allowed - chosen === 1 ? "Falta " : "Faltam ") +
    (allowed - chosen) +
    " " +
    plural(allowed - chosen, one, many)
  );
}

/** Contador de uma escolha: "Truques 2/3 · Falta 1 truque". */
export function Counter({
  label,
  chosen,
  allowed,
  one,
  many,
}: {
  label: string;
  chosen: number;
  allowed: number;
  one: string;
  many: string;
}) {
  const state =
    chosen > allowed ? "over" : chosen === allowed ? "done" : "open";
  return (
    <p className={"ln-sb-counter ln-sb-" + state}>
      <strong>
        {label} {chosen}/{allowed}
      </strong>
      <span>{leftText(chosen, allowed, one, many)}</span>
    </p>
  );
}

export function SpellDetails({ spell }: { spell: Spell }) {
  return (
    <details className="ln-sb-details">
      <summary>
        Detalhes <span className="ln-sr-only">de {spell.name}</span>
      </summary>
      <p>{spell.summary}</p>
      <dl>
        <div>
          <dt>Tempo</dt>
          <dd>{spell.time}</dd>
        </div>
        <div>
          <dt>Alcance</dt>
          <dd>{spell.range}</dd>
        </div>
        <div>
          <dt>Componentes</dt>
          <dd>{spell.components}</dd>
        </div>
        <div>
          <dt>Duração</dt>
          <dd>
            {spell.concentration ? "Concentração, " : ""}
            {spell.duration}
          </dd>
        </div>
      </dl>
      <small lang="en">Original: {spell.en}</small>
    </details>
  );
}

/**
 * Lista filtrada de magias com contadores, como no D&D Beyond: só a lista da classe e só
 * os círculos ao alcance. `knownLimit` null: a classe prepara da lista toda, e só os
 * truques se escolhem aqui.
 */
export function SpellPicker({
  options,
  chosen,
  onChange,
  cantripLimit,
  knownLimit,
  knownLabel = "Conhecidas",
  locked = [],
  disabled = false,
}: {
  options: Spell[];
  chosen: string[];
  onChange: (ids: string[]) => void;
  cantripLimit: number;
  knownLimit: number | null;
  knownLabel?: string;
  /** Sempre na ficha (da subclasse): aparecem marcadas e não saem. */
  locked?: string[];
  disabled?: boolean;
}) {
  const id = useId(),
    [query, setQuery] = useState(""),
    [circle, setCircle] = useState("all"),
    [school, setSchool] = useState("all");
  const byId = new Map(options.map((sp) => [sp.id, sp])),
    picked = chosen.filter((x) => byId.has(x)),
    cantrips = picked.filter((x) => byId.get(x)!.level === 0).length,
    leveled = picked.filter(
      (x) => byId.get(x)!.level > 0 && !locked.includes(x),
    ).length;
  const choosable = options.filter((sp) =>
    sp.level === 0 ? cantripLimit > 0 : knownLimit !== null,
  );
  const circles = [...new Set(choosable.map((sp) => sp.level))].sort(
    (a, b) => a - b,
  );
  const shown = choosable.filter(
    (sp) =>
      (circle === "all" || String(sp.level) === circle) &&
      (school === "all" || sp.school === school) &&
      (!query.trim() ||
        fold(sp.name + " " + sp.en).includes(fold(query.trim()))),
  );
  function toggle(sp: Spell) {
    if (locked.includes(sp.id)) return;
    onChange(
      chosen.includes(sp.id)
        ? chosen.filter((x) => x !== sp.id)
        : [...chosen, sp.id],
    );
  }
  const full = (sp: Spell) =>
    sp.level === 0
      ? cantrips >= cantripLimit
      : knownLimit !== null && leveled >= knownLimit;
  return (
    <div className="ln-sb-picker">
      <div className="ln-sb-counters" aria-live="polite">
        {cantripLimit > 0 && (
          <Counter
            label="Truques"
            chosen={cantrips}
            allowed={cantripLimit}
            one="truque"
            many="truques"
          />
        )}
        {knownLimit !== null && (
          <Counter
            label={knownLabel}
            chosen={leveled}
            allowed={knownLimit}
            one="magia"
            many="magias"
          />
        )}
      </div>
      <div className="ln-sb-filters">
        <label>
          Buscar magia
          <input
            type="search"
            aria-label="Buscar magia"
            value={query}
            maxLength={60}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          Círculo
          <select
            aria-label="Círculo"
            value={circle}
            onChange={(e) => setCircle(e.target.value)}
          >
            <option value="all">Todos</option>
            {circles.map((c) => (
              <option key={c} value={String(c)}>
                {c === 0 ? "Truques" : circleName(c)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Escola
          <select
            aria-label="Escola"
            value={school}
            onChange={(e) => setSchool(e.target.value)}
          >
            <option value="all">Todas</option>
            {Object.values(schools).map((sp) => (
              <option key={sp}>{sp}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="ln-sb-count" role="status" id={id + "-count"}>
        {shown.length}{" "}
        {plural(shown.length, "magia na lista", "magias na lista")}
      </p>
      <ul className="ln-sb-spells" aria-describedby={id + "-count"}>
        {shown.map((sp) => {
          const on = chosen.includes(sp.id) || locked.includes(sp.id),
            blocked = disabled || locked.includes(sp.id) || (!on && full(sp));
          return (
            <li key={sp.id} className={on ? "ln-sb-on" : ""}>
              <label>
                <input
                  type="checkbox"
                  checked={on}
                  disabled={blocked}
                  onChange={() => toggle(sp)}
                />
                <span>
                  <strong>{sp.name}</strong>
                  <small>
                    {circleName(sp.level)} · {sp.school} · {sp.time}
                    {sp.concentration ? " · concentração" : ""}
                    {sp.ritual ? " · ritual" : ""}
                    {locked.includes(sp.id) ? " · da subclasse" : ""}
                    {!on && full(sp) && !disabled ? " · limite alcançado" : ""}
                  </small>
                </span>
              </label>
              <SpellDetails spell={sp} />
            </li>
          );
        })}
      </ul>
      {!shown.length && <p>Nenhuma magia com esses filtros.</p>}
    </div>
  );
}
