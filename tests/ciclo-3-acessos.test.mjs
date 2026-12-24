import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { auditLabel } from "../src/features/accounts/auditLabel.ts";
import { createMockSupabase } from "../src/dev/mockSupabase.ts";

const actor = "c3000000-0000-4000-8000-000000000001",
  target = "c3000000-0000-4000-8000-000000000002";

/** Roda a Edge Function de verdade com um cliente falso; devolve as chamadas ao banco. */
async function changeRole({ rpcError = null, updateError = null }) {
  const calls = [];
  const db = {
    auth: {
      getUser: async () => ({
        data: { user: { id: actor, email_confirmed_at: "2026-01-01" } },
        error: null,
      }),
      admin: {
        getUserById: async () => ({ data: { user: {} }, error: null }),
        mfa: { listFactors: async () => ({ data: { factors: [] } }) },
      },
    },
    from: (table) => ({
      select: () => ({
        eq: (_, id) => ({
          single: async () => ({
            data: { id, role: id === actor ? "super_admin" : "player" },
            error: null,
          }),
        }),
      }),
      update: (values) => ({
        eq: async () => (
          calls.push(["update", table, values]),
          { error: updateError }
        ),
      }),
      insert: async (values) => (
        calls.push(["insert", table, values]),
        { error: null }
      ),
    }),
    // Sem a migração do segundo fator obrigatório (ver ciclo-4-servidor.test.mjs).
    rpc: async (name, args) =>
      name === "guild_mfa_required"
        ? { data: null, error: { code: "PGRST202", message: "x" } }
        : (calls.push(["rpc", name, args]), { error: rpcError }),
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
      headers: { authorization: `Bearer x.${btoa('{"aal":"aal1"}')}.x` },
      body: JSON.stringify({ action: "role_change", id: target, role: "gm" }),
    }),
  );
  return { status: response.status, body: await response.json(), calls };
}
const rpc = ["rpc", "guild_role_change", { actor, target, new_role: "gm" }];

test("acessos: banco novo troca e registra numa chamada só", async () => {
  const r = await changeRole({});
  assert.deepEqual(r.body, { ok: true, audit: true });
  assert.deepEqual(r.calls, [rpc]);
});
test("acessos: banco sem a função usa o caminho antigo, sem as colunas novas", async () => {
  const r = await changeRole({ rpcError: { code: "PGRST202", message: "x" } });
  assert.deepEqual(r.body, { ok: true, audit: true });
  assert.deepEqual(r.calls, [
    rpc,
    ["update", "profiles", { role: "gm" }],
    [
      "insert",
      "account_admin_audit",
      { actor_id: actor, target_id: target, action: "role_change" },
    ],
  ]);
});
test("acessos: recusa do banco não cai no caminho antigo", async () => {
  const last = { code: "P0001", message: "Último Super ADM" };
  let r = await changeRole({ rpcError: last });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, last.message);
  assert.deepEqual(r.calls, [rpc]);
  // Erro interno não vaza detalhe do banco.
  r = await changeRole({ rpcError: { code: "42501", message: "detalhe" } });
  assert.equal(r.body.error, "Não foi possível alterar o cargo.");
  assert.deepEqual(r.calls, [rpc]);
  // Gatilho no ar, função ainda fora do cache da API: recusa e não registra.
  r = await changeRole({
    rpcError: { code: "PGRST202", message: "x" },
    updateError: last,
  });
  assert.equal(r.body.error, last.message);
  assert.equal(r.calls.length, 2);
});

test("acessos: registro mostra de X para Y só quando há os dois cargos", () => {
  const entry = { id: 1, actor_id: actor, target_id: target, created_at: "" };
  const label = (extra) => auditLabel({ ...entry, ...extra });
  assert.equal(
    label({ action: "role_change", old_role: "super_admin", new_role: "gm" }),
    "Cargo alterado de Super ADM para Mestre",
  );
  assert.equal(label({ action: "role_change" }), "Cargo alterado");
  assert.equal(
    label({ action: "role_change", old_role: null, new_role: null }),
    "Cargo alterado",
  );
  assert.equal(label({ action: "create" }), "Conta criada");
});

test("mock: troca de cargo registra antigo e novo e recusa como o servidor", async () => {
  const mock = (scenario) => {
    globalThis.location = { search: "?mock=" + scenario };
    const data = new Map();
    globalThis.sessionStorage = {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
    };
    globalThis.window = {};
    return createMockSupabase();
  };
  const db = mock("super_admin");
  const change = (id, role, client = db) =>
    client.functions.invoke("guild-accounts", {
      body: { action: "role_change", id, role },
    });
  const { data } = await db.from("profiles").select("*");
  const me = data.find((p) => p.role === "super_admin"),
    gm = data.find((p) => p.role === "gm");
  assert.equal((await change(gm.id, "admin")).data.ok, true);
  const audit = (await db.from("account_admin_audit").select("*")).data;
  assert.equal(audit.length, 1);
  assert.equal(auditLabel(audit[0]), "Cargo alterado de Mestre para ADM");
  for (const [id, role] of [
    [gm.id, "admin"],
    [gm.id, "rei"],
    [me.id, "player"],
    ["nada", "gm"],
  ]) {
    const { error } = await change(id, role);
    assert.equal((await error.context.json()).error, error.message);
  }
  assert.ok((await change(gm.id, "player", mock("admin"))).error);
  assert.equal(
    (await db.from("account_admin_audit").select("*")).data.length,
    1,
  );
});
