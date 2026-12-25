import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import "../../styles/lanterna/wizard.css";
import { Button, Notice } from "../../components/ui";
import { abilities, signed } from "../../lib/sheet";
import { detailsOf, mergeDraft, validateDetails } from "../../lib/sheetDraft";
import { guildRpc, invalidateAction } from "../../lib/rpc";
import { supabase } from "../../lib/supabase";
import { plural } from "../../lib/format";
import type { Char } from "../../lib/types";
import { clearBasis, keepBasis, type Basis } from "../../lib/evolutionBasis";
import {
  addBonus,
  bonusOf,
  canApplyRace,
  evolve,
  identify,
  pendingIncreases,
} from "../../lib/characterEvolution";
import { bonusText } from "../../lib/characterWizard";
import { getClass, getRace } from "../../lib/srd";
/** Dois pontos: o mesmo atributo duas vezes dá +2. */
function Points({
  legend,
  options,
  distinct = false,
  value,
  scores,
  onChange,
}: {
  legend: string;
  options: number[];
  distinct?: boolean;
  value: (number | null)[];
  scores: number[];
  onChange: (value: (number | null)[]) => void;
}) {
  return (
    <fieldset className="ln-wz-field">
      <legend>{legend}</legend>
      <div className="ln-edit-fields">
        {[0, 1].map((slot) => (
          <label key={slot}>
            {slot ? "Segundo ponto" : "Primeiro ponto"}
            <select
              value={value[slot] ?? ""}
              onChange={(e) => {
                const next = [...value];
                next[slot] = e.target.value ? Number(e.target.value) : null;
                onChange(next);
              }}
            >
              <option value="">Escolher depois</option>
              {options
                .filter((i) => !distinct || value[1 - slot] !== i)
                .map((i) => (
                  <option
                    key={i}
                    value={i}
                    disabled={scores[i] + (value[1 - slot] === i ? 1 : 0) >= 20}
                  >
                    {abilities[i]} (hoje {scores[i]})
                  </option>
                ))}
            </select>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
const chosen = (value: (number | null)[]) =>
  value[0] != null && value[1] != null ? (value as number[]) : null;
export function CharacterEvolution({
  char,
  uid,
  role,
  basis,
}: {
  char: Char;
  uid: string;
  role: string;
  /** Nível e atributos que a ficha já reflete; null se nada mudou desde então. */
  basis: Basis | null;
}) {
  const client = useQueryClient(),
    heading = useRef<HTMLHeadingElement>(null);
  const [subclass, setSubclass] = useState(""),
    [points, setPoints] = useState<Record<number, (number | null)[]>>({}),
    [withRace, setWithRace] = useState(false),
    [subraceId, setSubraceId] = useState(""),
    [racePoints, setRacePoints] = useState<(number | null)[]>([null, null]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [closed, setClosed] = useState(false),
    [done, setDone] = useState<string[] | null>(null);
  const leveled = !!basis && basis.level < char.level;
  // Quem acabou de subir de nível cai direto no que mudou.
  useEffect(() => {
    if (!leveled) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "center", behavior: "instant" });
  }, []);
  const seen = identify(char),
    from = basis ?? { level: char.level, abilities: char.abilities },
    c = seen.classId ? getClass(seen.classId) : null,
    race = seen.raceId ? getRace(seen.raceId) : null,
    raceOpen = canApplyRace(char, seen),
    levels = pendingIncreases(char, seen);
  const choosesSubclass =
      !!c &&
      !char.subclass &&
      from.level < c.subclassLevel &&
      char.level >= c.subclassLevel,
    needsSubrace = raceOpen && !seen.subraceId && !!race?.subraces.length;
  const known = {
    ...seen,
    subclassId:
      seen.subclassId ?? (subclass && subclass !== "own" ? subclass : null),
    subraceId:
      seen.subraceId ??
      (withRace && subraceId && subraceId !== "none" ? subraceId : null),
  };
  // Bônus de raça escolhido, ou null enquanto faltar decisão.
  const raceChosen = chosen(racePoints),
    subraceBonus = race?.subraces.find((x) => x.id === known.subraceId),
    raceReady =
      raceOpen &&
      withRace &&
      (!needsSubrace || !!subraceId) &&
      (!race!.abilityChoice || !!raceChosen),
    raceBonus = race
      ? race.abilityBonuses.map(
          (v, i) =>
            v +
            (subraceBonus?.abilityBonuses[i] ?? 0) +
            (race.abilityChoice && raceChosen?.includes(i) ? 1 : 0),
        )
      : null;
  const applies = [
    ...(raceReady ? [{ source: "race", bonus: raceBonus! }] : []),
    ...levels.flatMap((level) => {
      const pair = chosen(points[level] ?? []);
      return pair ? [{ source: String(level), bonus: bonusOf(pair) }] : [];
    }),
  ];
  const after = applies.reduce((s, a) => addBonus(s, a.bonus), char.abilities),
    over = abilities.filter(
      (_, i) => after[i] > 20 && after[i] !== char.abilities[i],
    ),
    preview = evolve(
      known,
      from,
      { level: char.level, abilities: after },
      detailsOf(char),
    );
  const half =
    (raceOpen && withRace && !raceReady) ||
    levels.some((l) => {
      const v = points[l] ?? [];
      return (v[0] == null) !== (v[1] == null);
    });
  if (done)
    return (
      <Notice>
        <p>Evolução registrada na ficha.</p>
        {done.length > 0 && (
          <ul>
            {done.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
      </Notice>
    );
  if (!basis && !raceOpen && !levels.length) return null;
  if (closed)
    return (
      <Button onClick={() => setClosed(false)}>
        Ver a evolução de {char.name}
      </Button>
    );
  async function read(): Promise<Char> {
    if (!supabase) throw new Error("Banco indisponível.");
    const result = await supabase
      .from("guild_characters")
      .select("*")
      .eq("id", char.id)
      .single();
    if (result.error || !result.data)
      throw new Error("Não foi possível ler a versão atual da ficha.");
    return result.data as Char;
  }
  async function save() {
    if (busy) return;
    if (half) {
      setError("Complete as escolhas de atributo ou deixe para depois.");
      return;
    }
    if (over.length) {
      setError(over.join(" e ") + ": nenhum atributo pode passar de 20.");
      return;
    }
    setBusy(true);
    setError("");
    // Antes de tudo: se algo falhar no meio, a conta parte daqui na nova tentativa.
    keepBasis(char);
    try {
      for (const { source, bonus } of applies)
        await guildRpc("ability_apply", {
          character_id: char.id,
          source,
          bonus,
        });
      const picked = c?.subclasses.find((x) => x.id === subclass),
        first = await read();
      if (picked && !first.subclass)
        await guildRpc("character_edit", {
          id: char.id,
          name: first.name,
          background: first.background,
          subclass: picked.name,
          bio: first.bio,
          sheet_notes: first.sheet_notes,
        });
      const base = detailsOf(first),
        result = evolve(
          known,
          from,
          { level: first.level, abilities: first.abilities },
          base,
        );
      // Segunda leitura, como no editor: a mesa pode ter mudado os PV agora.
      const latest = await read(),
        merged = mergeDraft(base, result.details, detailsOf(latest));
      validateDetails(latest, merged);
      if (Object.keys(merged).some((k) => merged[k] !== detailsOf(latest)[k]))
        await guildRpc("sheet_save", { id: char.id, details: merged });
      clearBasis(char.id);
      setDone(result.todo);
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : "Não foi possível registrar.") +
          " O que já foi gravado não se repete: tente de novo.",
      );
    } finally {
      await invalidateAction(client, uid, role, "ability_apply").catch(
        () => {},
      );
      setBusy(false);
    }
  }
  const labels = [
    ...(leveled ? ["Nível " + char.level] : []),
    ...(raceOpen ? ["bônus de raça"] : []),
    ...(levels.length
      ? [
          levels.length +
            plural(
              levels.length,
              " aumento de atributo",
              " aumentos de atributo",
            ),
        ]
      : []),
  ];
  return (
    <section className="ln-evolution" aria-labelledby="ln-evolution-title">
      <h2 id="ln-evolution-title" ref={heading} tabIndex={-1}>
        {leveled
          ? char.name + " chegou ao nível " + char.level
          : "Há evolução a registrar"}
      </h2>
      {labels.length > 0 && !leveled && <p>À espera: {labels.join(", ")}.</p>}
      {preview.manual && (
        <p>
          {char.class_name} não está no catálogo da Guilda. Atualize a ficha à
          mão, em Editar ficha.
        </p>
      )}
      {choosesSubclass && c && (
        <fieldset className="ln-wz-field">
          <legend>{c.subclassLabel}</legend>
          <div className="ln-wz-options">
            {[
              ...c.subclasses.map((x) => ({ id: x.id, name: x.name })),
              { id: "own", name: "Outra: escrevo na ficha" },
            ].map((item) => (
              <label className="ln-wz-option" key={item.id}>
                <input
                  type="radio"
                  name="subclass"
                  checked={subclass === item.id}
                  onChange={() => setSubclass(item.id)}
                />
                <span>
                  <strong>{item.name}</strong>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {raceOpen && race && (
        <fieldset className="ln-wz-field">
          <legend>Bônus de raça, uma única vez</legend>
          <label className="ln-wz-option">
            <input
              type="checkbox"
              checked={withRace}
              onChange={(e) => setWithRace(e.target.checked)}
            />
            <span>
              <strong>Somar o bônus de {char.ancestry}</strong>
              <small>
                {bonusText(raceBonus!)}
                {race.abilityChoice ? " e +1 em dois à escolha" : ""}. Depois de
                aplicado, não muda.
              </small>
            </span>
          </label>
          {withRace && needsSubrace && (
            <label>
              Sub-raça
              <select
                value={subraceId}
                onChange={(e) => setSubraceId(e.target.value)}
              >
                <option value="">Escolha</option>
                {race.subraces.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({bonusText(item.abilityBonuses)})
                  </option>
                ))}
                <option value="none">Outra, só o bônus de {race.name}</option>
              </select>
            </label>
          )}
          {withRace && race.abilityChoice && (
            <Points
              legend="+1 em dois atributos diferentes"
              distinct
              options={race.abilityChoice.options}
              value={racePoints}
              scores={char.abilities}
              onChange={setRacePoints}
            />
          )}
        </fieldset>
      )}
      {levels.map((level) => (
        <Points
          key={level}
          legend={
            "Aumento do nível " + level + ": +2 em um atributo ou +1 em dois"
          }
          options={[0, 1, 2, 3, 4, 5]}
          value={points[level] ?? [null, null]}
          scores={char.abilities}
          onChange={(value) => setPoints((p) => ({ ...p, [level]: value }))}
        />
      ))}
      {leveled &&
        !char.ability_increases &&
        c?.abilityIncreaseLevels.some(
          (l) => l > from.level && l <= char.level,
        ) && (
          <p>
            Este nível dá um aumento de atributo. O portal ainda não registra
            esse aumento: combine com o seu mestre.
          </p>
        )}
      {(preview.rows.length > 0 || applies.length > 0) && (
        <div className="ln-wz-changes">
          <h3>O que muda na ficha</h3>
          <dl>
            {abilities.map((name, i) =>
              after[i] === from.abilities[i] ? null : (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    {from.abilities[i]} → <strong>{after[i]}</strong>{" "}
                    <small>({signed(after[i] - from.abilities[i])})</small>
                  </dd>
                </div>
              ),
            )}
            {preview.rows.map((r) => (
              <div key={r.label}>
                <dt>{r.label}</dt>
                <dd>
                  {r.before} → <strong>{r.after}</strong>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {preview.features.length > 0 && (
        <div className="ln-wz-traits">
          <h3>Novas características</h3>
          <dl>
            {preview.features.map((f) => (
              <div key={f.name + f.level}>
                <dt>{f.name}</dt>
                <dd>{f.summary}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {preview.todo.length > 0 && !preview.manual && (
        <div>
          <h3>Fica com você</h3>
          <ul>
            {preview.todo.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      {error && <Notice alert>{error}</Notice>}
      <div className="ln-wz-nav">
        <Button disabled={busy} onClick={() => setClosed(true)}>
          Agora não
        </Button>
        {basis && (
          <Button
            disabled={busy}
            onClick={() => {
              clearBasis(char.id);
              setDone([]);
            }}
          >
            Já atualizei à mão
          </Button>
        )}
        {(!preview.manual || applies.length > 0) && (
          <Button
            variant="primary"
            disabled={busy || (!basis && !applies.length && !half)}
            reason={
              busy ? "Registrando…" : "Escolha um aumento para registrar."
            }
            onClick={() => void save()}
          >
            Registrar na ficha
          </Button>
        )}
      </div>
    </section>
  );
}
