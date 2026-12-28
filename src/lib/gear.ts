import type { Inventory, Item } from "./types";
import {
  computeStats,
  type Attack,
  type Stats,
  type StatsSpell,
} from "./stats";
import type { SheetBuild } from "./sheetBuild";
import { meters, rarityLabel, weaponProps, type Effects } from "./itemEffects";
import { signed } from "./sheet";

/** Limite de itens sintonizados por personagem, o mesmo do servidor. */
export const ATTUNE_LIMIT = 3;

export type GearEntry = Inventory & {
  item: Item | undefined;
  name: string;
  equipped: number;
  attuned: number;
  stored: number;
};
export function gearEntries(
  inventory: Inventory[],
  items: Item[],
): GearEntry[] {
  return inventory.map((entry) => {
    const item = items.find((i) => i.id === entry.item_id),
      equipped = Math.min(entry.equipped ?? 0, entry.quantity);
    return {
      ...entry,
      item,
      name: item?.name || "Item",
      equipped,
      attuned: entry.attuned ?? 0,
      stored: entry.quantity - equipped,
    };
  });
}

/**
 * A ficha calculada a partir do que está equipado, na ordem da mochila, e da ficha montada
 * do ciclo 22, quando houver.
 */
export const statsFor = (
  char: { abilities: number[]; level: number },
  entries: GearEntry[],
  build?: SheetBuild | null,
  spells?: StatsSpell[],
): Stats =>
  computeStats({
    abilities: char.abilities,
    level: char.level,
    build: build ?? null,
    spells,
    items: entries.map((e) => ({
      name: e.name,
      effects: e.item?.effects ?? {},
      equipped: e.equipped,
      attuned: e.attuned,
      attunement: !!e.item?.attunement,
    })),
  });

/** Raridade e marcas curtas: "Incomum · mágico · pede sintonia". */
export function itemTags(item: Item | undefined): string[] {
  if (!item) return [];
  const tags: string[] = [];
  if (item.magic || (item.rarity && item.rarity !== "comum"))
    tags.push(rarityLabel(item.rarity));
  if (item.magic) tags.push("mágico");
  if (item.attunement) tags.push("pede sintonia");
  if (item.consumable) tags.push("consumível");
  return tags;
}

const range = (r: [number, number] | null | undefined) =>
  r ? (r[0] === r[1] ? meters(r[0]) : meters(r[0]) + "/" + meters(r[1])) : "";

/** "+5 para acertar · 1d8+3 cortante (1d10+3 com as duas mãos) · 24/96 m" */
export const attackText = (a: Attack) =>
  [
    signed(a.to_hit) + " para acertar",
    a.damage +
      (a.type ? " " + a.type : "") +
      (a.versatile ? " (" + a.versatile + " com as duas mãos)" : ""),
    range(a.range),
  ]
    .filter(Boolean)
    .join(" · ");

/** O que o item faz, sem a ficha: para o que está guardado e para o mercado. */
export function effectText(effects: Effects | undefined): string[] {
  const e = effects ?? {},
    out: string[] = [];
  if (e.armor) {
    const type = { leve: "leve", media: "média", pesada: "pesada" }[
      e.armor.type
    ];
    out.push(
      ["Armadura " + type + ", CA " + e.armor.base]
        .concat(e.armor.stealth_dis ? ["desvantagem em Furtividade"] : [])
        .concat(e.armor.str_req ? ["pede Força " + e.armor.str_req] : [])
        .join(" · "),
    );
  }
  if (e.shield) out.push("Escudo, CA +" + e.shield.ac);
  if (e.weapon) {
    const w = e.weapon,
      props = (w.props ?? [])
        .map((p) => weaponProps.find(([k]) => k === p)?.[1].toLowerCase())
        .filter(Boolean);
    out.push(
      [
        w.dice +
          " " +
          w.type +
          (w.versatile ? " (" + w.versatile + " com as duas mãos)" : ""),
        ...props,
        range(w.range),
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  const m = e.magic ?? {};
  if (m.attack && m.attack === m.damage)
    out.push(signed(m.attack) + " no ataque e no dano");
  else {
    if (m.attack) out.push(signed(m.attack) + " no ataque");
    if (m.damage) out.push(signed(m.damage) + " no dano");
  }
  if (m.ac && !e.armor && !e.shield) out.push("CA " + signed(m.ac));
  else if (m.ac) out.push(signed(m.ac) + " mágico na CA");
  if (m.saves) out.push(signed(m.saves) + " nos testes de resistência");
  for (const [k, v] of Object.entries(e.skills ?? {}))
    if (v) out.push(k + " " + signed(v));
  return out;
}

/**
 * Vale a pena oferecer "Equipar": arma, armadura, item mágico ou algo com efeito. Uma corda
 * também poderia ir ao corpo (o servidor aceita), mas o botão só faria barulho.
 */
export function equippable(item: Item | undefined) {
  if (!item || item.consumable) return false;
  const { v: _v, srd_id: _id, ...effects } = item.effects ?? {};
  return (
    !!item.magic ||
    Object.keys(effects).length > 0 ||
    ["Armas", "Armaduras", "Itens mágicos"].includes(item.category)
  );
}

/** O que já ocupa a vaga que o item quer: armadura ou escudo. */
export function slotTaken(entries: GearEntry[], entry: GearEntry) {
  const e = entry.item?.effects,
    slot = e?.armor ? "armor" : e?.shield ? "shield" : null;
  if (!slot) return null;
  return (
    entries.find(
      (x) =>
        x.equipped > 0 &&
        !!(x.item?.effects as Record<string, unknown> | undefined)?.[slot],
    ) ?? null
  );
}
