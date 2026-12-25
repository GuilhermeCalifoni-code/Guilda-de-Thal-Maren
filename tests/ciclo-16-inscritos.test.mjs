import test from "node:test";
import assert from "node:assert/strict";
import { combatLine, enrolledIn, waitingFor } from "../src/lib/roster.ts";

const reservation = (id, character_id, extra = {}) => ({
  id,
  mission_id: "m1",
  character_id,
  status: "reserved",
  ...extra,
});
test("inscritos: só reservas ativas do contrato, por nome, sem ficha no fim", () => {
  const list = enrolledIn(
    "m1",
    [
      reservation("r0", "oculta"),
      reservation("r1", "zara"),
      reservation("r2", "alvaro"),
      reservation("r3", "bento", { status: "canceled" }),
      reservation("r4", "bento", { mission_id: "m2" }),
    ],
    [
      { id: "zara", name: "Zara" },
      { id: "alvaro", name: "Álvaro" },
      { id: "bento", name: "Bento" },
    ],
  );
  assert.deepEqual(
    list.map((e) => [e.id, e.char?.name ?? null]),
    [
      ["r2", "Álvaro"],
      ["r1", "Zara"],
      ["r0", null],
    ],
  );
  assert.deepEqual(enrolledIn("m3", [], []), []);
});
test("fila: conta só quem ainda espera neste contrato", () => {
  assert.equal(
    waitingFor("m1", [
      { mission_id: "m1", status: "waiting" },
      { mission_id: "m1", status: "left" },
      { mission_id: "m1", status: "fulfilled" },
      { mission_id: "m2", status: "waiting" },
    ]),
    1,
  );
});
test("PV e CA: mostra só o que foi preenchido", () => {
  const line = (sheet_details) => combatLine({ sheet_details });
  assert.equal(
    line({ hp_current: "0", hp_max: "14", armor_class: "12" }),
    "PV 0 de 14 · CA 12",
  );
  assert.equal(line({ hp_max: "14" }), "PV máximos 14");
  assert.equal(line({ hp_current: "9", armor_class: " " }), "PV 9");
  assert.equal(line({ armor_class: "15" }), "CA 15");
  assert.equal(line({}), "");
  assert.equal(line(null), "");
});
