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
const char = "mock-char-1";
const table = async (db, name) => (await db.from(name).select("*")).data;
const act = async (db, a, b) => {
  const { data, error } = await db.rpc("guild_action", { a, b });
  return error?.message ?? data;
};
const refund = (db, purchase_id) => act(db, "purchase_refund", { purchase_id });
const state = async (db, item) => ({
  gold: (await table(db, "guild_characters")).find((c) => c.id === char)
    .gold_cp,
  stock: (await table(db, "guild_items")).find((i) => i.id === item).stock,
  carried:
    (await table(db, "guild_inventory")).find(
      (x) => x.character_id === char && x.item_id === item,
    )?.quantity ?? 0,
  lines: (await table(db, "guild_ledger")).length,
});
const last = async (db) =>
  (
    await db
      .from("guild_ledger")
      .select("*")
      .order("id", { ascending: false })
      .limit(1)
  ).data[0];
/** Every line continues the previous one, and the last one is the balance. */
async function balanced(db) {
  const ledger = await table(db, "guild_ledger");
  for (const c of await table(db, "guild_characters")) {
    let gold = 0,
      peg = 0;
    for (const l of ledger.filter((x) => x.character_id === c.id)) {
      gold += l.gold_delta_cp;
      peg += l.peg_delta;
      assert.deepEqual([l.gold_balance_cp, l.peg_balance], [gold, peg]);
      assert.ok(l.gold_delta_cp || l.peg_delta);
    }
    assert.deepEqual([c.gold_cp, c.peg], [gold, peg]);
  }
}

test("extrato: a soma bate com o saldo em todos os cenários", async () => {
  for (const s of [
    "player",
    "r2",
    "r3",
    "r4_notices",
    "c4_admin",
    "c5_admin",
    "c6_admin",
    "c6_ledger",
    "c6_refund_on",
    "c6_refund_on_session",
    "c6_refund_on_missing_item",
  ])
    await balanced(mock(s));
});
test("extrato: páginas por id decrescente, sem repetir nem pular", async () => {
  const db = mock("c6_refund_on"),
    seen = [];
  for (let cursor = Infinity; ; cursor = seen.at(-1)) {
    const { data } = await db
      .from("guild_ledger")
      .select("*")
      .eq("character_id", char)
      .lt("id", cursor)
      .order("id", { ascending: false })
      .limit(20);
    if (!data.length) break;
    seen.push(...data.map((l) => l.id));
  }
  assert.equal(seen.length, 46);
  assert.deepEqual(
    seen,
    [...new Set(seen)].sort((a, b) => b - a),
  );
});
test("extrato: o jogador lê só o seu; a administração lê todos; ninguém grava", async () => {
  const owners = async (s) =>
    new Set((await table(mock(s), "guild_ledger")).map((l) => l.owner_id)).size;
  assert.equal(await owners("c6_admin"), 2);
  assert.equal(await owners("c4_gm"), 1);
  const db = mock("c6_ledger");
  assert.equal((await db.from("guild_ledger").insert({})).error.code, "42501");
});
test("devolução: compra nova volta inteira, uma vez só", async () => {
  const db = mock("c6_refund_on"),
    item = "mock-item-2";
  const before = await state(db, item);
  const { id } = await act(db, "buy", {
    item_id: item,
    character_id: char,
    expected_price_cp: 1350,
  });
  assert.deepEqual(await last(db).then((l) => [l.kind, l.reference_id]), [
    "compra",
    id,
  ]);
  const notes = (await table(db, "guild_notifications")).length;
  assert.deepEqual(await refund(db, id), { ok: true, id });
  assert.deepEqual(await state(db, item), {
    ...before,
    lines: before.lines + 2,
  });
  const line = await last(db);
  assert.deepEqual(
    [line.kind, line.gold_delta_cp, line.peg_delta, line.reference_id],
    ["devolucao", 1350, 0, id],
  );
  assert.equal(await refund(db, id), "Esta compra já foi devolvida");
  assert.equal((await table(db, "guild_notifications")).length, notes);
  assert.ok(
    (await table(db, "guild_purchases")).find((p) => p.id === id).refunded_at,
  );
  await balanced(db);
});
test("devolução: recusas não mudam nada", async () => {
  for (const [scenario, id, message] of [
    ["c6_refund_on", "nenhuma", "Compra não encontrada"],
    ["c6_refund_on", "mock-c6-returned", "Esta compra já foi devolvida"],
    [
      "c6_refund_on",
      "mock-c6-old",
      "Esta compra é anterior à regra de devolução",
    ],
    [
      "c6_refund_on",
      "mock-c6-expired",
      "O prazo de 24 horas para devolver esta compra terminou",
    ],
    [
      "c6_refund_on_session",
      "mock-c6-fresh",
      "Esta compra não pode ser devolvida: Aldric Vale teve uma sessão durante ou depois dela",
    ],
    [
      "c6_refund_on_missing_item",
      "mock-c6-fresh",
      "O item não está mais na mochila de Aldric Vale",
    ],
  ]) {
    const db = mock(scenario),
      before = await state(db, "mock-item-1");
    assert.equal(await refund(db, id), message);
    assert.deepEqual(await state(db, "mock-item-1"), before);
  }
  const db = mock("c6_refund_on");
  assert.equal((await refund(db, "mock-c6-fresh")).ok, true);
  assert.equal((await state(db, "mock-item-1")).carried, 1);
});
test("extrato: recompensa aponta o contrato e falta não gera linha", async () => {
  const close = async (reward) => {
    const db = mock("c5_admin"),
      lines = (await table(db, "guild_ledger")).length;
    const closed = await act(db, "mission_close", {
      mission_id: "mock-c5-closing",
      result: "Sucesso",
      narrative: "N",
      rewards: { "mock-c5-res-closing": reward },
    });
    assert.equal(closed.ok, true);
    await balanced(db);
    return (await table(db, "guild_ledger")).length - lines;
  };
  assert.equal(await close({ present: false, peg: 0, gold_cp: 0 }), 0);
  assert.equal(await close({ present: true, peg: 0, gold_cp: 0 }), 0);
  const db = mock("c5_admin");
  await act(db, "mission_close", {
    mission_id: "mock-c5-closing",
    result: "Sucesso",
    narrative: "N",
    rewards: { "mock-c5-res-closing": { present: true, peg: 2, gold_cp: 700 } },
  });
  const l = await last(db);
  assert.deepEqual(
    [l.kind, l.reference_id, l.gold_delta_cp, l.peg_delta, l.character_id],
    ["recompensa", "mock-c5-closing", 700, 2, "mock-c5-ayla-char"],
  );
});
test("banco sem a migração: extrato ausente, compra funciona, devolução recusada", async () => {
  const db = mock("c6_no_migration");
  assert.equal(
    (await db.from("guild_ledger").select("*")).error.code,
    "PGRST205",
  );
  assert.equal(
    (await db.from("guild_purchases").select("id,refund_until")).error.code,
    "42703",
  );
  const { id } = await act(db, "buy", {
    item_id: "mock-item-1",
    character_id: char,
    expected_price_cp: 1000,
  });
  const bought = (await table(db, "guild_purchases")).find((p) => p.id === id);
  assert.equal("refund_until" in bought, false);
  assert.equal(await refund(db, id), "Operação desconhecida");
});
test("devolução: limites da sessão, em andamento na compra ou iniciada depois", async () => {
  const RealDate = Date;
  let at = RealDate.now();
  // Só o relógio anda; o contrato reservado do cenário não muda.
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [at]));
    }
    static now() {
      return at;
    }
  };
  try {
    // Minutos contados do início da sessão, que dura 180.
    for (const [bought, returned, refused] of [
      [179, 179, true],
      [179, 300, true],
      [180, 180, false],
      [-5, -1, false],
      [-5, 0, true],
    ]) {
      at = RealDate.now();
      const db = mock("c6_refund_on");
      const m = (await table(db, "guild_missions"))[0];
      assert.equal(m.duration_minutes, 180);
      const begins = RealDate.parse(m.starts_at);
      at = begins + bought * 60000;
      const { id } = await act(db, "buy", {
        item_id: "mock-item-1",
        character_id: char,
        expected_price_cp: 1000,
      });
      at = begins + returned * 60000;
      const result = await refund(db, id);
      assert.equal(
        typeof result === "string" &&
          result.endsWith("teve uma sessão durante ou depois dela"),
        refused,
        `${bought}/${returned}: ${JSON.stringify(result)}`,
      );
    }
  } finally {
    globalThis.Date = RealDate;
  }
});
test("devolução desligada (padrão): compra sem prazo, recusa, e o extrato segue", async () => {
  for (const scenario of ["player", "c6_ledger", "c6_admin"]) {
    const db = mock(scenario);
    assert.deepEqual((await db.rpc("guild_features")).data, {
      purchase_refund: false,
    });
    const { id } = await act(db, "buy", {
      item_id: "mock-item-1",
      character_id: char,
      expected_price_cp: 1000,
    });
    assert.equal((await last(db)).reference_id, id);
    const purchases = await table(db, "guild_purchases");
    assert.ok(purchases.every((p) => p.refund_until === null));
    const before = await state(db, "mock-item-1");
    assert.equal(
      await refund(db, id),
      "A devolução de compras ainda não está disponível",
    );
    assert.deepEqual(await state(db, "mock-item-1"), before);
  }
  assert.deepEqual((await mock("c6_refund_on").rpc("guild_features")).data, {
    purchase_refund: true,
  });
  assert.equal(
    (await mock("c6_no_migration").rpc("guild_features")).error.code,
    "PGRST202",
  );
  assert.equal(
    (await mock("login").rpc("guild_features")).error.message,
    "Acesso não autorizado",
  );
});
