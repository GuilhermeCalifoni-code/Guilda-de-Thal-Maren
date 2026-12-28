import { formatDay, money, plural } from "./format.ts";
import { readFailure } from "./readFailure.ts";
import type { Item, LedgerRow, Purchase } from "./types.ts";

export const LEDGER_PAGE = 10;
/** `missing`: o banco ainda não tem a migração do ciclo 6. */
export type LedgerPage = {
  missing: boolean;
  rows: LedgerRow[];
  next: number | null;
};
type Result = {
  data?: unknown;
  error: { code?: string; message: string } | null;
};

/** Pede uma linha a mais do que mostra, para só oferecer "Ver mais" quando há mais. */
export async function loadLedgerPage(
  read: (limit: number) => PromiseLike<Result>,
): Promise<LedgerPage> {
  const { data, error } = await read(LEDGER_PAGE + 1);
  if (error?.code === "PGRST205" || error?.code === "42P01")
    return { missing: true, rows: [], next: null };
  if (error) throw readFailure(error);
  const all = (data ?? []) as LedgerRow[],
    rows = all.slice(0, LEDGER_PAGE);
  return {
    missing: false,
    rows,
    next: all.length > LEDGER_PAGE ? rows[rows.length - 1].id : null,
  };
}

const change = (value: number, text: string) => (value > 0 ? "+" : "−") + text;
export const goldChange = (cp: number) => change(cp, money(Math.abs(cp)));
export const pegChange = (peg: number) => change(peg, Math.abs(peg) + " PEG");

/** O nome no dia da compra. Banco sem a coluna: o nome atual do item. */
export const purchaseName = (p: Purchase | undefined, items: Item[]) =>
  p?.item_name || items.find((item) => item.id === p?.item_id)?.name;
/** Ajuste que corrige a recompensa de um contrato; os outros não têm contrato nem motivo. */
export const isRewardFix = (
  row: Pick<LedgerRow, "kind" | "reference_id" | "note">,
) => row.kind === "ajuste" && !!row.reference_id && !!row.note;

/** Lançamento manual da administração (ciclo 19): sem contrato, sempre com motivo. */
export const isManualAdjust = (
  row: Pick<LedgerRow, "kind" | "reference_id" | "note">,
) => row.kind === "ajuste" && !row.reference_id && !!row.note;
export const MANUAL_ADJUST_TITLE = "Lançamento manual da Guilda";

/** `name`: contrato ou item, quando ainda dá para ler. */
export function ledgerTitle(
  kind: string,
  name?: string,
  rewardFix = false,
): string {
  if (rewardFix) return "Recompensa corrigida" + (name ? ": " + name : "");
  switch (kind) {
    case "recompensa":
      return "Recompensa de " + (name || "um contrato");
    case "compra":
      return "Comprou " + (name || "um item no Mercado");
    case "devolucao":
      return "Devolveu " + (name || "um item ao Mercado");
    case "venda":
      return "Vendeu " + (name || "um item ao balcão");
    case "inicial":
      return "Início do extrato";
    case "ajuste":
      return "Ajuste feito pela Guilda";
    default:
      return "Mudança de saldo";
  }
}

const HOUR = 3_600_000;
export type RefundState =
  | { kind: "open"; text: string }
  | { kind: "returned"; text: string }
  | { kind: "none" };
/** Devolução desligada, colunas ausentes ou prazo nulo: a compra não tem devolução. */
export function refundState(
  p: Pick<Purchase, "refund_until" | "refunded_at">,
  enabled: boolean,
  now = Date.now(),
): RefundState {
  if (!enabled) return { kind: "none" };
  if (p.refunded_at)
    return {
      kind: "returned",
      text: "Devolvida em " + formatDay(p.refunded_at, now),
    };
  const left = p.refund_until ? Date.parse(p.refund_until) - now : 0;
  if (!(left > 0)) return { kind: "none" };
  const unit = left >= HOUR ? HOUR : 60_000,
    count = Math.floor(left / unit);
  return {
    kind: "open",
    text: !count
      ? "Falta menos de 1 minuto para devolver"
      : `${plural(count, "Falta", "Faltam")} ${count} ${
          unit === HOUR
            ? plural(count, "hora", "horas")
            : plural(count, "minuto", "minutos")
        } para devolver`,
  };
}

/** As 10 últimas e, além delas, toda compra que ainda pode ser devolvida. */
export const recentPurchases = (
  all: Purchase[],
  enabled: boolean,
  now = Date.now(),
) =>
  all.filter((p, i) => i < 10 || refundState(p, enabled, now).kind === "open");
