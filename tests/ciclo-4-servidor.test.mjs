import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createMockSupabase } from "../src/dev/mockSupabase.ts";

const andamento =
  "A sessão ainda pode estar em andamento. Cancele só depois do fim da duração prevista.";
const indisponivel = "Contrato indisponível para alteração";
const semCredito = "Sem créditos no ciclo atual";

function mock(scenario) {
  globalThis.location = { search: "?mock=" + scenario };
  const data = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
  globalThis.window = {};
  return createMockSupabase();
}
const table = async (db, name) => (await db.from(name).select("*")).data;
const action = (db, a, b) => db.rpc("guild_action", { a, b });
const ensure = (db) => db.rpc("guild_credits_ensure");
const cancel = (db, id, reason = "Faltou quórum") =>
  db.rpc("guild_edit", { a: "mission_cancel", b: { id, reason } });
const wallet = async (db) =>
  (await table(db, "guild_credits")).map((c) => [c.balance, c.unlimited]);
const reserve = (db, mission_id) =>
  action(db, "reserve", { mission_id, character_id: "mock-char-1" });
const message = async (promise) => (await promise).error?.message ?? null;

test("crédito do mês: leitura gera uma vez, com o valor do plano", async () => {
  let db = mock("c4_month");
  assert.deepEqual(await wallet(db), []);
  assert.deepEqual((await ensure(db)).data, { ok: true });
  await ensure(db);
  assert.deepEqual(await wallet(db), [[4, false]]);
  db = mock("c4_month_unlimited");
  await ensure(db);
  assert.deepEqual(await wallet(db), [[0, true]]);
});
test("crédito do mês: a reserva gera sem leitura antes, e gasta só um", async () => {
  const db = mock("c4_month");
  assert.equal(await message(reserve(db, "mock-mission-2")), null);
  assert.deepEqual(await wallet(db), [[3, false]]);
  await ensure(db);
  assert.deepEqual(await wallet(db), [[3, false]]);
});
test("crédito do mês: atraso, cancelada, vencida e sem plano não geram", async () => {
  for (const kind of ["past_due", "canceled", "expired", "no_plan"]) {
    const db = mock("c4_month_" + kind);
    await ensure(db);
    assert.deepEqual(await wallet(db), [], kind);
    assert.ok(await message(reserve(db, "mock-mission-2")), kind);
    assert.deepEqual(await wallet(db), [], kind);
  }
});
test("crédito do mês: lançamento manual com saldo 0 vale", async () => {
  const db = mock("c4_month_manual_zero");
  await ensure(db);
  assert.equal(await message(reserve(db, "mock-mission-2")), semCredito);
  assert.deepEqual(await wallet(db), [[0, false]]);
});
test("crédito do mês: ADM gera o de todos; troca de plano e reativação não dobram", async () => {
  const db = mock("c4_admin");
  await ensure(db);
  const saldo = async () =>
    Object.fromEntries(
      (await table(db, "guild_credits")).map((c) => [c.owner_id, c.balance]),
    );
  // mock-player é ADM e tem o lançamento de sempre; o mestre não recebe.
  const antes = {
    "mock-player": 20,
    "mock-c4-ayla": 3,
    "mock-c4-bento": 2,
  };
  assert.deepEqual(await saldo(), antes);
  for (const [plan, status] of [
    ["veterano", "canceled"],
    ["veterano", "active"],
  ]) {
    await action(db, "subscription_set", {
      owner_id: "mock-c4-bento",
      plan,
      status,
    });
    await ensure(db);
  }
  assert.deepEqual(await saldo(), antes);
});
test("crédito do mês: cortesia de ex-staff não vira Lendário pago", async () => {
  const db = mock("super_admin");
  await db.functions.invoke("guild-accounts", {
    body: { action: "role_change", id: "mock-gm", role: "player" },
  });
  const doMestre = async () => {
    await ensure(db);
    return (await table(db, "guild_credits")).find(
      (c) => c.owner_id === "mock-gm",
    );
  };
  assert.equal(await doMestre(), undefined);
  await action(db, "subscription_set", {
    owner_id: "mock-gm",
    plan: "lendario",
    status: "active",
  });
  assert.equal((await doMestre()).unlimited, true);
});

test("presença: 0 PEG com ouro é presente; sem o campo, nada muda", async () => {
  const close = async (one, two) => {
    const db = mock("c4_gm");
    const result = await action(db, "mission_close", {
      mission_id: "mock-c4-past",
      result: "Sucesso",
      narrative: "Relato",
      rewards: { "mock-c4-res-1": one, "mock-c4-res-2": two },
    });
    const rows = (await table(db, "guild_reservations")).filter(
      (r) => r.mission_id === "mock-c4-past",
    );
    return {
      db,
      error: result.error?.message ?? null,
      rows: rows.map((r) => [r.status, r.peg_awarded, r.gold_awarded_cp]),
    };
  };
  const ok = await close(
    { present: true, peg: 0, gold_cp: 1000 },
    { present: false, peg: 0, gold_cp: 0 },
  );
  assert.equal(ok.error, null);
  assert.deepEqual(ok.rows, [
    ["attended", 0, 1000],
    ["absent", 0, 0],
  ]);
  assert.ok(
    (await table(ok.db, "guild_notifications")).some((n) =>
      n.message.startsWith("Recompensas registradas: 0 PEG e 10 PO em "),
    ),
  );
  const old = await close({ peg: 1, gold_cp: 500 }, { peg: 0, gold_cp: 0 });
  assert.deepEqual(old.rows, [
    ["attended", 1, 500],
    ["absent", 0, 0],
  ]);
  for (const bad of [
    { present: false, peg: 0, gold_cp: 1000 },
    { present: false, peg: 1, gold_cp: 0 },
    { present: "true", peg: 1, gold_cp: 0 },
    { present: null, peg: 1, gold_cp: 0 },
    { peg: 0, gold_cp: 1000 },
  ]) {
    const refused = await close({ peg: 1 }, bad);
    assert.equal(refused.error, "Recompensa inválida");
    assert.ok(refused.rows.every(([status]) => status === "reserved"));
  }
});

test("sessão que não aconteceu: ADM cancela, e o crédito volta uma vez", async () => {
  const db = mock("c4_admin");
  assert.equal(await message(cancel(db, "mock-c4-ongoing")), andamento);
  assert.equal(
    await message(cancel(db, "mock-c4-past", "  ")),
    "Informe o motivo do cancelamento",
  );
  assert.equal(await message(cancel(db, "mock-c4-past")), null);
  assert.equal(await message(cancel(db, "mock-c4-past")), indisponivel);
  const saldo = await table(db, "guild_credits");
  assert.equal(saldo.find((c) => c.owner_id === "mock-c4-ayla").balance, 4);
  assert.ok(!saldo.some((c) => c.owner_id === "mock-c4-bento"));
  const m = (await table(db, "guild_missions")).find(
    (x) => x.id === "mock-c4-past",
  );
  assert.deepEqual(
    [m.status, m.booked, m.cancel_reason],
    ["canceled", 0, "Faltou quórum"],
  );
  assert.deepEqual(
    (await table(db, "guild_notifications"))
      .filter((n) => n.target_id === m.id)
      .map((n) => n.message),
    [
      "A sessão de A Vigília que Não Houve não aconteceu e foi cancelada. Seu crédito foi devolvido.",
      "A sessão de A Vigília que Não Houve não aconteceu e foi cancelada.",
    ],
  );
  assert.equal(await message(cancel(db, "mock-mission-5")), indisponivel);
});
test("sessão que não aconteceu: o mestre do contrato não cancela", async () => {
  const db = mock("c4_gm");
  assert.equal(await message(cancel(db, "mock-c4-past")), indisponivel);
});

test("MFA obrigatório: sem fator só lê o perfil e cadastra; depois administra", async () => {
  const db = mock("c4_super_no_mfa");
  assert.equal((await db.rpc("guild_mfa_required")).data, true);
  assert.equal((await table(db, "profiles"))[0].role, "super_admin");
  assert.deepEqual(await table(db, "guild_missions"), []);
  assert.equal(await message(ensure(db)), "Acesso não autorizado");
  const list = () =>
    db.functions.invoke("guild-accounts", { body: { action: "list" } });
  assert.match(await message(list()), /^Cadastre o segundo fator/);
  const { data } = await db.auth.mfa.enroll({ factorType: "totp" });
  await db.auth.mfa.challengeAndVerify({ factorId: data.id, code: "123456" });
  assert.equal(await message(ensure(db)), null);
  assert.equal(await message(list()), null);
});
test("MFA obrigatório: com fator exige aal2; sem a migração, nada muda", async () => {
  const db = mock("c4_super_mfa");
  assert.equal(await message(ensure(db)), "Acesso não autorizado");
  const old = mock("super_admin");
  assert.equal((await old.rpc("guild_mfa_required")).error.code, "PGRST202");
  assert.equal(await message(ensure(old)), null);
});

/** Roda a Edge Function de verdade, com cliente falso, na ação "list". */
async function edge({ factors = [], aal = "aal1", required }) {
  const db = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "a", email_confirmed_at: "2026-01-01" } },
        error: null,
      }),
      admin: {
        getUserById: async () => ({ data: { user: {} }, error: null }),
        mfa: { listFactors: async () => ({ data: { factors } }) },
        listUsers: async () => ({ data: { users: [] }, error: null }),
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { role: "super_admin" }, error: null }),
        }),
      }),
    }),
    rpc: async (name) => (assert.equal(name, "guild_mfa_required"), required),
  };
  const source = readFileSync(
    new URL("../supabase/functions/guild-accounts/index.ts", import.meta.url),
    "utf8",
  ).replace(/^import .*$/m, "");
  let handler;
  new Function("Deno", "createClient", stripTypeScriptTypes(source))(
    { serve: (fn) => (handler = fn), env: { get: () => "x" } },
    () => db,
  );
  const response = await handler(
    new Request("https://x.test", {
      method: "POST",
      headers: { authorization: `Bearer x.${btoa(JSON.stringify({ aal }))}.x` },
      body: JSON.stringify({ action: "list" }),
    }),
  );
  return response.status;
}
test("Edge Function: só exige o cadastro quando o banco diz que está ligado", async () => {
  const falha = (code) => ({ data: null, error: { code, message: "x" } });
  const fator = [{ status: "verified" }];
  assert.equal(await edge({ required: falha("PGRST202") }), 200);
  assert.equal(await edge({ required: { data: false, error: null } }), 200);
  assert.equal(await edge({ required: { data: true, error: null } }), 403);
  assert.equal(await edge({ required: falha("57014") }), 503);
  assert.equal(
    await edge({
      factors: [{ status: "unverified" }],
      required: { data: true, error: null },
    }),
    403,
  );
  // Com fator confirmado, a consulta nem é feita: ela não pode trancar ninguém.
  assert.equal(await edge({ factors: fator }), 403);
  assert.equal(await edge({ factors: fator, aal: "aal2" }), 200);
});
