import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  announcement,
  byDay,
  lengthHint,
  markDeleted,
  mergeLatest,
  mergeOlder,
  messageText,
  noticeTopic,
  readLatest,
  supportPath,
  ticketState,
} from "../src/lib/messages.ts";
import {
  clearDrafts,
  messageDraftKey,
  readDraft,
  withKey,
  writeDraft,
} from "../src/lib/messageDraft.ts";

const message = (id, more = {}) => ({
  id,
  author: "Ayla",
  mine: false,
  body: "m" + id,
  created_at: "2026-12-25T12:00:00Z",
  deleted_at: null,
  ...more,
});
/** Servidor de mentira: `total` mensagens em páginas de 30, da mais nova à mais antiga. */
const server = (total) => {
  const calls = [];
  const read = async (before) => {
    calls.push(before);
    const top = Math.min(total, (before ?? total + 1) - 1),
      messages = [];
    for (let id = top; id > 0 && messages.length < 30; id--)
      messages.push(message(id));
    const last = messages.at(-1)?.id ?? 0;
    return { info: "write", messages, next: last > 1 ? last : null };
  };
  return { read, calls };
};
const ids = (c) => c.messages.map((m) => m.id);
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

test("histórico: páginas antigas ficam ao chegar mensagem nova", async () => {
  let c = mergeLatest(undefined, await readLatest(server(70).read));
  assert.deepEqual(ids(c), range(41, 70));
  c = mergeOlder(c, await server(70).read(c.next), c.next);
  assert.deepEqual(ids(c), range(11, 70));
  const { read, calls } = server(72);
  c = mergeLatest(c, await readLatest(read, c.messages));
  assert.deepEqual(ids(c), range(11, 72));
  assert.equal(c.next, 11);
  assert.deepEqual(calls, [null], "uma chamada basta");
});
test("histórico: sem buraco depois de um tempo longe", async () => {
  const c = mergeLatest(undefined, await readLatest(server(40).read));
  const back = server(120),
    later = mergeLatest(c, await readLatest(back.read, c.messages));
  assert.deepEqual(ids(later), range(11, 120));
  assert.equal(back.calls.length, 3);
  // Longe demais: recomeça da última página, sem emendar trechos distantes.
  const far = server(900),
    restart = mergeLatest(c, await readLatest(far.read, c.messages));
  assert.deepEqual(ids(restart), range(751, 900));
  assert.equal(restart.next, 751);
  assert.equal(far.calls.length, 5);
});
test("histórico: conversa vazia, última página e pedido antigo atrasado", async () => {
  const none = mergeLatest(undefined, await readLatest(server(0).read, []));
  assert.deepEqual([ids(none), none.next], [[], null]);
  const one = mergeLatest(none, await readLatest(server(1).read, []));
  assert.deepEqual(ids(one), [1]);
  const c = mergeLatest(undefined, await readLatest(server(70).read));
  const old = await server(70).read(c.next);
  const done = mergeOlder(c, old, c.next);
  assert.equal(
    mergeOlder(done, old, c.next),
    done,
    "a mesma página, duas vezes",
  );
});
test("apagada por outra pessoa: some também das páginas antigas", async () => {
  let c = mergeLatest(undefined, await readLatest(server(70).read));
  c = mergeOlder(c, await server(70).read(c.next), c.next);
  // `total` cresce e o servidor lista todas as apagadas, só na leitura mais nova.
  const later = (total, deleted) => async (before) => ({
    ...(await server(total).read(before)),
    ...(before === null && deleted && { deleted }),
  });
  const body = (id) => c.messages.find((m) => m.id === id).body;
  c = mergeLatest(c, await readLatest(later(70, [3, 12]), c.messages));
  assert.deepEqual(ids(c), range(11, 70));
  assert.equal(body(12), null);
  assert.ok(c.messages[1].deleted_at);
  const same = c.messages[1];
  // Ausência longa: a emenda passa por várias páginas e a lista da primeira vale.
  c = mergeLatest(c, await readLatest(later(150, [3, 12, 20]), c.messages));
  assert.deepEqual(ids(c), range(11, 150));
  assert.deepEqual([body(12), body(20), body(21)], [null, null, "m21"]);
  assert.equal(c.messages[1], same, "a já apagada não muda");
  // Página antiga que chegou atrasada, com o texto: a leitura seguinte corrige.
  c = mergeOlder(c, await server(150).read(c.next), c.next);
  assert.equal(body(3), "m3");
  c = mergeLatest(c, await readLatest(later(150, [3, 12, 20]), c.messages));
  assert.equal(body(3), null);
  // Resposta sem a lista: nada quebra.
  c = mergeLatest(c, await readLatest(later(151), c.messages));
  assert.equal(ids(c).length, 151);
});
test("só espaço ou sinal invisível não se envia; emoji composto sim", () => {
  for (const v of [
    "",
    " \n",
    "\u200B",
    "\u00A0",
    " \uFEFF\u2060 ",
    "\u200D",
    "\uFE0F",
    "\u3164",
    "\u2800",
    "\u{E0020}",
    "\u202E\u00AD",
  ])
    assert.equal(messageText(v), "", JSON.stringify(v));
  for (const v of ["👨‍👩‍👧", "❤️", "🏳️‍🌈", "Oi\u00A0você", "."])
    assert.equal(messageText(" " + v + "\n"), v);
});
test("apagada: some o texto, fica o lugar", () => {
  const c = { info: "write", messages: [message(1), message(2)], next: null };
  const after = markDeleted(c, 1);
  assert.equal(after.messages[0].body, null);
  assert.ok(after.messages[0].deleted_at);
  assert.equal(after.messages[1], c.messages[1]);
});
test("leitor de tela: só o que chegou, sem repetir o histórico", () => {
  assert.equal(announcement([]), "");
  assert.equal(announcement([message(1)]), "Ayla: m1");
  assert.equal(announcement([message(1), message(2)]), "2 mensagens novas");
  assert.equal(announcement([message(1, { mine: true })]), "Mensagem enviada.");
  assert.equal(announcement([message(1, { body: null })]), "");
  assert.ok(
    announcement([message(1, { body: "a".repeat(4000) })]).length < 220,
  );
});
test("datas curtas por dia, no horário de Brasília", () => {
  const now = Date.parse("2026-12-26T12:00:00Z");
  const days = byDay(
    [
      message(1, { created_at: "2026-12-25T02:30:00Z" }),
      message(2, { created_at: "2026-12-25T21:00:00Z" }),
      message(3, { created_at: "2026-12-25T21:05:00Z" }),
    ],
    now,
  );
  assert.deepEqual(
    days.map((d) => [d.day, d.messages.map((m) => m.time)]),
    [
      ["Qui, 24 dez", ["23h30"]],
      ["Sex, 25 dez", ["18h", "18h05"]],
    ],
  );
});
test("limite: conta caracteres como o banco, no singular e no plural", () => {
  assert.deepEqual(lengthHint("oi", 1000), { over: false, text: "" });
  assert.equal(lengthHint("🐉".repeat(1000), 1000).over, false);
  assert.equal(lengthHint("a".repeat(999), 1000).text, "Resta 1 caractere.");
  assert.equal(lengthHint("a".repeat(998), 1000).text, "Restam 2 caracteres.");
  assert.equal(
    lengthHint("a".repeat(1001), 1000).text,
    "Passou 1 caractere do limite de 1000.",
  );
});
test("envio: mesma chave ao repetir, outra quando o texto muda", () => {
  let n = 0;
  const uuid = () => "k" + ++n,
    first = withKey({ values: { body: "Oi" } }, "Oi", uuid);
  assert.equal(first.sent.key, "k1");
  assert.equal(withKey(first, "Oi", uuid).sent.key, "k1");
  assert.equal(withKey(first, "Oi!", uuid).sent.key, "k2");
  assert.match(withKey({ values: {} }, "a").sent.key, /^[0-9a-f-]{36}$/);
});
test("rascunho: volta com a chave, por conta, e some ao sair", () => {
  class Store {
    getItem(k) {
      return Object.hasOwn(this, k) ? this[k] : null;
    }
    setItem(k, v) {
      this[k] = v;
    }
    removeItem(k) {
      delete this[k];
    }
  }
  const real = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const use = (value) =>
    Object.defineProperty(globalThis, "sessionStorage", {
      value,
      configurable: true,
      writable: true,
    });
  try {
    const s = new Store();
    use(s);
    const mine = messageDraftKey("a", "contrato:1"),
      draft = withKey({ values: { body: "Oi" } }, "Oi", () => "k");
    writeDraft(mine, draft);
    assert.deepEqual(readDraft(mine), draft);
    assert.deepEqual(readDraft(messageDraftKey("b", "contrato:1")).values, {});
    s.setItem("outra", "x");
    clearDrafts();
    assert.deepEqual(readDraft(mine).values, {});
    assert.equal(s.getItem("outra"), "x");
    writeDraft(mine, draft);
    writeDraft(mine, { values: { body: "" } });
    assert.equal(s.getItem(mine), null);
    s.setItem(mine, "{quebrado");
    assert.deepEqual(readDraft(mine).values, {});
    // Armazenamento bloqueado não derruba a tela.
    use(undefined);
    writeDraft(mine, draft);
    clearDrafts();
    assert.deepEqual(readDraft(mine).values, {});
  } finally {
    if (real) Object.defineProperty(globalThis, "sessionStorage", real);
    else delete globalThis.sessionStorage;
  }
});
test("avisos: os textos do servidor levam ao lugar certo", () => {
  const sql = readFileSync(
    "supabase/migrations/20261230120000_guild_ciclo9_mensagens.sql",
    "utf8",
  );
  const note = (message, target_id = null, kind = "notice") =>
    noticeTopic({ kind, message, target_id });
  for (const [start, end] of [
    ["O chamado nº ", " espera resposta da administração."],
    ["Seu chamado nº ", " foi encerrado. Para reabrir, responda nele."],
    ["A administração respondeu ao seu chamado nº ", ": "],
  ]) {
    assert.ok(sql.includes(`'${start}'||t.number||'${end}'`), start);
    assert.equal(note(start + 3 + end), "support");
  }
  const talk = "Há mensagens novas na conversa de ";
  assert.ok(sql.includes(`'${talk}'||m.title`));
  assert.equal(note(talk + "Ecos.", "m1"), "chat");
  // Texto escrito por membro não vira link de suporte.
  assert.equal(note("Contrato sobre O chamado nº 3"), null);
  assert.equal(note("O chamado nº 3 espera", "m1"), null);
  assert.equal(note("Seu chamado nº 3", null, "purchase"), null);
  assert.equal(supportPath("player"), "/suporte");
  assert.equal(supportPath("gm", "a b"), "/suporte/a%20b");
  assert.equal(supportPath("admin", "x"), "/admin/suporte/x");
  assert.equal(supportPath("super_admin"), "/admin/suporte");
});
test("situação do chamado, para quem abriu e para quem atende", () => {
  const t = (status, answered, mine) => ({ status, answered, mine });
  assert.equal(ticketState(t("closed", true, true), false), "Encerrado");
  assert.equal(ticketState(t("open", true, true), false), "Respondido");
  assert.equal(
    ticketState(t("open", false, true), false),
    "Aguardando a administração",
  );
  assert.equal(ticketState(t("open", false, false), true), "Espera resposta");
});
test("mensagem é texto puro: nenhum HTML bruto nas telas", () => {
  for (const file of [
    "Thread",
    "Composer",
    "ContractChat",
    "SupportScreen",
    "TicketView",
  ])
    assert.doesNotMatch(
      readFileSync(`src/features/messages/${file}.tsx`, "utf8"),
      /dangerouslySetInnerHTML|innerHTML/,
    );
});
