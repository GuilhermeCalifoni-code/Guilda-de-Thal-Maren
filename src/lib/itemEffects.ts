/**
 * Regras de uso dos itens (ciclo 20): o formato de `guild_items.effects` e a mesma validação
 * de private.guild_item_effects_check, com as mesmas mensagens. O modo de teste e o editor da
 * administração usam esta função; quem decide continua sendo o servidor.
 */
import { skills } from "./sheet.ts";

export type ArmorType = "leve" | "media" | "pesada";
export type WeaponProp =
  | "acuidade"
  | "leve"
  | "pesada"
  | "duas_maos"
  | "versatil"
  | "alcance"
  | "arremesso"
  | "municao"
  | "recarga";
export type Effects = {
  v?: 1;
  srd_id?: string;
  armor?: {
    type: ArmorType;
    base: number;
    dex_cap?: number | null;
    stealth_dis?: boolean;
    str_req?: number | null;
  };
  shield?: { ac: number };
  weapon?: {
    group: "simples" | "marciais";
    kind: "corpo" | "distancia";
    dice: string;
    type: string;
    props?: WeaponProp[];
    versatile?: string;
    range?: [number, number];
  };
  magic?: { attack?: number; damage?: number; ac?: number; saves?: number };
  skills?: Record<string, number>;
};

export const rarities = [
  "comum",
  "incomum",
  "raro",
  "muito raro",
  "lendário",
  "artefato",
] as const;
export const rarityLabel = (r: string | undefined) =>
  r ? r[0].toUpperCase() + r.slice(1) : "Comum";
export const damageTypes = [
  "ácido",
  "concussão",
  "cortante",
  "elétrico",
  "fogo",
  "força",
  "frio",
  "necrótico",
  "perfurante",
  "psíquico",
  "radiante",
  "trovejante",
  "veneno",
] as const;
export const weaponProps: [WeaponProp, string][] = [
  ["acuidade", "Acuidade"],
  ["leve", "Leve"],
  ["pesada", "Pesada"],
  ["duas_maos", "Duas mãos"],
  ["versatil", "Versátil"],
  ["alcance", "Alcance"],
  ["arremesso", "Arremesso"],
  ["municao", "Munição"],
  ["recarga", "Recarga"],
];
export const armorTypes: [ArmorType, string][] = [
  ["leve", "Leve"],
  ["media", "Média"],
  ["pesada", "Pesada"],
];
export const diceOptions = [
  "1",
  "1d4",
  "1d6",
  "1d8",
  "1d10",
  "1d12",
  "2d4",
  "2d6",
  "2d8",
  "2d10",
  "2d12",
  "3d6",
];
export const skillNames: string[] = skills.map(([name]) => name);

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const isInt = (v: unknown, lo: number, hi: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
const DICE = /^[1-4]d(4|6|8|10|12)$/;
const unknownKey = (o: Record<string, unknown>, allowed: string[]) =>
  Object.keys(o).find((k) => !allowed.includes(k));

/** Nulo quando vale; senão, a mesma mensagem do servidor. */
export function effectsProblem(
  effects: unknown,
  category: string,
  consumable: boolean,
  magic: boolean,
): string | null {
  if (!isObject(effects)) return "Os efeitos do item estão em formato inválido";
  if (new TextEncoder().encode(JSON.stringify(effects)).length > 4000)
    return "Os efeitos do item passam do limite de 4000 bytes";
  const top = unknownKey(effects, [
    "v",
    "srd_id",
    "armor",
    "shield",
    "weapon",
    "magic",
    "skills",
  ]);
  if (top) return "Efeito desconhecido: " + top;
  if ("v" in effects && effects.v !== 1)
    return "Versão de efeitos desconhecida";
  if (
    "srd_id" in effects &&
    (typeof effects.srd_id !== "string" ||
      !/^[a-z0-9][a-z0-9_-]{0,59}$/.test(effects.srd_id))
  )
    return "Identificador do SRD inválido";
  const has = (k: string) => k in effects;
  if (+has("armor") + +has("shield") + +has("weapon") > 1)
    return "Um item é armadura, escudo ou arma: só um dos três";
  if (consumable && ["armor", "shield", "weapon", "magic", "skills"].some(has))
    return "Item consumível não tem efeito de equipamento: o efeito é resolvido na mesa";
  if (
    (has("armor") || has("shield")) &&
    !["Armaduras", "Itens mágicos"].includes(category)
  )
    return "Armadura e escudo só nas categorias Armaduras ou Itens mágicos";
  if (has("weapon") && !["Armas", "Itens mágicos"].includes(category))
    return "Arma só nas categorias Armas ou Itens mágicos";
  if (has("armor")) {
    const a = effects.armor;
    if (!isObject(a)) return "Armadura em formato inválido";
    const k = unknownKey(a, [
      "type",
      "base",
      "dex_cap",
      "stealth_dis",
      "str_req",
    ]);
    if (k) return "Campo desconhecido na armadura: " + k;
    if (!["leve", "media", "pesada"].includes(a.type as string))
      return "Tipo de armadura inválido: leve, média ou pesada";
    if (!isInt(a.base, 10, 20)) return "A CA base da armadura vai de 10 a 20";
    if ("dex_cap" in a && a.dex_cap !== null && !isInt(a.dex_cap, 0, 5))
      return "O limite de Destreza vai de 0 a 5, ou fica sem limite";
    if ("stealth_dis" in a && typeof a.stealth_dis !== "boolean")
      return "Desvantagem em Furtividade é sim ou não";
    if ("str_req" in a && a.str_req !== null && !isInt(a.str_req, 13, 20))
      return "A Força exigida vai de 13 a 20, ou fica sem exigência";
  }
  if (has("shield")) {
    const s = effects.shield;
    if (!isObject(s)) return "Escudo em formato inválido";
    const k = unknownKey(s, ["ac"]);
    if (k) return "Campo desconhecido no escudo: " + k;
    if (!isInt(s.ac, 1, 5)) return "O bônus do escudo vai de 1 a 5";
  }
  if (has("weapon")) {
    const w = effects.weapon;
    if (!isObject(w)) return "Arma em formato inválido";
    const k = unknownKey(w, [
      "group",
      "kind",
      "dice",
      "type",
      "props",
      "versatile",
      "range",
    ]);
    if (k) return "Campo desconhecido na arma: " + k;
    if (!["simples", "marciais"].includes(w.group as string))
      return "Grupo de arma inválido: simples ou marciais";
    if (!["corpo", "distancia"].includes(w.kind as string))
      return "Tipo de arma inválido: corpo a corpo ou à distância";
    if (typeof w.dice !== "string" || (!DICE.test(w.dice) && w.dice !== "1"))
      return "Dado de dano inválido";
    if (!(damageTypes as readonly string[]).includes(w.type as string))
      return "Tipo de dano inválido";
    const props: string[] = [];
    if ("props" in w) {
      if (!Array.isArray(w.props))
        return "Propriedades da arma em formato inválido";
      for (const p of w.props) {
        if (typeof p !== "string" || !weaponProps.some(([key]) => key === p))
          return "Propriedade de arma desconhecida";
        if (props.includes(p)) return "Propriedade de arma repetida: " + p;
        props.push(p);
      }
    }
    const with_ = (p: string) => props.includes(p);
    if (with_("leve") && with_("pesada"))
      return "Uma arma não é leve e pesada ao mesmo tempo";
    if (with_("duas_maos") && with_("versatil"))
      return "Uma arma não é de duas mãos e versátil ao mesmo tempo";
    if (
      with_("versatil") &&
      (typeof w.versatile !== "string" || !DICE.test(w.versatile))
    )
      return "Arma versátil precisa do dado de dano com as duas mãos";
    if ("versatile" in w && !with_("versatil"))
      return "Dano com as duas mãos só para arma versátil";
    if (with_("municao") && w.kind !== "distancia")
      return "Munição só para arma à distância";
    if (with_("alcance") && w.kind !== "corpo")
      return "Alcance só para arma corpo a corpo";
    if (with_("arremesso") || w.kind === "distancia") {
      const r = w.range;
      if (
        !Array.isArray(r) ||
        r.length !== 2 ||
        !isInt(r[0], 1, 600) ||
        !isInt(r[1], 1, 600) ||
        r[0] > r[1]
      )
        return "Informe a distância normal e a máxima, até 600 pés, com a normal menor ou igual";
    } else if ("range" in w)
      return "Distância só para arma de arremesso ou à distância";
  }
  if (has("magic")) {
    const m = effects.magic;
    if (!isObject(m)) return "Bônus mágico em formato inválido";
    for (const [k, v] of Object.entries(m)) {
      if (!["attack", "damage", "ac", "saves"].includes(k))
        return "Campo desconhecido no bônus mágico: " + k;
      if (!isInt(v, 0, 3)) return "Cada bônus mágico vai de 0 a 3";
      if (v !== 0 && !magic) return "Bônus mágico só em item mágico";
    }
  }
  if (has("skills")) {
    const s = effects.skills;
    if (!isObject(s)) return "Bônus de perícia em formato inválido";
    for (const [k, v] of Object.entries(s)) {
      if (!skillNames.includes(k)) return "Perícia desconhecida: " + k;
      if (!isInt(v, -5, 10)) return "O bônus de perícia vai de -5 a 10";
    }
  }
  return null;
}

/** Regras completas de um item, como item_rules_edit as recebe e compara. */
export type ItemRules = {
  consumable: boolean;
  rarity: string;
  magic: boolean;
  attunement: boolean;
  effects: Effects;
};
export function rulesProblem(rules: ItemRules, category: string) {
  if (!(rarities as readonly string[]).includes(rules.rarity))
    return "Raridade inválida";
  if (rules.attunement && !rules.magic) return "Só item mágico pede sintonia";
  if (rules.attunement && rules.consumable)
    return "Item consumível não pede sintonia";
  return effectsProblem(rules.effects, category, rules.consumable, rules.magic);
}
export const slotOf = (e: Effects | null | undefined) =>
  e?.armor ? "armor" : e?.shield ? "shield" : e?.weapon ? "weapon" : null;

/** Distância em pés para o texto da tela, em metros (5 pés = 1,5 m). */
export const meters = (feet: number) =>
  (Math.round(feet * 0.3 * 10) / 10).toLocaleString("pt-BR") + " m";
