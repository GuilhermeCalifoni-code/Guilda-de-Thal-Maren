import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createMockSupabase } from "../src/dev/mockSupabase.ts";
import { ABSENT_HINT, rewardEdit, toReward } from "../src/lib/attendance.ts";
import {
  adjustPreview,
  adjustProblem,
  matchCharacter,
  signedCoins,
  signedPeg,
} from "../src/lib/adjust.ts";
import { isManualAdjust, isRewardFix } from "../src/lib/ledger.ts";
import { rumorAuthor, rumorTone } from "../src/lib/rumorBoard.ts";

function mock(scenario) {
  globalThis.location = { search: "?mock=" + scenario };
  const data = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
  globalThis.window = {};
  return createMockSupabase();
}
const rpc = async (db, name, a, b) => {
  const { data, error } = await db.rpc(name, { a, b });
  return error?.message ?? data;
};
const adjust = (db, b) =>
  rpc(db, "guild_adjust", "ledger_adjust", {
    character_id: "mock-c19-char-ayla",
    reason: "Prêmio do torneio",
    ...b,
  });
const table = async (db, name) => (await db.from(name).select("*")).data;
const find = async (db, name, id) =>
  (await table(db, name)).find((x) => x.id === id);
const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("encerrar: mexer na recompensa marca Presente; de Ausente, só avisa", () => {
  const blank = { peg: "2", gold: "0" };
  const marked = rewardEdit(blank, { gold: "15" });
  assert.deepEqual(marked, {
    mark: { present: true, peg: "2", gold: "15" },
    absent: false,
  });
  assert.equal(toReward(marked.mark).gold_cp, 1500);
  const present = rewardEdit({ ...blank, present: true }, { peg: "1" });
  assert.equal(present.mark.present, true);
  assert.equal(present.absent, false);
  const away = rewardEdit({ ...blank, present: false }, { gold: "15" });
  assert.equal(away.mark.present, false);
  assert.equal(away.absent, true);
  // O valor fica guardado, mas ausente nunca leva nada.
  assert.deepEqual(toReward(away.mark), { present: false, peg: 0, gold_cp: 0 });
  assert.match(ABSENT_HINT, /marque Presente/);
  const screen = read("src/features/master/CloseMission.tsx");
  assert.doesNotMatch(screen, /disabled=\{!present\}/);
  assert.match(screen, /Encerramento travado até a sessão começar/);
});

test("lançamento manual: campos com sinal e conferência antes de enviar", () => {
  assert.equal(signedCoins("12,5"), 1250);
  assert.equal(signedCoins("-12,5"), -1250);
  assert.equal(signedCoins("−3"), -300);
  assert.equal(signedCoins("+0,05"), 5);
  assert.equal(signedCoins(""), 0);
  assert.equal(signedCoins("1.000"), null);
  assert.equal(signedCoins("-"), null);
  assert.equal(signedPeg("3"), 3);
  assert.equal(signedPeg("−2"), -2);
  assert.equal(signedPeg(""), 0);
  assert.equal(signedPeg("1,5"), null);
  const c = { name: "Bento", gold_cp: 150, peg: 7, level: 2 };
  const ok = { gold: "", peg: "1", reason: "Ajuste combinado" };
  assert.equal(adjustProblem(c, ok), "");
  assert.match(adjustProblem(c, ok, true), /próprio personagem/);
  assert.match(adjustProblem(c, { ...ok, peg: "" }), /Informe quanto/);
  assert.match(
    adjustProblem(c, { ...ok, gold: "-2" }),
    /tem 1,5 PO: não dá para tirar 2 PO/,
  );
  assert.match(adjustProblem(c, { ...ok, peg: "-2" }), /O nível não desce/);
  assert.equal(adjustProblem(c, { ...ok, peg: "-1" }), "");
  assert.match(adjustProblem(c, { ...ok, reason: " ab " }), /de 3 a 500/);
  assert.match(
    adjustProblem(c, { ...ok, gold: "1000000,01" }),
    /−1.000.000 a \+1.000.000/,
  );
  assert.match(adjustProblem(c, { ...ok, peg: "457" }), /−456 a \+456/);
  const lines = adjustPreview(c, -100, 7);
  assert.equal(lines[0], "Ouro: de 1,5 PO para 0,5 PO (−1 PO)");
  assert.equal(lines[1], "PEG: de 7 para 14 (+7)");
  assert.match(lines[2], /pode evoluir para o nível 3/);
  assert.equal(adjustPreview(c, 0, 1).length, 2);
  assert.ok(matchCharacter("Ayla Corvoterra", "corvo"));
  assert.ok(matchCharacter("Ândrea", "andre"));
  assert.ok(!matchCharacter("Ayla", "bento"));
});

test("lançamento manual no modo de teste: só ADM e Super ADM, nunca no próprio", async () => {
  for (const scenario of ["player", "gm"])
    assert.equal(
      await adjust(mock(scenario), { gold_cp: 100 }),
      "Acesso administrativo necessário",
    );
  const own = await rpc(mock("admin"), "guild_adjust", "ledger_adjust", {
    character_id: "mock-char-1",
    gold_cp: 100,
    reason: "abc",
  });
  assert.equal(own, "Você não pode lançar ouro ou PEG no próprio personagem");
  const db = mock("c19_admin");
  assert.equal(
    await adjust(db, { gold_cp: 100, reason: "ab" }),
    "Informe o motivo, de 3 a 500 caracteres",
  );
  assert.equal(
    await adjust(db, { gold_cp: 0, peg: 0 }),
    "Informe quanto de ouro ou de PEG dar ou tirar",
  );
  assert.equal(
    await adjust(db, { gold_cp: "1" }),
    "Informe o ouro e o PEG em números",
  );
  assert.equal(
    await adjust(db, { gold_cp: 1, expected_gold_cp: 1, expected_peg: 0 }),
    "O saldo de Ayla Corvoterra mudou enquanto você editava. Confira o valor atual e tente de novo.",
  );
  assert.equal(
    await adjust(db, { gold_cp: -4001 }),
    "Ayla Corvoterra tem 40 PO: não dá para tirar 40,01 PO",
  );
  assert.equal(
    (await find(db, "guild_characters", "mock-c19-char-ayla")).gold_cp,
    4000,
  );
  const result = await adjust(db, {
    gold_cp: 1250,
    peg: 6,
    reason: "  Prêmio do torneio  ",
    expected_gold_cp: 4000,
    expected_peg: 0,
  });
  assert.deepEqual(result, {
    ok: true,
    id: "mock-c19-char-ayla",
    gold_cp: 5250,
    peg: 6,
  });
  const ledger = (await table(db, "guild_ledger")).filter(
    (r) => r.character_id === "mock-c19-char-ayla",
  );
  const row = ledger[ledger.length - 1];
  assert.equal(row.kind, "ajuste");
  assert.equal(row.note, "Prêmio do torneio");
  assert.equal(row.reference_id, null);
  assert.ok(isManualAdjust(row));
  assert.ok(!isRewardFix(row));
  const notes = (await table(db, "guild_notifications")).filter(
    (n) => n.owner_id === "mock-c19-ayla",
  );
  assert.deepEqual(
    notes.map((n) => n.kind + ">" + n.message),
    [
      "level>Ayla Corvoterra pode evoluir para o nível 2.",
      "reward>A Guilda fez um lançamento manual em Ayla Corvoterra: +12,5 PO e +6 PEG. Motivo: Prêmio do torneio",
    ],
  );
  // O Super ADM também lança; o nível de Bento (2, pede 6 PEG) não desce.
  const boss = mock("c19_super_admin"),
    bento = { character_id: "mock-c19-char-bento" };
  assert.match(await adjust(boss, { ...bento, peg: -2 }), /O nível não desce/);
  assert.equal((await adjust(boss, { ...bento, peg: -1 })).peg, 6);
});

test("ciclo 19 no banco antigo: sem lançamento e Biblioteca como antes", async () => {
  const old = mock("c19_no_migration");
  assert.equal(
    "ledger_adjust" in (await old.rpc("guild_features")).data,
    false,
  );
  assert.equal(await adjust(old, { gold_cp: 1 }), "Operação desconhecida");
  assert.equal((await old.rpc("guild_rumor_authors")).error.code, "PGRST202");
  const lore = { title: "T", category: "Locais", body: "B", art: 1 };
  assert.equal(
    typeof (await rpc(old, "guild_action", "lore_create", lore)),
    "object",
  );
  assert.equal(
    "ledger_adjust" in (await mock("c19_admin").rpc("guild_features")).data,
    true,
  );
});

test("Biblioteca: só o Super ADM escreve; a ADM lê", async () => {
  const lore = { title: "T", category: "Locais", body: "B", art: 1 },
    writer =
      "Só o Super ADM escreve na Biblioteca. A administração continua lendo todos os verbetes.";
  const adm = mock("admin");
  assert.equal(await rpc(adm, "guild_action", "lore_create", lore), writer);
  assert.equal(
    await rpc(adm, "guild_edit", "lore_edit", { ...lore, id: "mock-lore-0" }),
    writer,
  );
  assert.ok((await table(adm, "guild_lore")).length > 0);
  assert.equal(
    await rpc(mock("gm"), "guild_action", "lore_create", lore),
    "Acesso administrativo necessário",
  );
  const boss = mock("super_admin");
  assert.equal((await rpc(boss, "guild_action", "lore_create", lore)).ok, true);
  const screen = read("src/features/library/LibraryScreen.tsx");
  assert.match(screen, /writer = profile\.role === "super_admin"/);
  assert.doesNotMatch(screen, /profile\.role === "admin"/);
});

test("Mural de Boatos: carimbo, autor e rotas do servidor", async () => {
  assert.equal(rumorTone("Confirmado"), "confirmed");
  assert.equal(rumorTone("Contestado"), "contested");
  assert.equal(rumorTone("Rumor"), "rumor");
  const authors = [{ id: "a", display_name: "Mestre Eridan" }];
  assert.equal(rumorAuthor("a", "me", authors), "Mestre Eridan");
  assert.equal(rumorAuthor("me", "me", authors), "você");
  assert.equal(rumorAuthor("x", "me", authors), "um viajante da Guilda");
  const { data } = await mock("player").rpc("guild_rumor_authors");
  assert.deepEqual(data.map((x) => x.display_name).sort(), [
    "Guilherme",
    "Mestre Eridan",
  ]);
  const screen = read("src/features/rumors/RumorsScreen.tsx");
  assert.match(screen, /title="Mural de Boatos"/);
  assert.match(screen, /Carimbo do Super ADM/);
  const rpcSource = read("src/lib/rpc.ts");
  assert.match(rpcSource, /adjustActions = \["ledger_adjust"\]/);
  assert.match(rpcSource, /"guild_adjust"/);
  // A inclinação é fixa; o realce que se mexe só existe sem prefers-reduced-motion.
  const css = read("src/styles/lanterna/board.css");
  const [still, moving] = css.split(
    "@media (prefers-reduced-motion: no-preference)",
  );
  assert.doesNotMatch(still, /transition|translate:/);
  assert.match(moving, /translate: 0 -2px/);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i);
});
