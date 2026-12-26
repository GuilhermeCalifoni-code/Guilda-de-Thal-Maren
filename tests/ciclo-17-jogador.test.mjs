import { test } from "node:test";
import assert from "node:assert/strict";
import { getContractAction } from "../src/lib/contractAction.ts";
import {
  canceledText,
  cancelNotes,
  refundOf,
} from "../src/lib/reservationRules.ts";
import { rescheduled } from "../src/lib/reschedule.ts";
import { isRewardFix, ledgerTitle, purchaseName } from "../src/lib/ledger.ts";
import { noticeView } from "../src/lib/lanternaRecords.ts";

const now = Date.parse("2027-01-05T12:00:00Z"),
  uid = "eu";
const mission = (over = {}) => ({
  id: "m1",
  gm_id: "gm",
  title: "A Maré",
  status: "open",
  starts_at: "2027-01-05T18:00:00Z",
  duration_minutes: 180,
  capacity: 4,
  booked: 1,
  band: 1,
  session_level: null,
  rescheduled_at: "2027-01-03T12:00:00Z",
  rescheduled_from: "2027-01-04T18:00:00Z",
  reschedule_reason: "Viagem",
  ...over,
});
const moved = {
  id: "r1",
  mission_id: "m1",
  status: "reserved",
  spent: true,
  cycle: "2026-12-01",
  rescheduled_at: "2027-01-03T12:00:00Z",
};
const act = (over = {}) =>
  getContractAction({
    mission: mission(),
    uid,
    reservation: moved,
    cancelHours: 24,
    lateWithdraw: true,
    now,
    ...over,
  });

test("remarcado: cancela até o início, com o crédito de outro mês, e nunca desiste", () => {
  const a = act();
  assert.equal(a.kind, "cancel");
  assert.equal(a.canWithdraw, undefined);
  assert.match(a.legend, /até o início, Ter, 5 jan · 15h/);
  assert.match(a.legend, /O crédito volta, mesmo sendo de um mês anterior/);
  // Mesa aberta: entra e ainda cancela.
  const open = act({ roomOpen: true });
  assert.equal(open.kind, "cancel");
  assert.equal(open.roomLink, "/mesa/m1");
  // Começou: acaba o direito, e a mesa continua acessível.
  const start = Date.parse("2027-01-05T18:00:00Z");
  assert.equal(act({ now: start }).kind, "none");
  assert.equal(act({ now: start, roomOpen: true }).kind, "link");
  assert.equal(act({ now: start, roomOpen: true }).canWithdraw, undefined);
});

test("remarcado: sem gasto ou com créditos ilimitados, nada é prometido", () => {
  for (const over of [
    { reservation: { ...moved, spent: false } },
    { wallet: { unlimited: true, balance: 0 } },
    { staff: true },
  ])
    assert.doesNotMatch(act(over).legend, /volta/);
  assert.equal(refundOf(moved, now, true), "unlimited");
  assert.doesNotMatch(canceledText("unlimited"), /volt/);
});

test("reserva posterior à remarcação e banco sem as colunas: prazo normal", () => {
  for (const rescheduled_at of [null, undefined]) {
    const r = { ...moved, rescheduled_at };
    assert.equal(act({ reservation: r }).kind, "withdraw");
    assert.equal(act({ reservation: r, lateWithdraw: false }).kind, "none");
    assert.match(cancelNotes(mission(), r, 24, now).credit, /não volta/);
  }
});

test("aviso de remarcado: datas, motivo e choque só para quem participa", () => {
  const other = mission({
    id: "m2",
    title: "A Ponte",
    starts_at: "2027-01-05T19:00:00Z",
  });
  const show = (m, joined = true) =>
    rescheduled(m, [m, other], new Set(["m1", "m2"]), uid, joined, now);
  const info = show(mission());
  assert.equal(info.from, "Seg, 4 jan · 15h");
  assert.equal(info.to, "Ter, 5 jan · 15h");
  assert.equal(info.reason, "Viagem");
  assert.match(info.clash, /A Ponte/);
  assert.equal(show(mission(), false).clash, undefined);
  assert.equal(show(mission({ status: "canceled" })), null);
  assert.equal(show(mission({ starts_at: "2027-01-05T12:00:00Z" })), null);
  const { rescheduled_at, rescheduled_from, reschedule_reason, ...old } =
    mission();
  assert.equal(show(old), null);
});

test("extrato: só o ajuste com contrato e motivo é correção de recompensa", () => {
  const fix = { kind: "ajuste", reference_id: "m1", note: "Faltou 1 PEG" };
  assert.equal(isRewardFix(fix), true);
  for (const over of [
    { note: null },
    { note: undefined },
    { reference_id: null },
    { kind: "compra" },
  ])
    assert.equal(isRewardFix({ ...fix, ...over }), false);
  assert.equal(
    ledgerTitle("ajuste", "A Maré", true),
    "Recompensa corrigida: A Maré",
  );
  assert.equal(ledgerTitle("ajuste", undefined, true), "Recompensa corrigida");
  assert.equal(ledgerTitle("ajuste"), "Ajuste feito pela Guilda");
});

test("compra: o nome do dia, com o do item como reserva", () => {
  const items = [{ id: "i", name: "Escudo novo" }];
  assert.equal(
    purchaseName({ item_id: "i", item_name: "Escudo" }, items),
    "Escudo",
  );
  assert.equal(
    purchaseName({ item_id: "i", item_name: null }, items),
    "Escudo novo",
  );
  assert.equal(purchaseName({ item_id: "i" }, items), "Escudo novo");
  assert.equal(purchaseName(undefined, items), undefined);
});

test("mensagens: remarcação abre o contrato e correção abre o extrato", () => {
  const view = (kind, message) => noticeView({ kind, message });
  const when = "de 04/01/2027 às 15:00 para 05/01/2027 às 15:00.";
  for (const start of [
    "O contrato A Maré foi remarcado ",
    "O contrato A Maré, em que você espera vaga, foi remarcado ",
    "O seu contrato A Maré foi remarcado ",
  ]) {
    const v = view("notice", start + when);
    assert.equal(v.title, "Contrato remarcado");
    assert.equal(v.path, "/contratos/");
  }
  const fix = view(
    "reward",
    "A recompensa de A Maré foi corrigida de 1 PEG e 5 PO para 2 PEG e 5 PO. Motivo: x",
  );
  assert.deepEqual(
    [fix.title, fix.path, fix.hash],
    ["Recompensa corrigida", "/personagens/", "#extrato"],
  );
  const usual = view(
    "reward",
    "Recompensas registradas: 2 PEG e 5 PO em A Maré.",
  );
  assert.deepEqual(
    [usual.title, usual.hash],
    ["Recompensa recebida", undefined],
  );
  assert.equal(view("notice", "Aviso").title, "Aviso da Guilda");
});
