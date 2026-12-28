import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createMockSupabase } from "../src/dev/mockSupabase.ts";
import {
  PRESETS,
  gmEffectProblem,
  effectSummary,
  effectsOn,
} from "../src/lib/effects.ts";
import { tableCombat } from "../src/lib/tableCombat.ts";
import {
  autoFail,
  autoHint,
  autoMode,
  combineMode,
} from "../src/lib/rollMode.ts";
import {
  breakdownLine,
  naturalText,
  modeText,
  shownDie,
  isSheetRoll,
} from "../src/lib/rollFormat.ts";
import {
  maxSpellLevel,
  subclassSpells,
  tableMaxSlot,
} from "../src/lib/srd/spellRules.ts";

const migration = readFileSync(
  new URL(
    "../supabase/migrations/20261228220000_guild_ciclo23_mesa.sql",
    import.meta.url,
  ),
  "utf8",
);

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
const mission = "mock-mission-1",
  hero = "mock-char-1",
  mira = "mock-token-2",
  guarda = "mock-token-3";
const vtt = async (db, a, b = {}, mode = "player") => {
  const { data, error } = await db.rpc("guild_vtt", {
    a,
    b: { mission_id: mission, mode, ...b },
  });
  return error ? error.message : data;
};
const latest = (room) => room.rolls.find((r) => r.id === room.roll_id);
const parts = (roll) =>
  roll.breakdown
    .map((p) => (p.dice ? p.label : p.label + " " + p.value))
    .join(" | ");

test("efeitos: a lista do front é a mesma da migração", () => {
  const m = /-- presets:begin\nselect '(.*)'::jsonb\n-- presets:end/.exec(
    migration,
  );
  assert.ok(m, "trecho presets:begin/end na migração");
  assert.deepEqual(JSON.parse(m[1]), PRESETS);
});

test("magias sempre preparadas: a lista do servidor é a de spellRules", () => {
  const m = /-- always:begin\n'(.*)'\n-- always:end/.exec(migration);
  assert.ok(m, "trecho always:begin/end na migração");
  const expected = Object.fromEntries(
    Object.entries(subclassSpells)
      .filter(([, v]) => v.always)
      .map(([k, v]) => [k, v.byLevel]),
  );
  assert.deepEqual(JSON.parse(m[1]), expected);
});

test("migração: guardas, sem transação própria, ação nova com 'choice'", () => {
  assert.match(migration, /set local lock_timeout='3s'/);
  assert.doesNotMatch(migration, /^\s*(begin|commit);/im);
  assert.match(migration, /selectprivate\.guild_vtt_marks\(a,b\)/);
  assert.match(migration, /b->>'choice'/);
  assert.match(
    migration,
    /grant execute on function private\.guild_vtt_play\(text,jsonb\) to authenticated/,
  );
  // As mesmas mensagens do efeito do mestre nos dois lados.
  for (const msg of [
    "Dê ao efeito um nome de 1 a 40 letras",
    "Escolha ao menos um bônus para o efeito",
    "Dados do efeito: 1d4, 1d6, -1d4 ou -1d6",
    "Bônus fixo do efeito: de -5 a +5, sem zero",
    "Usos do efeito: de 1 a 3, ou sem limite",
  ])
    assert.ok(migration.includes(msg), msg);
});

test("efeito do mestre: validação", () => {
  assert.equal(gmEffectProblem("Perdição", { attack_dice: "-1d4" }, 1), null);
  assert.equal(
    gmEffectProblem(" ", { ac: 1 }),
    "Dê ao efeito um nome de 1 a 40 letras",
  );
  assert.equal(
    gmEffectProblem("X".repeat(41), { ac: 1 }),
    "Dê ao efeito um nome de 1 a 40 letras",
  );
  assert.equal(
    gmEffectProblem("X", {}),
    "Escolha ao menos um bônus para o efeito",
  );
  assert.equal(
    gmEffectProblem("X", { voar: 1 }),
    "Bônus desconhecido no efeito: voar",
  );
  assert.equal(
    gmEffectProblem("X", { save_dice: "2d6" }),
    "Dados do efeito: 1d4, 1d6, -1d4 ou -1d6",
  );
  assert.equal(
    gmEffectProblem("X", { ac: 0 }),
    "Bônus fixo do efeito: de -5 a +5, sem zero",
  );
  assert.equal(
    gmEffectProblem("X", { damage: 6 }),
    "Bônus fixo do efeito: de -5 a +5, sem zero",
  );
  assert.equal(
    gmEffectProblem("X", { ac: 1 }, 4),
    "Usos do efeito: de 1 a 3, ou sem limite",
  );
});

test("efeitos: resumo e um por magia", () => {
  assert.equal(
    effectSummary(PRESETS.bencao.mods),
    "+1d4 em ataques e resistências",
  );
  assert.equal(effectSummary(PRESETS.escudo_da_fe.mods), "+2 na CA");
  assert.equal(
    effectSummary({ attack_dice: "-1d4", damage: 2 }),
    "−1d4 em ataques · +2 no dano",
  );
  const list = [
    { id: "1", preset: "bencao", target_character: "a" },
    { id: "2", preset: "bencao", target_character: "a" },
    { id: "3", preset: "gm", target_character: "a" },
    { id: "4", preset: "gm", target_character: "a" },
    { id: "5", preset: "bencao", target_character: "b" },
  ];
  assert.deepEqual(
    effectsOn(list, "a").map((e) => e.id),
    ["1", "3", "4"],
  );
});

test("vantagem e desvantagem: a escolha junto com a regra", () => {
  const none = { adv: [], dis: [] };
  assert.deepEqual(combineMode("normal", none), {
    mode: "normal",
    reasons: [],
  });
  assert.deepEqual(combineMode("vantagem", none), {
    mode: "vantagem",
    reasons: ["Escolha: vantagem"],
  });
  const stealth = autoMode({
    kind: "skill",
    skill: "Furtividade",
    stealthDis: true,
  });
  assert.deepEqual(stealth, {
    adv: [],
    dis: ["Armadura: desvantagem em Furtividade"],
  });
  assert.deepEqual(combineMode("vantagem", stealth), {
    mode: "normal",
    reasons: ["Escolha: vantagem", "Armadura: desvantagem em Furtividade"],
  });
  // Duas desvantagens e uma vantagem: normal mesmo assim.
  const attack = autoMode({
    kind: "attack",
    conditions: ["envenenado", "caido", "invisivel"],
    armorDis: true,
  });
  assert.deepEqual(attack.dis, [
    "Armadura sem proficiência: desvantagem",
    "Envenenado: desvantagem",
    "Caído: desvantagem",
  ]);
  assert.equal(combineMode("normal", attack).mode, "normal");
  assert.deepEqual(
    autoMode({ kind: "save", ability: 2, conditions: ["envenenado"] }),
    none,
  );
  assert.deepEqual(
    autoMode({ kind: "save", ability: 1, conditions: ["impedido"] }).dis,
    ["Impedido: desvantagem"],
  );
  assert.deepEqual(
    autoMode({ kind: "ability", ability: 4, armorDis: true }),
    none,
  );
  assert.deepEqual(
    autoMode({ kind: "skill", skill: "Atletismo", armorDis: true }).dis,
    ["Armadura sem proficiência: desvantagem"],
  );
  assert.deepEqual(
    autoMode({ kind: "initiative", conditions: ["amedrontado"] }).dis,
    ["Amedrontado: desvantagem"],
  );
  assert.equal(autoHint(stealth), "Já vem com desvantagem: Armadura.");
  assert.equal(
    autoHint(attack),
    "Vantagem (Invisível) e desvantagem (Armadura sem proficiência, Envenenado, Caído) já se anulam.",
  );
});

test("conta numa linha", () => {
  assert.equal(
    breakdownLine([
      { label: "d20", value: 14, dice: [14], kept: 14, sides: 20 },
      { label: "DES", value: 5 },
      { label: "Proficiência", value: 2 },
      { label: "Espada +1", value: 1 },
      { label: "Bênção", value: 3, dice: [3], sides: 4 },
    ]),
    "1d20 (14) + 5 DES + 2 prof + 1 Espada +1 + 1d4 Bênção (3) = 25",
  );
  assert.equal(
    breakdownLine([
      { label: "d20", value: 14, dice: [14, 7], kept: 14, sides: 20 },
      { label: "FOR", value: -1 },
      { label: "Perdição", value: -2, dice: [2], sides: 4 },
    ]),
    "2d20, maior (14, 7) − 1 FOR − 1d4 Perdição (2) = 11",
  );
  assert.equal(
    breakdownLine([
      { label: "d20", value: 3, dice: [3, 12], kept: 3, sides: 20 },
    ]),
    "2d20, menor (3, 12) = 3",
  );
  assert.equal(
    breakdownLine([
      { label: "3d4", value: 6, dice: [1, 2, 3], sides: 4 },
      { label: "", value: 3 },
      { label: "1d4 do círculo", value: 4, dice: [4], sides: 4 },
    ]),
    "3d4 (1, 2, 3) + 3 + 1d4 do círculo (4) = 13",
  );
  assert.equal(naturalText({ kind: "attack", crit: true }), "Crítico!");
  assert.equal(naturalText({ kind: "attack", fumble: true }), "Falha crítica");
  assert.equal(naturalText({ kind: "check", crit: true }), "20 natural");
  assert.equal(naturalText({ kind: "damage", crit: true }), "");
  assert.equal(modeText({ mode: "vantagem" }), "com vantagem");
  assert.equal(
    modeText({
      mode: "normal",
      mode_reasons: ["Escolha: vantagem", "Envenenado: desvantagem"],
    }),
    "vantagem e desvantagem se anulam",
  );
  assert.equal(modeText({ mode: "normal", mode_reasons: [] }), "");
  assert.equal(
    modeText({
      mode: "normal",
      mode_reasons: [
        "Escolha: vantagem",
        "Armadura: desvantagem em Furtividade",
      ],
    }),
    "vantagem e desvantagem se anulam",
  );
  assert.deepEqual(
    shownDie({ sides: 20, result: 9, dice: [4, 9], roll_mode: "advantage" }),
    { sides: 20, value: 9 },
  );
  assert.deepEqual(
    shownDie({ sides: 6, result: 9, dice: [4, 5], roll_mode: "normal" }),
    { sides: 6, value: 9 },
  );
  assert.equal(isSheetRoll({ sides: 20, result: 1 }), false);
});

test("modo de teste c23_table: rolagens, efeitos, crítico e uma por segundo", async () => {
  const db = mock("c23_table");
  let room = await vtt(db, "state");
  assert.deepEqual(room.effects, []);
  const sheet = (await vtt(db, "sheet", { character_id: hero })).sheet;
  assert.deepEqual(sheet.play.presets_ready, [
    "bencao",
    "escudo_da_fe",
    "orientacao",
    "resistencia",
  ]);
  assert.equal(sheet.play.stats.ac.total, 16);
  assert.deepEqual(
    sheet.play.spells.map((s) => s.id + ":" + s.ready),
    [
      "sacred-flame:true",
      "cure-wounds:true",
      "guiding-bolt:true",
      "inflict-wounds:false",
    ],
  );
  assert.equal(
    await vtt(db, "sheet", { character_id: mira }),
    "Ficha não autorizada",
  );

  room = await vtt(db, "roll_check", {
    character_id: hero,
    kind: "skill",
    key: "Intuição",
    choice: "normal",
  });
  let r = latest(room);
  assert.equal(parts(r), "d20 | SAB 3 | Proficiência 2");
  assert.equal(r.label, "Teste de Intuição");
  assert.equal(r.mine, true);
  assert.equal("by" in r, false);
  assert.equal(r.result, r.breakdown[0].value + 5);
  assert.equal(
    await vtt(db, "roll_check", {
      character_id: hero,
      kind: "ability",
      key: "0",
    }),
    "Aguarde um instante antes de rolar de novo",
  );
  const wait = () => new Promise((ok) => setTimeout(ok, 1010));
  await wait();
  room = await vtt(db, "roll_check", {
    character_id: hero,
    kind: "skill",
    key: "Furtividade",
  });
  r = latest(room);
  assert.equal(r.mode, "desvantagem");
  assert.deepEqual(r.mode_reasons, ["Armadura: desvantagem em Furtividade"]);
  assert.equal(r.breakdown[0].dice.length, 2);

  await wait();
  assert.equal(
    await vtt(db, "roll_check", {
      character_id: mira,
      kind: "ability",
      key: "0",
    }),
    "Ficha não autorizada",
  );
  assert.equal(
    await vtt(db, "roll_attack", {
      character_id: hero,
      spell_id: "inflict-wounds",
    }),
    "Infligir Ferimentos não está preparada hoje",
  );

  room = await vtt(db, "effect_add", {
    preset: "bencao",
    source_character: hero,
    targets: [hero, mira],
  });
  assert.deepEqual(
    room.effects.map(
      (e) => e.label + ">" + e.target_character + (e.mine ? "*" : ""),
    ),
    ["Bênção>mock-char-1*", "Bênção>mock-token-2*"],
  );
  globalThis.__guildMockDice = [20];
  room = await vtt(db, "roll_attack", {
    character_id: hero,
    item_id: "mock-c23-mace",
  });
  r = latest(room);
  assert.equal(parts(r), "d20 | FOR 2 | Proficiência 2 | Bênção");
  assert.equal(r.crit, true);
  assert.equal(naturalText(r), "Crítico!");
  await wait();
  room = await vtt(db, "roll_damage", { attack_roll_id: r.id });
  const dmg = latest(room);
  assert.equal(parts(dmg), "2d6 | FOR 2");
  assert.equal(dmg.label, "Dano crítico — Maça");
  await wait();
  assert.equal(
    await vtt(db, "roll_damage", { attack_roll_id: r.id }),
    "O dano deste ataque já foi rolado",
  );
  room = await vtt(db, "roll_damage", {
    character_id: hero,
    spell_id: "cure-wounds",
    slot: 2,
  });
  assert.equal(parts(latest(room)), "1d8 | 1d8 do círculo | SAB 3");
  assert.equal(latest(room).kind, "heal");
  // Concentração.
  room = await vtt(db, "effect_add", {
    preset: "escudo_da_fe",
    source_character: hero,
    targets: [mira],
  });
  assert.deepEqual(
    room.effects.map((e) => e.label),
    ["Escudo da Fé"],
  );
  assert.equal(
    await vtt(db, "effect_add", {
      preset: "gm",
      targets: [mira],
      label: "X",
      mods: { ac: 1 },
    }),
    "Só o mestre cria um efeito próprio",
  );
  assert.equal(
    await vtt(db, "effect_clear"),
    "Só o mestre limpa os efeitos da mesa",
  );
  room = await vtt(db, "effect_remove", { effect_id: room.effects[0].id });
  assert.deepEqual(room.effects, []);
  delete globalThis.__guildMockDice;
});

test("modo de teste c23_gm: o mestre rola por qualquer ficha e cria efeito", async () => {
  const db = mock("c23_gm");
  let room = await vtt(db, "state", {}, "gm");
  assert.deepEqual(
    room.characters.map((c) => c.name),
    ["Aldric Vale", "Mira", "Guarda"],
  );
  room = await vtt(
    db,
    "effect_add",
    {
      preset: "gm",
      targets: [mira],
      label: "Perdição",
      mods: { attack_dice: "-1d4" },
      uses: 1,
    },
    "gm",
  );
  assert.equal(room.effects[0].mine, true);
  room = await vtt(
    db,
    "roll_attack",
    { character_id: mira, item_id: "mock-c23-longsword" },
    "gm",
  );
  const r = latest(room);
  assert.equal(r.name, "Mira (pelo Mestre)");
  assert.equal(parts(r), "d20 | FOR 3 | Proficiência 2 | Perdição");
  assert.deepEqual(room.effects, [], "Perdição gasta");
  const sheet = (await vtt(db, "sheet", { character_id: guarda }, "gm")).sheet;
  assert.deepEqual(
    sheet.play.presets_ready,
    [],
    "guerreiro de ficha antiga não tem essas magias",
  );
  room = await vtt(db, "close", {}, "gm");
  assert.equal(room.open, false);
});

test("modo de teste c23_no_migration: a mesa responde como antes", async () => {
  const db = mock("c23_no_migration");
  const room = await vtt(db, "state");
  assert.equal("effects" in room, false);
  assert.equal(
    await vtt(db, "roll_check", {
      character_id: hero,
      kind: "ability",
      key: "0",
    }),
    "Operação inválida",
  );
  const sheet = (await vtt(db, "sheet", { character_id: hero })).sheet;
  assert.equal(sheet.play, undefined);
  const free = await vtt(db, "roll", {
    sides: 20,
    count: 1,
    modifier: 2,
    roll_mode: "normal",
  });
  assert.equal(free.rolls[0].result, 12);
});

test("espaço de magia da mesa por classe: a mesma tabela do guia da ficha", () => {
  for (const [name, id] of [
    ["paladino", "paladin"],
    ["patrulheiro", "ranger"],
    ["bruxo", "warlock"],
    ["mago", "wizard"],
  ])
    for (let n = 1; n <= 20; n++)
      assert.equal(tableMaxSlot(name, n), maxSpellLevel(id, n), name + n);
});

test("condição que faz falhar: só Força e Destreza", () => {
  assert.equal(autoFail(0, ["paralisado"]), true);
  assert.equal(autoFail(1, ["inconsciente"]), true);
  assert.equal(autoFail(2, ["paralisado"]), false);
  assert.equal(autoFail(1, ["impedido"]), false);
});

test("ficha rápida: conta com equipamento, digitado com efeito, digitado sem a conta", () => {
  const c = { armor_class: "15", initiative: "+2" };
  const play = (parts, more = {}) => ({
    stats: {
      ac: { total: parts.reduce((s, p) => s + p.value, 0), parts },
      initiative: -1,
    },
    weapons: [],
    shield: false,
    effects: [],
    ...more,
  });
  const none = [
      { label: "Sem armadura", value: 10 },
      { label: "Destreza", value: 1 },
    ],
    faith = { label: "Escudo da Fé", mods: { ac: 2 } };
  assert.deepEqual(tableCombat(c, null), c);
  assert.deepEqual(
    tableCombat(c, play([{ label: "Cota de malha", value: 16 }])),
    {
      armor_class: "16",
      initiative: "−1",
    },
  );
  assert.equal(tableCombat(c, play(none)).armor_class, "15");
  assert.equal(
    tableCombat(
      c,
      play([...none, { label: "Escudo da Fé", value: 2 }], {
        effects: [faith],
      }),
    ).armor_class,
    "17",
  );
  assert.equal(
    tableCombat({ ...c, armor_class: null }, play(none)).armor_class,
    "11",
  );
});
