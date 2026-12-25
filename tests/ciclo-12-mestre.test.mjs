import test from "node:test";
import assert from "node:assert/strict";
import { localDate } from "../src/lib/format.ts";
import { clashes, sessionStart, slotText } from "../src/lib/schedule.ts";
import {
  clearCloseDrafts,
  closeDraftKey,
  emptyCloseDraft,
  readCloseDraft,
  removeCloseDraft,
  rosterChange,
  writeCloseDraft,
} from "../src/lib/closeDraft.ts";

const zones = ["America/Sao_Paulo", "Asia/Tokyo", "America/Los_Angeles", "UTC"];
test("horário: o digitado é de Brasília e volta igual, em qualquer fuso", () => {
  const before = process.env.TZ;
  try {
    for (const zone of zones) {
      process.env.TZ = zone;
      for (const [typed, iso] of [
        ["2026-12-25T18:00", "2026-12-25T21:00:00.000Z"],
        // Viradas do dia, do mês e do ano.
        ["2026-12-31T23:30", "2027-01-01T02:30:00.000Z"],
        ["2027-01-01T00:00", "2027-01-01T03:00:00.000Z"],
        ["2028-02-29T21:00", "2028-03-01T00:00:00.000Z"],
      ]) {
        assert.equal(sessionStart(typed), iso, zone);
        assert.equal(localDate(iso), typed, zone);
      }
    }
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
  assert.throws(() => sessionStart(""), /Informe a data/);
});

const table = (id, hour, duration_minutes = 180, extra = {}) => ({
  id,
  gm_id: "eu",
  status: "open",
  starts_at: `2026-12-25T${hour}:00Z`,
  duration_minutes,
  ...extra,
});
test("choque: só mesa aberta do mesmo mestre que cruza o horário", () => {
  const slot = table("nova", "18:00");
  const hit = (m, own) => clashes([m], "eu", slot, own).length;
  assert.equal(hit(table("a", "20:59")), 1);
  assert.equal(hit(table("a", "15:01")), 1);
  assert.equal(hit(table("a", "19:00", 30)), 1);
  assert.equal(hit(table("a", "17:00", 600)), 1);
  // Uma termina quando a outra começa.
  assert.equal(hit(table("a", "21:00")), 0);
  assert.equal(hit(table("a", "15:00")), 0);
  assert.equal(hit(table("a", "18:00", 180, { gm_id: "outro" })), 0);
  for (const status of ["closed", "canceled"])
    assert.equal(hit(table("a", "18:00", 180, { status })), 0);
  assert.equal(hit(table("a", "18:00"), "a"), 0);
  assert.deepEqual(
    clashes([table("b", "20:00"), table("a", "17:00")], "eu", slot).map(
      (m) => m.id,
    ),
    ["a", "b"],
  );
});
test("choque: o texto traz a hora de Brasília e a data do fim quando vira o dia", () => {
  assert.equal(slotText(table("a", "21:00")), "Sex, 25 dez · 18h às 21h");
  assert.equal(
    slotText(table("a", "23:30", 240)),
    "Sex, 25 dez · 20h30 até Sáb, 26 dez · 00h30",
  );
});

function storage() {
  const target = {};
  Object.defineProperties(target, {
    getItem: { value: (k) => target[k] ?? null },
    setItem: { value: (k, v) => void (target[k] = String(v)) },
    removeItem: { value: (k) => void delete target[k] },
  });
  return (globalThis.sessionStorage = target);
}
test("rascunho: por conta e contrato, some ao encerrar e ao sair", () => {
  const s = storage(),
    mine = closeDraftKey("eu", "m1"),
    draft = {
      ...emptyCloseDraft,
      narrative: "Relato",
      marks: { r1: { present: true, peg: "0", gold: "2.5" } },
      roster: { r1: "Ayla" },
    };
  writeCloseDraft(mine, draft);
  assert.deepEqual(readCloseDraft(mine), draft);
  assert.equal(readCloseDraft(closeDraftKey("eu", "m2")), null);
  assert.equal(readCloseDraft(closeDraftKey("outra", "m1")), null);
  removeCloseDraft(mine);
  assert.equal(readCloseDraft(mine), null);
  writeCloseDraft(mine, draft);
  s.setItem("outra-coisa", "fica");
  clearCloseDrafts();
  assert.deepEqual(Object.keys(s), ["outra-coisa"]);
  s.setItem(mine, "{quebrado");
  assert.equal(readCloseDraft(mine), null);
});
test("rascunho: diz quem entrou e quem saiu, no singular e no plural", () => {
  const saved = { r1: "Ayla", r2: "Bento" };
  assert.equal(rosterChange(undefined, saved), "");
  assert.equal(rosterChange(saved, { r2: "Bento", r1: "Ayla" }), "");
  assert.equal(
    rosterChange(saved, { r1: "Ayla", r3: "Caio" }),
    "Entrou: Caio. Saiu: Bento.",
  );
  assert.equal(rosterChange(saved, {}), "Saíram: Ayla, Bento.");
});
