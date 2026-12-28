/**
 * Conta da ficha a partir do que está equipado (ciclo 20) e, desde o ciclo 22, da ficha
 * montada (proficiências, perícias, CA sem armadura, estilo de luta e magias). Desde o ciclo
 * 23, os efeitos da mesa entram na CA. É a mesma
 * de private.guild_stats_compute: tests/vectors/stats.json confere as duas com os mesmos
 * casos. Mudou aqui? Mude lá, acrescente o caso e rode `node scripts/vectors-sql.mjs`.
 * Sem ficha montada (`build` ausente ou vazio), vale a conta do ciclo 20: todo ataque com
 * proficiência e nenhuma resistência ou perícia treinada.
 */
import type { Effects } from "./itemEffects.ts";
import { skills as skillRows } from "./sheet.ts";
import type { SheetBuild } from "./sheetBuild.ts";

export type StatsItem = {
  name?: string;
  effects?: Effects | null;
  equipped?: number;
  attuned?: number;
  attunement?: boolean;
};
/** Magia que rola, com a conta do SRD (src/lib/srd/spells.ts ou guild_srd_spells). */
export type StatsSpell = {
  name: string;
  level: number;
  mode: string;
  save?: number | null;
  dice: string;
  damage_type?: string | null;
  add_mod?: boolean;
  cantrip_scale?: string | null;
};
export type StatsInput = {
  abilities: number[];
  level: number;
  items: StatsItem[];
  build?: SheetBuild | null;
  spells?: StatsSpell[];
  /** Ciclo 23: efeitos da mesa que o personagem recebeu; a CA soma `mods.ac`. */
  effects?: { label?: string; mods?: { ac?: number } }[];
};
export type Attack = {
  name: string;
  to_hit: number;
  damage: string;
  type: string | null;
  range: [number, number] | null;
  versatile: string | null;
  /** Soma a proficiência: a arma está na lista da ficha (ou não há ficha montada). */
  proficient: boolean;
};
export type SpellAttack = {
  name: string;
  level: number;
  mode: string;
  to_hit: number | null;
  dc: number | null;
  save: number | null;
  damage: string;
  type: string | null;
  /** Raios da Rajada Mística; 1 nas demais. */
  beams: number;
};
export type Stats = {
  pb: number;
  mods: number[];
  ac: { total: number; parts: { label: string; value: number }[] };
  attacks: Attack[];
  saves: number;
  skills: Record<string, number>;
  warnings: string[];
  /** Total de cada resistência, FOR … CAR. */
  save_bonus: number[];
  /** Total de cada uma das 18 perícias. */
  skill_bonus: Record<string, number>;
  initiative: number;
  spell: { ability: number; attack: number; dc: number } | null;
  spell_attacks: SpellAttack[];
  /** Armadura ou escudo sem proficiência: desvantagem em Força e Destreza (ciclo 23 rola assim). */
  disadvantage: boolean;
  /** Armadura pesada sem a Força exigida: deslocamento 3 m menor. */
  slowed: boolean;
};

const bonusText = (n: number) => (n > 0 ? "+" + n : n < 0 ? String(n) : "");

export function computeStats(input: StatsInput): Stats {
  const ab = [0, 1, 2, 3, 4, 5].map((i) =>
    typeof input.abilities?.[i] === "number"
      ? Math.trunc(input.abilities[i])
      : 10,
  );
  const mods = ab.map((s) => Math.floor((s - 10) / 2));
  const level = Math.max(
    1,
    Math.min(20, typeof input.level === "number" ? Math.trunc(input.level) : 1),
  );
  const pb = 2 + Math.floor((level - 1) / 4);
  const list = Array.isArray(input.items) ? input.items : [];
  const fx = (x: StatsItem): Effects =>
    x.effects && typeof x.effects === "object" && !Array.isArray(x.effects)
      ? x.effects
      : {};
  const worn = (x: StatsItem) => (x.equipped ?? 0) > 0;
  const active = (x: StatsItem) => !x.attunement || (x.attuned ?? 0) > 0;
  const nameOf = (x: StatsItem) => x.name || "Item";
  const b: SheetBuild =
      input.build &&
      typeof input.build === "object" &&
      !Array.isArray(input.build)
        ? input.build
        : {},
    built = Object.keys(b).length > 0,
    list_ = (v: unknown) =>
      Array.isArray(v) ? v.filter((x) => typeof x === "string") : [],
    weaponProf = list_(b.weapon_prof),
    armorProf = list_(b.armor_prof),
    style = built ? (b.fighting_style ?? null) : null,
    num = (v: unknown) =>
      typeof v === "number" && Number.isInteger(v) ? v : 0,
    half = built && b.half_prof === true ? Math.floor(pb / 2) : 0;
  let disadvantage = false,
    slowed = false;
  const unproficient = (name: string) => {
    disadvantage = true;
    warnings.push(
      name +
        ": sem proficiência, desvantagem em Força e Destreza e não dá para conjurar.",
    );
  };
  // Duelismo: uma arma só, de uma mão, corpo a corpo.
  const weaponUnits = list
    .filter((x) => worn(x) && !!fx(x).weapon)
    .reduce((sum, x) => sum + (x.equipped ?? 0), 0);
  // Vale a primeira armadura e o primeiro escudo equipados, na ordem da entrada.
  const armorAt = list.findIndex((x) => worn(x) && !!fx(x).armor),
    shieldAt = list.findIndex((x) => worn(x) && !!fx(x).shield);
  let parts: Stats["ac"]["parts"] = [];
  const extra: Stats["ac"]["parts"] = [],
    attacks: Attack[] = [],
    warnings: string[] = [],
    skills: Record<string, number> = {};
  let saves = 0;
  list.forEach((x, i) => {
    if (!worn(x)) return;
    const e = fx(x),
      name = nameOf(x),
      act = active(x);
    if (!act)
      warnings.push(name + " precisa de sintonia para dar o bônus mágico.");
    if (e.armor) {
      if (i !== armorAt) {
        warnings.push("Só uma armadura vale: " + name + " ficou de fora.");
        return;
      }
      const a = e.armor,
        cap =
          typeof a.dex_cap === "number"
            ? a.dex_cap
            : a.type === "media"
              ? 2
              : a.type === "pesada"
                ? 0
                : null,
        dex = cap === null ? mods[1] : Math.min(mods[1], cap);
      parts.push({
        label: name,
        value: (a.base ?? 10) + (act ? (e.magic?.ac ?? 0) : 0),
      });
      if (dex !== 0) parts.push({ label: "Destreza", value: dex });
      if (a.stealth_dis) warnings.push(name + ": desvantagem em Furtividade.");
      if (typeof a.str_req === "number" && ab[0] < a.str_req) {
        slowed = true;
        warnings.push(
          name + " pede Força " + a.str_req + ": o deslocamento cai 3 m.",
        );
      }
      if (built && !armorProf.includes(a.type)) unproficient(name);
    } else if (e.shield) {
      if (i !== shieldAt) {
        warnings.push("Só um escudo vale: " + name + " ficou de fora.");
        return;
      }
      if (built && !armorProf.includes("escudo")) unproficient(name);
    } else if (act && (e.magic?.ac ?? 0) > 0)
      extra.push({ label: name, value: e.magic!.ac! });
    if (e.weapon) {
      const w = e.weapon,
        props = Array.isArray(w.props) ? w.props : [];
      if (props.includes("duas_maos") && shieldAt >= 0)
        warnings.push(
          name + " pede as duas mãos: com escudo, não dá para usar os dois.",
        );
      const mod = agileWeapon(e, b, armorAt < 0 && shieldAt < 0)
        ? Math.max(mods[0], mods[1])
        : w.kind === "distancia"
          ? mods[1]
          : mods[0];
      const bonus = mod + (act ? (e.magic?.damage ?? 0) : 0),
        proficient =
          !built ||
          weaponProf.includes(w.group) ||
          (typeof e.srd_id === "string" && weaponProf.includes(e.srd_id)),
        duel =
          style === "duelismo" &&
          w.kind === "corpo" &&
          !props.includes("duas_maos") &&
          weaponUnits === 1
            ? 2
            : 0;
      attacks.push({
        name,
        to_hit:
          mod +
          (proficient ? pb : 0) +
          (act ? (e.magic?.attack ?? 0) : 0) +
          (style === "arquearia" && w.kind === "distancia" ? 2 : 0),
        damage:
          w.dice === "1"
            ? String(Math.max(0, 1 + bonus + duel))
            : w.dice + bonusText(bonus + duel),
        type: w.type ?? null,
        range: Array.isArray(w.range) ? [w.range[0], w.range[1]] : null,
        versatile: w.versatile ? w.versatile + bonusText(bonus) : null,
        proficient,
      });
    }
    if (act) {
      saves += e.magic?.saves ?? 0;
      if (e.skills && typeof e.skills === "object")
        for (const [k, v] of Object.entries(e.skills))
          skills[k] = (skills[k] ?? 0) + v;
    }
  });
  if (armorAt < 0) {
    const formula = built ? b.ac_formula : undefined,
      add = (label: string, value: number) => {
        if (value !== 0) parts.push({ label, value });
      };
    if (formula === "barbaro") {
      parts = [{ label: "Defesa sem Armadura", value: 10 }];
      add("Destreza", mods[1]);
      add("Constituição", mods[2]);
    } else if (formula === "monge" && shieldAt < 0) {
      parts = [{ label: "Defesa sem Armadura", value: 10 }];
      add("Destreza", mods[1]);
      add("Sabedoria", mods[4]);
    } else if (formula === "draconico") {
      parts = [{ label: "Resiliência Dracônica", value: 13 }];
      add("Destreza", mods[1]);
    } else {
      parts = [{ label: "Sem armadura", value: 10 }];
      add("Destreza", mods[1]);
    }
  }
  if (shieldAt >= 0) {
    const s = list[shieldAt],
      e = fx(s);
    parts.push({
      label: nameOf(s),
      value: e.shield!.ac + (active(s) ? (e.magic?.ac ?? 0) : 0),
    });
  }
  if (armorAt >= 0 && style === "defesa")
    parts.push({ label: "Estilo Defesa", value: 1 });
  parts.push(...extra);
  const acBonus = built ? num(b.bonus?.ac) : 0;
  if (acBonus !== 0) parts.push({ label: "Outros bônus", value: acBonus });
  // Ciclo 23: efeitos da mesa na CA (Escudo da Fé ou efeito do mestre), na ordem da entrada.
  for (const fx of Array.isArray(input.effects) ? input.effects : []) {
    const ac = fx?.mods?.ac;
    if (
      typeof ac === "number" &&
      Number.isInteger(ac) &&
      ac >= -5 &&
      ac <= 5 &&
      ac !== 0
    )
      parts.push({ label: fx.label || "Efeito", value: ac });
  }
  for (const k of Object.keys(skills)) if (skills[k] === 0) delete skills[k];
  const saveList = built && Array.isArray(b.saves) ? b.saves : [];
  const trained =
    built && b.skills && typeof b.skills === "object" ? b.skills : {};
  const skill_bonus: Record<string, number> = {};
  for (const [name, at] of skillRows) {
    const t = (trained as Record<string, string>)[name];
    skill_bonus[name] =
      mods[at] +
      (t === "expert" ? 2 * pb : t === "proficient" ? pb : half) +
      (skills[name] ?? 0);
  }
  const sa = built ? b.spell_ability : null,
    spell =
      typeof sa === "number" && Number.isInteger(sa) && sa >= 0 && sa <= 5
        ? { ability: sa, attack: pb + mods[sa], dc: 8 + pb + mods[sa] }
        : null;
  const steps = 1 + [5, 11, 17].filter((l) => level >= l).length;
  const spell_attacks: SpellAttack[] =
    spell && Array.isArray(input.spells)
      ? input.spells.map((s) => {
          const cantrip = s.level === 0,
            scale = cantrip ? (s.cantrip_scale ?? null) : null,
            dice =
              scale === "dados"
                ? s.dice.replace(/^(\d+)d/, (_, n) => Number(n) * steps + "d")
                : s.dice,
            attack = s.mode === "ataque_corpo" || s.mode === "ataque_distancia",
            save = s.mode === "resistencia";
          return {
            name: s.name,
            level: s.level,
            mode: s.mode,
            to_hit: attack ? spell.attack : null,
            dc: save ? spell.dc : null,
            save: save ? (s.save ?? null) : null,
            damage: dice + bonusText(s.add_mod ? mods[spell.ability] : 0),
            type: s.damage_type ?? null,
            beams: scale === "raios" ? steps : 1,
          };
        })
      : [];
  return {
    pb,
    mods,
    ac: { total: parts.reduce((sum, p) => sum + p.value, 0), parts },
    attacks,
    saves,
    skills,
    warnings,
    save_bonus: mods.map((m, i) => m + (saveList.includes(i) ? pb : 0) + saves),
    skill_bonus,
    initiative: mods[1] + half + (built ? num(b.bonus?.initiative) : 0),
    spell,
    spell_attacks,
    disadvantage,
    slowed,
  };
}

/**
 * Usa o maior entre Força e Destreza: arma com acuidade, ou arma de monge (simples, corpo a
 * corpo, sem ser pesada nem de duas mãos) nas mãos de um Monge sem armadura nem escudo. O mesmo
 * que private.guild_weapon_agile.
 */
export function agileWeapon(
  e: NonNullable<StatsItem["effects"]>,
  build: SheetBuild,
  unarmored: boolean,
): boolean {
  const props = Array.isArray(e.weapon?.props) ? e.weapon.props : [];
  return (
    props.includes("acuidade") ||
    (unarmored &&
      build.ac_formula === "monge" &&
      e.weapon?.kind === "corpo" &&
      e.weapon.group === "simples" &&
      !props.includes("pesada") &&
      !props.includes("duas_maos"))
  );
}

/** "CA 16 = Cota de malha 16 + Escudo 2" */
export const acText = (s: Stats) =>
  "CA " +
  s.ac.total +
  " = " +
  s.ac.parts
    .map((p, i) =>
      i === 0
        ? p.label + " " + p.value
        : (p.value < 0 ? "− " : "+ ") + p.label + " " + Math.abs(p.value),
    )
    .join(" ");
