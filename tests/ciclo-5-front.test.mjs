import { test } from "node:test";
import assert from "node:assert/strict";
import { compatible, getContractAction } from "../src/lib/contractAction.ts";
import {
  firstMissingHp,
  hasSessionLevel,
  levelBody,
  levelText,
  sheetMissing,
} from "../src/lib/sessionLevel.ts";
import { closedChapter, muralChapters } from "../src/lib/muralChapters.ts";
import { noticeKind, noticeKinds } from "../src/lib/lanternaRecords.ts";

const now = Date.parse("2026-12-24T15:00:00Z"); // quinta-feira
const ready = { hp_max: "10", hp_current: "0" };
const hero = { id: "c", name: "Aldric", level: 2, sheet_details: ready };
const mission = (extra) => ({
  id: "x",
  status: "open",
  starts_at: "2026-12-30T21:00:00Z",
  capacity: 4,
  booked: 2,
  band: 1,
  ...extra,
});
const action = (m, extra) =>
  getContractAction({
    mission: mission(m),
    character: hero,
    wallet: { balance: 3 },
    now,
    ...extra,
  });
const blank = { ...hero, sheet_details: {} };

test("nível da sessão: aceita de 1 abaixo a 1 acima, dentro de 1 a 20", () => {
  const accepted = (m) =>
    Array.from({ length: 20 }, (_, i) => i + 1).filter((level) =>
      compatible(mission(m), { ...hero, level }),
    );
  assert.deepEqual(accepted({ session_level: 1 }), [1, 2]);
  assert.deepEqual(accepted({ session_level: 3 }), [2, 3, 4]);
  assert.deepEqual(accepted({ session_level: 20 }), [19, 20]);
  for (const m of [{ band: 5 }, { band: 5, session_level: null }])
    assert.deepEqual(accepted(m), [5, 6, 7, 8]);
  assert.equal(
    levelText(mission({ session_level: 3 })),
    "Nível 3 (aceita 2 a 4)",
  );
  assert.equal(levelText(mission()), "Níveis 1 a 4");
});
test("nível: a legenda diz o nível do personagem e o que o contrato aceita", () => {
  const a = action({ session_level: 5 });
  assert.equal(a.label, "Nível incompatível");
  assert.equal(
    a.legend,
    "Aldric está no nível 2. Este contrato aceita personagens do nível 4 ao 6.",
  );
  const old = action({ band: 5, session_level: null });
  assert.equal(old.label, "Nível fora da faixa");
  assert.equal(old.legend, "Este contrato aceita níveis 5 a 8");
});
test("ficha: cita só o que falta, como o servidor", () => {
  for (const [hp_max, hp_current, expected, field] of [
    ["10", "10", "", "hp_current"],
    ["10", "0", "", "hp_current"],
    ["", "5", "PV máximos", "hp_max"],
    ["0", "0", "PV máximos", "hp_max"],
    ["10", "", "PV atuais", "hp_current"],
    ["10", "11", "PV atuais (no máximo 10)", "hp_current"],
    ["dez", undefined, "PV máximos e PV atuais", "hp_current"],
    ["10000", "1", "PV máximos", "hp_max"],
  ]) {
    const c = { sheet_details: { hp_max, hp_current } };
    assert.equal(sheetMissing(c), expected);
    assert.equal(firstMissingHp(c), field);
  }
});
test("ficha: depois do nível, antes dos créditos, na reserva e na fila", () => {
  const wallet = { balance: 0 };
  assert.equal(
    action({ session_level: 9 }, { character: blank }).kind,
    "disabled",
  );
  for (const booked of [2, 4]) {
    const a = action(
      { session_level: 2, booked },
      { character: blank, wallet },
    );
    assert.equal(a.label, "Preencher os PV de Aldric");
    assert.equal(a.to, "/personagens/c/editar#pv");
    assert.match(a.legend, /PV máximos e PV atuais/);
  }
  const waiting = action(
    { session_level: 2 },
    { character: blank, wait: { status: "waiting" } },
  );
  assert.equal(waiting.to, "/personagens/c/editar#pv");
  assert.equal(waiting.canLeaveWait, true);
  // Reserva que já existe não passa a depender da ficha.
  assert.equal(
    action(
      { session_level: 2 },
      { character: blank, reservation: { status: "reserved" } },
    ).kind,
    "cancel",
  );
});
test("banco antigo: sem a coluna do nível, a ficha não bloqueia na tela", () => {
  assert.equal(hasSessionLevel(mission()), false);
  assert.equal(hasSessionLevel(mission({ session_level: null })), true);
  assert.equal(action({}, { character: blank }).kind, "reserve");
  assert.equal(
    action({ session_level: null }, { character: blank }).kind,
    "link",
  );
});
test("formulário: só envia o nível quando o campo existe", () => {
  const form = (values) => {
    const d = new FormData();
    for (const [k, v] of Object.entries(values)) d.set(k, v);
    return d;
  };
  assert.deepEqual(levelBody(form({ band: "9" })), { band: 9 });
  assert.deepEqual(levelBody(form({ session_level: "8" })), {
    band: 5,
    session_level: 8,
  });
  assert.deepEqual(levelBody(form({ session_level: "" }), 13), {
    band: 13,
    session_level: null,
  });
});
test("capítulos: semana de segunda a domingo em São Paulo", () => {
  const at = (id, starts_at) => ({ id, starts_at });
  const chapters = (list, time = now) =>
    muralChapters(list, time).map((c) => [
      c.title,
      c.missions.map((m) => m.id),
    ]);
  assert.deepEqual(
    chapters([
      at("adiante", "2027-01-04T03:00:00Z"), // segunda, 0h
      at("domingo", "2026-12-28T02:59:00Z"), // domingo, 23h59
      at("segunda", "2026-12-28T03:00:00Z"), // segunda, 0h
      at("fim", "2027-01-04T02:59:00Z"),
      at("inicio", "2026-12-21T03:00:00Z"),
      at("vencido", "2026-12-21T02:59:00Z"),
    ]),
    [
      ["Antes desta semana", ["vencido"]],
      ["Nesta semana", ["inicio", "domingo"]],
      ["Na próxima semana", ["segunda", "fim"]],
      ["Mais adiante", ["adiante"]],
    ],
  );
  // Domingo à noite em São Paulo já é segunda em UTC, mas a semana ainda não virou.
  assert.deepEqual(
    chapters(
      [at("a", "2026-12-28T12:00:00Z")],
      Date.parse("2026-12-28T01:00:00Z"),
    ),
    [["Na próxima semana", ["a"]]],
  );
  assert.deepEqual(chapters([]), []);
});
test("encerrados: lista única, mais recente primeiro", () => {
  const list = ["2026-01-01", "2026-12-01", "2025-05-05"].map((d) => ({
    starts_at: d + "T12:00:00Z",
  }));
  const [only, ...rest] = closedChapter(list);
  assert.equal(rest.length, 0);
  assert.deepEqual(
    only.missions.map((m) => m.starts_at.slice(0, 10)),
    ["2026-12-01", "2026-01-01", "2025-05-05"],
  );
  assert.deepEqual(closedChapter([]), []);
});
test('mensagem "notice": tipo explícito, com o título da Guilda', () => {
  assert.equal(noticeKinds.notice.title, "Aviso da Guilda");
  assert.equal(noticeKind("desconhecido").title, "Aviso da Guilda");
});
