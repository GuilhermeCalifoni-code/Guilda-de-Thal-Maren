import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createMockSupabase } from "../src/dev/mockSupabase.ts";
import {
  SELL_PERCENT,
  isMagic,
  magicType,
  raritySlug,
  sellPrice,
  sellQuote,
} from "../src/lib/market.ts";
import { rulesProblem } from "../src/lib/itemEffects.ts";
import { ledgerTitle } from "../src/lib/ledger.ts";
import {
  srdCatalog,
  srdArmorBases,
  srdWeaponBases,
  withBase,
  searchCatalog,
} from "../src/lib/srd/catalog.ts";

const migration = readFileSync(
  new URL(
    "../supabase/migrations/20261228200000_guild_ciclo21_mercado.sql",
    import.meta.url,
  ),
  "utf8",
);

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
const call = async (db, f, a, b) => {
  const { data, error } = await db.rpc(f, { a, b });
  return error?.message ?? data;
};
const hero = "mock-char-1";
const sell = (db, item, expected_gold_cp) =>
  call(db, "guild_trade", "sell", {
    character_id: hero,
    item_id: item,
    expected_gold_cp,
  });

test("balcão: a constante do front é a mesma da migração, com pelo menos 45% de desconto", () => {
  const m = migration.match(
    /function private\.guild_sell_percent\(\) returns int[\s\S]*?\$\$select (\d+)\$\$/,
  );
  assert.ok(m, "a migração define private.guild_sell_percent()");
  assert.equal(Number(m[1]), SELL_PERCENT);
  assert.ok(SELL_PERCENT <= 55);
  assert.equal(sellPrice(1501), 750);
  assert.equal(sellPrice(1), 0);
});

test("migração: sem transação própria, com espera curta e só acrescentando", () => {
  assert.ok(!/^\s*(begin|commit)\s*;/im.test(migration));
  assert.match(migration, /set local lock_timeout='3s'/);
  assert.match(
    migration,
    /kind in \('inicial','recompensa','compra','devolucao','ajuste','venda'\)/,
  );
  assert.ok(!/drop (table|column|function)/i.test(migration));
  assert.match(migration, /revoke all on function private\.guild_trade/);
  assert.match(
    migration,
    /grant execute on function public\.guild_trade\(text,jsonb\) to authenticated/,
  );
});

const item = { id: "i", price_cp: 1000, category: "Equipamentos" };
const hour = 3600000,
  now = Date.parse("2026-12-28T12:00:00Z");
const bought = (id, price_cp, hoursAgo, window = true, extra = {}) => ({
  id,
  item_id: "i",
  character_id: "c",
  price_cp,
  created_at: new Date(now - hoursAgo * hour).toISOString(),
  refund_until: window
    ? new Date(now - (hoursAgo - 24) * hour).toISOString()
    : null,
  refunded_at: null,
  sold_at: null,
  ...extra,
});

test("balcão: a mesma escolha do servidor", () => {
  const one = { quantity: 1, equipped: 0 };
  assert.deepEqual(
    sellQuote(item, { quantity: 1, equipped: 1 }, [], true, now),
    {
      kind: "equipped",
    },
  );
  // Presente: metade do catálogo.
  assert.deepEqual(sellQuote(item, one, [], true, now), {
    kind: "sell",
    price: 500,
    base: 1000,
    purchase: null,
  });
  // A mais antiga fora do prazo, mesmo com uma mais nova no prazo.
  const old = bought("a", 901, 72),
    fresh = bought("b", 1200, 2);
  const two = { quantity: 2, equipped: 0 };
  let q = sellQuote(item, two, [fresh, old], true, now);
  assert.equal(q.kind, "sell");
  assert.equal(q.price, 450);
  assert.equal(q.purchase.id, "a");
  // Usou uma: a compra antiga e cara não serve de base para a nova e barata.
  q = sellQuote(item, one, [fresh, old], true, now);
  assert.deepEqual(q, { kind: "refund", purchase: fresh });
  q = sellQuote(item, one, [old, bought("c", 200, 30)], true, now);
  assert.equal(q.price, 100);
  // Vendida ou devolvida não conta.
  q = sellQuote(
    item,
    one,
    [bought("a", 901, 72, true, { sold_at: "x" }), fresh],
    true,
    now,
  );
  assert.deepEqual(q, { kind: "refund", purchase: fresh });
  // Devolução desligada: o prazo não vale e a compra no prazo vai ao balcão.
  q = sellQuote(item, one, [fresh], false, now);
  assert.equal(q.kind, "sell");
  assert.equal(q.price, 600);
  // Compra anterior à regra (prazo nulo) também vai ao balcão.
  q = sellQuote(item, one, [bought("z", 300, 5, false)], true, now);
  assert.equal(q.price, 150);
  // Mesma hora: desempata pelo id, como o servidor.
  q = sellQuote(
    item,
    two,
    [bought("y", 400, 50), bought("x", 800, 50)],
    true,
    now,
  );
  assert.equal(q.purchase.id, "x");
});

test("mercado: abas, tipos e raridade", () => {
  assert.equal(isMagic({ category: "Itens mágicos" }), true);
  assert.equal(isMagic({ category: "Armas", magic: true }), true);
  assert.equal(isMagic({ category: "Itens mágicos", magic: false }), false);
  assert.equal(magicType({ effects: { weapon: {} } }), "Armas");
  assert.equal(
    magicType({ effects: { shield: { ac: 2 } } }),
    "Armaduras e escudos",
  );
  assert.equal(
    magicType({ consumable: true, effects: {} }),
    "Poções e pergaminhos",
  );
  assert.equal(magicType({ effects: {} }), "Maravilhosos");
  assert.equal(raritySlug("muito raro"), "muito-raro");
  assert.equal(raritySlug("lendário"), "lendario");
  assert.equal(raritySlug(undefined), "comum");
  assert.equal(ledgerTitle("venda", "Adaga"), "Vendeu Adaga");
  assert.equal(ledgerTitle("venda"), "Vendeu um item ao balcão");
});

test("raridade: um token por raridade, com 4,5:1 sobre as superfícies", () => {
  const css = readFileSync(
    new URL("../src/styles/lanterna/tokens.css", import.meta.url),
    "utf8",
  );
  const token = (name) =>
    css.match(new RegExp("--ln-" + name + ":\\s*(#[0-9a-f]{6})", "i"))?.[1];
  const lum = (hex) => {
    const c = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  for (const r of [
    "comum",
    "incomum",
    "raro",
    "muito-raro",
    "lendario",
    "artefato",
  ]) {
    const color = token("rarity-" + r);
    assert.ok(color, "falta --ln-rarity-" + r);
    for (const surface of ["bg", "surface", "surface-2", "line"])
      assert.ok(
        ratio(color, token(surface)) >= 4.5,
        `${r} sobre ${surface}: ${ratio(color, token(surface)).toFixed(2)}`,
      );
  }
});

const expanded = [
  ...srdCatalog.filter((i) => !i.base),
  ...srdCatalog
    .filter((i) => i.base)
    .flatMap((i) =>
      (i.base === "weapon" ? srdWeaponBases : srdArmorBases).map((b) =>
        withBase(i, b.srd_id),
      ),
    ),
];
const bands = {
  comum: [50, 100],
  incomum: [101, 500],
  raro: [501, 5000],
  "muito raro": [5001, 50000],
  lendário: [50001, 1000000],
};

test("SRD: catálogo com itens mágicos suficientes e dados válidos", () => {
  assert.ok(srdCatalog.filter((i) => i.magic).length >= 60);
  const ids = new Set();
  for (const i of expanded) {
    assert.match(i.srd_id, /^[a-z0-9][a-z0-9_-]{0,59}$/, i.srd_id);
    assert.ok(!ids.has(i.srd_id), "repetido: " + i.srd_id);
    ids.add(i.srd_id);
    assert.ok(i.name && i.name.length <= 100 && i.name_en, i.srd_id);
    assert.ok(
      i.description.length > 0 && i.description.length <= 120,
      i.srd_id,
    );
    assert.ok(i.price_cp >= 1 && i.price_cp <= 100000000, i.srd_id);
    assert.equal(rulesProblem(i, i.category), null, i.srd_id);
    assert.equal(i.category === "Consumíveis", i.consumable, i.srd_id);
    if (i.category === "Itens mágicos") assert.ok(i.magic, i.srd_id);
    if (!i.magic) assert.equal(i.rarity, "comum", i.srd_id);
  }
  // Faixa da raridade no preço sugerido dos itens mágicos (sem a base, no genérico).
  for (const i of srdCatalog.filter((x) => x.magic)) {
    const [lo, hi] = bands[i.rarity];
    const po = i.price_cp / 100;
    assert.ok(
      po >= lo && po <= hi,
      `${i.srd_id}: ${po} PO fora de ${i.rarity}`,
    );
  }
  for (const name of [
    "Bolsa de guardar",
    "Manto de proteção",
    "Anel de proteção",
    "Botas élficas",
    "Manoplas de força de ogro",
    "Varinha de mísseis mágicos",
    "Amuleto da saúde",
    "Poção de cura",
    "Escudo +1",
  ])
    assert.ok(
      srdCatalog.some((i) => i.name === name),
      name,
    );
  const sword = withBase(
    srdCatalog.find((i) => i.srd_id === "weapon-1"),
    "longsword",
  );
  assert.equal(sword.srd_id, "weapon-1-longsword");
  assert.equal(sword.name, "Espada longa +1");
  assert.equal(sword.name_en, "Longsword, +1");
  assert.deepEqual(sword.effects.magic, { attack: 1, damage: 1 });
  assert.equal(sword.effects.weapon.versatile, "1d10");
  assert.equal(sword.price_cp, 50000 + 1500);
  assert.equal(searchCatalog("pocao de cura")[0].srd_id, "potion-of-healing");
  assert.ok(
    searchCatalog("bag of holding").some((i) => i.srd_id === "bag-of-holding"),
  );
});

test("SRD: o catálogo só carrega sob demanda", () => {
  const files = [];
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(f)) files.push(p);
    }
  };
  walk(new URL("../src", import.meta.url).pathname);
  for (const f of files) {
    if (f.endsWith("srd/catalog.ts")) continue;
    const text = readFileSync(f, "utf8");
    assert.ok(
      !/^import (?!type)[^;]*srd\/catalog/m.test(text),
      f + " importa o catálogo de uma vez",
    );
  }
});

test("SRD: atribuição da licença na Biblioteca", () => {
  const library = readFileSync(
    new URL("../src/features/library/LibraryScreen.tsx", import.meta.url),
    "utf8",
  );
  assert.match(library, /<SrdCredits \/>/);
});

test("modo de teste: vender pela compra mais antiga, devolver no prazo, presente pelo catálogo", async () => {
  const db = mock("c21_player");
  const features = (await db.rpc("guild_features")).data;
  assert.equal(features.sell, true);
  const dagger = "mock-item-c20-1",
    potion = "mock-item-2",
    sword = "mock-item-0",
    ring = "mock-item-c20-2";
  const gold = async () =>
    (await table(db, "guild_characters")).find((c) => c.id === hero).gold_cp;
  const before = await gold();
  assert.match(
    await sell(db, dagger, 1),
    /^O valor de venda mudou: o balcão agora paga 1,5 PO/,
  );
  assert.equal((await sell(db, dagger, 150)).ok, true);
  assert.equal(await gold(), before + 150);
  assert.equal(
    await sell(db, dagger, 100),
    "Esta compra ainda pode ser devolvida pelo valor cheio — use Devolver",
  );
  assert.equal(
    await sell(db, ring, 175000),
    "Esta compra ainda pode ser devolvida pelo valor cheio — use Devolver",
  );
  assert.match(await sell(db, sword, 250), /^Desequipe antes de vender/);
  // Poção sem compra: metade do catálogo, sem o desconto de 10%.
  assert.equal((await sell(db, potion, 750)).ok, true);
  const purchases = await table(db, "guild_purchases");
  assert.ok(purchases.find((p) => p.id === "mock-purchase-c21-1").sold_at);
  assert.ok(!purchases.find((p) => p.id === "mock-purchase-c21-2").sold_at);
  const exits = (await table(db, "guild_item_exits")).filter(
    (x) => x.kind === "venda",
  );
  assert.deepEqual(
    exits.map((x) => [x.item_id, x.gold_cp, x.purchase_id]),
    [
      [dagger, 150, "mock-purchase-c21-1"],
      [potion, 750, null],
    ],
  );
  const ledger = (await table(db, "guild_ledger")).filter(
    (l) => l.kind === "venda",
  );
  assert.deepEqual(
    ledger.map((l) => [l.gold_delta_cp, l.reference_id]),
    exits.map((x) => [x.gold_cp, x.id]),
  );
  const notes = (await table(db, "guild_notifications")).filter(
    (n) => n.kind === "purchase",
  );
  assert.ok(
    notes.some((n) => n.message.startsWith("O comerciante comprou Adaga de ")),
  );
  // A compra no prazo continua devolvendo pelo valor cheio.
  assert.equal(
    (
      await call(db, "guild_action", "purchase_refund", {
        purchase_id: "mock-purchase-c21-2",
      })
    ).ok,
    true,
  );
});

test("modo de teste: importar do SRD", async () => {
  const db = mock("c21_admin");
  const body = {
    srd_id: "ring-of-protection",
    name: "Anel de proteção",
    description: "+1 na CA e nos testes de resistência.",
    category: "Itens mágicos",
    price_cp: 350000,
    stock: 2,
    rarity: "raro",
    consumable: false,
    magic: true,
    attunement: true,
    effects: { v: 1, magic: { ac: 1, saves: 1 } },
  };
  assert.equal(
    await call(db, "guild_trade", "item_import", {
      ...body,
      effects: { v: 1, magic: { ac: 4 } },
    }),
    "Cada bônus mágico vai de 0 a 3",
  );
  assert.equal((await call(db, "guild_trade", "item_import", body)).ok, true);
  assert.equal(
    await call(db, "guild_trade", "item_import", body),
    "Anel de proteção já está no catálogo",
  );
  const row = (await table(db, "guild_items")).find(
    (i) => i.srd_id === "ring-of-protection",
  );
  assert.equal(row.rarity, "raro");
  assert.equal(row.attunement, true);
  const player = mock("c21_player");
  assert.equal(
    await call(player, "guild_trade", "item_import", body),
    "Acesso administrativo necessário",
  );
});

test("modo de teste: banco sem a migração do ciclo 21", async () => {
  const db = mock("c21_no_migration");
  const features = (await db.rpc("guild_features")).data;
  assert.ok(!("sell" in features));
  assert.equal(features.gear, true);
  assert.equal(await sell(db, "mock-item-2", 750), "Operação desconhecida");
});
