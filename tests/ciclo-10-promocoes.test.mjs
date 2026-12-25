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
const act = (db, a, b) => rpc(db, "guild_promotion", { a, b });
const read = (db, state, before) =>
  rpc(db, "guild_promotions", { state, before });
const buy = (db, n, expected_price_cp) =>
  rpc(db, "guild_action", {
    a: "buy",
    b: {
      item_id: "mock-item-" + n,
      character_id: "mock-char-1",
      expected_price_cp,
    },
  });
const table = async (db, name) => (await db.from(name).select("*")).data;
const gold = async (db) =>
  (await table(db, "guild_characters")).find((c) => c.id === "mock-char-1")
    .gold_cp;
const inHours = (n) => new Date(Date.now() + n * 3600000).toISOString();
/** Adianta o relógio só durante `run`. */
async function later(hours, run) {
  const real = Date.now;
  Date.now = () => real() + hours * 3600000;
  try {
    return await run();
  } finally {
    Date.now = real;
  }
}
const off = "Esta função ainda não está disponível",
  adminOnly = "Acesso administrativo necessário",
  changed = "Preço alterado; atualize o mercado",
  taken = "Este item já tem promoção nesse período";

test("desligada por padrão: preço, compra e mercado de hoje", async () => {
  for (const s of ["player", "admin", "c8_all", "c9_all", "c10_off"])
    assert.equal((await rpc(mock(s), "guild_features")).promotions, false, s);
  const db = mock("c10_off");
  assert.equal(await read(db, "active"), off);
  assert.equal(await act(db, "promotion_create", {}), off);
  assert.equal(await act(db, "outra", {}), "Operação desconhecida");
  // O item 0 tem promoção gravada; vale só o preço permanente.
  assert.equal(await buy(db, 0, 350), changed);
  assert.equal((await buy(db, 0, 500)).ok, true);
  assert.equal((await buy(db, 2, 1350)).ok, true);
});
test("sem a migração: nada existe e a compra segue", async () => {
  const db = mock("c10_no_migration");
  assert.equal("promotions" in (await rpc(db, "guild_features")), false);
  assert.equal((await db.rpc("guild_promotions", {})).error.code, "PGRST202");
  assert.equal(await act(db, "promotion_create", {}), "Operação desconhecida");
  assert.equal((await buy(db, 0, 500)).ok, true);
});
test("jogador: vê só as ativas, com preço, desconto e fim", async () => {
  const db = mock("c10_player"),
    { promotions, next, now } = await read(db);
  assert.ok(now);
  assert.equal(next, null);
  assert.deepEqual(
    promotions.map((p) => [
      p.item,
      p.percent,
      p.discount,
      p.full_price_cp,
      p.price_cp,
      p.applies,
    ]),
    [
      ["Amuleto da aurora", 90, 90, 2500, 250, true],
      ["Poção de cura", 5, 10, 1500, 1350, false],
      ["Espada longa", 30, 30, 500, 350, true],
    ],
  );
  for (const s of ["scheduled", "ended"])
    assert.equal(await read(db, s), adminOnly);
  assert.equal(await read(db, "x"), "Situação inválida");
  assert.equal(await act(db, "promotion_create", {}), adminOnly);
  assert.equal(await act(db, "promotion_end", {}), adminOnly);
  assert.equal(
    (await db.from("guild_promotions").select("*")).error.code,
    "42501",
  );
});
test("compra: maior desconto sem somar; a devolução devolve o que foi pago", async () => {
  const db = mock("c10_player"),
    before = await gold(db);
  assert.equal(await buy(db, 0, 500), changed);
  const { id } = await buy(db, 0, 350);
  assert.equal(await buy(db, 2, 1275), changed);
  assert.equal((await buy(db, 2, 1350)).ok, true);
  assert.equal(await gold(db), before - 350 - 1350);
  // Depois do prazo vale o preço cheio, mas a devolução é do valor pago.
  await later(3, async () => {
    assert.equal(await buy(db, 4, 250), changed);
    assert.equal((await buy(db, 4, 2500)).ok, true);
    assert.equal((await read(db)).promotions.length, 2);
    await rpc(db, "guild_action", {
      a: "purchase_refund",
      b: { purchase_id: id },
    });
  });
  assert.equal(await gold(db), before - 1350 - 2500);
});
test("administração: vê futuras e encerradas", async () => {
  const db = mock("c10_admin");
  assert.deepEqual(
    (await read(db, "scheduled")).promotions.map((p) => [p.item_id, p.percent]),
    [
      ["mock-item-1", 25],
      ["mock-item-0", 15],
    ],
  );
  const ended = (await read(db, "ended")).promotions;
  assert.deepEqual(
    ended.map((p) => [p.item_id, p.ended_early]),
    [
      ["mock-item-5", true],
      ["mock-item-3", false],
    ],
  );
  assert.ok(Date.parse(ended[0].ends_at) < Date.now());
});
test("administração: cria sem sobrepor, encerra e registra", async () => {
  const db = mock("c10_admin");
  const create = (n, percent, starts_at, ends_at) =>
    act(db, "promotion_create", {
      item_id: "mock-item-" + n,
      percent,
      starts_at,
      ends_at,
    });
  for (const p of [0, 91, null])
    assert.equal(
      await create(3, p, null, inHours(1)),
      "O desconto vai de 1 a 90 por cento",
    );
  assert.equal(
    await create(3, 20, null, null),
    "Informe quando a promoção termina",
  );
  assert.match(await create(3, 20, inHours(-1), inHours(1)), /^O início já/);
  assert.equal(
    await create(3, 20, inHours(2), inHours(1)),
    "O fim precisa ser depois do início",
  );
  assert.equal(await create(99, 20, null, inHours(1)), "Item não encontrado");
  assert.equal(await create(0, 20, null, inHours(1)), taken);
  assert.equal(await create(0, 20, inHours(50), inHours(80)), taken);
  assert.equal((await create(0, 20, inHours(50), inHours(60))).ok, true);
  // A encerrada antes do prazo não ocupa mais o período.
  const { id } = await create(5, 50, null, inHours(1));
  assert.equal((await buy(db, 5, 1500)).ok, true);
  for (let n = 0; n < 2; n++)
    assert.equal(
      (await act(db, "promotion_end", { promotion_id: id })).ok,
      true,
    );
  assert.equal(await buy(db, 5, 1500), changed);
  assert.equal((await buy(db, 5, 3000)).ok, true);
  assert.equal(
    await act(db, "promotion_end", { promotion_id: "mock-promo-6" }),
    "Esta promoção já terminou",
  );
  assert.equal(await act(db, "promotion_end", {}), "Promoção não encontrada");
  const events = (await table(db, "guild_events")).filter((e) =>
    e.action.startsWith("promotion"),
  );
  assert.deepEqual(
    events.map((e) => [e.action, e.detail]),
    [
      ["promotion_create", "Espada longa, 20%"],
      ["promotion_create", "Minério de prata, 50%"],
      ["promotion_end", "Minério de prata, 50%"],
    ],
  );
});
test("administração: encerradas em páginas de 30", async () => {
  const db = mock("c10_admin");
  for (let n = 0; n < 30; n++) {
    const { id } = await act(db, "promotion_create", {
      item_id: "mock-item-3",
      percent: 10,
      ends_at: inHours(1),
    });
    await act(db, "promotion_end", { promotion_id: id });
  }
  const first = await read(db, "ended"),
    second = await read(db, "ended", first.next);
  assert.equal(first.promotions.length, 30);
  assert.equal(second.promotions.length, 2);
  assert.equal(second.next, null);
  const seen = [...first.promotions, ...second.promotions].map((p) => p.id);
  assert.equal(new Set(seen).size, 32);
});
