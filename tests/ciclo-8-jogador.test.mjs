import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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
const char = "mock-char-1",
  own = "mock-res-1",
  mission = (n) => "mock-mission-" + n;
const table = async (db, name) => (await db.from(name).select("*")).data;
const call = async (db, f, a, b) => {
  const { data, error } = await db.rpc(f, { a, b });
  return error?.message ?? data;
};
const player = (db, a, b) => call(db, "guild_player", a, b);
const reserve = (db, n) =>
  call(db, "guild_action", "reserve", {
    mission_id: mission(n),
    character_id: char,
  });
const cancel = (db) =>
  call(db, "guild_action", "cancel", { reservation_id: own });
const withdraw = (db) => player(db, "withdraw", { reservation_id: own });
const balance = async (db) => (await table(db, "guild_credits"))[0].balance;
const off = "Esta função ainda não está disponível";
const names = [
  "cancel_24h",
  "late_withdraw",
  "session_info",
  "no_overlap",
  "party",
  "item_use",
  "hp_no_review",
  "terms",
];

test("interruptores: tudo desligado por padrão e cada cenário liga só o seu", async () => {
  const on = async (s) => {
    const { data } = await mock(s).rpc("guild_features");
    return [names.filter((n) => data[n]), data.cancel_hours];
  };
  for (const s of ["player", "gm", "r2", "c5_level", "c6_ledger", "c8_off"])
    assert.deepEqual(await on(s), [[], 48]);
  for (const n of names)
    assert.deepEqual(await on("c8_" + n), [[n], n === "cancel_24h" ? 24 : 48]);
  assert.deepEqual(await on("c8_all"), [names, 24]);
});
test("desligado: as regras de hoje e as ações novas recusadas", async () => {
  const db = mock("c8_off");
  assert.equal(
    await cancel(db),
    "Cancelamento permitido até 48 horas antes da missão",
  );
  assert.equal((await reserve(db, 2)).ok, true);
  for (const a of ["withdraw", "session_info_set", "item_use", "terms_accept"])
    assert.equal(await player(db, a, {}), off);
  assert.equal(
    (await db.rpc("guild_party", { mission: mission(1) })).error.message,
    off,
  );
  assert.deepEqual((await db.rpc("guild_terms_status")).data, {
    pending: [],
    blocks: false,
  });
  assert.deepEqual(await table(db, "guild_session_info"), []);
});
test("prazo de 24 horas devolve o crédito a 30 horas da sessão", async () => {
  const db = mock("c8_cancel_24h"),
    before = await balance(db);
  assert.equal((await cancel(db)).ok, true);
  assert.equal(await balance(db), before + 1);
});
test("desistência: libera a vaga, sem crédito, sem falta e uma vez", async () => {
  const db = mock("c8_late_withdraw"),
    before = await balance(db);
  const booked = async () =>
    (await table(db, "guild_missions")).find((m) => m.id === mission(1)).booked;
  const seats = await booked();
  assert.equal((await withdraw(db)).ok, true);
  assert.equal(await balance(db), before);
  assert.equal(await booked(), seats - 1);
  const r = (await table(db, "guild_reservations")).find((x) => x.id === own);
  assert.equal(r.status, "canceled");
  assert.ok(r.withdrawn_at);
  assert.equal(await withdraw(db), "Esta reserva não está mais ativa");
  // Com as duas ligadas, a 30 horas ainda é cancelamento.
  assert.equal(
    await withdraw(mock("c8_all")),
    "Ainda dá tempo de cancelar com o crédito de volta",
  );
});
test("sessão: só participantes leem; só mestre e administração gravam", async () => {
  const db = mock("c8_session_info");
  assert.deepEqual(
    (await table(db, "guild_session_info")).map((x) => x.mission_id),
    [mission(1)],
  );
  assert.match(
    await player(db, "session_info_set", { mission_id: mission(1) }),
    /^Só o mestre/,
  );
  const gm = mock("c8_gm");
  const set = (call_url, instructions = null) =>
    player(gm, "session_info_set", {
      mission_id: mission(1),
      call_url,
      instructions,
    });
  for (const url of [
    "http://a.com",
    "https://meet.google.com@mal.com",
    "javascript:alert(1)",
    "https://a.com/x y",
  ])
    assert.equal(
      await set(url),
      "Informe um link completo, começando com https://",
    );
  const notices = async () =>
    (await table(gm, "guild_notifications")).filter((n) =>
      n.message.startsWith("As informações da sessão"),
    ).length;
  assert.equal((await set("https://a.com/1")).ok, true);
  assert.equal(await notices(), 2);
  assert.equal((await set("https://a.com/2", "Oi")).ok, true);
  assert.equal(await notices(), 2);
});
test("choque: recusa na reserva, avisa na fila, encostado passa", async () => {
  const db = mock("c8_no_overlap");
  const clash =
    /^Você já tem reserva em A Ponte das Sombras nesse horário \(\d\d\/\d\d às \d\d:\d\d\)$/;
  assert.match(await reserve(db, 2), clash);
  assert.equal((await reserve(db, 4)).ok, true);
  const joined = await call(db, "guild_extra", "wait_join", {
    mission_id: mission(3),
    character_id: char,
  });
  assert.equal(joined.ok, true);
  assert.match(joined.warning, clash);
  assert.match(await reserve(mock("c8_gm"), 2), /^Você mestra A Ponte/);
});
test("companhia: nome, classe e nível, só para inscritos", async () => {
  const db = mock("c8_party");
  const { data } = await db.rpc("guild_party", { mission: mission(1) });
  assert.deepEqual(data, [
    { name: "Aldric Vale", class_name: "Guerreiro", level: 2, mine: true },
    { name: "Ayla", class_name: "Ladina", level: 3, mine: false },
    { name: "Bento", class_name: "Clérigo", level: 1, mine: false },
  ]);
  assert.equal(
    (await db.rpc("guild_party", { mission: mission(2) })).error.message,
    "Só quem tem reserva neste contrato vê a companhia",
  );
});
test("item usado: baixa a mochila, registra e não devolve", async () => {
  const db = mock("c8_item_use"),
    item_id = "mock-item-1";
  const { id } = await call(db, "guild_action", "buy", {
    item_id,
    character_id: char,
    expected_price_cp: 1000,
  });
  const use = (quantity) =>
    player(db, "item_use", { character_id: char, item_id, quantity });
  for (const q of [0, 1.5, "1", null])
    assert.equal(await use(q), "Informe uma quantidade inteira a partir de 1");
  assert.equal(
    await use(2),
    "A mochila de Aldric Vale não tem essa quantidade do item",
  );
  assert.equal((await use(1)).ok, true);
  assert.deepEqual(
    (await table(db, "guild_item_uses")).map((u) => [u.item_id, u.quantity]),
    [[item_id, 1]],
  );
  assert.equal(
    await call(db, "guild_action", "purchase_refund", { purchase_id: id }),
    "Este item já foi usado e não pode ser devolvido",
  );
});
test("PV: só a mudança dos PV atuais mantém a revisão", async () => {
  for (const [scenario, extra, expected] of [
    ["c8_hp_no_review", { hp_current: "3" }, "approved"],
    ["c8_hp_no_review", { hp_current: "3", hp_max: "30" }, "pending"],
    ["c8_hp_no_review", { hp_current: "três" }, "pending"],
    ["c8_hp_no_review", {}, "pending"],
    ["c8_off", { hp_current: "3" }, "pending"],
  ]) {
    const db = mock(scenario);
    const get = async () =>
      (await table(db, "guild_characters")).find((c) => c.id === char);
    await call(db, "guild_extra", "sheet_save", {
      id: char,
      details: { ...(await get()).sheet_details, ...extra },
    });
    assert.equal((await get()).sheet_review, expected);
  }
});
test("aceite: bloqueia só reserva e fila até aceitar os dois textos", async () => {
  const db = mock("c8_terms");
  assert.equal(
    await reserve(db, 4),
    "Aceite as regras da Guilda e a política de privacidade antes de reservar",
  );
  assert.equal(
    await call(db, "guild_extra", "wait_join", {
      mission_id: mission(3),
      character_id: char,
    }),
    "Aceite as regras da Guilda e a política de privacidade antes de entrar na lista de espera",
  );
  const { pending, blocks } = (await db.rpc("guild_terms_status")).data;
  assert.equal(blocks, true);
  assert.deepEqual(
    pending.map((t) => [t.kind, "body" in t]),
    [
      ["regulamento", false],
      ["privacidade", false],
    ],
  );
  for (const t of await table(db, "guild_terms"))
    assert.equal(t.hash, createHash("sha256").update(t.body).digest("hex"));
  const documents = pending.map(({ id, hash }) => ({ id, hash }));
  const accept = (b) => player(db, "terms_accept", b);
  assert.equal(
    await accept({ documents }),
    "Confirme a sua idade para aceitar",
  );
  assert.equal(
    await accept({
      age_confirmed: true,
      documents: [documents[0], { ...documents[1], hash: "x" }],
    }),
    "O texto mudou. Leia a versão atual antes de aceitar",
  );
  assert.deepEqual(await table(db, "guild_terms_acceptances"), []);
  assert.equal((await accept({ age_confirmed: true, documents })).ok, true);
  assert.equal((await table(db, "guild_terms_acceptances")).length, 2);
  assert.equal((await reserve(db, 4)).ok, true);
});
test("publicação: só Super ADM, com versão e hash", async () => {
  const text = { kind: "regulamento", body: "Texto de teste ç" };
  const refused = "Somente Super ADM publica as regras e a política";
  assert.equal(await player(mock("c8_terms"), "terms_publish", text), refused);
  const db = mock("c8_super_admin");
  await player(db, "terms_publish", text);
  assert.equal(
    await player(db, "terms_publish", text),
    "Este texto já é a versão em vigor",
  );
  await player(db, "terms_publish", { ...text, body: "Outro" });
  const terms = await table(db, "guild_terms");
  assert.deepEqual(
    terms.map((t) => t.version),
    [1, 2],
  );
  assert.equal(
    terms[0].hash,
    createHash("sha256").update(text.body).digest("hex"),
  );
  const status = (await db.rpc("guild_terms_status")).data;
  assert.deepEqual([status.pending.length, status.blocks], [1, false]);
});
test("banco sem a migração: tabelas e funções ausentes", async () => {
  const db = mock("c8_no_migration");
  assert.equal(
    (await db.from("guild_session_info").select("*")).error.code,
    "PGRST205",
  );
  assert.equal(
    (await db.rpc("guild_party", { mission: mission(1) })).error.code,
    "PGRST202",
  );
  assert.deepEqual((await db.rpc("guild_features")).data, {
    purchase_refund: false,
  });
});
