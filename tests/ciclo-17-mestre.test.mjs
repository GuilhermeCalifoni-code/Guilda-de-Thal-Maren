import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createMockSupabase } from "../src/dev/mockSupabase.ts";
import { isEnabled } from "../src/lib/features.ts";
import { currentCycle } from "../src/lib/rules.ts";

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
const rpc = async (db, name, a, b) => {
  const { data, error } = await db.rpc(name, { a, b });
  return error?.message ?? data;
};
const manage = (db, a, b) => rpc(db, "guild_manage", a, b);
const table = async (db, name) => (await db.from(name).select("*")).data;
const find = async (db, name, id) =>
  (await table(db, name)).find((x) => x.id === id);
const days = (n) =>
  new Date(Math.ceil(Date.now() / 60000) * 60000 + n * 86400000).toISOString();
const off = "Esta função ainda não está disponível";
const contract = {
  title: "Novo",
  description: "D",
  duration_minutes: 120,
  capacity: 3,
  band: 1,
  difficulty: 2,
  art: 1,
};

test("ciclo 17: desligado por padrão e ausente no banco antigo", async () => {
  for (const scenario of ["admin", "prod_admin"]) {
    const db = mock(scenario),
      { data } = await db.rpc("guild_features");
    for (const name of [
      "reschedule",
      "reward_fix",
      "gm_no_overlap",
      "item_edit",
    ])
      assert.equal(isEnabled(data, name), false);
    for (const a of ["mission_reschedule", "reward_fix", "item_edit"])
      assert.equal(await manage(db, a, {}), off);
  }
  const { data } = await mock("c17_admin").rpc("guild_features");
  assert.equal(isEnabled(data, "reschedule"), true);
});

test("remarcar: avisa inscritos e fila, e recusa a edição que pularia o aviso", async () => {
  const db = mock("c17_gm"),
    id = "mock-c17-booked",
    before = await find(db, "guild_missions", id),
    body = {
      mission_id: id,
      starts_at: days(5),
      expected_starts_at: before.starts_at,
      reason: "Viagem",
    };
  assert.match(
    await manage(db, "mission_reschedule", { ...body, reason: " " }),
    /motivo/,
  );
  assert.match(
    await manage(db, "mission_reschedule", { ...body, starts_at: days(0.9) }),
    /24 horas/,
  );
  assert.equal(
    await manage(db, "mission_reschedule", { ...body, starts_at: days(367) }),
    "A nova data pode ser no máximo daqui a 1 ano",
  );
  assert.equal((await manage(db, "mission_reschedule", body)).ok, true);
  assert.match(await manage(db, "mission_reschedule", body), /^A data mudou/);
  const after = await find(db, "guild_missions", id);
  assert.equal(after.rescheduled_from, before.starts_at);
  assert.equal(after.reschedule_reason, "Viagem");
  assert.ok(
    (await find(db, "guild_reservations", "mock-c17-res-1")).rescheduled_at,
  );
  // Reserva de contrato encerrado não ganha o direito.
  assert.equal(
    (await find(db, "guild_reservations", "mock-c17-done-1")).rescheduled_at,
    null,
  );
});

test("remarcado e cancelado: volta o crédito de qualquer mês, uma vez", async (t) => {
  // Ayla pagou com crédito deste mês e Bento com o do mês passado.
  const id = "mock-c17-booked";
  for (const [times, happened, unlimited] of [
    [0, true],
    [1, true],
    [2, true],
    [0, false],
    [2, false],
    [1, true, true],
  ]) {
    const db = mock("c17_admin");
    for (let i = 1; i <= times; i++) {
      const { starts_at } = await find(db, "guild_missions", id);
      // Os contratos de teste têm data fixa: conforme a hora em que o teste
      // roda, a nova data cai sobre outra mesa do mesmo mestre. Desvia meio dia.
      let result;
      for (const shift of [0, 0.5])
        if (!result?.ok)
          result = await manage(db, "mission_reschedule", {
            mission_id: id,
            starts_at: days(3 + i + shift),
            expected_starts_at: starts_at,
            reason: "x",
          });
      assert.equal(result.ok, true, String(result));
    }
    // Passa da data da sessão sem que ela tenha acontecido.
    if (!happened)
      t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 7 * 86400000 });
    for (const n of [1, 2])
      await rpc(db, "guild_action", "credit_set", {
        owner_id: "mock-c17-" + n,
        balance: 2,
        unlimited: !!unlimited,
      });
    const sameMonth =
      (await find(db, "guild_reservations", "mock-c17-res-1")).cycle ===
      currentCycle();
    const cancel = () =>
      rpc(db, "guild_edit", "mission_cancel", { id, reason: "Fim" });
    assert.equal((await cancel()).ok, true);
    assert.equal(await cancel(), "Contrato indisponível para alteração");
    const credits = await table(db, "guild_credits"),
      notices = await table(db, "guild_notifications");
    for (const [n, back] of [
      [1, sameMonth || times > 0],
      [2, times > 0],
    ]) {
      const owner = "mock-c17-" + n,
        cycle = currentCycle();
      const { balance } = credits.find(
        (x) => x.owner_id === owner && x.cycle === cycle,
      );
      // No mês corrente com ilimitado, a devolução comum já soma ao saldo, que não conta.
      if (!unlimited || n === 2)
        assert.equal(balance, back && !unlimited ? 3 : 2);
      const { message } = notices.findLast(
        (x) => x.owner_id === owner && x.kind === "cancellation",
      );
      assert.equal(message.includes(" Seu crédito foi devolvido."), back);
      assert.equal(message.includes("não volta"), !back && happened);
    }
    t.mock.timers.reset();
  }
});

test("remarcado e cancelado: quem não gastou crédito não recebe", async () => {
  // O ADM reserva por cortesia, sem gastar.
  const db = mock("c17_admin"),
    id = "mock-c17-other",
    [hero] = await table(db, "guild_characters"),
    before = await table(db, "guild_credits");
  const { ok } = await rpc(db, "guild_action", "reserve", {
    mission_id: id,
    character_id: hero.id,
  });
  assert.equal(ok, true);
  const { starts_at } = await find(db, "guild_missions", id);
  await manage(db, "mission_reschedule", {
    mission_id: id,
    starts_at: days(12),
    expected_starts_at: starts_at,
    reason: "x",
  });
  await rpc(db, "guild_edit", "mission_cancel", { id, reason: "Fim" });
  assert.deepEqual(await table(db, "guild_credits"), before);
  const { message } = (await table(db, "guild_notifications")).findLast(
    (x) => x.kind === "cancellation" && x.target_id === id,
  );
  assert.doesNotMatch(message, /crédito/);
});

test("mestre: criar, editar e remarcar não abrem duas mesas na mesma hora", async () => {
  const db = mock("c17_gm"),
    booked = await find(db, "guild_missions", "mock-c17-booked"),
    other = await find(db, "guild_missions", "mock-c17-other");
  const clash = /^Você já mestra O Farol sem Chama nesse horário/;
  assert.match(
    await rpc(db, "guild_action", "mission_create", {
      ...contract,
      starts_at: booked.starts_at,
    }),
    clash,
  );
  assert.match(
    await rpc(db, "guild_edit", "mission_edit", {
      ...other,
      starts_at: booked.starts_at,
    }),
    clash,
  );
  assert.match(
    await manage(db, "mission_reschedule", {
      mission_id: other.id,
      starts_at: booked.starts_at,
      expected_starts_at: other.starts_at,
      reason: "x",
    }),
    clash,
  );
  assert.equal(
    (await rpc(db, "guild_edit", "mission_edit", { ...other, title: "Outro" }))
      .ok,
    true,
  );
});

test("remarcado: cancela até o início e o crédito do mês passado volta uma vez", async () => {
  const db = mock("c17_player"),
    balance = async () => (await table(db, "guild_credits"))[0].balance,
    before = await balance(),
    body = { reservation_id: "mock-c17-res-moved" };
  assert.match(
    await rpc(db, "guild_action", "cancel", body),
    /^Cancelamento permitido até/,
  );
  assert.equal((await manage(db, "reschedule_cancel", body)).refunded, true);
  assert.equal(await balance(), before + 1);
  assert.equal(
    await manage(db, "reschedule_cancel", body),
    "Esta reserva não está mais ativa",
  );
  assert.equal(await balance(), before + 1);
  assert.equal(
    await manage(db, "reschedule_cancel", { reservation_id: "x" }),
    "Reserva não encontrada",
  );
});

test("corrigir recompensa: diferença, extrato, conflito e recusas", async () => {
  const db = mock("c17_admin"),
    body = {
      reservation_id: "mock-c17-done-1",
      peg: 1,
      gold_cp: 3050,
      expected_peg: 2,
      expected_gold_cp: 5000,
      reason: "Digitado errado",
    };
  assert.match(
    await manage(db, "reward_fix", { ...body, peg: 3 }),
    /de 0 a 2$/,
  );
  assert.match(
    await manage(db, "reward_fix", { ...body, peg: 0 }),
    /O nível não desce/,
  );
  assert.match(
    await manage(db, "reward_fix", {
      ...body,
      reservation_id: "mock-c17-done-2",
      gold_cp: 0,
    }),
    /^Bento já gastou parte desse ouro: tem 10 PO, e a correção tiraria 50 PO$/,
  );
  assert.match(
    await manage(db, "reward_fix", {
      ...body,
      reservation_id: "mock-c17-done-3",
    }),
    /^Só quem esteve presente/,
  );
  assert.equal((await manage(db, "reward_fix", body)).ok, true);
  assert.match(await manage(db, "reward_fix", body), /^A recompensa mudou/);
  const c = await find(db, "guild_characters", "mock-c17-1-char");
  assert.deepEqual([c.peg, c.gold_cp], [6, 4050]);
  const line = (await table(db, "guild_ledger")).find((x) => x.note);
  assert.deepEqual(
    [
      line.kind,
      line.gold_delta_cp,
      line.peg_delta,
      line.reference_id,
      line.note,
    ],
    ["ajuste", -1950, -1, "mock-c17-closed", "Digitado errado"],
  );
  assert.equal(
    await manage(mock("c17_gm"), "reward_fix", body),
    "Acesso administrativo necessário",
  );
});

test("item: muda nome e preço, com conflito, limites e só pela administração", async () => {
  const db = mock("c17_admin"),
    [item] = await table(db, "guild_items"),
    body = {
      item_id: item.id,
      name: " Novo nome ",
      price_cp: item.price_cp + 100,
      expected_name: item.name,
      expected_price_cp: item.price_cp,
    };
  assert.equal(
    await manage(db, "item_edit", { ...body, price_cp: 0 }),
    "Valor fora do limite",
  );
  assert.equal((await manage(db, "item_edit", body)).ok, true);
  assert.match(await manage(db, "item_edit", body), /^O item mudou/);
  assert.equal((await find(db, "guild_items", item.id)).name, "Novo nome");
  assert.equal(
    await manage(mock("c17_gm"), "item_edit", body),
    "Acesso administrativo necessário",
  );
});

test("compra guarda o nome do item no dia", async () => {
  const db = mock("c17_player"),
    [item] = await table(db, "guild_items"),
    [hero] = await table(db, "guild_characters");
  const { id } = await rpc(db, "guild_action", "buy", {
    item_id: item.id,
    character_id: hero.id,
    expected_price_cp: item.price_cp,
  });
  assert.equal((await find(db, "guild_purchases", id)).item_name, item.name);
});

/** A Edge Function de verdade, com um cliente falso. */
async function edge(
  role,
  body,
  { factors = [], required = false, aal = "aal1" } = {},
) {
  const calls = [];
  const db = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "eu", email_confirmed_at: "2026-01-01" } },
      }),
      admin: {
        getUserById: async () => ({ data: { user: {} } }),
        mfa: { listFactors: async () => ({ data: { factors } }) },
        createUser: async (values) => (
          calls.push(["createUser", values.app_metadata]),
          { data: { user: { id: "nova" } } }
        ),
        listUsers: async () => (
          calls.push(["listUsers"]),
          { data: { users: [] } }
        ),
        updateUserById: async () => (calls.push(["updateUserById"]), {}),
      },
    },
    from: (table) => ({
      select: () => ({
        eq: () => ({ single: async () => ({ data: { id: "x", role } }) }),
      }),
      insert: async (values) => (calls.push([table, values]), { error: null }),
    }),
    rpc: async (name) =>
      name === "guild_mfa_required"
        ? { data: required, error: null }
        : (calls.push([name]), { error: null }),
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
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, body: await response.json(), calls };
}
const account = {
  action: "create",
  email: "a@example.test",
  password: "senha-ficticia-1",
  display_name: "Nova",
  role: "player",
};

test("Edge Function: o ADM só cria jogador, e fica registrado", async () => {
  const made = await edge("admin", account);
  assert.deepEqual(made.body, { ok: true, audit: true });
  assert.deepEqual(made.calls, [
    ["createUser", { guild_managed: true, guild_role: "player" }],
    [
      "account_admin_audit",
      { actor_id: "eu", target_id: "nova", action: "create" },
    ],
  ]);
  const id = "c3000000-0000-4000-8000-000000000002";
  for (const body of [
    { ...account, role: "gm" },
    { ...account, role: "admin" },
    { ...account, role: undefined },
    { ...account, role: ["player"] },
    { action: "list" },
    { action: "password_reset", id, password: account.password },
    { action: "role_change", id, role: "gm" },
    { action: "outra" },
  ]) {
    const refused = await edge("admin", body);
    assert.equal(refused.status, 403);
    assert.deepEqual(refused.calls, []);
  }
  for (const role of ["player", "gm", undefined])
    assert.equal((await edge(role, account)).status, 403);
  assert.equal(
    (await edge("super_admin", { ...account, role: "gm" })).status,
    200,
  );
});

test("Edge Function: o segundo fator do ADM segue a regra do Super ADM", async () => {
  const verified = [{ status: "verified" }];
  for (const role of ["admin", "super_admin"]) {
    const status = async (options) =>
      (await edge(role, account, options)).status;
    assert.equal(await status({ factors: verified }), 403);
    assert.equal(await status({ factors: verified, aal: "aal2" }), 200);
    assert.equal(await status({ required: true }), 403);
    assert.equal(await status({ required: false }), 200);
  }
});

test("modo de teste: o ADM cria só jogador e não lista contas", async () => {
  const db = mock("c17_admin"),
    call = (body) => db.functions.invoke("guild-accounts", { body });
  assert.equal((await call(account)).data.ok, true);
  assert.equal(
    (await call({ ...account, role: "gm" })).error.message,
    "O ADM cria só contas de jogador.",
  );
  assert.equal(
    (await call({ action: "list" })).error.message,
    "Acesso exclusivo do Super ADM.",
  );
});
