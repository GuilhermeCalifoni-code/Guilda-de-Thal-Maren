import { test } from "node:test";
import assert from "node:assert/strict";
import { isEnabled, loadFeatures } from "../src/lib/features.ts";
import {
  goldChange,
  ledgerTitle,
  LEDGER_PAGE,
  loadLedgerPage,
  pegChange,
  recentPurchases,
  refundState,
} from "../src/lib/ledger.ts";

const plain = (s) => s.replace(/\u00a0/g, " ");
const now = Date.parse("2026-12-25T15:00:00Z");
const inMs = (ms) => ({
  refund_until: new Date(now + ms).toISOString(),
  refunded_at: null,
});
const text = (ms) => refundState(inMs(ms), true, now).text;
const MIN = 60_000,
  HOUR = 60 * MIN;

test("interruptores: só true liga; ausência e erro desligam sem falhar", async () => {
  const on = async (ask) =>
    isEnabled(await loadFeatures(ask), "purchase_refund");
  const reply = (data, error = null) => on(async () => ({ data, error }));
  assert.equal(await reply({ purchase_refund: true }), true);
  for (const data of [{ purchase_refund: false }, {}, null, "true", [], 1])
    assert.equal(await reply(data), false);
  assert.equal(await reply({ purchase_refund: "true" }), false);
  assert.equal(await reply(null, { code: "PGRST202" }), false);
  assert.equal(
    await reply({ purchase_refund: true }, { code: "57014" }),
    false,
  );
  assert.equal(
    await on(async () => {
      throw new Error("sem rede");
    }),
    false,
  );
  assert.equal(isEnabled(undefined, "purchase_refund"), false);
});

test("extrato: página, cursor, tabela ausente e erro verdadeiro", async () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => ({ id: 100 - i }));
  const page = (n) =>
    loadLedgerPage(async (limit) => ({
      data: lines(n).slice(0, limit),
      error: null,
    }));
  assert.deepEqual(await page(0), { missing: false, rows: [], next: null });
  assert.equal((await page(LEDGER_PAGE)).next, null);
  const long = await page(LEDGER_PAGE + 1);
  assert.equal(long.rows.length, LEDGER_PAGE);
  assert.equal(long.next, long.rows.at(-1).id);
  const fail = (code) =>
    loadLedgerPage(async () => ({ error: { code, message: "falhou" } }));
  assert.equal((await fail("PGRST205")).missing, true);
  for (const code of ["57014", "42501", ""])
    await assert.rejects(fail(code), /Não foi possível consultar/);
});

test("extrato: variação com sinal e nome do lançamento", () => {
  assert.equal(plain(goldChange(1550)), "+15,5 PO");
  assert.equal(plain(goldChange(-1000)), "−10 PO");
  assert.equal(pegChange(2), "+2 PEG");
  assert.equal(pegChange(-1), "−1 PEG");
  assert.equal(ledgerTitle("recompensa", "O Farol"), "Recompensa de O Farol");
  assert.equal(ledgerTitle("recompensa"), "Recompensa de um contrato");
  assert.equal(ledgerTitle("compra", "Escudo"), "Comprou Escudo");
  assert.equal(ledgerTitle("devolucao"), "Devolveu um item ao Mercado");
  assert.equal(ledgerTitle("futuro"), "Mudança de saldo");
});

test("devolução: prazo, singular, devolvida, regra antiga e desligada", () => {
  assert.equal(text(24 * HOUR), "Faltam 24 horas para devolver");
  assert.equal(text(2 * HOUR - 1), "Falta 1 hora para devolver");
  assert.equal(text(HOUR - 1), "Faltam 59 minutos para devolver");
  assert.equal(text(MIN), "Falta 1 minuto para devolver");
  assert.equal(text(MIN - 1), "Falta menos de 1 minuto para devolver");
  const kind = (p, enabled = true) => refundState(p, enabled, now).kind;
  assert.equal(kind(inMs(0)), "none");
  assert.equal(kind({ refund_until: null, refunded_at: null }), "none");
  assert.equal(kind({}), "none");
  const returned = { ...inMs(HOUR), refunded_at: "2026-12-25T14:00:00Z" };
  assert.equal(
    refundState(returned, true, now).text,
    "Devolvida em Sex, 25 dez",
  );
  assert.equal(kind(returned, false), "none");
  assert.equal(kind(inMs(HOUR), false), "none");
});

test("compras recentes: 10 últimas e toda compra ainda no prazo", () => {
  const all = Array.from({ length: 14 }, (_, i) => ({
    id: String(i),
    ...inMs(i < 12 ? HOUR : -HOUR),
  }));
  assert.equal(recentPurchases(all, true, now).length, 12);
  assert.equal(recentPurchases(all, false, now).length, 10);
});
