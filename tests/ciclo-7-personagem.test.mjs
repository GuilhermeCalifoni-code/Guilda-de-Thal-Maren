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
const sheet = async (db, id = char) =>
  (await table(db, "guild_characters")).find((c) => c.id === id);
const call = async (db, f, a, b) => {
  const { data, error } = await db.rpc(f, { a, b });
  return error?.message ?? data;
};
const create = (db, extra) =>
  call(db, "guild_action", "character_create", {
    name: "Nova",
    ancestry: "Elfa",
    class_name: "Maga",
    bio: "",
    abilities: [8, 15, 14, 13, 12, 10],
    ...extra,
  });
const apply = async (db, source, bonus) => {
  const r = await call(db, "guild_action", "ability_apply", {
    character_id: char,
    source,
    bonus,
  });
  return typeof r === "string" ? r : null;
};
const review = async (db, extra) => {
  const r = await call(db, "guild_extra", "sheet_review", {
    id: "mock-c7-ayla-char",
    ...extra,
  });
  return typeof r === "string" ? r : null;
};
const notices = async (db, kind) =>
  (await table(db, "guild_notifications"))
    .filter((n) => n.kind === kind)
    .map((n) => n.message);

test("criação: sem os campos novos nada muda; com eles grava tudo junto", async () => {
  const db = mock("player");
  for (const extra of [{}, { bonus: null, details: null }]) {
    const c = await sheet(db, (await create(db, extra)).id);
    assert.deepEqual(
      [c.abilities, c.ability_increases, c.sheet_details, c.sheet_review],
      [[8, 15, 14, 13, 12, 10], {}, {}, "pending"],
    );
    assert.deepEqual([c.gold_cp, c.peg], [0, 0]);
  }
  const details = { hp_max: "8", hp_current: "8" };
  const c = await sheet(
    db,
    (await create(db, { bonus: [0, 2, 1, 0, 0, 1], details })).id,
  );
  assert.deepEqual(
    [c.abilities, c.ability_increases, c.sheet_details],
    [[8, 17, 15, 13, 12, 11], { race: [0, 2, 1, 0, 0, 1] }, details],
  );
});
test("criação: bônus, matriz e ficha inválidos não criam nada", async () => {
  const db = mock("player"),
    before = (await table(db, "guild_characters")).length;
  const format = "Informe o bônus dos seis atributos, de 0 a 2 em cada um",
    sum = "O bônus de raça soma até 4 pontos, ou 1 em cada atributo";
  for (const [extra, message] of [
    [{ bonus: [3, 0, 0, 0, 0, 0] }, format],
    [{ bonus: [1, 1, 1] }, format],
    [{ bonus: ["1", 0, 0, 0, 0, 0] }, format],
    [{ bonus: {} }, format],
    [{ bonus: [2, 2, 1, 0, 0, 0] }, sum],
    [{ bonus: [0, 0, 0, 0, 0, 0] }, sum],
    [
      { bonus: [1, 1, 1, 1, 1, 1], abilities: [17, 14, 13, 12, 10, 8] },
      "Use os valores da matriz padrão 15,14,13,12,10,8",
    ],
    [{ details: { x: "1" } }, "Campo de ficha inválido"],
    [{ details: { skills: "a".repeat(4001) } }, "Campo de ficha inválido"],
    [{ details: [] }, "Ficha inválida"],
  ])
    assert.equal(await create(db, extra), message);
  assert.equal((await table(db, "guild_characters")).length, before);
});
test("atributos: raça e cada nível uma vez, até o nível atual e até 20", async () => {
  const db = mock("c7_abilities");
  assert.equal(
    await apply(db, "4", [1, 1, 0, 0, 0, 0]),
    "O aumento do nível 4 de Aldric Vale já foi aplicado",
  );
  assert.equal(await apply(db, "race", [1, 0, 2, 0, 0, 0]), null);
  assert.equal(
    await apply(db, "race", [1, 0, 0, 0, 0, 0]),
    "O bônus de raça de Aldric Vale já foi aplicado",
  );
  assert.equal(
    await apply(db, "8", [1, 0, 0, 0, 0, 0]),
    "O aumento de nível soma exatamente 2 pontos",
  );
  assert.equal(await apply(db, "8", [2, 0, 0, 0, 0, 0]), null);
  assert.equal(
    await apply(db, "6", [1, 1, 0, 0, 0, 0]),
    "Nenhum atributo pode passar de 20",
  );
  assert.equal(
    await apply(db, "10", [0, 1, 1, 0, 0, 0]),
    "Aldric Vale ainda não chegou ao nível 10",
  );
  for (const source of ["5", "20", "raça", null])
    assert.equal(
      await apply(db, source, [1, 1, 0, 0, 0, 0]),
      "Origem do aumento inválida",
    );
  const c = await sheet(db);
  assert.deepEqual(c.abilities, [20, 14, 15, 12, 10, 8]);
  assert.deepEqual(Object.keys(c.ability_increases).sort(), ["4", "8", "race"]);
  assert.equal(c.sheet_review, "pending");
});
test("revisão: comentário opcional, na ficha e na mensagem", async () => {
  const db = mock("c7_gm"),
    id = "mock-c7-ayla-char";
  assert.equal(await review(db, { status: "changes_requested" }), null);
  assert.equal((await sheet(db, id)).review_comment, null);
  assert.equal(
    await review(db, { status: "changes_requested", comment: " Falta a CA. " }),
    null,
  );
  assert.equal((await sheet(db, id)).review_comment, "Falta a CA.");
  assert.deepEqual((await notices(db, "sheet")).slice(-2), [
    "Seu mestre solicitou uma revisão da ficha.",
    "Seu mestre solicitou uma revisão da ficha. Comentário: Falta a CA.",
  ]);
  assert.equal(
    await review(db, {
      status: "changes_requested",
      comment: "a".repeat(501),
    }),
    "O comentário da revisão vai até 500 caracteres",
  );
  await review(db, { status: "changes_requested", comment: "a".repeat(500) });
  assert.equal((await notices(db, "sheet")).at(-1).length, 300);
  assert.equal(await review(db, { status: "approved" }), null);
  assert.equal((await sheet(db, id)).review_comment, null);
});
test("revisão: reenviar ou aumentar atributo limpa o comentário", async () => {
  for (const act of [
    (db) => call(db, "guild_extra", "sheet_save", { id: char, details: {} }),
    (db) => apply(db, "race", [1, 1, 1, 1, 1, 1]),
  ]) {
    const db = mock("c7_review");
    assert.ok((await sheet(db)).review_comment);
    await act(db);
    const c = await sheet(db);
    assert.deepEqual([c.sheet_review, c.review_comment], ["pending", null]);
  }
});
test("falta: um aviso só, com o contrato", async () => {
  const db = mock("c7_gm");
  await call(db, "guild_action", "mission_close", {
    mission_id: "mock-mission-6",
    result: "Sucesso",
    narrative: "N",
    rewards: { "mock-c7-res": { present: false, peg: 0, gold_cp: 0 } },
  });
  assert.deepEqual(await notices(db, "notice"), [
    "Falta registrada em O Farol Esquecido. O crédito desta reserva não volta. Se foi engano, fale com a administração da Guilda.",
  ]);
  const on = mock("c5_absences_on_admin");
  await call(on, "guild_action", "mission_close", {
    mission_id: "mock-c5-closing",
    result: "Sucesso",
    narrative: "N",
    rewards: { "mock-c5-res-closing": { present: false, peg: 0, gold_cp: 0 } },
  });
  const list = await notices(on, "notice");
  assert.equal(list.length, 1);
  assert.match(list[0], /É a 3ª neste mês/);
});
test("banco sem a migração: colunas ausentes, bônus ignorado, aumento recusado", async () => {
  const db = mock("c7_no_migration");
  assert.equal(
    (await db.from("guild_characters").select("id,ability_increases")).error
      .code,
    "42703",
  );
  const c = await sheet(
    db,
    (await create(db, { bonus: [1, 1, 1, 1, 1, 1] })).id,
  );
  assert.deepEqual(c.abilities, [8, 15, 14, 13, 12, 10]);
  assert.equal("ability_increases" in c, false);
  assert.equal(
    await apply(db, "race", [1, 1, 1, 1, 1, 1]),
    "Operação desconhecida",
  );
});
