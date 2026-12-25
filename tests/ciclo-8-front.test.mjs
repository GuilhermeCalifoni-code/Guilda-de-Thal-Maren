import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getContractAction } from "../src/lib/contractAction.ts";
import {
  cancelHoursOf,
  reservationNotes,
} from "../src/lib/reservationRules.ts";
import { escapeIcs, icsName, sessionIcs } from "../src/lib/calendar.ts";
import { playedTables, playedText } from "../src/lib/playedTables.ts";
import { firstSteps } from "../src/lib/firstSteps.ts";
import { draftMarks, parseText } from "../src/lib/richText.ts";
import { currentTerms, readable, termsPath } from "../src/lib/terms.ts";
import { callLink } from "../src/lib/sessionInfo.ts";
import { hpOnlyDetails } from "../src/lib/sheetDraft.ts";
import { noticeKind } from "../src/lib/lanternaRecords.ts";

const now = Date.UTC(2026, 11, 21, 12),
  future = (h) => new Date(now + h * 3600000).toISOString();
const mission = {
  id: "x",
  status: "open",
  title: "A Ponte",
  starts_at: future(30),
  duration_minutes: 180,
  capacity: 4,
  booked: 2,
  band: 1,
};
const character = { id: "c", name: "Lia", level: 2 };
const action = (changes = {}) =>
  getContractAction({
    mission,
    character,
    wallet: { balance: 3, unlimited: false },
    now,
    ...changes,
  });
const reservation = { status: "reserved" };

test("prazo: usa cancel_hours do servidor e 48 quando falta ou é estranho", () => {
  assert.equal(cancelHoursOf({ cancel_hours: 24 }), 24);
  for (const odd of [
    undefined,
    null,
    {},
    { cancel_hours: "24" },
    { cancel_hours: 0 },
    { cancel_hours: 1.5 },
  ])
    assert.equal(cancelHoursOf(odd), 48);
  assert.equal(action({ reservation }).kind, "none");
  assert.equal(action({ reservation, cancelHours: 24 }).kind, "cancel");
  assert.match(
    action({ reservation, cancelHours: 24 }).legend,
    /horário de Brasília/,
  );
});
test("confirmação da reserva: prazo aberto, prazo vencido e desistência", () => {
  const notes = (changes = {}) =>
    reservationNotes({
      mission,
      name: "Lia",
      unlimited: false,
      cancelHours: 48,
      lateWithdraw: false,
      now,
      ...changes,
    }).join(" ");
  assert.match(
    notes({ cancelHours: 24 }),
    /cancelar até Seg, 21 dez · 15h \(horário de Brasília\)/,
  );
  assert.match(
    notes(),
    /já passou: ele termina 48 horas antes.*não pode ser desfeita/,
  );
  assert.match(notes(), /Se você faltar, perde o crédito/);
  assert.match(
    notes({ lateWithdraw: true }),
    /desistir e liberar a vaga, mas o crédito não volta/,
  );
  assert.doesNotMatch(
    notes({ unlimited: true }),
    /perde o crédito|crédito volta/,
  );
});
test("desistir: só ligado, depois do prazo e antes do início", () => {
  const on = { reservation, lateWithdraw: true };
  assert.equal(action(on).kind, "withdraw");
  assert.equal(
    action({ ...on, mission: { ...mission, starts_at: future(72) } }).kind,
    "cancel",
  );
  assert.equal(
    action({ ...on, mission: { ...mission, starts_at: future(-1) } }).kind,
    "none",
  );
  const open = action({ ...on, roomOpen: true });
  assert.deepEqual([open.kind, open.canWithdraw], ["link", true]);
  const begun = action({
    ...on,
    roomOpen: true,
    mission: { ...mission, starts_at: future(-1) },
  });
  assert.deepEqual([begun.kind, begun.canWithdraw], ["link", undefined]);
  assert.equal(action({ reservation, roomOpen: true }).canWithdraw, undefined);
});
test("aceite pendente bloqueia reservar e fila, e mais nada", () => {
  const blocked = action({ termsBlock: true });
  assert.deepEqual([blocked.kind, blocked.to], ["link", termsPath("x")]);
  assert.equal(
    action({ termsBlock: true, mission: { ...mission, booked: 4 } }).to,
    termsPath("x"),
  );
  assert.equal(action({ termsBlock: true, staff: true }).kind, "reserve");
  assert.equal(
    action({ termsBlock: true, reservation, cancelHours: 24 }).kind,
    "cancel",
  );
  const waiting = action({ termsBlock: true, wait: { status: "waiting" } });
  assert.deepEqual([waiting.kind, waiting.canLeaveWait], ["link", true]);
});
test("agenda: UTC, duração, texto escapado e linhas de até 75 bytes", () => {
  const title = "Fuga; ouro, aço \\ e a noite\nlonga " + "ção".repeat(30),
    ics = sessionIcs(
      { ...mission, title },
      "https://site.example/contratos/x",
      now,
    );
  assert.match(ics, /DTSTART:20261222T180000Z\r\n/);
  assert.match(ics, /DTEND:20261222T210000Z\r\n/);
  const lines = ics.split("\r\n");
  assert.ok(lines.every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(!/[^\r]\n/.test(ics));
  const whole = ics.replace(/\r\n /g, "");
  assert.ok(whole.includes("SUMMARY:" + escapeIcs(title)));
  assert.equal(escapeIcs("a;b,c\\d\r\ne"), "a\\;b\\,c\\\\d\\ne");
  // Título com quebra de linha não injeta outra propriedade.
  assert.equal(
    whole.split("\r\n").filter((l) => l.startsWith("DTSTART")).length,
    1,
  );
  assert.equal(icsName("Ecos da Névoa!"), "ecos-da-nevoa.ics");
  assert.equal(icsName("???"), "sessao.ics");
});
test("já joguei: só as próprias mesas encerradas, da mais recente à mais antiga", () => {
  const missions = [
    { ...mission, id: "a", starts_at: future(-100) },
    { ...mission, id: "b", starts_at: future(-10) },
    { ...mission, id: "c" },
  ];
  const r = (mission_id, status, owner_id = "eu") => ({
    mission_id,
    status,
    owner_id,
    character_id: "c",
    peg_awarded: 2,
    gold_awarded_cp: 1500,
  });
  const played = playedTables(
    missions,
    [
      r("a", "attended"),
      r("b", "absent"),
      r("c", "reserved"),
      r("c", "attended", "outra"),
      r("sumiu", "attended"),
    ],
    "eu",
  );
  assert.deepEqual(
    played.map((p) => p.mission.id),
    ["b", "a"],
  );
  assert.equal(
    playedText(played[1].reservation, [character]),
    "Lia · Presente · 2 PEG · 15 PO",
  );
  assert.equal(playedText(played[0].reservation, []), "Ausente");
});
test("primeiros passos: avançam e somem", () => {
  const ready = { id: "c", sheet_details: { hp_max: "10", hp_current: "10" } },
    empty = { id: "c", sheet_details: {} },
    fresh = [{ band: 1, session_level: null }];
  const next = (...args) => firstSteps(...args).find((s) => !s.done)?.action;
  assert.equal(next([], fresh, []), "Criar personagem");
  assert.equal(next([empty], fresh, []), "Preencher a ficha");
  assert.equal(next([ready], fresh, []), "Ver contratos");
  assert.deepEqual(firstSteps([empty], fresh, [{}]), []);
  // Servidor antigo não exige ficha pronta.
  assert.equal(firstSteps([empty], [{ band: 1 }], []).length, 2);
});
test("aviso com contrato abre o contrato; tipo desconhecido não ganha link", () => {
  assert.deepEqual(
    [noticeKind("notice").path, noticeKind("notice").link],
    ["/contratos/", "Abrir o contrato"],
  );
  assert.equal(noticeKind("novo-tipo").link, undefined);
});
test("formatador: blocos do regulamento", () => {
  const blocks = parseText(
    "# Título\n**Versão:** 1\n**Vale:** já\n\n**Em resumo:** curto.\n\n- um\n- **dois**\n\n3. três\n4. quatro\n\n| A | B |\n|---|---|\n| 1 | 2 |\n| só |\n\n---\n\n> **DESTAQUE: atenção**\n>\n> texto\n\n> citação",
  );
  assert.deepEqual(
    blocks.map((b) => b.type),
    [
      "heading",
      "paragraph",
      "paragraph",
      "list",
      "list",
      "table",
      "rule",
      "quote",
      "quote",
    ],
  );
  assert.equal(blocks[1].lines.length, 2);
  assert.equal(blocks[2].summary, true);
  assert.deepEqual(blocks[3].items[1], [{ text: "dois", bold: true }]);
  assert.deepEqual([blocks[4].ordered, blocks[4].start], [true, 3]);
  assert.deepEqual(blocks[5].rows[1], [[{ text: "só", bold: false }], []]);
  assert.deepEqual([blocks[7].highlight, blocks[8].highlight], [true, false]);
  // "1.1. Texto" é numeração de cláusula, não lista.
  assert.equal(parseText("1.1. Cláusula")[0].type, "paragraph");
});
test("formatador: HTML fica escrito, nada se perde e texto estranho termina", () => {
  const html = '<img src=x onerror="alert(1)"> <script>x</script>';
  assert.equal(parseText(html)[0].lines[0][0].text, html);
  for (const odd of [
    "|",
    "|---|",
    "> ".repeat(50) + "x",
    "#",
    "####  x",
    "**",
    "- ",
    "1.",
    "\u0000",
    "|a\n|b",
  ])
    assert.ok(Array.isArray(parseText(odd)), odd);
  // Nenhum uso de HTML bruto na tela.
  for (const file of ["RichText", "TermsScreen", "TermsPublish"])
    assert.doesNotMatch(
      readFileSync(`src/features/terms/${file}.tsx`, "utf8"),
      /dangerouslySetInnerHTML|innerHTML/,
    );
});
test("rascunho com marcas não é publicado", () => {
  assert.deepEqual(draftMarks("Texto [completo] e pronto"), []);
  assert.equal(
    draftMarks(
      "<!-- nota -->\n[PREENCHER: CNPJ] e [DECIDIR: idade] e [PREENCHER: CNPJ]",
    ).length,
    3,
  );
});
test("aceite: só do texto que está na tela, na versão em vigor", () => {
  const t = (id, kind, version, hash = id) => ({ id, kind, version, hash });
  const all = [
    t("p1", "privacidade", 1),
    t("r2", "regulamento", 2),
    t("r1", "regulamento", 1),
  ];
  assert.deepEqual(
    currentTerms(all).map((x) => x.id),
    ["r2", "p1"],
  );
  assert.deepEqual(
    readable([t("r2", "regulamento", 2)], all).map((x) => x.id),
    ["r2"],
  );
  assert.equal(readable([t("r3", "regulamento", 3)], all), null);
  assert.equal(readable([t("r2", "regulamento", 2, "outro")], all), null);
});
test("chamada: só https, sem usuário escondendo o destino", () => {
  assert.equal(callLink("https://sala.example/abc").host, "sala.example");
  for (const bad of [
    null,
    "",
    "http://a.example",
    "javascript:alert(1)",
    "https://banco.example@mal.example",
    "sala",
  ])
    assert.equal(callLink(bad), null);
});
test("só PV atual: envia a ficha gravada, sem campos vazios a mais", () => {
  const char = { sheet_details: { hp_max: "10", hp_current: "10" } },
    draft = (changes) => ({
      ...Object.fromEntries(["skills", "features"].map((k) => [k, ""])),
      hp_max: "10",
      hp_current: "10",
      ...changes,
    });
  assert.deepEqual(hpOnlyDetails(char, draft({ hp_current: "4" })), {
    hp_max: "10",
    hp_current: "4",
  });
  assert.equal(
    hpOnlyDetails(char, draft({ hp_current: "4", hp_max: "12" })),
    null,
  );
  assert.equal(hpOnlyDetails(char, draft({ hp_current: "" })), null);
  assert.equal(hpOnlyDetails(char, draft()), null);
});
test("como funciona não fala de bloqueio por faltas nem de função desligada", () => {
  const text = readFileSync("src/features/help/HowItWorksScreen.tsx", "utf8");
  assert.doesNotMatch(
    text,
    /3 faltas|três faltas|bloquead|D&D/i,
  );
  // A devolução da compra só aparece com a função ligada; o prazo da reserva vem do servidor.
  const [always, refund] = text.split("{refund && (");
  assert.doesNotMatch(always, /24 horas/);
  assert.match(refund, /24 horas/);
});
