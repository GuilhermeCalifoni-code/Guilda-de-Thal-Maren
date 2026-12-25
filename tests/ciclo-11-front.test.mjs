import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  complaintMessages,
  readingTime,
  reportableMissions,
} from "../src/lib/messages.ts";
import { isEnabled } from "../src/lib/features.ts";

test("conversa denunciada: em ordem, e a apagada mantém o texto", () => {
  const m = (id, deleted_at = null) => ({ id, body: "m" + id, deleted_at }),
    page = (...messages) => ({ messages, next: null, reported: null });
  const list = complaintMessages([
    page(m(4), m(3, "2027-01-01T12:00:00Z")),
    page(m(2), m(1)),
  ]);
  assert.deepEqual(
    list.map((x) => x.id),
    [1, 2, 3, 4],
  );
  assert.deepEqual([list[2].body, !!list[2].deleted_at], ["m3", true]);
  assert.deepEqual(complaintMessages([]), []);
});
test("pode denunciar: quem mestrou, reservou ou saiu, mesmo cancelado", () => {
  const mission = (id, day, gm_id = "mestre", status = "open") => ({
    id,
    gm_id,
    status,
    starts_at: `2027-01-0${day}T12:00:00Z`,
  });
  const missions = [
    mission("saiu", 1),
    mission("alheio", 2),
    mission("cancelado", 3, "mestre", "canceled"),
    mission("mestrei", 4, "eu"),
  ];
  const reservations = [
    { mission_id: "saiu", owner_id: "eu", status: "canceled" },
    { mission_id: "cancelado", owner_id: "eu", status: "canceled" },
    { mission_id: "alheio", owner_id: "outra", status: "reserved" },
  ];
  assert.deepEqual(
    reportableMissions(missions, reservations, "eu").map((m) => m.id),
    ["mestrei", "cancelado", "saiu"],
  );
});
test("leitura registrada: até o prazo do servidor, no máximo 15 minutos", () => {
  const now = Date.parse("2027-01-01T12:00:00Z"),
    full = 15 * 60000;
  assert.equal(readingTime("2027-01-01T12:04:00Z", now), 4 * 60000);
  for (const until of [
    "2027-01-01T11:00:00Z",
    "2027-01-01T18:00:00Z",
    undefined,
  ])
    assert.equal(readingTime(until, now), full);
});
test("denúncia: vai por guild_message e só liga com resposta explícita", () => {
  const rpc = readFileSync("src/lib/rpc.ts", "utf8");
  const actions = rpc.match(/const messageActions = \[[^\]]*\]/)[0];
  for (const action of ["chat_complaint", "complaint_read"])
    assert.ok(actions.includes(`"${action}"`), action);
  assert.equal(isEnabled({}, "chat_complaints"), false);
  assert.equal(isEnabled({ chat_complaints: true }, "chat_complaints"), true);
});
test("telas da denúncia: nenhum HTML bruto", () => {
  for (const file of ["Report", "ComplaintPanel"])
    assert.doesNotMatch(
      readFileSync(`src/features/messages/${file}.tsx`, "utf8"),
      /innerHTML/i,
    );
});
