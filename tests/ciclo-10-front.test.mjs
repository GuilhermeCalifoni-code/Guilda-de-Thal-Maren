import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  brasiliaIso,
  draftProblem,
  nextTurn,
  offerOf,
  promotionPrice,
  serverTime,
} from "../src/lib/promotions.ts";
import { marketState } from "../src/lib/lanternaRecords.ts";

const item = { id: "a", name: "Espada", price_cp: 505, stock: 3, discount: 0 };
const at = (time) => Date.parse(time);
const promo = (more = {}) => ({
  id: "p",
  item_id: "a",
  item: "Espada",
  percent: 30,
  starts_at: "2026-12-25T12:00:00Z",
  ends_at: "2026-12-25T21:00:00Z",
  ended_early: false,
  full_price_cp: 505,
  discount: 30,
  price_cp: 354,
  applies: true,
  ...more,
});
const reading = (...promotions) => ({
  now: "2026-12-25T20:59:50Z",
  at: 1000,
  next: null,
  promotions,
});

test("hora do servidor: anda pelo tempo passado, sem olhar o relógio do aparelho", () => {
  const real = Date.now;
  Date.now = () => 0;
  try {
    assert.equal(serverTime(reading(), 6000), at("2026-12-25T20:59:55Z"));
  } finally {
    Date.now = real;
  }
});
test("preço: vale a promoção até o instante do fim, exclusive", () => {
  const r = reading(promo()),
    end = at("2026-12-25T21:00:00Z");
  assert.deepEqual(offerOf(item, r, end - 1), {
    price: 354,
    full: 505,
    discount: 30,
    until: "2026-12-25T21:00:00Z",
  });
  const normal = { price: 505, full: 505, discount: 0, until: null };
  assert.deepEqual(offerOf(item, r, end), normal);
  assert.deepEqual(offerOf(item, undefined, end), normal);
  assert.deepEqual(offerOf({ ...item, id: "b" }, r, end - 1), normal);
  assert.equal(offerOf({ ...item, discount: 10 }, r, end).price, 455);
});
test("preço: promoção que não muda nada fica sem prazo", () => {
  const r = reading(
    promo({ percent: 5, discount: 10, price_cp: 455, applies: false }),
  );
  const offer = offerOf({ ...item, discount: 10 }, r, at(r.now));
  assert.equal(offer.price, 455);
  assert.equal(offer.until, null);
});
test("ouro: o que falta é contado pelo preço da promoção", () => {
  assert.equal(marketState(item, 400, 354).kind, "available");
  assert.equal(marketState(item, 400).label, "Faltam 1,05 PO");
});
test("próxima virada: o começo ou o fim mais perto, nunca um passado", () => {
  const list = [
    promo(),
    promo({
      starts_at: "2026-12-25T20:00:00Z",
      ends_at: "2026-12-26T21:00:00Z",
    }),
  ];
  assert.equal(
    nextTurn(list, at("2026-12-25T19:00:00Z")),
    at("2026-12-25T20:00:00Z"),
  );
  assert.equal(
    nextTurn(list, at("2026-12-25T21:00:00Z")),
    at("2026-12-26T21:00:00Z"),
  );
  assert.equal(nextTurn(list, at("2026-12-26T21:00:00Z")), null);
});
test("prévia: maior desconto, arredondado para cima como no servidor", () => {
  assert.equal(promotionPrice(item, 30), 354);
  assert.equal(promotionPrice({ ...item, discount: 10 }, 5), 455);
});
test("horário de Brasília em qualquer aparelho, também no antigo horário de verão", () => {
  assert.equal(brasiliaIso("2026-12-25T18:00"), "2026-12-25T21:00:00.000Z");
  assert.equal(brasiliaIso("2026-12-31T23:30"), "2027-01-01T02:30:00.000Z");
  assert.equal(brasiliaIso("2018-12-25T18:00"), "2018-12-25T20:00:00.000Z");
  assert.equal(brasiliaIso(""), null);
  assert.equal(brasiliaIso("ontem"), null);
});
test("formulário: diz o primeiro problema e aceita o que o servidor aceita", () => {
  const now = at("2026-12-25T21:00:00Z"),
    ok = {
      item,
      percent: "20",
      starts: "",
      scheduled: false,
      ends: "2026-12-26T18:00",
    };
  const problem = (more, clock = now) =>
    draftProblem({ ...ok, ...more }, clock);
  assert.equal(problem({}), "");
  assert.equal(problem({ item: undefined }), "Escolha o item.");
  for (const percent of ["", "0", "91", "2.5"])
    assert.match(problem({ percent }), /^O desconto vai/);
  assert.match(problem({ scheduled: true }), /começa/);
  assert.match(
    problem({ scheduled: true, starts: "2026-12-25T17:59" }),
    /já passou/,
  );
  assert.match(
    problem({ scheduled: true, starts: "2026-12-26T18:00" }),
    /depois do início/,
  );
  assert.equal(problem({ scheduled: true, starts: "2026-12-26T17:59" }), "");
  assert.match(problem({ ends: "" }), /termina/);
  assert.match(problem({ ends: "2026-12-25T18:00" }), /depois de agora/);
  // Sem a hora do servidor, quem recusa é ele.
  assert.equal(problem({ ends: "2026-12-25T18:00" }, null), "");
});
test("ligações: rota, ação e releitura", () => {
  const read = (path) =>
    readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  assert.match(read("app/routes.tsx"), /"\/admin\/promocoes"/);
  assert.match(read("lib/rpc.ts"), /"guild_promotion"/);
  assert.match(read("lib/useReturnRefresh.ts"), /"guild-promotions"/);
  assert.match(read("features/admin/AdminScreen.tsx"), /promotion_end: "/);
});
