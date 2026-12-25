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
const act = (db, a, b) => rpc(db, "guild_message", { a, b });
const chat = (db, n = 1, before = null) =>
  rpc(db, "guild_chat", { mission: "mock-mission-" + n, before });
const say = (db, body, key, n = 1) =>
  act(db, "chat_send", { mission_id: "mock-mission-" + n, body, key });
const list = (db, state = null) => rpc(db, "guild_support_tickets", { state });
const open = (db, id) => rpc(db, "guild_support_ticket", { ticket: id });
const reply = (db, ticket_id, body, key) =>
  act(db, "support_reply", { ticket_id, body, key });
const notices = async (db, owner) =>
  (await db.from("guild_notifications").select("*")).data.filter(
    (n) => n.owner_id === owner && n.kind === "notice",
  );
const off = "Esta função ainda não está disponível",
  denied = "Só quem participa deste contrato vê a conversa",
  over = "Este contrato terminou: a conversa fica só para leitura",
  reused = "Esta chave de envio já foi usada em outra mensagem",
  fast = "Muitas mensagens em pouco tempo. Espere um minuto e tente de novo.";

test("interruptores: desligados por padrão, cada cenário liga só o seu", async () => {
  const on = async (s) => {
    const f = await rpc(mock(s), "guild_features");
    return [f.contract_chat, f.support];
  };
  for (const s of ["player", "gm", "admin", "c8_all", "c9_off"])
    assert.deepEqual(await on(s), [false, false], s);
  assert.deepEqual(await on("c9_chat"), [true, false]);
  assert.deepEqual(await on("c9_support"), [false, true]);
  for (const s of ["c9_all", "c9_gm", "c9_admin"])
    assert.deepEqual(await on(s), [true, true], s);
});
test("desligado ou sem migração: nada responde e nada muda", async () => {
  const db = mock("c9_off");
  for (const x of [await chat(db), await list(db), await open(db, "x")])
    assert.equal(x, off);
  for (const a of ["chat_send", "chat_delete", "support_open", "support_close"])
    assert.equal(await act(db, a, {}), off);
  assert.equal(await act(db, "outra", {}), "Operação desconhecida");
  for (const s of ["c9_no_migration", "c8_no_migration"]) {
    const old = mock(s);
    const { error } = await old.rpc("guild_chat", {
      mission: "mock-mission-1",
    });
    assert.equal(error.code, "PGRST202");
    assert.equal("support" in (await rpc(old, "guild_features")), false);
    assert.equal(await act(old, "chat_send", {}), "Operação desconhecida");
  }
});
test("as tabelas não se leem direto", async () => {
  for (const t of [
    "guild_chat_messages",
    "guild_support_tickets",
    "guild_support_messages",
  ])
    assert.equal(
      (await mock("c9_admin").from(t).select("*")).error.code,
      "42501",
    );
});
test("conversa: autor pelo personagem, sem conta, em páginas de 30", async () => {
  const db = mock("c9_chat"),
    first = await chat(db);
  assert.equal(first.access, "write");
  assert.equal(first.messages.length, 30);
  assert.equal(first.next, first.messages.at(-1).id);
  const second = await chat(db, 1, first.next);
  assert.equal(second.messages.length, 7);
  assert.equal(second.next, null);
  assert.deepEqual(
    [first.deleted, second.deleted],
    [[first.messages[1].id], []],
  );
  assert.deepEqual(Object.keys(first.messages[0]).sort(), [
    "author",
    "body",
    "created_at",
    "deleted_at",
    "from_gm",
    "id",
    "mine",
  ]);
  assert.deepEqual(
    [...new Set(first.messages.map((m) => [m.author, m.from_gm].join()))],
    ["Ayla,false", "Mestre Eridan,true"],
  );
  assert.equal(first.messages[1].body, null);
  assert.ok(first.messages[1].deleted_at);
  assert.doesNotMatch(
    JSON.stringify([first, second]),
    /mock-|Conta|@|Texto apagado/,
  );
});
test("conversa: ADM e Super ADM não leem; mestre lê a sua; encerrado só leitura", async () => {
  const admin = mock("c9_admin");
  assert.equal(await chat(admin), denied);
  assert.equal(await say(admin, "Oi", "k"), denied);
  const gm = mock("c9_gm");
  assert.equal((await chat(gm)).access, "write");
  assert.equal(await chat(gm, 2), denied);
  assert.equal((await say(gm, "Oi", "k")).ok, true);
  assert.equal((await chat(gm)).messages[0].from_gm, true);
  const db = mock("c9_all");
  assert.equal(await chat(db, 2), denied);
  assert.equal((await chat(db, 5)).access, "read");
  assert.equal(await say(db, "Oi", "k", 5), over);
});
test("conversa: quem cancela perde a leitura", async () => {
  const db = mock("c9_chat");
  const { data } = await db.rpc("guild_action", {
    a: "reserve",
    b: { mission_id: "mock-mission-4", character_id: "mock-char-1" },
  });
  // Contrato a mais de 48 horas; a faixa aceita o personagem.
  assert.equal(data.ok, true);
  assert.equal((await say(db, "Vou", "k", 4)).ok, true);
  await db.rpc("guild_action", {
    a: "cancel",
    b: { reservation_id: data.id },
  });
  assert.equal(await chat(db, 4), denied);
});
test("conversa: chave, limites, aviso único e mensagem apagada", async () => {
  const db = mock("c9_chat");
  for (const blank of [" \n", "\u200B", "\u00A0", " \uFEFF\u200D"])
    assert.equal(await say(db, blank, "a"), "Escreva a mensagem");
  assert.equal(
    await say(db, "á".repeat(1001), "a"),
    "O limite é de 1000 caracteres",
  );
  assert.match(await say(db, "Oi"), /^Envio sem chave/);
  const one = await say(db, " Oi ", "a");
  assert.deepEqual(await say(db, "Oi", "a"), one);
  assert.equal(await say(db, "Outra", "a"), reused);
  await say(db, "Mais", "b");
  assert.equal((await notices(db, "mock-gm")).length, 1);
  assert.equal((await notices(db, "mock-c9-ayla")).length, 1);
  assert.equal((await act(db, "chat_delete", { id: one.id })).ok, true);
  const gone = (await chat(db)).messages.find((m) => m.id === one.id);
  assert.equal(gone.body, null);
  assert.ok(gone.deleted_at);
  const other = (await chat(db)).messages.find((m) => !m.mine);
  assert.equal(
    await act(db, "chat_delete", { id: other.id }),
    "Mensagem não encontrada",
  );
  for (let n = 0; n < 8; n++) assert.ok((await say(db, "m", "m" + n)).ok);
  assert.equal(await say(db, "m", "m9"), fast);
  assert.ok((await say(db, "m", "m7")).ok);
  assert.deepEqual((await db.from("guild_events").select("*")).data, []);
});
test("conversa: emoji composto volta igual; ex-mestre não é avisado", async () => {
  const db = mock("c9_ex_gm"),
    family = "👨‍👩‍👧 ❤️";
  assert.ok((await say(db, family, "a")).ok);
  assert.equal((await chat(db)).messages[0].body, family);
  assert.equal((await notices(db, "mock-gm")).length, 0);
  assert.equal((await notices(db, "mock-c9-ayla")).length, 1);
});
test("chamados: apagada aparece na lista de apagadas", async () => {
  const db = mock("c9_support"),
    { id } = await reply(db, "mock-ticket-3", "Oi", "k");
  assert.deepEqual((await open(db, "mock-ticket-3")).deleted, []);
  assert.ok((await act(db, "support_delete", { id })).ok);
  assert.deepEqual((await open(db, "mock-ticket-3")).deleted, [id]);
});
test("chamados: jogador só vê os seus, sem saber quem respondeu", async () => {
  const db = mock("c9_support"),
    { tickets } = await list(db);
  assert.deepEqual(
    tickets.map((t) => [t.number, t.status, t.answered, t.author]),
    [
      [3, "open", true, null],
      [1, "closed", true, null],
    ],
  );
  const read = await open(db, "mock-ticket-3");
  assert.equal(read.messages[0].author, "Administração");
  assert.doesNotMatch(JSON.stringify(read), /Bruna|mock-c9/);
  assert.equal(await open(db, "mock-ticket-2"), "Chamado não encontrado");
  assert.equal(
    await reply(db, "mock-ticket-2", "Oi", "k"),
    "Chamado não encontrado",
  );
  // Responder reabre.
  assert.ok((await reply(db, "mock-ticket-1", "Voltou", "k")).ok);
  assert.equal((await open(db, "mock-ticket-1")).ticket.status, "open");
  assert.equal((await notices(db, "mock-c9-admin")).length, 1);
});
test("chamados: mestre comum não lê; administração lê, responde e encerra", async () => {
  const gm = mock("c9_gm");
  assert.equal(await open(gm, "mock-ticket-2"), "Chamado não encontrado");
  assert.equal(
    (await list(gm)).tickets.every((t) => t.mine),
    true,
  );
  const db = mock("c9_admin"),
    id = "mock-ticket-2";
  assert.equal((await list(db)).tickets.length, 3);
  assert.equal((await list(db, "open")).tickets.length, 2);
  assert.equal(await list(db, "x"), "Situação inválida");
  assert.equal((await open(db, id)).ticket.author, "Conta de Ayla");
  assert.ok((await reply(db, id, "Vou ver", "k")).ok);
  assert.ok((await act(db, "support_close", { ticket_id: id })).ok);
  assert.ok((await act(db, "support_close", { ticket_id: id })).ok);
  assert.equal(
    await reply(db, id, "Mais", "k2"),
    "Este chamado foi encerrado: só quem abriu pode reabrir",
  );
  const notes = await notices(db, "mock-c9-ayla");
  assert.equal(notes.length, 2);
  // O site no ar trata o alvo de um aviso como contrato.
  assert.ok(notes.every((n) => n.target_id === null));
});
test("chamados: abrir uma vez por chave e até 5 por dia", async () => {
  const db = mock("c9_all");
  const ask = (subject, key) =>
    act(db, "support_open", { subject, body: "Texto", key });
  const one = await ask("Dúvida", "a");
  assert.deepEqual(await ask("Dúvida", "a"), one);
  assert.equal(await ask("Outra", "a"), reused);
  assert.equal(await ask(" ", "b"), "Escreva o assunto");
  // O cenário já traz dois chamados próprios, um deles nas últimas 24 horas.
  for (let n = 0; n < 3; n++) assert.ok((await ask("S", "s" + n)).ok);
  assert.match(await ask("S", "z"), /^Você já abriu 5 chamados/);
});
