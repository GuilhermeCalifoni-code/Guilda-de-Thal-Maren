import { price } from "./rules.ts";
import type { Item } from "./types.ts";
/** Promoções do mercado: preço, prazo e hora do servidor, sem tela nem rede. */
export type Promotion = {
  id: string;
  item_id: string;
  item: string;
  percent: number;
  starts_at: string;
  /** Hora em que ela deixou ou vai deixar de valer. */
  ends_at: string;
  ended_early: boolean;
  full_price_cp: number;
  /** O maior desconto entre a promoção e o permanente; os dois não somam. */
  discount: number;
  price_cp: number;
  /** Falso: o desconto permanente é igual ou maior, e a promoção não muda o preço. */
  applies: boolean;
};
export type PromotionState = "active" | "scheduled" | "ended";
export type PromotionPage = {
  /** Hora do servidor na resposta. */
  now: string;
  promotions: Promotion[];
  next: string | null;
};
/** A resposta e o instante em que chegou, num relógio que não depende da hora do aparelho. */
export type PromotionReading = PromotionPage & { at: number };

export const serverTime = (
  reading: Pick<PromotionReading, "now" | "at">,
  clock = performance.now(),
) => Date.parse(reading.now) + clock - reading.at;

/** O próximo começo ou fim de promoção, quando os preços mudam. */
export function nextTurn(promotions: Promotion[], now: number): number | null {
  const times = promotions
    .flatMap((p) => [Date.parse(p.starts_at), Date.parse(p.ends_at)])
    .filter((time) => time > now);
  return times.length ? Math.min(...times) : null;
}

export type Offer = {
  price: number;
  full: number;
  discount: number;
  /** Fim da promoção; nulo quando o preço é o de sempre. */
  until: string | null;
};
/** O preço de agora. Lista, detalhe, confirmação e compra usam todos este mesmo valor. */
export function offerOf(
  item: Item,
  reading: PromotionReading | undefined,
  now: number,
): Offer {
  const promotion = reading?.promotions.find(
    (p) =>
      p.item_id === item.id &&
      Date.parse(p.starts_at) <= now &&
      Date.parse(p.ends_at) > now,
  );
  return promotion
    ? {
        price: promotion.price_cp,
        full: promotion.full_price_cp,
        discount: promotion.discount,
        until: promotion.applies ? promotion.ends_at : null,
      }
    : {
        price: price(item),
        full: item.price_cp,
        discount: item.discount,
        until: null,
      };
}

/** Prévia: a mesma conta do servidor, com o maior desconto. */
export const promotionPrice = (item: Item, percent: number) =>
  price({ ...item, discount: Math.max(item.discount, percent) });

const wallClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
/** O que o relógio de Brasília marca, lido como se fosse UTC. */
function brasiliaClock(time: number) {
  const parts = wallClock.formatToParts(time),
    part = (type: Intl.DateTimeFormatPartTypes) =>
      Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );
}
/** Campo de data e hora ("2026-12-25T18:00") no horário de Brasília, em qualquer aparelho. */
export function brasiliaIso(value: string): string | null {
  const wanted = Date.parse(value + "Z");
  if (!value || Number.isNaN(wanted)) return null;
  const guess = wanted - (brasiliaClock(wanted) - wanted);
  return new Date(guess - (brasiliaClock(guess) - wanted)).toISOString();
}

export type PromotionDraft = {
  item: Item | undefined;
  percent: string;
  /** Vazio: começa agora. */
  starts: string;
  scheduled: boolean;
  ends: string;
};
/** O primeiro problema do formulário, ou nada. `now` só existe com a lista lida. */
export function draftProblem(d: PromotionDraft, now: number | null) {
  const percent = Number(d.percent),
    start = d.scheduled ? brasiliaIso(d.starts) : null,
    end = brasiliaIso(d.ends),
    from = start ? Date.parse(start) : now;
  if (!d.item) return "Escolha o item.";
  if (!d.percent || !Number.isInteger(percent) || percent < 1 || percent > 90)
    return "O desconto vai de 1 a 90 por cento, sem vírgula.";
  if (d.scheduled && !start) return "Informe quando a promoção começa.";
  if (start && now !== null && Date.parse(start) < now)
    return "O início já passou. Escolha outro, ou comece agora.";
  if (!end) return "Informe quando a promoção termina.";
  if (from !== null && Date.parse(end) <= from)
    return d.scheduled
      ? "O fim precisa ser depois do início."
      : "O fim precisa ser depois de agora.";
  return "";
}
