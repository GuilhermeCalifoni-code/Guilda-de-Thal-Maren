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
const act = (db, a, b) => rpc(db, "guild_action", { a, b });
const table = async (db, name) => (await db.from(name).select("*")).data;

test("compra: a mesma chave não cobra de novo", async () => {
  const db = mock("prod"),
    [item, other] = await table(db, "guild_items"),
    [hero] = await table(db, "guild_characters");
  const buy = (extra) =>
    act(db, "buy", {
      item_id: item.id,
      character_id: hero.id,
      expected_price_cp: item.price_cp,
      ...extra,
    });
  const gold = async () => (await table(db, "guild_characters"))[0].gold_cp;
  const one = await buy({ key: "k" }),
    left = await gold();
  assert.equal(one.ok, true);
  assert.deepEqual(await buy({ key: "k" }), { ok: true, id: one.id });
  assert.equal(await gold(), left);
  assert.equal(
    await buy({ key: "k", item_id: other.id }),
    "Esta chave de envio já foi usada em outra compra",
  );
  assert.notEqual((await buy({})).id, (await buy({})).id);
  assert.equal(await gold(), left - 2 * item.price_cp);
});
