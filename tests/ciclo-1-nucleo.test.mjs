import test from "node:test";
import assert from "node:assert/strict";
import {
  canKeepAccess,
  failureType,
  settleAccess,
} from "../src/lib/accessCheck.ts";
import { currentCycle, cycle } from "../src/lib/rules.ts";
import { getContractAction } from "../src/lib/contractAction.ts";
import { nextTable } from "../src/lib/nextTable.ts";

const access = (uid = "a", role = "player", factor = null) => ({
  uid,
  profile: { display_name: "Mira", role },
  factor,
});
const transient = { type: "transient", message: "rede" };
const refused = { type: "refused", message: "recusado" };

test("acesso: distingue falha de rede de recusa", () => {
  for (const [error, status] of [
    [{ name: "AuthRetryableFetchError", status: 0 }],
    [{ name: "AuthRetryableFetchError", status: 503 }],
    [{ name: "AuthApiError", status: 500 }],
    [{ name: "AuthApiError", status: 429 }],
    [new TypeError("Failed to fetch")],
    [{ code: "", message: "TypeError: Failed to fetch" }, 0],
    [{ code: "57014" }, 500],
    [{ code: "PGRST002" }, 503],
  ])
    assert.equal(failureType(error, status), "transient");
  for (const [error, status] of [
    [{ name: "AuthApiError", status: 401 }],
    [{ name: "AuthApiError", status: 403 }],
    [{ name: "AuthSessionMissingError", status: 400 }],
    [{ code: "PGRST116" }, 406],
    [{ code: "PGRST116" }],
    [{ code: "PGRST301" }, 401],
    [{ code: "42501" }, 403],
  ])
    assert.equal(failureType(error, status), "refused");
});
test("acesso: só o mesmo usuário já validado e sem fator pendente continua", () => {
  assert.equal(canKeepAccess(access(), "a"), true);
  assert.equal(canKeepAccess(access(), "b"), false);
  assert.equal(canKeepAccess(access(), undefined), false);
  assert.equal(canKeepAccess(null, "a"), false);
  assert.equal(canKeepAccess(access("a", "player", "totp"), "a"), false);
});
test("acesso: falha passageira mantém; recusa, outro usuário e 1ª validação não", () => {
  const previous = access();
  assert.deepEqual(settleAccess(previous, "a", transient), {
    access: previous,
    error: "",
    revalidate: true,
  });
  for (const [prev, uid, outcome] of [
    [previous, "a", refused],
    [previous, "b", transient],
    [null, "a", transient],
    [access("a", "player", "totp"), "a", transient],
    [previous, "a", { type: "granted", access: access("b") }],
  ]) {
    const next = settleAccess(prev, uid, outcome);
    assert.equal(next.access, null);
    assert.ok(next.error);
    assert.equal(next.revalidate, false);
  }
});
test("acesso: revalidação reflete cargo novo e segundo fator exigido", () => {
  const promoted = access("a", "gm"),
    blocked = access("a", "player", "totp");
  for (const next of [promoted, blocked])
    assert.equal(
      settleAccess(access(), "a", { type: "granted", access: next }).access,
      next,
    );
});

test("ciclo: vira à meia-noite de São Paulo, não do UTC", () => {
  assert.equal(currentCycle(new Date("2027-01-01T02:59:59Z")), "2026-12-01");
  assert.equal(currentCycle(new Date("2027-01-01T03:00:00Z")), "2027-01-01");
  assert.equal(currentCycle(Date.UTC(2026, 6, 15)), "2026-07-01");
  assert.equal(cycle, currentCycle());
});

const now = Date.UTC(2026, 11, 21, 12);
const mission = {
  id: "x",
  gm_id: "master",
  status: "open",
  starts_at: new Date(now + 72 * 3600000).toISOString(),
  capacity: 4,
  booked: 3,
  band: 1,
};
const action = (changes = {}) =>
  getContractAction({
    mission,
    character: { id: "c", name: "Mira", level: 2 },
    wallet: { balance: 2, unlimited: false },
    wait: { status: "waiting" },
    uid: "player",
    now,
    ...changes,
  });
test("fila: com vaga aberta reserva pelo fluxo normal e ainda pode sair", () => {
  const a = action();
  assert.equal(a.kind, "reserve");
  assert.equal(a.status, "waiting");
  assert.equal(a.label, "Reservar com Mira");
  assert.equal(a.canLeaveWait, true);
  assert.match(a.legend, /^Abriu uma vaga! Usa 1 crédito/);
  assert.equal(action({ wait: undefined }).canLeaveWait, undefined);
});
test("fila: mesa ainda cheia só permite sair", () => {
  const a = action({ mission: { ...mission, booked: 4 } });
  assert.equal(a.kind, "wait_leave");
  assert.equal(a.legend, undefined);
});
test("fila: reserva bloqueada mantém a saída e explica o motivo", () => {
  for (const [changes, reason] of [
    [{ subscription: "past_due" }, /Assinatura em atraso/],
    [{ subscription: null }, /Assinatura inativa/],
    [{ subscriptionReady: false }, /Consultando assinatura/],
    [{ wallet: { balance: 0 } }, /Sem créditos/],
    [{ character: { id: "c", name: "Mira", level: 9 } }, /Nível fora da faixa/],
    [{ character: undefined }, /Crie um personagem/],
    [{ uid: "master" }, /Você mestra/],
  ]) {
    const a = action(changes);
    assert.equal(a.kind, "wait_leave");
    assert.match(a.legend, reason);
  }
});

const table = (id, hours, status = "open") => ({
  id,
  status,
  starts_at: new Date(now + hours * 3600000).toISOString(),
});
const next = (...missions) => {
  const found = nextTable(missions, new Set(missions.map((m) => m.id)), now);
  return found && [found.mission.id, found.phase];
};
test("próxima mesa: em andamento, depois futura, depois a que espera o mestre", () => {
  assert.deepEqual(next(table("f", 5), table("j", -1)), ["j", "ongoing"]);
  assert.deepEqual(next(table("g", 9), table("f", 5), table("v", -200)), [
    "f",
    "upcoming",
  ]);
  assert.deepEqual(next(table("v", -200), table("w", -90)), ["w", "awaiting"]);
  assert.equal(
    next(table("c", -1, "closed"), table("d", 2, "canceled")),
    undefined,
  );
  assert.equal(nextTable([table("f", 5)], new Set(), now), undefined);
});
