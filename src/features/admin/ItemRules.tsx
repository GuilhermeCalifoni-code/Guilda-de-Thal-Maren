import { useState } from "react";
import { Select } from "../../components/portal";
import {
  armorTypes,
  damageTypes,
  diceOptions,
  rarities,
  rarityLabel,
  rulesProblem,
  skillNames,
  slotOf,
  weaponProps,
  type Effects,
  type ItemRules,
  type WeaponProp,
} from "../../lib/itemEffects";
import type { Item } from "../../lib/types";
import { useManageAction } from "../../lib/useManageAction";
import { ManageForm } from "../master/ManageForm";

type Slot = "" | "armor" | "shield" | "weapon";
const rulesOf = (i: Item): ItemRules => ({
  consumable: !!i.consumable,
  rarity: i.rarity ?? "comum",
  magic: !!i.magic,
  attunement: !!i.attunement,
  effects: i.effects ?? {},
});
const num = (v: string) => (v.trim() === "" ? NaN : Number(v));
const zeroTo3: [string, string][] = ["0", "1", "2", "3"].map((n) => [
  n,
  n === "0" ? "Nenhum" : "+" + n,
]);

/**
 * Regras de uso de um item (ciclo 20): consumível, raridade, mágico, sintonia e o efeito
 * no corpo, sem JSON à vista. Quem confere é o servidor; a tela avisa antes, com as mesmas
 * mensagens.
 */
export function ItemRulesEdit({
  uid,
  role,
  items,
}: {
  uid: string;
  role: string;
  items: Item[];
}) {
  const { busy, error, setError, run } = useManageAction(uid, role);
  const [chosen, setChosen] = useState(""),
    // O rascunho vale para o item em que nasceu; trocar de item recomeça.
    [draft, setDraft] = useState<{ id: string; rules: ItemRules } | null>(null);
  const item = items.find((i) => i.id === chosen) ?? items[0];
  if (!item) return null;
  const saved = rulesOf(item),
    rules = draft?.id === item.id ? draft.rules : saved,
    e = rules.effects,
    slot: Slot = slotOf(e) ?? "";
  const set = (change: Partial<ItemRules>) => {
    setChosen(item.id);
    setDraft({ id: item.id, rules: { ...rules, ...change } });
  };
  const setEffects = (change: Partial<Effects>) => {
    const next: Effects = { ...e, ...change };
    for (const k of Object.keys(change) as (keyof Effects)[])
      if (change[k] === undefined) delete next[k];
    set({ effects: next });
  };
  const changeSlot = (to: Slot) => {
    // O identificador do SRD só vale para o efeito de origem.
    const next: Effects = { v: 1 };
    if (to === slotOf(saved.effects) && saved.effects.srd_id)
      next.srd_id = saved.effects.srd_id;
    if (e.magic) next.magic = e.magic;
    if (e.skills) next.skills = e.skills;
    if (to === "armor")
      next.armor = saved.effects.armor ?? {
        type: "leve",
        base: 11,
        stealth_dis: false,
      };
    if (to === "shield") next.shield = saved.effects.shield ?? { ac: 2 };
    if (to === "weapon")
      next.weapon = saved.effects.weapon ?? {
        group: "simples",
        kind: "corpo",
        dice: "1d6",
        type: "cortante",
      };
    set({ effects: next });
  };
  const armor = e.armor,
    weapon = e.weapon,
    props = weapon?.props ?? [],
    needsRange =
      !!weapon && (weapon.kind === "distancia" || props.includes("arremesso"));
  const setWeapon = (change: Partial<NonNullable<Effects["weapon"]>>) => {
    const w = { ...weapon!, ...change };
    const p = w.props ?? [];
    if (!p.includes("versatil")) delete w.versatile;
    if (w.kind !== "distancia" && !p.includes("arremesso")) delete w.range;
    else if (!w.range) w.range = [20, 60];
    if (!p.length) delete w.props;
    setEffects({ weapon: w });
  };
  const toggleProp = (p: WeaponProp, on: boolean) => {
    const next = on ? [...props, p] : props.filter((x) => x !== p);
    setWeapon({
      props: next,
      ...(p === "versatil" && on && !weapon?.versatile
        ? { versatile: "1d8" }
        : {}),
    });
  };
  const magic = e.magic ?? {},
    setMagic = (k: keyof NonNullable<Effects["magic"]>, v: number) => {
      const next = { ...magic, [k]: v };
      for (const key of Object.keys(next) as (keyof typeof next)[])
        if (!next[key]) delete next[key];
      setEffects({ magic: Object.keys(next).length ? next : undefined });
    };
  const skills = Object.entries(e.skills ?? {}),
    setSkills = (list: [string, number][]) =>
      setEffects({
        skills: list.length ? Object.fromEntries(list) : undefined,
      });

  return (
    <ManageForm
      title="Regras de uso de um item"
      note="Dizem se o item se gasta, se se equipa e o que muda na ficha. Virar consumível ou mudar de armadura para arma tira o item de quem o estava usando; tirar a sintonia desfaz as sintonias."
      submit="Salvar regras"
      busy={busy}
      error={error}
      onEdit={() => setError("")}
      onSubmit={() => {
        const problem =
          JSON.stringify(rules) === JSON.stringify(saved)
            ? "O item já tem essas regras"
            : rulesProblem(rules, item.category);
        setError(problem ?? "");
        if (!problem)
          void run(
            "item_rules_edit",
            { item_id: item.id, ...rules, expected: saved },
            "Regras do item salvas.",
          ).then((done) => done && setDraft(null));
      }}
    >
      <label>
        Item
        <Select
          name="rules_item_id"
          value={item.id}
          onChange={(id) => {
            if (busy) return;
            setChosen(id);
            setDraft(null);
            setError("");
          }}
          options={items.map((i) => [i.id, i.name + " · " + i.category])}
        />
      </label>
      <fieldset className="ln-rules-flags">
        <legend>Como o item funciona</legend>
        <label className="ln-check">
          <input
            type="checkbox"
            checked={rules.consumable}
            onChange={(ev) =>
              set({
                consumable: ev.target.checked,
                ...(ev.target.checked
                  ? { attunement: false, effects: { v: 1 } }
                  : {}),
              })
            }
          />
          Consumível: some ao usar
        </label>
        <label className="ln-check">
          <input
            type="checkbox"
            checked={rules.magic}
            onChange={(ev) =>
              set({
                magic: ev.target.checked,
                ...(ev.target.checked
                  ? {}
                  : {
                      attunement: false,
                      effects: (({ magic: _, ...rest }) => rest)(e),
                    }),
              })
            }
          />
          Mágico
        </label>
        <label className="ln-check">
          <input
            type="checkbox"
            checked={rules.attunement}
            disabled={!rules.magic || rules.consumable}
            aria-describedby="rules-attune-help"
            onChange={(ev) => set({ attunement: ev.target.checked })}
          />
          Pede sintonia
        </label>
        <small id="rules-attune-help">
          Só item mágico e não consumível. Cada personagem sintoniza até 3.
        </small>
      </fieldset>
      <label>
        Raridade
        <Select
          name="rules_rarity"
          value={rules.rarity}
          onChange={(v) => set({ rarity: v })}
          options={rarities.map((r) => [r, rarityLabel(r)])}
        />
      </label>
      {!rules.consumable && (
        <label>
          No corpo, o item é
          <Select
            name="rules_slot"
            value={slot}
            onChange={(v) => changeSlot(v as Slot)}
            options={[
              ["", "Nada disso: só carregado"],
              ["armor", "Armadura"],
              ["shield", "Escudo"],
              ["weapon", "Arma"],
            ]}
          />
        </label>
      )}
      {armor && (
        <fieldset className="ln-rules-group">
          <legend>Armadura</legend>
          <label>
            Tipo
            <Select
              name="rules_armor_type"
              value={armor.type}
              onChange={(v) =>
                setEffects({
                  armor: { ...armor, type: v as typeof armor.type },
                })
              }
              options={armorTypes}
            />
          </label>
          <label>
            CA base (10 a 20)
            <input
              type="number"
              inputMode="numeric"
              min={10}
              max={20}
              value={Number.isFinite(armor.base) ? armor.base : ""}
              onChange={(ev) =>
                setEffects({ armor: { ...armor, base: num(ev.target.value) } })
              }
            />
          </label>
          <label>
            Limite de Destreza
            <Select
              name="rules_dex_cap"
              value={armor.dex_cap == null ? "" : String(armor.dex_cap)}
              onChange={(v) =>
                setEffects({
                  armor: { ...armor, dex_cap: v === "" ? null : Number(v) },
                })
              }
              required={false}
              options={[
                ["", "O do tipo (leve sem limite, média 2, pesada 0)"],
                ...["0", "1", "2", "3", "4", "5"].map(
                  (n) => [n, "Até +" + n] as [string, string],
                ),
              ]}
            />
          </label>
          <label>
            Força exigida
            <Select
              name="rules_str_req"
              value={armor.str_req == null ? "" : String(armor.str_req)}
              onChange={(v) =>
                setEffects({
                  armor: { ...armor, str_req: v === "" ? null : Number(v) },
                })
              }
              required={false}
              options={[
                ["", "Nenhuma"],
                ...[13, 14, 15, 16, 17, 18, 19, 20].map(
                  (n) => [String(n), "Força " + n] as [string, string],
                ),
              ]}
            />
          </label>
          <label className="ln-check">
            <input
              type="checkbox"
              checked={!!armor.stealth_dis}
              onChange={(ev) =>
                setEffects({
                  armor: { ...armor, stealth_dis: ev.target.checked },
                })
              }
            />
            Desvantagem em Furtividade
          </label>
        </fieldset>
      )}
      {e.shield && (
        <fieldset className="ln-rules-group">
          <legend>Escudo</legend>
          <label>
            Bônus na CA (1 a 5)
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={5}
              value={Number.isFinite(e.shield.ac) ? e.shield.ac : ""}
              onChange={(ev) =>
                setEffects({ shield: { ac: num(ev.target.value) } })
              }
            />
          </label>
        </fieldset>
      )}
      {weapon && (
        <fieldset className="ln-rules-group">
          <legend>Arma</legend>
          <label>
            Grupo
            <Select
              name="rules_weapon_group"
              value={weapon.group}
              onChange={(v) => setWeapon({ group: v as typeof weapon.group })}
              options={[
                ["simples", "Simples"],
                ["marciais", "Marciais"],
              ]}
            />
          </label>
          <label>
            Ataque
            <Select
              name="rules_weapon_kind"
              value={weapon.kind}
              onChange={(v) => {
                const kind = v as typeof weapon.kind;
                // Munição e alcance dependem do tipo de ataque.
                const keep = props.filter((p) =>
                  kind === "corpo" ? p !== "municao" : p !== "alcance",
                );
                setWeapon({ kind, props: keep });
              }}
              options={[
                ["corpo", "Corpo a corpo"],
                ["distancia", "À distância"],
              ]}
            />
          </label>
          <label>
            Dano
            <Select
              name="rules_weapon_dice"
              value={weapon.dice}
              onChange={(v) => setWeapon({ dice: v })}
              options={diceOptions.map((d) => [d, d === "1" ? "1 (fixo)" : d])}
            />
          </label>
          <label>
            Tipo de dano
            <Select
              name="rules_weapon_type"
              value={weapon.type}
              onChange={(v) => setWeapon({ type: v })}
              options={damageTypes.map((t) => [
                t,
                t[0].toUpperCase() + t.slice(1),
              ])}
            />
          </label>
          <fieldset className="ln-rules-props">
            <legend>Propriedades</legend>
            {weaponProps.map(([key, label]) => (
              <label className="ln-check" key={key}>
                <input
                  type="checkbox"
                  checked={props.includes(key)}
                  onChange={(ev) => toggleProp(key, ev.target.checked)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          {props.includes("versatil") && (
            <label>
              Dano com as duas mãos
              <Select
                name="rules_weapon_versatile"
                value={weapon.versatile ?? "1d8"}
                onChange={(v) => setWeapon({ versatile: v })}
                options={diceOptions
                  .filter((d) => d !== "1")
                  .map((d) => [d, d])}
              />
            </label>
          )}
          {needsRange && (
            <div className="ln-rules-range">
              <label>
                Distância normal (pés)
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={600}
                  value={weapon.range?.[0] ?? ""}
                  onChange={(ev) =>
                    setWeapon({
                      range: [num(ev.target.value), weapon.range?.[1] ?? NaN],
                    })
                  }
                />
              </label>
              <label>
                Distância máxima (pés)
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={600}
                  value={weapon.range?.[1] ?? ""}
                  onChange={(ev) =>
                    setWeapon({
                      range: [weapon.range?.[0] ?? NaN, num(ev.target.value)],
                    })
                  }
                />
              </label>
              <small>Como no livro: 5 pés são 1,5 m.</small>
            </div>
          )}
        </fieldset>
      )}
      {rules.magic && !rules.consumable && (
        <fieldset className="ln-rules-group">
          <legend>Bônus mágico</legend>
          {(
            [
              ["attack", "No ataque"],
              ["damage", "No dano"],
              ["ac", "Na CA"],
              ["saves", "Nos testes de resistência"],
            ] as const
          ).map(([k, label]) => (
            <label key={k}>
              {label}
              <Select
                name={"rules_magic_" + k}
                value={String(magic[k] ?? 0)}
                onChange={(v) => setMagic(k, Number(v))}
                options={zeroTo3}
              />
            </label>
          ))}
        </fieldset>
      )}
      {!rules.consumable && (
        <fieldset className="ln-rules-group">
          <legend>Bônus em perícias</legend>
          {skills.map(([name, value], i) => (
            <div className="ln-rules-skill" key={name}>
              <label>
                Perícia
                <Select
                  name={"rules_skill_" + i}
                  value={name}
                  onChange={(v) =>
                    setSkills(
                      skills.map((s, j) => (j === i ? [v, s[1]] : s)) as [
                        string,
                        number,
                      ][],
                    )
                  }
                  options={skillNames
                    .filter((x) => x === name || !skills.some(([k]) => k === x))
                    .map((x) => [x, x])}
                />
              </label>
              <label>
                Bônus (−5 a 10)
                <input
                  type="number"
                  inputMode="numeric"
                  min={-5}
                  max={10}
                  value={Number.isFinite(value) ? value : ""}
                  onChange={(ev) =>
                    setSkills(
                      skills.map((s, j) =>
                        j === i ? [s[0], num(ev.target.value)] : s,
                      ) as [string, number][],
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="ln-text-button"
                onClick={() => setSkills(skills.filter((_, j) => j !== i))}
              >
                Tirar {name}
              </button>
            </div>
          ))}
          {skills.length < skillNames.length && (
            <button
              type="button"
              className="ln-text-button"
              onClick={() => {
                const free = skillNames.find(
                  (x) => !skills.some(([k]) => k === x),
                )!;
                setSkills([...skills, [free, 1]]);
              }}
            >
              Acrescentar bônus de perícia
            </button>
          )}
        </fieldset>
      )}
    </ManageForm>
  );
}
