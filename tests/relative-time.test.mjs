import { test } from "node:test";
import assert from "node:assert/strict";
import { relativeTime, formatContractDate } from "../src/lib/format.ts";

const now = new Date("2026-12-21T13:00:00Z");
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
  [1439, "há 23 horas"],
  [1440, "ontem"],
  [2879, "ontem"],
  [2880, "há 2 dias"],
  [4320, "há 3 dias"],
  [10079, "há 6 dias"],
  [10080, "há 1 semana"],
  [20160, "há 2 semanas"],
  [43199, "há 4 semanas"],
  [43200, formatContractDate(ago(43200))],
]) {
  test(`relativeTime: ${minutes} min → ${expected}`, () => {
    assert.equal(relativeTime(ago(minutes), now), expected);
  });
}
test("relativeTime: invalid date is safe", () => {
  assert.equal(relativeTime("invalid", now), "Data indisponível");
});
