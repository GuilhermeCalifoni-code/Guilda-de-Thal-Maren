import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createMockSupabase } from "../src/dev/mockSupabase.ts";
import { computeStats, acText } from "../src/lib/stats.ts";
import { effectsProblem, rulesProblem } from "../src/lib/itemEffects.ts";
import { srdItems, srdEffects } from "../src/lib/srd/items.ts";
import { vectorsPath, sqlPath, vectorsSql } from "../scripts/vectors-sql.mjs";

const vectors = JSON.parse(readFileSync(vectorsPath, "utf8"));
const migration = readFileSync(
  new URL(
    "../supabase/migrations/20261228190000_guild_ciclo20_mochila.sql",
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
const gear = (db, a, item, extra = {}) =>
  call(db, "guild_gear", a, { character_id: hero, item_id: item, ...extra });
const row = async (db, item) => {
  const r = (await table(db, "guild_inventory")).find(
    (x) => x.character_id === hero && x.item_id === item,
  );
  return r ? `${r.quantity}/${r.equipped}/${r.attuned}` : "-";
};
const sword = "mock-item-0",
  shield = "mock-item-1",
  potion = "mock-item-2",
  pack = "mock-item-3",
  amulet = "mock-item-4",
  mail = "mock-item-c20-0",
  dagger = "mock-item-c20-1",
  ring = "mock-item-c20-2";

test("cálculo da ficha: os vetores compartilhados com o banco", () => {
  assert.ok(vectors.length >= 12);
  for (const c of vectors)
    assert.deepEqual(computeStats(c.input), c.expected, c.name);
});

test("cálculo da ficha: o SQL gerado dos vetores está em dia", () => {
  assert.equal(
    readFileSync(sqlPath, "utf8"),
    vectorsSql(vectors),
    "rode node scripts/vectors-sql.mjs",
  );
});

test("cálculo da ficha: texto da CA", () => {
  const s = computeStats(
    vectors.find((v) => v.name === "cota de malha, escudo e espada longa")
      .input,
  );
  assert.equal(acText(s), "CA 18 = Cota de malha 16 + Escudo 2");
  const leve = computeStats(
    vectors.find((v) => v.name === "armadura leve com Destreza negativa").input,
  );
  assert.equal(acText(leve), "CA 10 = Armadura de couro 11 − Destreza 1");
});

test("SRD: a lista do front é a mesma da migração", () => {
  const rows = [
    ...migration.matchAll(
      /\(array\[([^\]]*)\],'(\w+)','(\{.*?\})'(?:::jsonb)?\)/g,
    ),
  ].map(([, names, category, fx]) => ({
    names: names.split(",").map((n) => n.trim().replace(/^'|'$/g, "")),
    category,
    effects: JSON.parse(fx),
  }));
  assert.equal(rows.length, 48);
  assert.deepEqual(srdItems, rows);
  for (const s of srdItems)
    assert.equal(effectsProblem(s.effects, s.category, false, false), null);
  assert.equal(srdEffects(" Espada Longa ", "Armas").srd_id, "longsword");
  assert.equal(srdEffects("Espada longa", "Itens mágicos"), null);
  assert.deepEqual(srdEffects("Escudo de carvalho", "Armaduras"), {
    v: 1,
    srd_id: "shield",
    shield: { ac: 2 },
  });
});

test("efeitos: as mesmas recusas do servidor", () => {
  const w = (weapon) => ({
    weapon: {
      group: "marciais",
      kind: "corpo",
      dice: "1d8",
      type: "cortante",
      ...weapon,
    },
  });
  const cases = [
    [{ brilho: 1 }, "Armas", "Efeito desconhecido: brilho"],
    [
      { armor: { type: "leve", base: 11 } },
      "Armas",
      "Armadura e escudo só nas categorias Armaduras ou Itens mágicos",
    ],
    [
      { ...w({}), shield: { ac: 2 } },
      "Itens mágicos",
      "Um item é armadura, escudo ou arma: só um dos três",
    ],
    [w({ dice: "1d7" }), "Armas", "Dado de dano inválido"],
    [w({ type: "sônico" }), "Armas", "Tipo de dano inválido"],
    [
      w({ props: ["leve", "pesada"] }),
      "Armas",
      "Uma arma não é leve e pesada ao mesmo tempo",
    ],
    [
      w({ props: ["leve", "leve"] }),
      "Armas",
      "Propriedade de arma repetida: leve",
    ],
    [
      w({ props: ["duas_maos", "versatil"], versatile: "1d10" }),
      "Armas",
      "Uma arma não é de duas mãos e versátil ao mesmo tempo",
    ],
    [
      w({ props: ["versatil"] }),
      "Armas",
      "Arma versátil precisa do dado de dano com as duas mãos",
    ],
    [
      w({ versatile: "1d10" }),
      "Armas",
      "Dano com as duas mãos só para arma versátil",
    ],
    [w({ props: ["municao"] }), "Armas", "Munição só para arma à distância"],
    [
      w({ kind: "distancia", props: ["alcance"], range: [10, 20] }),
      "Armas",
      "Alcance só para arma corpo a corpo",
    ],
    [
      w({ props: ["arremesso"], range: [60, 20] }),
      "Armas",
      "Informe a distância normal e a máxima, até 600 pés, com a normal menor ou igual",
    ],
    [
      w({ kind: "distancia" }),
      "Armas",
      "Informe a distância normal e a máxima, até 600 pés, com a normal menor ou igual",
    ],
    [
      w({ range: [20, 60] }),
      "Armas",
      "Distância só para arma de arremesso ou à distância",
    ],
    [
      { armor: { type: "media", base: 9 } },
      "Armaduras",
      "A CA base da armadura vai de 10 a 20",
    ],
    [
      { armor: { type: "media", base: 14, dex_cap: 6 } },
      "Armaduras",
      "O limite de Destreza vai de 0 a 5, ou fica sem limite",
    ],
    [
      { armor: { type: "pesada", base: 18, str_req: 12 } },
      "Armaduras",
      "A Força exigida vai de 13 a 20, ou fica sem exigência",
    ],
    [{ shield: { ac: 6 } }, "Armaduras", "O bônus do escudo vai de 1 a 5"],
    [{ magic: { attack: 1 } }, "Armas", "Bônus mágico só em item mágico"],
    [{ skills: { Voar: 1 } }, "Equipamentos", "Perícia desconhecida: Voar"],
    [
      { skills: { Furtividade: 11 } },
      "Equipamentos",
      "O bônus de perícia vai de -5 a 10",
    ],
  ];
  for (const [effects, category, message] of cases)
    assert.equal(
      effectsProblem(effects, category, false, false),
      message,
      message,
    );
  assert.equal(
    effectsProblem({ shield: { ac: 2 } }, "Armaduras", true, false),
    "Item consumível não tem efeito de equipamento: o efeito é resolvido na mesa",
  );
  assert.equal(
    effectsProblem({ magic: { attack: 3, ac: 0 } }, "Armas", false, true),
    null,
  );
  assert.equal(
    rulesProblem(
      {
        consumable: false,
        rarity: "comum",
        magic: false,
        attunement: true,
        effects: {},
      },
      "Armas",
    ),
    "Só item mágico pede sintonia",
  );
  assert.equal(
    rulesProblem(
      {
        consumable: false,
        rarity: "épico",
        magic: false,
        attunement: false,
        effects: {},
      },
      "Armas",
    ),
    "Raridade inválida",
  );
});

test("modo de teste: itens com as regras do banco e mochila com equipado", async () => {
  const db = mock("c20_player");
  const features = await call(db, "guild_features");
  assert.equal(features.gear, true);
  const items = await table(db, "guild_items");
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(byId[sword].effects.srd_id, "longsword");
  assert.equal(byId[shield].effects.shield.ac, 2);
  assert.equal(byId[potion].consumable, true);
  assert.equal(byId[amulet].attunement, true);
  assert.equal(byId[mail].effects.armor.str_req, 13);
  assert.equal(await row(db, mail), "1/1/0");
  // Sem a migração: nada das colunas novas, e a ação não existe.
  const old = mock("c20_no_migration");
  assert.equal((await table(old, "guild_items"))[0].effects, undefined);
  assert.equal("gear" in (await call(old, "guild_features")), false);
  assert.equal(await gear(old, "equip", sword), "Operação desconhecida");
  assert.match(
    (await old.from("guild_item_exits").select("*")).error.message,
    /Could not find/,
  );
});

test("modo de teste: equipar, uma armadura e um escudo, consumível não", async () => {
  const db = mock("c20_player");
  assert.equal(
    await gear(db, "equip", sword),
    "Todas as unidades de Espada longa já estão equipadas",
  );
  assert.equal(
    await gear(db, "equip", potion),
    "Item consumível não se equipa: use-o quando precisar",
  );
  assert.equal(await gear(db, "unequip", shield).then((r) => r.ok), true);
  assert.equal(await row(db, shield), "1/0/0");
  assert.equal(
    await gear(db, "unequip", shield),
    "Escudo de carvalho não está equipado",
  );
  assert.equal(await gear(db, "equip", shield).then((r) => r.ok), true);
  assert.equal((await gear(db, "equip", dagger)).ok, true);
  assert.equal((await gear(db, "equip", dagger)).ok, true);
  assert.equal(await row(db, dagger), "2/2/0");
  assert.equal(await gear(db, "equip", "mock-item-x"), "Item não encontrado");
  assert.equal(
    await call(db, "guild_gear", "equip", {
      character_id: "mock-char-2",
      item_id: sword,
    }),
    "Este item não está na mochila de Lyra Brumavento",
  );
  assert.equal(
    await call(db, "guild_gear", "equip", {
      character_id: "mock-char-gm",
      item_id: sword,
    }),
    "Personagem não encontrado",
  );
});

test("modo de teste: sintonia até 3 e uso só do consumível", async () => {
  const db = mock("c20_player");
  assert.equal(
    await gear(db, "attune", sword),
    "Espada longa não pede sintonia",
  );
  assert.equal(
    await gear(db, "attune", amulet),
    "Amuleto da aurora já está sintonizado",
  );
  assert.equal((await gear(db, "attune", ring)).ok, true);
  const use = (item) =>
    call(db, "guild_player", "item_use", {
      character_id: hero,
      item_id: item,
      quantity: 1,
    });
  assert.equal(await use(sword), "Este item não se gasta: equipe ou descarte.");
  assert.equal((await use(potion)).ok, true);
  assert.equal(await row(db, potion), "2/0/0");
  // "gear" desligado: o uso volta a ser o de antes.
  const off = mock("c20_off");
  assert.equal(
    (
      await call(off, "guild_player", "item_use", {
        character_id: hero,
        item_id: pack,
        quantity: 1,
      })
    ).ok,
    true,
  );
  assert.equal(
    await gear(off, "equip", pack),
    "Esta função ainda não está disponível",
  );
});

test("modo de teste: descarte tira primeiro o que está guardado", async () => {
  const db = mock("c20_player");
  const gold = (await table(db, "guild_characters")).find(
    (c) => c.id === hero,
  ).gold_cp;
  await gear(db, "equip", dagger);
  assert.equal(
    await gear(db, "discard", dagger, { expected_quantity: 3 }),
    "A mochila mudou enquanto você mexia. Confira e tente de novo.",
  );
  assert.equal(
    (await gear(db, "discard", dagger, { expected_quantity: 2 })).ok,
    true,
  );
  assert.equal(await row(db, dagger), "1/1/0");
  assert.equal((await gear(db, "discard", dagger)).ok, true);
  assert.equal(await row(db, dagger), "-");
  assert.equal(
    await gear(db, "discard", dagger),
    "Este item não está na mochila de Aldric Vale",
  );
  assert.equal(
    (await table(db, "guild_characters")).find((c) => c.id === hero).gold_cp,
    gold,
  );
  const exits = await table(db, "guild_item_exits");
  assert.equal(
    exits.filter(
      (x) => x.item_id === dagger && x.kind === "descarte" && x.gold_cp === 0,
    ).length,
    2,
  );
});

test("modo de teste: regras do item pela administração", async () => {
  const player = mock("c20_player");
  assert.equal(
    await call(player, "guild_gear", "item_rules_edit", { item_id: sword }),
    "Acesso administrativo necessário",
  );
  const db = mock("c20_admin");
  const item = (await table(db, "guild_items")).find((i) => i.id === sword);
  const rules = {
    consumable: item.consumable,
    rarity: item.rarity,
    magic: item.magic,
    attunement: item.attunement,
    effects: item.effects,
  };
  const edit = (b) =>
    call(db, "guild_gear", "item_rules_edit", { item_id: sword, ...b });
  assert.equal(
    await edit({ ...rules, expected: rules }),
    "O item já tem essas regras",
  );
  assert.equal(
    await edit({
      ...rules,
      rarity: "raro",
      expected: { ...rules, rarity: "incomum" },
    }),
    "O item mudou enquanto você editava. Confira os valores atuais e tente de novo.",
  );
  assert.equal(
    await edit({ ...rules, magic: "sim" }),
    "Informe sim ou não em consumível, mágico e sintonia",
  );
  assert.equal(
    await edit({
      ...rules,
      effects: { ...rules.effects, magic: { attack: 1 } },
    }),
    "Bônus mágico só em item mágico",
  );
  const done = await edit({
    ...rules,
    magic: true,
    rarity: "raro",
    effects: { ...rules.effects, magic: { attack: 1, damage: 1 } },
    expected: rules,
  });
  assert.equal(done.ok, true);
  assert.equal(done.unequipped, 0);
  const after = (await table(db, "guild_items")).find((i) => i.id === sword);
  assert.deepEqual(after.effects.magic, { attack: 1, damage: 1 });
  // A criação segue a categoria e o nome do SRD.
  await call(db, "guild_action", "item_create", {
    name: "Cota de malha",
    category: "Armaduras",
    price_cp: 7500,
    stock: 1,
    discount: 0,
  });
  await call(db, "guild_action", "item_create", {
    name: "Elixir",
    category: "Consumíveis",
    price_cp: 100,
    stock: 1,
    discount: 0,
  });
  const created = (await table(db, "guild_items")).slice(-2);
  assert.equal(created[0].effects.srd_id, "chain-mail");
  assert.equal(created[1].consumable, true);
});
