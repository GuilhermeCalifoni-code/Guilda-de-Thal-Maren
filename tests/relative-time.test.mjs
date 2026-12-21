import { test } from "node:test";
import assert from "node:assert/strict";
import { relativeTime, formatContractDate } from "../src/lib/format.ts";

const now = new Date("2026-12-21T14:00:00Z");
const ago = (minutes) =>
  new Date(now.getTime() - minutes * 60000).toISOString();
for (const [minutes, expected] of [
  [-1, "agora"],
  [0, "agora"],
  [0.99, "agora"],
  [1, "há 1 min"],
  [5, "há 5 min"],
  [59, "há 59 min"],
  [60, "há 1 hora"],
  [120, "há 2 horas"],
  [660, "há 11 horas"],
  [661, "ontem"],
  [1439, "ontem"],
  [1440, "ontem"],
  [2100, "ontem"],
  [2101, "há 2 dias"],
  [2879, "há 2 dias"],
  [2880, "há 2 dias"],
  [4320, "há 3 dias"],
  [9300, "há 6 dias"],
  [9301, "há 1 semana"],
  [10079, "há 1 semana"],
  [10080, "há 1 semana"],
  [20160, "há 2 semanas"],
  [42420, "há 4 semanas"],
  [42421, formatContractDate(ago(42421))],
  [43199, formatContractDate(ago(43199))],
  [43200, formatContractDate(ago(43200))],
]) {
  test(`relativeTime: ${minutes} min → ${expected}`, () => {
    assert.equal(relativeTime(ago(minutes), now), expected);
  });
}
test("relativeTime: invalid date is safe", () => {
  assert.equal(relativeTime("invalid", now), "Data indisponível");
});

test("domingo 18h e sábado 18h vistos na segunda 11h (São Paulo)", () => {
  assert.equal(relativeTime("2026-12-20T21:00:00Z", now), "ontem");
  assert.equal(relativeTime("2026-12-19T21:00:00Z", now), "há 2 dias");
});
test("cruzar meia-noite civil por um minuto muda o dia", () => {
  const midnight = new Date("2026-12-21T03:00:00Z");
  assert.equal(relativeTime("2026-12-21T02:59:00Z", midnight), "ontem");
  assert.equal(relativeTime("2026-12-21T03:00:00Z", midnight), "agora");
});
