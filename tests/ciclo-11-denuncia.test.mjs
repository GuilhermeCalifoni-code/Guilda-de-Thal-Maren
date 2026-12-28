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
const denounce = (db, extra = {}) =>
  act(db, "chat_complaint", {
    mission_id: "mock-mission-1",
    reason: "Motivo",
    key: "k",
    ...extra,
  });
const read = (db, ticket, before = null) =>
  rpc(db, "guild_complaint_chat", { ticket, before });
const reads = (db, ticket = null) =>
  rpc(db, "guild_complaint_reads", { ticket });
const list = async (db) =>
  (await rpc(db, "guild_support_tickets", { state: null })).tickets;
const open = (db, ticket) => rpc(db, "guild_support_ticket", { ticket });
const chat = (db, n = 1) =>
  rpc(db, "guild_chat", { mission: "mock-mission-" + n });
const noticesOf = async (db, owner) =>
  (await db.from("guild_notifications").select("*")).data.filter(
    (n) => n.owner_id === owner && n.kind === "notice",
  );
const off = "Esta função ainda não está disponível",
  missing = "Chamado não encontrado",
  outsider = "Só quem participou deste contrato denuncia a conversa";

test("prod e prod_admin: só os interruptores ligados em produção", async () => {
  for (const s of ["prod", "prod_admin"]) {
    const { cancel_hours, ...f } = await rpc(mock(s), "guild_features");
    assert.equal(cancel_hours, 24);
    assert.deepEqual(
      Object.keys(f)
        .filter((k) => f[k])
        .sort(),
      [
        "cancel_24h",
        "chat_complaints",
        "contract_chat",
        "gear",
        "hp_no_review",
        "item_use",
        // Ciclo 19: só marca a entrega; vem ligada na migração.
        "ledger_adjust",
        "no_overlap",
        "party",
        "promotions",
        "purchase_refund",
        // Ciclo 21: a migração entrega a venda ligada.
        "sell",
        "session_info",
        // Ciclo 22: a migração entrega a ficha automática ligada.
        "sheet_build",
        "support",
      ],
      s,
    );
    assert.deepEqual(
      ["late_withdraw", "terms"].map((k) => f[k]),
      [false, false],
    );
  }
  assert.ok(Array.isArray(await rpc(mock("prod_admin"), "guild_member_list")));
});
test("desligada ou sem migração", async () => {
  assert.equal(await denounce(mock("c9_all")), off);
  assert.equal(await read(mock("c9_admin"), "x"), off);
  assert.equal(await reads(mock("c9_admin")), off);
  const old = mock("c11_no_migration");
  assert.equal("chat_complaints" in (await rpc(old, "guild_features")), false);
  assert.equal(await denounce(old), "Operação desconhecida");
  const { error } = await old.rpc("guild_complaint_chat", { ticket: "x" });
  assert.equal(error.code, "PGRST202");
  assert.equal("complaint" in (await list(old))[0], false);
  for (const t of ["guild_complaints", "guild_complaint_reads"])
    assert.equal(
      (await mock("c11_admin").from(t).select("*")).error.code,
      "42501",
    );
});
test("denunciar: chave, mensagem, quem saiu e quem nunca participou", async () => {
  const db = mock("c11_player"),
    { messages } = await chat(db);
  const message_id = messages[0].id;
  const one = await denounce(db, { message_id });
  assert.equal(one.staffed, true);
  assert.deepEqual(await denounce(db, { message_id }), one);
  assert.equal(
    await denounce(db),
    "Esta chave de envio já foi usada em outra mensagem",
  );
  const { ticket } = await open(db, one.id);
  assert.equal(ticket.complaint.message_id, message_id);
  assert.equal(ticket.complaint.can_read, false);
  assert.equal(ticket.author_email, null);
  assert.match(ticket.subject, /^Denúncia na conversa de /);
  assert.equal(
    await denounce(db, { key: "b", reason: " " }),
    "Escreva o motivo",
  );
  assert.equal(
    await denounce(db, { key: "b", message_id: 9999 }),
    "Mensagem não encontrada",
  );
  const mine = await act(db, "chat_send", {
    mission_id: "mock-mission-1",
    body: "Oi",
    key: "m",
  });
  assert.equal(
    await denounce(db, { key: "b", message_id: mine.id }),
    "Escolha a mensagem de outra pessoa",
  );
  // Saiu da mesa 4: denuncia sem voltar a ler.
  assert.match(await chat(db, 4), /^Só quem participa/);
  assert.ok(
    (await denounce(db, { key: "c", mission_id: "mock-mission-4" })).ok,
  );
  assert.match(await chat(db, 4), /^Só quem participa/);
  assert.equal(
    await denounce(db, { key: "d", mission_id: "mock-mission-2" }),
    outsider,
  );
  assert.equal(await read(db, one.id), missing);
  assert.equal(await reads(db), "Acesso administrativo necessário");
  // Ninguém da mesa é avisado; a administração é.
  assert.equal((await noticesOf(db, "mock-c9-admin")).length, 2);
  for (const who of ["mock-gm", "mock-c9-ayla"])
    assert.ok(
      (await noticesOf(db, who)).every(
        (n) => !/chamado|[Dd]enúncia/.test(n.message),
      ),
    );
  // Já havia uma do cenário: a quinta passa, a sexta não.
  for (const key of ["e", "f"]) assert.ok((await denounce(db, { key })).ok);
  assert.match(await denounce(db, { key: "g" }), /^Você já fez 5 denúncias/);
});
test("administração: lê a prova, com registro agrupado, até encerrar", async () => {
  const db = mock("c11_admin"),
    t = (await list(db)).find((x) => x.complaint?.can_read);
  assert.equal(t.author_email, "mock-gm@example.test");
  assert.match(await chat(db), /^Só quem participa/);
  const before = (await reads(db, t.id)).reads.length;
  const register = () => act(db, "complaint_read", { ticket_id: t.id });
  assert.equal(
    await read(db, t.id),
    "Registre a leitura para abrir esta conversa",
  );
  const done = await register();
  assert.deepEqual(Object.keys(done).sort(), ["ok", "until"]);
  const page = await read(db, t.id);
  assert.equal(page.until, done.until);
  assert.equal(page.messages.length, 30);
  assert.equal(page.reported.body, "Texto apagado que ninguém deve ver.");
  assert.ok(page.reported.deleted_at);
  assert.deepEqual(
    page.erased.map((x) => x.id),
    [page.reported.id],
  );
  assert.equal(page.messages.filter((m) => m.reported).length, 1);
  assert.equal(page.reported.account, "Conta de Ayla");
  assert.equal(page.reported.account_email, "mock-c9-ayla@example.test");
  await register();
  assert.equal((await read(db, t.id, page.next)).messages.length + 30, 37);
  // Vencida a validade, a tela registra de novo.
  const real = Date.now;
  Date.now = () => real() + 15 * 60000 + 1000;
  assert.match(await read(db, t.id), /^Registre a leitura/);
  assert.ok((await register()).ok);
  assert.equal((await read(db, t.id)).messages.length, 30);
  Date.now = real;
  const log = (await reads(db, t.id)).reads;
  // O período pode virar no meio do teste.
  assert.ok([2, 3].includes(log.length - before));
  assert.deepEqual([log[0].mine, log[0].number], [true, t.number]);
  assert.ok((await act(db, "support_close", { ticket_id: t.id })).ok);
  assert.match(await read(db, t.id), /^Esta denúncia foi encerrada/);
  assert.equal(
    await read(db, "mock-ticket-2"),
    "Este chamado não é uma denúncia",
  );
});
test("ADM que participou: não vê a denúncia, e segue na conversa", async () => {
  const db = mock("c11_admin_party");
  assert.equal((await chat(db)).access, "write");
  // A outra mesa, de que ele não participou, continua visível.
  assert.deepEqual(
    (await list(db)).filter((t) => t.complaint).map((t) => t.number),
    [5],
  );
  assert.ok((await reads(db)).reads.every((r) => r.number === 5));
  for (const x of [
    await open(db, "mock-ticket-4"),
    await read(db, "mock-ticket-4"),
    await act(db, "support_close", { ticket_id: "mock-ticket-4" }),
    await act(db, "support_reply", {
      ticket_id: "mock-ticket-4",
      body: "x",
      key: "z",
    }),
  ])
    assert.equal(x, missing);
});
test("mestre: denuncia e acompanha, sem ler pela denúncia", async () => {
  const db = mock("c11_gm"),
    mine = (await list(db)).filter((t) => t.complaint);
  assert.deepEqual(
    mine.map((t) => [t.mine, t.complaint.can_read]),
    [[true, false]],
  );
  assert.equal(await read(db, mine[0].id), missing);
  assert.equal((await chat(db)).messages[1].body, null);
});
