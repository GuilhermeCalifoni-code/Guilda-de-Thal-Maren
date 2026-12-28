import { useEffect, useRef, useState } from "react";
import type { Stats } from "../../lib/stats";
import { skills as skillRows, abilityShort, abilities } from "../../lib/sheet";
import type { TableEffect } from "../../lib/effects";
import {
  autoFail,
  autoHint,
  autoMode,
  type Choice,
  type ModeInput,
} from "../../lib/rollMode";

/** O que a ficha da mesa traz para rolar ("sheet" → play), calculado no servidor. */
export type PlaySheet = {
  stats: Stats;
  spells: {
    id: string;
    name: string;
    level: number;
    mode: string;
    save: number | null;
    dice: string;
    damage_type: string | null;
    upcast_dice: string | null;
    ready: boolean;
  }[];
  weapons: { item_id: string; name: string; versatile: string | null }[];
  effects: TableEffect[];
  prepares: boolean;
  max_slot: number;
  presets_ready: string[];
  stealth_dis: boolean;
  shield: boolean;
  review: string;
  half_prof: boolean;
  saves: number[];
  skills: Record<string, string>;
};
export type SheetAction = (
  action: "roll_check" | "roll_attack" | "roll_damage",
  payload: Record<string, unknown>,
  sides: number,
) => void;

const signed = (n: number) => (n >= 0 ? "+" + n : "−" + Math.abs(n));
const tabs = [
  "Testes",
  "Perícias",
  "Resistências",
  "Ataques",
  "Magias",
] as const;
type Tab = (typeof tabs)[number];
type Ask = { title: string; hint: string; run: (c: Choice) => void };

/** "Normal · Vantagem · Desvantagem": três botões grandes, Normal com o foco. */
function ModePicker({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null),
    first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    first.current?.focus();
    return () => {
      if (el?.open) el.close();
    };
  }, []);
  const pick = (c: Choice) => {
    onClose();
    ask.run(c);
  };
  return (
    <dialog
      ref={ref}
      className="ln-mode-picker"
      aria-labelledby="ln-mode-title"
      aria-describedby={ask.hint ? "ln-mode-hint" : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 id="ln-mode-title">{ask.title}</h2>
      {ask.hint && (
        <p id="ln-mode-hint" className="ln-mode-hint">
          {ask.hint}
        </p>
      )}
      <div className="ln-mode-options">
        <button ref={first} type="button" onClick={() => pick("normal")}>
          Normal
        </button>
        <button type="button" onClick={() => pick("vantagem")}>
          Vantagem
        </button>
        <button type="button" onClick={() => pick("desvantagem")}>
          Desvantagem
        </button>
      </div>
      <button type="button" className="ln-mode-cancel" onClick={onClose}>
        Cancelar
      </button>
    </dialog>
  );
}

function SlotSelect({
  level,
  max,
  value,
  onChange,
  name,
}: {
  level: number;
  max: number;
  value: number;
  onChange: (n: number) => void;
  name: string;
}) {
  if (level === 0 || max <= level) return null;
  return (
    <label className="ln-slot-select">
      Círculo
      <select
        aria-label={"Círculo de " + name}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {Array.from({ length: max - level + 1 }, (_, i) => level + i).map(
          (n) => (
            <option key={n} value={n}>
              {n}º
            </option>
          ),
        )}
      </select>
    </label>
  );
}

/**
 * "Pela ficha": cada atributo, perícia, resistência, iniciativa, arma equipada e magia que
 * rola vira um botão. O servidor faz a conta; aqui só se escolhe o que rolar e como.
 */
export function SheetRolls({
  play,
  name,
  characterId,
  conditions,
  busy,
  onRoll,
}: {
  play: PlaySheet | null;
  name: string;
  characterId: string;
  conditions: string[];
  busy: boolean;
  onRoll: SheetAction;
}) {
  const [tab, setTab] = useState<Tab>("Testes"),
    [ask, setAsk] = useState<Ask | null>(null),
    [twoHanded, setTwoHanded] = useState<Record<string, boolean>>({}),
    [slots, setSlots] = useState<Record<string, number>>({}),
    opener = useRef<HTMLElement | null>(null);
  // Quem rola pelo teclado volta ao mesmo botão: a escolha fecha e, enquanto a mesa responde,
  // os botões ficam desligados e perdem o foco.
  useEffect(() => {
    if (ask || busy || !opener.current) return;
    const lost =
      !document.activeElement || document.activeElement === document.body;
    if (lost && opener.current.isConnected) opener.current.focus();
    opener.current = null;
  }, [ask, busy]);
  const remember = () => {
    opener.current = document.activeElement as HTMLElement | null;
  };
  if (!play)
    return (
      <p className="ln-rolls-empty" role="status">
        Lendo a ficha de {name}…
      </p>
    );
  const st = play.stats;
  const question = (
    title: string,
    mode: ModeInput,
    run: (c: Choice) => void,
  ) => {
    remember();
    setAsk({
      title,
      hint:
        mode.kind === "save" && autoFail(mode.ability ?? -1, conditions)
          ? "Pela condição, falha automática. O mestre confirma."
          : autoHint(
              autoMode({
                ...mode,
                conditions,
                armorDis: st.disadvantage,
                stealthDis: play.stealth_dis,
              }),
            ),
      run,
    });
  };
  const check = (
    kind: "ability" | "skill" | "save" | "initiative",
    key: string,
    title: string,
    ability?: number,
  ) =>
    question(title, { kind, ability, skill: key }, (choice) =>
      onRoll(
        "roll_check",
        { character_id: characterId, kind, key, choice },
        20,
      ),
    );
  const row = (
    label: string,
    bonus: number,
    onClick: () => void,
    note?: string,
  ) => (
    <li key={label}>
      <button type="button" disabled={busy} onClick={onClick}>
        <span>
          {label}
          {note && <small>{note}</small>}
        </span>
        <b>{signed(bonus)}</b>
      </button>
    </li>
  );
  const attackSpells = play.spells.filter(
    (spell) =>
      spell.mode === "ataque_corpo" || spell.mode === "ataque_distancia",
  );
  const slotOf = (id: string, level: number) => slots[id] ?? level;
  const spellRow = (s: PlaySheet["spells"][number]) => {
    const attack = s.mode === "ataque_corpo" || s.mode === "ataque_distancia",
      slot = slotOf(s.id, s.level),
      canCast = !!st.spell && !st.disadvantage,
      what =
        s.mode === "cura"
          ? "Curar"
          : attack
            ? "Atacar " + signed(st.spell?.attack ?? 0)
            : s.mode === "resistencia"
              ? "Dano · CD " +
                (st.spell?.dc ?? "—") +
                " " +
                (s.save != null ? abilityShort[s.save] : "")
              : "Dano";
    return (
      <li key={s.id} className="ln-roll-spell">
        <div>
          <strong>{s.name}</strong>
          <small>
            {s.level === 0 ? "Truque" : s.level + "º círculo"} · {s.dice}
            {s.damage_type ? " " + s.damage_type : ""}
            {!s.ready && " · não preparada hoje"}
          </small>
        </div>
        <SlotSelect
          level={s.level}
          max={play.max_slot}
          value={slot}
          name={s.name}
          onChange={(n) => setSlots((v) => ({ ...v, [s.id]: n }))}
        />
        <button
          type="button"
          disabled={busy || !s.ready || !canCast}
          onClick={() => {
            const base = {
              character_id: characterId,
              spell_id: s.id,
              ...(s.level > 0 ? { slot } : {}),
            };
            if (attack)
              question("Ataque — " + s.name, { kind: "attack" }, (choice) =>
                onRoll("roll_attack", { ...base, choice }, 20),
              );
            else {
              remember();
              onRoll(
                "roll_damage",
                base,
                Number(/d(\d+)/.exec(s.dice)?.[1] ?? 6),
              );
            }
          }}
        >
          {what}
        </button>
      </li>
    );
  };
  return (
    <section
      className="ln-sheet-rolls"
      aria-label={"Rolar pela ficha de " + name}
    >
      <h3>Pela ficha</h3>
      <nav className="ln-roll-tabs" aria-label="O que rolar">
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      {st.disadvantage && (
        <p className="ln-roll-warning">
          Armadura ou escudo sem proficiência: desvantagem em Força e Destreza,
          e nada de magia.
        </p>
      )}
      {tab === "Testes" && (
        <ul className="ln-roll-list">
          {abilities.map((a, i) =>
            row(
              a,
              st.mods[i] + (play.half_prof ? Math.floor(st.pb / 2) : 0),
              () => check("ability", String(i), "Teste de " + a, i),
            ),
          )}
          {row("Iniciativa", st.initiative, () =>
            check("initiative", "", "Iniciativa", 1),
          )}
        </ul>
      )}
      {tab === "Perícias" && (
        <ul className="ln-roll-list">
          {skillRows.map(([skill, at]) =>
            row(
              skill,
              st.skill_bonus[skill] ?? st.mods[at],
              () => check("skill", skill, "Teste de " + skill),
              abilityShort[at] +
                (play.skills[skill] === "expert"
                  ? " · especialista"
                  : play.skills[skill] === "proficient"
                    ? " · proficiente"
                    : ""),
            ),
          )}
        </ul>
      )}
      {tab === "Resistências" && (
        <ul className="ln-roll-list">
          {abilities.map((a, i) =>
            row(
              a,
              st.save_bonus[i] ?? st.mods[i],
              () => check("save", String(i), "Resistência de " + a, i),
              play.saves.includes(i) ? "proficiente" : undefined,
            ),
          )}
        </ul>
      )}
      {tab === "Ataques" && (
        <ul className="ln-roll-list ln-roll-attacks">
          {play.weapons.map((w, i) => {
            const a = st.attacks[i],
              two = !!twoHanded[w.item_id] && !!w.versatile;
            if (!a) return null;
            return (
              <li key={w.item_id} className="ln-roll-spell">
                <div>
                  <strong>{w.name}</strong>
                  <small>
                    {signed(a.to_hit)} para acertar ·{" "}
                    {two ? a.versatile : a.damage} {a.type ?? ""}
                    {!a.proficient && " · sem proficiência"}
                  </small>
                </div>
                {w.versatile && !play.shield && (
                  <label className="ln-roll-check">
                    <input
                      type="checkbox"
                      checked={two}
                      onChange={(e) =>
                        setTwoHanded((v) => ({
                          ...v,
                          [w.item_id]: e.target.checked,
                        }))
                      }
                    />
                    Duas mãos
                  </label>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    question(
                      "Ataque — " + w.name,
                      { kind: "attack" },
                      (choice) =>
                        onRoll(
                          "roll_attack",
                          {
                            character_id: characterId,
                            item_id: w.item_id,
                            choice,
                            ...(two ? { two_handed: true } : {}),
                          },
                          20,
                        ),
                    )
                  }
                >
                  Atacar {signed(a.to_hit)}
                </button>
              </li>
            );
          })}
          {attackSpells.map(spellRow)}
          {!play.weapons.length && !attackSpells.length && (
            <li className="ln-rolls-empty">
              Nenhuma arma equipada nem magia de ataque pronta. Equipe na
              mochila do personagem.
            </li>
          )}
        </ul>
      )}
      {tab === "Magias" && (
        <ul className="ln-roll-list ln-roll-attacks">
          {play.spells.map(spellRow)}
          {!play.spells.length && (
            <li className="ln-rolls-empty">
              Nenhuma magia que role dano ou cura na ficha montada.
            </li>
          )}
        </ul>
      )}
      {ask && <ModePicker ask={ask} onClose={() => setAsk(null)} />}
    </section>
  );
}
