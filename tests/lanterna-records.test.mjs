import { test } from "node:test";
import assert from "node:assert/strict";
import {
  marketState,
  shortDescription,
  loreLinks,
  groupReports,
  narrativeExcerpt,
  noticeKind,
  groupNotices,
} from "../src/lib/lanternaRecords.ts";
import { relativeTime } from "../src/lib/format.ts";
const item = { price_cp: 1000, discount: 10, stock: 2 };
test("estoque precede ouro, desconto e diferença em PO", () => {
  assert.deepEqual(marketState({ ...item, stock: 0 }, 0), {
    kind: "out",
    label: "Esgotado",
  });
  assert.deepEqual(marketState(item, 850), {
    kind: "poor",
    label: "Faltam 0,5 PO",
  });
  assert.deepEqual(marketState(item, 900), {
    kind: "available",
    label: "2 em estoque",
  });
  assert.equal(marketState(item).kind, "available");
});
test("descrição curta: primeira frase e limite 48", () => {
  assert.equal(shortDescription("Uma espada. Outra frase."), "Uma espada.");
  assert.ok(shortDescription("x".repeat(100)).length <= 48);
});
test("ligações: palavras inteiras, acentos e regex literal, máximo seis", () => {
  const entry = {
    id: "a",
    title: "Acervo",
    body: "Visitamos A FORTALEZA e eridan, o vigia. A ponteira não é ponteiro. Também C++.",
  };
  const rows = [
    entry,
    { id: "b", title: "A fortáleza" },
    { id: "c", title: "Eridan, o Vigia" },
    { id: "d", title: "ponte" },
    { id: "e", title: "C++" },
  ];
  assert.deepEqual(
    loreLinks(entry, rows).map((x) => x.id),
    ["b", "c", "e"],
  );
  assert.equal(loreLinks({ ...entry, body: "x" }, rows).length, 0);
  assert.equal(
    loreLinks(
      { ...entry, body: "a b c d e f g h" },
      [..."abcdefgh"].map((x) => ({ id: x + x, title: x })),
    ).length,
    6,
  );
});
test("agrupamento cronológico usa fuso São Paulo", () => {
  const rows = [
    { mission_id: "a", created_at: "2026-12-01T01:00:00Z" },
    { mission_id: "b", created_at: "2026-12-02T10:00:00Z" },
    { mission_id: "c", created_at: "2026-12-03T00:00:00Z" },
  ];
  assert.deepEqual(
    groupReports(rows).map(([month, list]) => [
      month,
      list.map((x) => x.mission_id),
    ]),
    [
      ["Dez 2026", ["c", "b"]],
      ["Nov 2026", ["a"]],
    ],
  );
  assert.equal(narrativeExcerpt("a\n\nb\n\nc\n\nd"), "a\n\nb\n\nc…");
  assert.equal(narrativeExcerpt("x".repeat(300)).length, 280);
});
test("tipos de mensagens, fallback desconhecido e agrupamento", () => {
  for (const key of ["reservation", "cancellation", "vacancy"])
    assert.equal(noticeKind(key).contract, true);
  assert.equal(noticeKind("constructor").title, "Aviso da Guilda");
  assert.equal(noticeKind("reward").contract, false);
  const data = [
    { id: "a", created_at: "2026-12-23T13:00:00Z" },
    { id: "b", created_at: "2026-12-22T01:00:00Z" },
    { id: "c", created_at: "2026-12-19T01:00:00Z" },
  ];
  assert.deepEqual(
    groupNotices(data, new Date("2026-12-23T16:00:00Z")).map(([k, v]) => [
      k,
      v.map((n) => n.id),
    ]),
    [
      ["Hoje", ["a"]],
      ["Últimos 7 dias", ["b", "c"]],
    ],
  );
});

test("mensagens: segunda 11h em SP, ontem civil, limites 2–7 dias e grupos vazios", () => {
  const now = new Date("2026-12-21T14:00:00Z"); // segunda, 11h em São Paulo
  const data = [
    { id: "hoje", created_at: "2026-12-21T03:00:00Z" },
    { id: "domingo", created_at: "2026-12-20T21:00:00Z" }, // domingo 18h local
    { id: "sabado", created_at: "2026-12-19T21:00:00Z" },
    { id: "sete", created_at: "2026-12-14T03:00:00Z" },
    { id: "oito", created_at: "2026-12-14T02:59:59Z" },
    { id: "dez", created_at: "2026-12-11T14:00:00Z" },
  ];
  assert.deepEqual(
    groupNotices(data, now).map(([k, v]) => [k, v.map((n) => n.id)]),
    [
      ["Hoje", ["hoje"]],
      ["Ontem", ["domingo"]],
      ["Últimos 7 dias", ["sabado", "sete"]],
      ["Antes", ["oito", "dez"]],
    ],
  );
  assert.deepEqual(
    groupNotices([data[1]], now).map(([k]) => k),
    ["Ontem"],
  );
  assert.deepEqual(groupNotices([], now), []);
  assert.equal(relativeTime(data[1].created_at, now), "ontem");
  assert.equal(relativeTime(data[2].created_at, now), "há 2 dias");
});
