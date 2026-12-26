import test from "node:test";
import assert from "node:assert/strict";
import {
  coins,
  itemProblem,
  noticeLines,
  previousDate,
  rescheduleProblem,
  rewardDiff,
  rewardProblem,
} from "../src/lib/manage.ts";
import { blockingClashes } from "../src/lib/schedule.ts";
import { sections, openSections, rank } from "../src/app/roles.ts";

const now = Date.parse("2026-12-26T12:00:00Z"),
  // 18h de Brasília, com segundos que o campo não mostra.
  mission = { starts_at: "2026-12-30T21:00:37Z" };
test("remarcar: data igual, perto demais, ausente e motivo vazio", () => {
  const problem = (date, reason = "Viagem") =>
    rescheduleProblem(mission, date, reason, now);
  assert.match(problem(""), /Informe a nova data/);
  assert.match(problem("2026-12-30T18:00"), /já está marcado/);
  assert.match(problem("2026-12-27T08:59"), /24 horas/);
  assert.equal(problem("2026-12-27T09:00"), "");
  assert.match(problem("2026-12-31T18:00", "  "), /motivo/);
  assert.equal(problem("2026-12-31T18:00"), "");
});
test("remarcar: quem será avisado, no singular, no plural e sem ninguém", () => {
  assert.deepEqual(noticeLines(1, 2), [
    "1 inscrito será avisado.",
    "2 pessoas na fila serão avisadas.",
    "Os inscritos podem cancelar até o início da sessão sem perder o crédito.",
  ]);
  assert.deepEqual(noticeLines(0, 1), ["1 pessoa na fila será avisada."]);
  assert.match(noticeLines(0, 0)[0], /Ninguém está inscrito/);
  // Contagem não lida nunca vira "ninguém".
  assert.match(noticeLines(0, null)[0], /Ainda não foi possível contar/);
  assert.equal(noticeLines(null, 0).length, 2);
});
test("remarcado: data anterior só quando houve remarcação", () => {
  assert.equal(previousDate({}), "");
  assert.equal(
    previousDate(
      {
        rescheduled_at: "2026-12-26T12:00:00Z",
        rescheduled_from: "2026-12-28T21:00:00Z",
      },
      now,
    ),
    "Remarcado. Antes: Seg, 28 dez · 18h",
  );
});
test("duas mesas: bloqueia o choque novo e não o horário contido no antigo", () => {
  const table = (id, hour, minutes = 180) => ({
    id,
    gm_id: "eu",
    status: "open",
    starts_at: `2026-12-25T${hour}:00Z`,
    duration_minutes: minutes,
  });
  const old = table("a", "18:00"),
    other = table("b", "20:00"),
    hit = (hour, minutes, from) =>
      blockingClashes([old, other], "eu", table("a", hour, minutes), from)
        .length;
  assert.equal(hit("18:00", 180, old), 0);
  assert.equal(hit("19:00", 120, old), 0);
  assert.equal(hit("18:00", 181, old), 1);
  assert.equal(hit("19:00", 180, old), 1);
  assert.equal(hit("17:00", 180, old), 0);
  assert.equal(
    blockingClashes([other], "eu", table("nova", "18:00")).length,
    1,
  );
});
test("recompensa: limites, valor igual, motivo e diferença", () => {
  const current = { peg_awarded: 2, gold_awarded_cp: 5000 },
    problem = (peg, gold, reason = "Erro") =>
      rewardProblem(current, 2, { peg, gold, reason });
  assert.match(problem("3", "50"), /0 a 2/);
  assert.match(problem("", "50"), /0 a 2/);
  assert.match(problem("1.5", "50"), /0 a 2/);
  assert.match(problem("1", ""), /ouro/);
  assert.match(problem("1", "1000000.01"), /ouro/);
  assert.match(problem("2", "50"), /já é essa/);
  assert.match(problem("1", "50", " "), /motivo/);
  assert.equal(problem("0", "0"), "");
  assert.deepEqual(rewardDiff(current, 1, 7550), [
    "PEG: de 2 para 1 (−1)",
    "Ouro: de 50 PO para 75,5 PO (+25,5 PO)",
  ]);
  assert.equal(rewardDiff(current, 2, 0)[0], "PEG: 2, sem mudança");
});
test("item: nome, preço em centavos e nada mudado", () => {
  const item = { name: "Corda", price_cp: 110 };
  assert.equal(coins("1.1"), 110);
  assert.equal(coins(" "), null);
  assert.match(itemProblem(item, " ", "1"), /nome/);
  assert.match(itemProblem(item, "Corda", "0"), /preço/);
  assert.match(itemProblem(item, " Corda ", "1.10"), /já tem/);
  assert.equal(itemProblem(item, "Corda", "1.2"), "");
});
test("conta de jogador: rota do ADM, e a Gestão de acessos segue do Super ADM", () => {
  const min = (list, id) => list.find((s) => s.id === id).min;
  assert.equal(min(openSections, "new_player"), rank.admin);
  assert.equal(min(sections, "accounts"), rank.super_admin);
});

test("Ouro digitado: vírgula ou ponto, até duas casas, e nada ambíguo", async () => {
  const { coins, coinField } = await import("../src/lib/manage.ts");
  assert.equal(coins("12,5"), 1250);
  assert.equal(coins(" 12.50 "), 1250);
  assert.equal(coins("0"), 0);
  for (const bad of ["1.000", "1.234,56", "-5", "1e3", "12,", "12,555", "", "abc"])
    assert.equal(coins(bad), null, bad);
  for (const cp of [0, 1, 777, 1250, 100000000]) assert.equal(coins(coinField(cp)), cp);
});
test("Remarcar para mais de 1 ano é recusado antes de confirmar", async () => {
  const { rescheduleProblem } = await import("../src/lib/manage.ts");
  const now = Date.parse("2026-12-26T12:00:00Z"),
    mission = { starts_at: "2027-01-10T21:00:00Z" };
  assert.match(rescheduleProblem(mission, "2027-12-27T09:00", "x", now), /no máximo daqui a 1 ano/);
  assert.equal(rescheduleProblem(mission, "2027-12-26T08:00", "x", now), "");
});
