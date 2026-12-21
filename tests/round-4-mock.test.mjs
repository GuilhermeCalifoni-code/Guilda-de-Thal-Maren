import { test } from "node:test";
import assert from "node:assert/strict";
import { createMockSupabase } from "../src/dev/mockSupabase.ts";

const own = "Você mestra este contrato";
const inactive = "Assinatura inativa: regularize para fazer novas reservas";
const review = "Você não pode revisar a ficha do próprio personagem";
const reward = "Você não pode registrar recompensa do próprio personagem";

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
const rpc = (db, a, b, name = "guild_action") => db.rpc(name, { a, b });
const reject = async (promise, message) => {
  const result = await promise;
  assert.equal(result.data, null);
  assert.equal(result.error?.message, message);
};
const reservation = (mission_id) => ({
  mission_id,
  character_id: "mock-char-1",
});

test("r4_gm: dois personagens, contrato próprio e bloqueio de reserva/fila sem mutação", async () => {
  const db = mock("r4_gm");
  const user = (await db.auth.getUser()).data.user;
  assert.equal((await table(db, "guild_characters")).length, 2);
  const missions = await table(db, "guild_missions");
  const owned = missions.filter((m) => m.gm_id === user.id);
  assert.equal(owned.length, 1);
  const before = await table(db, "guild_reservations");
  const credits = await table(db, "guild_credits");
  await reject(rpc(db, "reserve", reservation(owned[0].id)), own);
  await reject(
    rpc(db, "wait_join", reservation(owned[0].id), "guild_extra"),
    own,
  );
  assert.deepEqual(await table(db, "guild_reservations"), before);
  assert.deepEqual(await table(db, "guild_missions"), missions);
  assert.deepEqual(await table(db, "guild_credits"), credits);
  assert.equal((await table(db, "guild_waitlist")).length, 0);
});

test("r4_gm: reserva externa de cortesia sem débito", async () => {
  const db = mock("r4_gm");
  assert.equal(
    (await rpc(db, "reserve", reservation("mock-mission-2"))).error,
    null,
  );
  const valid = (await table(db, "guild_reservations")).find(
    (r) => r.mission_id === "mock-mission-2",
  );
  assert.equal(valid?.status, "reserved");
  assert.equal(valid?.spent, false);
  assert.equal((await table(db, "guild_credits"))[0].balance, 3);
  const [subscription] = await table(db, "guild_subscriptions");
  assert.equal(subscription.plan, "lendario");
  assert.equal(subscription.provider, "staff");
  assert.equal(subscription.status, "active");
  assert.equal(subscription.current_period_end, null);
});

for (const scenario of ["r4_gm_no_credits", "r4_gm_past_due"]) {
  test(
    scenario +
      ": cortesia aceita reserva, fila e cancelamento sem movimentar créditos",
    async () => {
      const db = mock(scenario);
      const before = await table(db, "guild_credits");
      const [subscription] = await table(db, "guild_subscriptions");
      if (scenario === "r4_gm_no_credits") {
        assert.deepEqual(before, []);
        assert.equal(subscription.status, "active");
      } else {
        assert.equal(subscription.status, "past_due");
        assert.equal(before[0].balance, 3);
      }
      assert.equal(
        (await rpc(db, "reserve", reservation("mock-mission-2"))).error,
        null,
      );
      const valid = (await table(db, "guild_reservations")).find(
        (r) => r.mission_id === "mock-mission-2",
      );
      assert.equal(valid.status, "reserved");
      assert.equal(valid.spent, false);
      assert.equal(
        (
          await rpc(
            db,
            "wait_join",
            reservation("mock-mission-3"),
            "guild_extra",
          )
        ).error,
        null,
      );
      assert.equal((await table(db, "guild_waitlist"))[0].status, "waiting");
      const user = (await db.auth.getUser()).data.user;
      const owned = (await table(db, "guild_missions")).find(
        (m) => m.gm_id === user.id,
      );
      await reject(rpc(db, "reserve", reservation(owned.id)), own);
      await reject(
        rpc(db, "wait_join", reservation(owned.id), "guild_extra"),
        own,
      );
      assert.deepEqual(await table(db, "guild_credits"), before);
      assert.equal(
        (await rpc(db, "cancel", { reservation_id: valid.id })).error,
        null,
      );
      assert.deepEqual(await table(db, "guild_credits"), before);
    },
  );
}

test("ADM e Super ADM também reservam por cortesia, sem débito", async () => {
  for (const scenario of ["admin", "super_admin"]) {
    const db = mock(scenario);
    const before = await table(db, "guild_credits");
    assert.equal(
      (await rpc(db, "reserve", reservation("mock-mission-2"))).error,
      null,
    );
    assert.equal(
      (await table(db, "guild_reservations")).find(
        (r) => r.mission_id === "mock-mission-2",
      ).spent,
      false,
    );
    assert.deepEqual(await table(db, "guild_credits"), before);
  }
});

test("jogador ativo continua consumindo crédito; saldo zero bloqueia reserva", async () => {
  const db = mock("player");
  const [before] = await table(db, "guild_credits");
  assert.equal(
    (await rpc(db, "reserve", reservation("mock-mission-2"))).error,
    null,
  );
  assert.equal(
    (await table(db, "guild_reservations")).find(
      (r) => r.mission_id === "mock-mission-2",
    ).spent,
    true,
  );
  assert.equal(
    (await table(db, "guild_credits"))[0].balance,
    before.balance - 1,
  );
  const noCredits = mock("r2_no_credits");
  await reject(
    rpc(noCredits, "reserve", reservation("mock-mission-2")),
    "Sem créditos no ciclo atual",
  );
});

test("GM, ADM e Super ADM não revisam a ficha própria", async () => {
  for (const scenario of ["r4_gm", "admin", "super_admin"]) {
    const db = mock(scenario);
    const before = await table(db, "guild_characters");
    await reject(
      rpc(
        db,
        "sheet_review",
        { id: "mock-char-1", status: "approved" },
        "guild_extra",
      ),
      review,
    );
    assert.deepEqual(await table(db, "guild_characters"), before);
  }
});

test("mestre não encerra contrato com sua reserva antiga", async () => {
  const db = mock("r4_gm_reward");
  const names = [
    "guild_characters",
    "guild_missions",
    "guild_reservations",
    "guild_reports",
  ];
  const before = await Promise.all(names.map((name) => table(db, name)));
  await reject(
    rpc(db, "mission_close", {
      mission_id: "mock-mission-4",
      result: "Sucesso",
      narrative: "Relato de teste",
      rewards: { "mock-r4-own-old": { peg: 1, gold_cp: 100 } },
    }),
    reward,
  );
  assert.deepEqual(
    await Promise.all(names.map((name) => table(db, name))),
    before,
  );
});

test("r4_past_due: plano, reserva existente, novas reservas/filas bloqueadas; cancelamento preservado", async () => {
  const db = mock("r4_past_due");
  const subscriptions = await table(db, "guild_subscriptions");
  assert.equal(subscriptions.length, 1);
  assert.equal(subscriptions[0].plan, "explorador");
  assert.equal(subscriptions[0].status, "past_due");
  const before = await table(db, "guild_reservations");
  assert.equal(before[0].status, "reserved");
  await reject(rpc(db, "reserve", reservation("mock-mission-2")), inactive);
  await reject(
    rpc(db, "wait_join", reservation("mock-mission-3"), "guild_extra"),
    inactive,
  );
  assert.deepEqual(await table(db, "guild_reservations"), before);
  assert.equal((await table(db, "guild_credits"))[0].balance, 3);
  assert.equal(
    (await rpc(db, "cancel", { reservation_id: before[0].id })).error,
    null,
  );
  assert.equal((await table(db, "guild_reservations"))[0].status, "canceled");
  assert.equal((await table(db, "guild_credits"))[0].balance, 4);
});

test("status canceled e ausência de assinatura bloqueiam reserva e fila", async () => {
  for (const scenario of ["r4_canceled", "r4_missing_subscription"]) {
    const db = mock(scenario);
    await reject(rpc(db, "reserve", reservation("mock-mission-2")), inactive);
    await reject(
      rpc(db, "wait_join", reservation("mock-mission-3"), "guild_extra"),
      inactive,
    );
  }
});

test("RLS simulada: jogador lê só a própria assinatura e não escreve diretamente", async () => {
  const db = mock("r4_past_due");
  assert.deepEqual(
    (await table(db, "guild_subscriptions")).map((r) => r.owner_id),
    ["mock-player"],
  );
  const other = await db
    .from("guild_subscriptions")
    .select("*")
    .eq("owner_id", "mock-gm");
  assert.deepEqual(other.data, []);
  for (const result of [
    await db
      .from("guild_subscriptions")
      .update({ status: "active" })
      .eq("owner_id", "mock-player"),
    await db.from("guild_subscriptions").insert({ owner_id: "mock-player" }),
    await db.from("guild_subscriptions").delete().eq("owner_id", "mock-player"),
  ]) {
    assert.equal(result.error?.code, "42501");
  }
  assert.equal((await table(db, "guild_subscriptions"))[0].status, "past_due");
});

test("guild_master_names retorna apenas responsáveis por contratos, sem papéis ou e-mail", async () => {
  const p = mock("r4_past_due");
  assert.deepEqual((await p.rpc("guild_master_names")).data, [
    { id: "mock-gm", display_name: "Mestre Eridan" },
  ]);
  const gm = mock("r4_gm");
  assert.deepEqual((await gm.rpc("guild_master_names")).data, [
    { id: "mock-player", display_name: "Gus Califoni" },
    { id: "mock-gm", display_name: "Mestre Eridan" },
  ]);
  const noSession = mock("login");
  assert.equal(
    (await noSession.rpc("guild_master_names")).error?.code,
    "42501",
  );
});

test("subscription_set: jogador recusado; ADM e Super ADM gravam, leem e auditam", async () => {
  const args = {
    owner_id: "mock-gm",
    plan: "veterano",
    status: "canceled",
    current_period_end: null,
  };
  const player = mock("player");
  await reject(
    rpc(player, "subscription_set", args),
    "Acesso administrativo necessário",
  );
  assert.equal((await table(player, "guild_events")).length, 0);
  for (const scenario of ["admin", "super_admin"]) {
    const db = mock(scenario);
    assert.equal((await rpc(db, "subscription_set", args)).error, null);
    const sub = (await table(db, "guild_subscriptions")).find(
      (r) => r.owner_id === args.owner_id,
    );
    assert.equal(sub.plan, "veterano");
    assert.equal(sub.status, "canceled");
    assert.equal(sub.provider, "staff");
    assert.equal(sub.provider_ref, null);
    assert.equal((await table(db, "guild_events"))[0].target_id, args.owner_id);
    assert.equal(
      (await table(db, "guild_events"))[0].action,
      "subscription_set",
    );
    assert.equal(
      (await rpc(db, "subscription_set", { ...args, plan: "inválido" })).error
        ?.code,
      "23514",
    );
    assert.equal(
      (await db.from("guild_subscriptions").update({ status: "active" })).error
        ?.code,
      "42501",
    );
  }
});

test("provisionamento: quatro perfis staff Lendário e jogadora ativa sem plano", async () => {
  const db = mock("super_admin");
  for (const [i, role] of [
    "gm",
    "gm",
    "admin",
    "super_admin",
    "player",
  ].entries()) {
    const name = "Novo membro " + i;
    const reply = await db.functions.invoke("guild-accounts", {
      body: {
        action: "create",
        display_name: name,
        role,
        email: "novo" + i + "@example.test",
        password: "mock-only",
      },
    });
    assert.equal(reply.error, null);
    const profile = (await table(db, "profiles")).find(
      (p) => p.display_name === name,
    );
    const subscription = (await table(db, "guild_subscriptions")).find(
      (s) => s.owner_id === profile.id,
    );
    assert.equal(subscription.status, "active");
    assert.equal(subscription.plan, role === "player" ? null : "lendario");
    assert.equal(subscription.provider, role === "player" ? null : "staff");
    assert.equal(subscription.current_period_end, null);
  }
});

test("perfil: só nome de exibição próprio pode ser alterado diretamente", async () => {
  const db = mock("r4_gm");
  const user = (await db.auth.getUser()).data.user;
  const updated = await db
    .from("profiles")
    .update({ display_name: "  Novo nome  " })
    .eq("id", user.id)
    .select("display_name")
    .single();
  assert.equal(updated.error, null);
  assert.equal(updated.data.display_name, "Novo nome");
  assert.equal(
    (await db.rpc("guild_master_names")).data.find((p) => p.id === user.id)
      .display_name,
    "Novo nome",
  );
  for (const [value, id] of [
    [{ role: "super_admin" }, user.id],
    [{ display_name: "Outro" }, "mock-gm"],
    [{ display_name: " " }, user.id],
  ]) {
    const response = await db.from("profiles").update(value).eq("id", id);
    assert.equal(response.error?.code, "42501");
  }
  assert.equal(
    (await table(db, "profiles")).find((p) => p.id === user.id).role,
    "gm",
  );
});
