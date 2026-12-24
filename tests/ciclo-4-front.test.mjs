import { test } from "node:test";
import assert from "node:assert/strict";
import { loadCredits, supportOf } from "../src/lib/monthlyCredits.ts";
import {
  attendanceCount,
  attendanceProblem,
  attendanceText,
  summaryText,
  toReward,
} from "../src/lib/attendance.ts";
import {
  isOverdue,
  missionEnd,
  refundLines,
} from "../src/lib/overdueMission.ts";
import {
  dayValue,
  paidPlan,
  periodEnd,
  planEffect,
  planText,
  playersWithoutPlan,
} from "../src/lib/memberPlan.ts";
import {
  canKeepAccess,
  factorRequirement,
  isOpen,
  settleAccess,
} from "../src/lib/accessCheck.ts";

const ok = (data) => async () => ({ data, error: null });
const fail = (code) => async () => ({ data: null, error: { code } });
const plain = (s) => s.replace(/\u00a0/g, " ");

test("crédito do mês: gera antes de ler; banco antigo é ignorado", async () => {
  const order = [];
  const row = [{ balance: 3 }];
  const step = (name, fn) => () => (order.push(name), fn());
  const run = (ensure, read, role = "player") =>
    loadCredits(step("gerar", ensure), step("ler", read), role);
  assert.deepEqual((await run(ok({ ok: true }), ok(row))).data, row);
  assert.deepEqual(order, ["gerar", "ler"]);
  assert.deepEqual((await run(fail("PGRST202"), ok(row))).data, row);
  assert.deepEqual((await run(fail("PGRST202"), ok([]))).data, []);
  // Outra falha não esconde o saldo, e também não inventa "sem créditos".
  assert.deepEqual((await run(fail("57014"), ok(row))).data, row);
  assert.match(
    (await run(fail("57014"), ok([]))).error.message,
    /Não foi possível conferir/,
  );
  assert.deepEqual((await run(fail("57014"), ok([]), "gm")).data, []);
  assert.equal((await run(ok(), fail("42501"))).error.code, "42501");
  assert.equal(supportOf({ error: { code: "PGRST202" } }), "missing");
});

test("presença: ausente zera; presente pode ter 0 PEG e ouro", () => {
  const draft = { peg: "2", gold: "10.55" };
  assert.deepEqual(toReward({ ...draft, present: true }), {
    present: true,
    peg: 2,
    gold_cp: 1055,
  });
  assert.deepEqual(toReward({ ...draft, present: false }), {
    present: false,
    peg: 0,
    gold_cp: 0,
  });
  const zero = toReward({ present: true, peg: "0", gold: "0" });
  assert.equal(summaryText(zero), "Presente · sem recompensas");
  const absent = toReward({ ...draft, present: false });
  assert.equal(summaryText(absent), "Ausente");
  assert.equal(
    attendanceCount([zero, absent, absent]),
    "1 presente e 2 ausentes",
  );
  assert.equal(
    attendanceCount([zero, zero, absent]),
    "2 presentes e 1 ausente",
  );
});
test("presença: 0 PEG só é enviado quando o servidor sabe registrar", () => {
  const zero = { present: true, peg: 0, gold_cp: 0 },
    absent = { present: false, peg: 0, gold_cp: 0 },
    one = { present: true, peg: 1, gold_cp: 0 };
  assert.equal(attendanceProblem([zero], "ready"), "");
  assert.match(attendanceProblem([one, zero], "missing"), /gravaria ausência/);
  assert.match(attendanceProblem([zero], "failed"), /Não foi possível/);
  assert.match(attendanceProblem([zero], undefined), /Não foi possível/);
  assert.equal(attendanceProblem([one, absent], "missing"), "");
});
test("presença gravada: 0 PEG aparece como presente", () => {
  const text = (status, peg_awarded, gold_awarded_cp) =>
    plain(attendanceText({ status, peg_awarded, gold_awarded_cp }));
  assert.equal(text("attended", 0, 0), "Presente · sem recompensas");
  assert.equal(text("attended", 0, 1000), "Presente · 0 PEG · 10 PO");
  assert.equal(text("absent", 0, 0), "Ausente");
});

test("contrato vencido: só aberto e depois da duração prevista", () => {
  const m = {
    status: "open",
    starts_at: "2026-12-20T21:00:00Z",
    duration_minutes: 180,
  };
  const end = Date.parse("2026-12-21T00:00:00Z");
  assert.equal(missionEnd(m), end);
  assert.equal(isOverdue(m, end - 1), false);
  assert.equal(isOverdue(m, end), true);
  assert.equal(isOverdue({ ...m, status: "closed" }, end), false);
});
test("contrato vencido: só volta crédito gasto no mês corrente", () => {
  const now = { spent: true, cycle: "2026-12-01" },
    old = { spent: true, cycle: "2026-11-01" },
    free = { spent: false, cycle: "2026-12-01" };
  assert.deepEqual(refundLines([now, now, old, free], "2026-12-01"), [
    "2 créditos gastos neste mês voltam aos jogadores.",
    "1 crédito gasto em mês anterior não volta.",
    "1 reserva não gastou crédito.",
  ]);
  assert.deepEqual(refundLines([], "2026-12-01"), [
    "Não há reservas ativas: nenhum crédito muda.",
  ]);
});

const now = Date.parse("2026-12-24T15:00:00Z");
test("plano: sem plano inclui cortesia que sobrou, e nunca a staff", () => {
  const members = [
    { id: "a", role: "player" },
    { id: "b", role: "player" },
    { id: "c", role: "player" },
    { id: "d", role: "gm" },
  ];
  const subs = [
    { owner_id: "a", plan: "veterano", provider: null },
    { owner_id: "b", plan: "lendario", provider: "staff" },
  ];
  assert.deepEqual(
    playersWithoutPlan(members, subs).map((m) => m.id),
    ["b", "c"],
  );
  assert.equal(paidPlan({ plan: "lendario", provider: null }), "lendario");
});
test("plano: vencimento vale até o fim do dia em São Paulo", () => {
  assert.equal(periodEnd(""), null);
  assert.equal(periodEnd("2026-12-31"), "2027-01-01T02:59:59.000Z");
  assert.equal(dayValue("2027-01-01T02:59:59.000Z"), "2026-12-31");
  // Sem troca de dia, o horário que já existia continua.
  const saved = "2026-12-31T12:00:00+00:00";
  assert.equal(periodEnd("2026-12-31", saved), saved);
});
test("plano: texto e efeito nos créditos", () => {
  const value = {
    plan: "explorador",
    status: "active",
    current_period_end: "2027-01-01T02:59:59Z",
  };
  assert.equal(
    planText(value, now),
    "Explorador · Ativa · vence em Qui, 31 dez",
  );
  assert.match(
    planText({ ...value, current_period_end: "2025-12-20T12:00:00Z" }, now),
    /venceu em Sáb, 20 dez 2025$/,
  );
  const effect = (part, launched = false, support = "ready") =>
    planEffect({ ...value, ...part }, launched, support, now);
  assert.match(effect({}), /recebe 4 créditos/);
  assert.match(effect({ plan: "lendario" }), /ilimitados/);
  assert.match(effect({}, true), /a partir do mês seguinte/);
  assert.match(effect({ status: "past_due" }), /não faz reserva nova/);
  assert.match(effect({ plan: null }), /^Sem plano/);
  assert.match(
    effect({ current_period_end: "2026-12-20T12:00:00Z" }),
    /vencimento já passou/,
  );
  assert.match(effect({}, false, "missing"), /à mão/);
});

test("MFA: só a resposta clara liga ou desliga a exigência", () => {
  const error = (code) => ({ data: null, error: { code } });
  assert.equal(factorRequirement({ data: true, error: null }), "required");
  assert.equal(factorRequirement({ data: false, error: null }), "recommended");
  assert.equal(factorRequirement(error("PGRST202")), "recommended");
  for (const result of [
    error("57014"),
    error(undefined),
    { data: null, error: null },
    { data: [], error: null },
  ])
    assert.equal(factorRequirement(result), "unknown");
});
test("MFA: cadastro exigido fecha o portal e não é mantido por falha de rede", () => {
  const access = (enrollment) => ({
    uid: "a",
    profile: { role: "super_admin" },
    factor: null,
    enrollment,
  });
  assert.equal(isOpen(access("required")), false);
  assert.equal(isOpen(access("recommended")), true);
  assert.equal(isOpen({ ...access(), factor: "totp" }), false);
  assert.equal(canKeepAccess(access("required"), "a"), false);
  const outcome = { type: "granted", access: access("required") };
  assert.equal(
    isOpen(settleAccess(access("recommended"), "a", outcome).access),
    false,
  );
  const down = { type: "transient", message: "x" };
  assert.equal(settleAccess(access("required"), "a", down).access, null);
  assert.equal(settleAccess(null, "a", down).access, null);
});
