import { test } from "node:test";
import assert from "node:assert/strict";
import { createMockSupabase } from "../src/dev/mockSupabase.ts";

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
const rpc = async (db, name, args) => {
  const { data, error } = await db.rpc(name, args);
  return error?.message ?? data;
};
const act = (db, fn, a, b) => rpc(db, fn, { a, b });
const notes = async (db, owner) =>
  (await db.from("guild_notifications").select("*")).data
    .filter((n) => n.owner_id === owner)
    .map((n) => [n.kind, n.message]);
const fresh = async (db, owner, run) => {
  const n = (await notes(db, owner)).length;
  await run();
  return (await notes(db, owner)).slice(n);
};

test("limite diário: dez boatos e dez personagens por conta", async () => {
  const db = mock("player");
  const last = async (fn) => {
    let out;
    for (let n = 0; n < 11; n++) out = await fn();
    return out;
  };
  assert.equal(
    await last(() =>
      act(db, "guild_action", "rumor_create", { title: "T", body: "B" }),
    ),
    "Você já contou 10 boatos nas últimas 24 horas. Volte a contar amanhã.",
  );
  assert.equal(
    await last(() =>
      act(db, "guild_action", "character_create", {
        name: "N",
        ancestry: "Humano",
        class_name: "Bardo",
        abilities: [15, 14, 13, 12, 10, 8],
      }),
    ),
    "Você já criou 10 personagens nas últimas 24 horas. Volte a criar amanhã.",
  );
});
test("crédito e plano: avisa o valor novo, e só quando muda", async () => {
  const db = mock("c5_admin"),
    owner_id = "mock-c5-ayla";
  const credit = (balance, unlimited = false) =>
    fresh(db, owner_id, () =>
      act(db, "guild_action", "credit_set", { owner_id, balance, unlimited }),
    );
  assert.match((await credit(9))[0][1], /Agora você tem 9 créditos\.$/);
  assert.deepEqual(await credit(9), []);
  assert.match((await credit(1))[0][1], /Agora você tem 1 crédito\.$/);
  assert.match((await credit(0, true))[0][1], /créditos ilimitados\.$/);
  assert.deepEqual(await credit(5, true), []);
  const plan = (plan, status, current_period_end = null) =>
    fresh(db, owner_id, () =>
      act(db, "guild_action", "subscription_set", {
        owner_id,
        plan,
        status,
        current_period_end,
      }),
    );
  assert.deepEqual(await plan("explorador", "active", "2027-02-01"), []);
  assert.deepEqual(await plan("veterano", "past_due"), [
    [
      "notice",
      "A administração atualizou sua assinatura. Plano Veterano em atraso: regularize para receber créditos e fazer novas reservas.",
    ],
  ]);
});
test("cancelamento: motivo e crédito para quem reservou, aviso para a fila", async () => {
  const db = mock("c5_admin");
  const mission = (await db.from("guild_missions").select("*")).data.find(
    (m) => m.id === "mock-mission-1",
  );
  const booked = await fresh(db, "mock-player", () =>
    act(db, "guild_edit", "mission_cancel", {
      id: mission.id,
      reason: "Chuva",
    }),
  );
  assert.equal(booked.length, 1);
  assert.match(booked[0][1], /foi cancelado\..* Motivo: Chuva$/);
  const wait = (await db.from("guild_waitlist").select("*")).data.find(
    (w) => w.status === "waiting" && w.owner_id === "mock-c5-ayla",
  );
  const queue = await fresh(db, "mock-c5-ayla", () =>
    act(db, "guild_edit", "mission_cancel", {
      id: wait.mission_id,
      reason: "Chuva",
    }),
  );
  assert.equal(queue.length, 1);
  assert.equal(queue[0][0], "notice");
  assert.match(
    queue[0][1],
    /esperava uma vaga, foi cancelado\. Motivo: Chuva$/,
  );
});
