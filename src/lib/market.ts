/**
 * Mercado do ciclo 21: abas, raridade e a cotação do balcão. A conta da venda é a mesma de
 * private.guild_trade ("sell"); quem decide continua sendo o servidor, e a tela manda o valor
 * que mostrou para ele conferir.
 */
import type { Inventory, Item, Purchase } from "./types.ts";

/**
 * Quanto o balcão paga, em porcentagem do valor de base (pelo menos 45% de desconto). Igual a
 * private.guild_sell_percent(): um teste lê a migração e confere.
 */
export const SELL_PERCENT = 50;
export const sellPrice = (base: number) =>
  Math.floor((base * SELL_PERCENT) / 100);

/** Item mágico: pela marca do ciclo 20; num banco sem ela, pela categoria. */
export const isMagic = (i: Pick<Item, "magic" | "category">) =>
  i.magic ?? i.category === "Itens mágicos";

export type MarketTab = "Equipamento" | "Itens mágicos" | "Vender";
/** Categorias da aba "Equipamento", na ordem do D&D Beyond. */
export const equipmentCategories = [
  "Armas",
  "Armaduras",
  "Equipamentos",
  "Consumíveis",
  "Materiais",
];
/** Tipos da aba "Itens mágicos", pelo que o item faz. */
export const magicTypes = [
  "Armas",
  "Armaduras e escudos",
  "Poções e pergaminhos",
  "Maravilhosos",
] as const;
export function magicType(i: Item): (typeof magicTypes)[number] {
  const e = i.effects ?? {};
  if (e.weapon) return "Armas";
  if (e.armor || e.shield) return "Armaduras e escudos";
  if (i.consumable || i.category === "Consumíveis")
    return "Poções e pergaminhos";
  return "Maravilhosos";
}

/** Sufixo do token de cor: --ln-rarity-muito-raro, --ln-rarity-lendario… */
export const raritySlug = (r: string | undefined) =>
  (r || "comum")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-");

const open = (p: Purchase) => !p.refunded_at && !p.sold_at;
const refundable = (p: Purchase, refundOn: boolean, now: number) =>
  refundOn && !!p.refund_until && Date.parse(p.refund_until) > now;

export type SellQuote =
  /** Vende pelo valor; `purchase` é a compra que a venda fecha (nula para presente). */
  | { kind: "sell"; price: number; base: number; purchase: Purchase | null }
  /** Só há compra no prazo de devolução: devolver paga o valor cheio. */
  | { kind: "refund"; purchase: Purchase }
  /** Todas as unidades estão no corpo. */
  | { kind: "equipped" };

/**
 * A mesma escolha do servidor: sai uma unidade guardada; contam as compras em aberto mais
 * novas, uma por unidade na mochila (a de um item já usado ou descartado não serve de base), e
 * vale a mais antiga delas cujo prazo de devolução já passou; se só restam compras no prazo, a tela oferece "Devolver";
 * sem compra, metade do preço de catálogo, sem promoção.
 */
export function sellQuote(
  item: Item,
  entry: Pick<Inventory, "quantity" | "equipped">,
  purchases: Purchase[],
  refundOn: boolean,
  now = Date.now(),
): SellQuote {
  if (entry.quantity - Math.min(entry.equipped ?? 0, entry.quantity) < 1)
    return { kind: "equipped" };
  const mine = purchases
    .filter((p) => p.item_id === item.id && open(p))
    .sort(
      (a, b) =>
        Date.parse(a.created_at) - Date.parse(b.created_at) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .slice(-entry.quantity);
  const oldest = mine.find((p) => !refundable(p, refundOn, now));
  if (oldest)
    return {
      kind: "sell",
      price: sellPrice(oldest.price_cp),
      base: oldest.price_cp,
      purchase: oldest,
    };
  if (mine.length && refundOn) return { kind: "refund", purchase: mine[0] };
  return {
    kind: "sell",
    price: sellPrice(item.price_cp),
    base: item.price_cp,
    purchase: null,
  };
}
