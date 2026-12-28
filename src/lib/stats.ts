/**
 * Conta da ficha a partir do que está equipado (ciclo 20). É a mesma de
 * private.guild_stats_compute: tests/vectors/stats.json confere as duas com os mesmos casos.
 * Mudou aqui? Mude lá, acrescente o caso e rode `node scripts/vectors-sql.mjs`.
 */
import type { Effects } from "./itemEffects.ts";

export type StatsItem = {
  name?: string;
  effects?: Effects | null;
  equipped?: number;
  attuned?: number;
  attunement?: boolean;
};
export type StatsInput = {
  abilities: number[];
  level: number;
  items: StatsItem[];
};
export type Attack = {
  name: string;
  to_hit: number;
  damage: string;
  type: string | null;
  range: [number, number] | null;
  versatile: string | null;
};
export type Stats = {
  pb: number;
  mods: number[];
  ac: { total: number; parts: { label: string; value: number }[] };
  attacks: Attack[];
  saves: number;
  skills: Record<string, number>;
  warnings: string[];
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
      if (typeof a.str_req === "number" && ab[0] < a.str_req)
        warnings.push(
          name + " pede Força " + a.str_req + ": o deslocamento cai 3 m.",
        );
    } else if (e.shield) {
      if (i !== shieldAt) {
        warnings.push("Só um escudo vale: " + name + " ficou de fora.");
        return;
      }
    } else if (act && (e.magic?.ac ?? 0) > 0)
      extra.push({ label: name, value: e.magic!.ac! });
    if (e.weapon) {
      const w = e.weapon,
        props = Array.isArray(w.props) ? w.props : [];
      if (props.includes("duas_maos") && shieldAt >= 0)
        warnings.push(
          name + " pede as duas mãos: com escudo, não dá para usar os dois.",
        );
      const mod = props.includes("acuidade")
        ? Math.max(mods[0], mods[1])
        : w.kind === "distancia"
          ? mods[1]
          : mods[0];
      const bonus = mod + (act ? (e.magic?.damage ?? 0) : 0);
      attacks.push({
        name,
        to_hit: mod + pb + (act ? (e.magic?.attack ?? 0) : 0),
        damage:
          w.dice === "1"
            ? String(Math.max(0, 1 + bonus))
            : w.dice + bonusText(bonus),
        type: w.type ?? null,
        range: Array.isArray(w.range) ? [w.range[0], w.range[1]] : null,
        versatile: w.versatile ? w.versatile + bonusText(bonus) : null,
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
    parts = [{ label: "Sem armadura", value: 10 }];
    if (mods[1] !== 0) parts.push({ label: "Destreza", value: mods[1] });
  }
  if (shieldAt >= 0) {
    const s = list[shieldAt],
      e = fx(s);
    parts.push({
      label: nameOf(s),
      value: e.shield!.ac + (active(s) ? (e.magic?.ac ?? 0) : 0),
    });
  }
  parts.push(...extra);
  for (const k of Object.keys(skills)) if (skills[k] === 0) delete skills[k];
  return {
    pb,
    mods,
    ac: { total: parts.reduce((sum, p) => sum + p.value, 0), parts },
    attacks,
    saves,
    skills,
    warnings,
  };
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
