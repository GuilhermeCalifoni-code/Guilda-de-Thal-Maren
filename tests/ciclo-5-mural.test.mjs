import { test } from "node:test";
import assert from "node:assert/strict";
import { createMockSupabase } from "../src/dev/mockSupabase.ts";
import { currentCycle } from "../src/lib/rules.ts";
import { groupNotices, noticeKind } from "../src/lib/lanternaRecords.ts";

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
const error = async (db, name, a, b) =>
  (await db.rpc(name, { a, b })).error?.message ?? null;
const reserve = (db, mission, character = "mock-char-1") =>
  error(db, "guild_action", "reserve", {
    mission_id: "mock-mission-" + mission,
    character_id: character,
  });
const join = (db, mission, character = "mock-char-1") =>
  error(db, "guild_extra", "wait_join", {
    mission_id: "mock-mission-" + mission,
    character_id: character,
  });
const body = (extra) => ({
  title: "Editado",
  description: "D",
  starts_at: new Date(Date.now() + 5 * 86400000).toISOString(),
  duration_minutes: 120,
  capacity: 4,
  band: 1,
  difficulty: 2,
  theme: "T",
  art: 1,
  ...extra,
});
const edit = (db, extra) =>
  error(
    db,
    "guild_edit",
    "mission_edit",
    body({ id: "mock-c5-queue", ...extra }),
  );
const contract = async (db, id = "mock-c5-queue") =>
  (await table(db, "guild_missions")).find((m) => m.id === id);
const queue = async (db) =>
  (await table(db, "guild_waitlist")).map((w) => w.status);
// Falta e saída da fila são "notice": não podem aparecer como reserva cancelada.
const messages = async (db, start) =>
  (await table(db, "guild_notifications"))
    .filter((n) => n.kind === "notice")
    .map((n) => n.message)
    // Aviso simples de falta, do ciclo 7: não faz parte destas regras.
    .filter((m) => !m.endsWith("fale com a administração da Guilda."))
    .filter((m) => m.startsWith(start));
const [year, month] = currentCycle().split("-").map(Number);
const release = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
const releaseText = release.split("-").reverse().join("/");
const blocked = `Você teve 3 ou mais faltas neste mês. Novas reservas voltam a partir de ${releaseText}.`;

test("mural: nível da sessão aceita de 1 abaixo a 1 acima, na reserva e na fila", async () => {
  const db = mock("c5_level");
  assert.equal(await reserve(db, 2), null);
  assert.equal(
    await reserve(db, 4),
    "Este contrato aceita personagens de nível 4 a 6",
  );
  assert.equal(await join(db, 3), null);
});
test("mural: contrato sem nível mantém a faixa e a mensagem antiga", async () => {
  const db = mock("r2");
  assert.equal(
    await reserve(db, 11),
    "Personagem incompatível com a faixa de nível",
  );
});
test("mural: ficha pronta exige PV, não aprovação", async () => {
  const db = mock("c5_sheet");
  const falta =
    "A ficha de Aldric Vale ainda não está pronta para jogar. Falta preencher: PV atuais.";
  assert.equal(await reserve(db, 2), falta);
  assert.equal(await join(db, 3), falta);
  assert.equal(
    await reserve(db, 2, "mock-char-2"),
    "A ficha de Lyra Brumavento ainda não está pronta para jogar. Falta preencher: PV máximos e PV atuais.",
  );
  assert.equal(
    await error(db, "guild_extra", "sheet_save", {
      id: "mock-char-1",
      details: { hp_max: "10", hp_current: "0" },
    }),
    null,
  );
  assert.equal(await reserve(db, 2), null);
});
test("mural: criar com e sem nível; a faixa sai do nível", async () => {
  const db = mock("c5_gm");
  const create = (extra) =>
    db.rpc("guild_action", { a: "mission_create", b: body(extra) });
  let m = await contract(db, (await create({ band: 9 })).data.id);
  assert.deepEqual([m.session_level, m.band], [null, 9]);
  m = await contract(db, (await create({ session_level: 20 })).data.id);
  assert.deepEqual([m.session_level, m.band], [20, 17]);
  for (const level of [0, 21, 5.5, "5", "", true, []])
    assert.equal(
      (await create({ session_level: level })).error?.message,
      "O nível da sessão vai de 1 a 20",
    );
});
test("mural: mudar o nível tira da fila só quem não cabe, com aviso", async () => {
  const db = mock("c5_gm");
  // Corpo do front em produção: sem o campo, nada muda na regra nem na fila.
  assert.equal(await edit(db, {}), null);
  assert.equal((await contract(db)).session_level, 3);
  assert.deepEqual(await queue(db), ["waiting", "waiting"]);
  assert.equal(await edit(db, { session_level: 4 }), null);
  assert.deepEqual(await queue(db), ["left", "waiting"]);
  assert.deepEqual(await messages(db, "Você saiu"), [
    "Você saiu da lista de espera de Editado: o contrato agora aceita níveis 3 a 5, e Ayla não se encaixa.",
  ]);
  // Front em produção trocando a faixa: volta à regra de faixa.
  assert.equal(await edit(db, { band: 5 }), null);
  const m = await contract(db);
  assert.deepEqual([m.session_level, m.band], [null, 5]);
  assert.deepEqual(await queue(db), ["left", "left"]);
});
test("faltas, ligado: com 2 reserva; com 3 não reserva nem entra na fila, mas cancela", async () => {
  let db = mock("c5_absences_on_2");
  assert.deepEqual((await db.rpc("guild_absences")).data, {
    count: 2,
    limit: 3,
    blocked_until: null,
  });
  assert.equal(await reserve(db, 2), null);
  db = mock("c5_absences_on");
  assert.deepEqual((await db.rpc("guild_absences")).data, {
    count: 3,
    limit: 3,
    blocked_until: release,
  });
  assert.equal(await reserve(db, 2), blocked);
  assert.equal(await join(db, 3), blocked);
  const balance = async () => (await table(db, "guild_credits"))[0].balance;
  const before = await balance();
  assert.equal(
    await error(db, "guild_action", "cancel", { reservation_id: "mock-res-1" }),
    null,
  );
  assert.equal(await balance(), before + 1);
  assert.equal(await reserve(db, 1), blocked);
});
test("faltas, desligado (padrão): conta, mas não recusa nem avisa", async () => {
  for (const [scenario, count] of [
    ["c5_absent_2", 2],
    ["c5_absent_3", 3],
  ]) {
    const db = mock(scenario);
    assert.deepEqual((await db.rpc("guild_absences")).data, {
      count,
      limit: null,
      blocked_until: null,
    });
    assert.equal(await join(db, 3), null);
    assert.equal(await reserve(db, 2), null);
    assert.deepEqual(await messages(db, ""), []);
  }
});
test("faltas: encerrar com a 3ª falta só avisa com o bloqueio ligado", async () => {
  for (const [scenario, expected] of [
    ["c5_gm", []],
    ["c5_admin", []],
    [
      "c5_absences_on_admin",
      [
        `Falta registrada em A Última Vigília. É a 3ª neste mês: novas reservas voltam a partir de ${releaseText}. As que você já tem continuam valendo.`,
      ],
    ],
  ]) {
    const db = mock(scenario);
    assert.equal(
      await error(db, "guild_action", "mission_close", {
        mission_id: "mock-c5-closing",
        result: "Sucesso",
        narrative: "N",
        rewards: {
          "mock-c5-res-closing": { present: false, peg: 0, gold_cp: 0 },
        },
      }),
      null,
    );
    assert.deepEqual(await messages(db, "Falta"), expected);
  }
});
test("correção de falta: só a administração, uma vez, com motivo e aviso", async () => {
  const fix = (db, n, reason = " Engano ") =>
    error(db, "guild_action", "absence_fix", {
      reservation_id: "mock-c5-absent-" + n,
      reason,
    });
  for (const scenario of ["c5_gm", "c5_absent_3"])
    assert.equal(
      await fix(mock(scenario), 1),
      "Acesso administrativo necessário",
    );
  const db = mock("c5_absence_fix");
  for (const reason of ["  ", null, "a".repeat(501)])
    assert.equal(
      await fix(db, 1, reason),
      "Informe o motivo da correção, com até 500 caracteres",
    );
  assert.equal(await fix(db, 99), "Reserva não encontrada");
  assert.equal(await fix(db, 3), "Você não pode corrigir a própria falta");
  assert.equal(await fix(db, 1), null);
  assert.equal(await fix(db, 1), "Esta reserva não tem falta para corrigir");
  const r = (await table(db, "guild_reservations")).find(
    (x) => x.id === "mock-c5-absent-1",
  );
  assert.deepEqual(
    [r.status, r.peg_awarded, r.gold_awarded_cp, r.absent_at],
    ["attended", 0, 0, null],
  );
  assert.deepEqual(await messages(db, "Sua falta"), [
    "Sua falta em Mesa Perdida 1 foi corrigida: a presença está registrada.",
  ]);
  const events = await table(db, "guild_events");
  assert.deepEqual(
    events.map((e) => [e.action, e.actor_id, e.target_id, e.detail]),
    [["absence_fix", "mock-player", "mock-c5-absent-1", "Engano"]],
  );
});
test('mensagens: "notice" não aparece como reserva cancelada e conta como não lida', async () => {
  const notes = await table(mock("c5_absences_on"), "guild_notifications");
  const note = notes.find((n) => n.kind === "notice");
  assert.ok(note && !note.read_at);
  const listed = groupNotices(notes).flatMap(([, group]) => group);
  assert.equal(listed.length, notes.length);
  assert.notEqual(noticeKind("notice").title, noticeKind("cancellation").title);
  assert.ok(noticeKind("notice").icon && noticeKind("notice").title);
});
