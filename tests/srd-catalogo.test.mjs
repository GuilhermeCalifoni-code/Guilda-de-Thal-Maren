import { test } from "node:test";
import assert from "node:assert/strict";
import * as srd from "../src/lib/srd/index.ts";
import { abilities, proficiencyBonus, skills } from "../src/lib/sheet.ts";
const skillNames = skills.map(([name]) => name);
const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
const classes = byId(srd.classes),
  races = byId(srd.races);

test("atribuição é literal e o aviso da Guilda fica separado", () => {
  assert.equal(
    srd.srdAttribution,
    "This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.",
  );
  assert.match(srd.srdAdaptationNote, /traduzido, resumido e adaptado/);
});
test("nenhum texto do catálogo cita a marca", () => {
  const text = JSON.stringify([
    srd.classes,
    srd.races,
    srd.backgrounds,
    srd.dragons,
    srd.glossary,
    srd.srdAdaptationNote,
  ]);
  assert.doesNotMatch(text, /D&D|Dungeons|Wizards/i);
});
test("atributos e perícias do glossário são os da ficha", () => {
  const values = Object.values(srd.glossary);
  assert.deepEqual(values.slice(0, 6), [...abilities]);
  assert.deepEqual(new Set(values.slice(6, 24)), new Set(skillNames));
  for (const c of srd.classes)
    for (const s of [
      ...c.skillChoice.options,
      ...c.subclasses.flatMap((x) => x.skillChoice?.options ?? []),
    ])
      assert.ok(skillNames.includes(s), c.id + ": " + s);
});
test("proficiência segue a tabela e a ficha atual", () => {
  assert.equal(srd.proficiencyTable.length, 20);
  srd.proficiencyTable.forEach((v, i) =>
    assert.equal(v, proficiencyBonus(i + 1)),
  );
});
test("números das doze classes (SRD 5.1, p. 8 a 55)", () => {
  // id: dado, fixo, resistências, nº de perícias, opções, subclasse, conjura
  const expected = {
    barbarian: [12, 7, [0, 2], 2, 6, 3, null],
    bard: [8, 5, [1, 5], 3, 18, 3, [1, 5]],
    cleric: [8, 5, [4, 5], 2, 5, 1, [1, 4]],
    druid: [8, 5, [3, 4], 2, 8, 2, [1, 4]],
    fighter: [10, 6, [0, 2], 2, 8, 3, null],
    monk: [8, 5, [0, 1], 2, 6, 3, null],
    paladin: [10, 6, [4, 5], 2, 6, 3, [2, 5]],
    ranger: [10, 6, [0, 1], 3, 8, 3, [2, 4]],
    rogue: [8, 5, [1, 3], 4, 11, 3, null],
    sorcerer: [6, 4, [2, 5], 2, 6, 1, [1, 5]],
    warlock: [8, 5, [4, 5], 2, 7, 1, [1, 5]],
    wizard: [6, 4, [3, 4], 2, 6, 2, [1, 3]],
  };
  assert.deepEqual(Object.keys(classes).sort(), Object.keys(expected).sort());
  for (const [id, e] of Object.entries(expected)) {
    const c = classes[id];
    assert.deepEqual(
      [
        c.hitDie,
        c.hpFixed,
        c.savingThrows,
        c.skillChoice.count,
        c.skillChoice.options.length,
        c.subclassLevel,
        c.spellcasting ? [c.spellcasting.level, c.spellcasting.ability] : null,
      ],
      e,
      id,
    );
    assert.deepEqual(
      c.abilityIncreaseLevels,
      id === "fighter"
        ? [4, 6, 8, 12, 14, 16, 19]
        : id === "rogue"
          ? [4, 8, 10, 12, 16, 19]
          : [4, 8, 12, 16, 19],
      id,
    );
  }
});
test("características têm nível válido, ordem, resumo curto e página", () => {
  for (const c of srd.classes) {
    assert.equal(c.subclasses.length, 1, c.id);
    assert.ok(
      c.features.some((f) => f.level === 1),
      c.id,
    );
    // A subclasse chega no nível em que a classe a escolhe.
    assert.equal(c.subclasses[0].features[0].level, c.subclassLevel, c.id);
    for (const s of c.scales) assert.equal(s.values.length, 20, s.en);
    for (const list of [c.features, c.subclasses[0].features]) {
      const levels = list.map((f) => f.level);
      assert.deepEqual(
        levels,
        [...levels].sort((a, b) => a - b),
      );
    }
  }
  const all = [
    ...srd.classes.flatMap((c) => [
      ...c.features,
      ...c.subclasses.flatMap((s) => s.features),
    ]),
    ...srd.races.flatMap((r) => [
      ...r.traits,
      ...r.subraces.flatMap((s) => s.traits),
    ]),
  ];
  for (const f of all) {
    assert.ok(f.level >= 1 && f.level <= 20);
    assert.equal(f.name, srd.glossary[f.en]);
    assert.ok(f.summary.length > 0 && f.summary.length <= 110, f.summary);
  }
  for (const x of [
    ...srd.classes,
    ...srd.races,
    ...srd.backgrounds,
    ...srd.classes.flatMap((c) => c.subclasses),
    ...srd.races.flatMap((r) => r.subraces),
  ])
    assert.ok(x.page >= 3 && x.page <= 61, x.id);
});
test("colunas das tabelas de classe nos níveis de virada", () => {
  const at = (id, en, level) =>
    classes[id].scales.find((s) => s.en === en).values[level - 1];
  assert.deepEqual(
    [1, 3, 6, 12, 17, 20].map((l) => at("barbarian", "Rages", l)),
    ["2", "3", "4", "5", "6", "ilimitado"],
  );
  assert.deepEqual(
    [8, 9, 15, 16].map((l) => at("barbarian", "Rage Damage", l)),
    ["+2", "+3", "+3", "+4"],
  );
  assert.deepEqual(
    [1, 2, 19, 20].map((l) => at("rogue", "Sneak Attack", l)),
    ["1d6", "1d6", "10d6", "10d6"],
  );
  assert.deepEqual(
    [4, 5, 11, 17].map((l) => at("monk", "Martial Arts", l)),
    ["1d4", "1d6", "1d8", "1d10"],
  );
});
test("raças: bônus, deslocamento e tamanho (p. 3 a 7)", () => {
  const expected = {
    dwarf: [[0, 0, 2, 0, 0, 0], 25, "Médio"],
    elf: [[0, 2, 0, 0, 0, 0], 30, "Médio"],
    halfling: [[0, 2, 0, 0, 0, 0], 25, "Pequeno"],
    human: [[1, 1, 1, 1, 1, 1], 30, "Médio"],
    dragonborn: [[2, 0, 0, 0, 0, 1], 30, "Médio"],
    gnome: [[0, 0, 0, 2, 0, 0], 25, "Pequeno"],
    "half-elf": [[0, 0, 0, 0, 0, 2], 30, "Médio"],
    "half-orc": [[2, 0, 1, 0, 0, 0], 30, "Médio"],
    tiefling: [[0, 0, 0, 1, 0, 2], 30, "Médio"],
  };
  assert.deepEqual(Object.keys(races).sort(), Object.keys(expected).sort());
  for (const [id, e] of Object.entries(expected))
    assert.deepEqual(
      [races[id].abilityBonuses, races[id].speedFeet, races[id].size],
      e,
      id,
    );
  assert.deepEqual(races.dwarf.subraces[0].abilityBonuses, [0, 0, 0, 0, 1, 0]);
  assert.deepEqual(races.elf.subraces[0].abilityBonuses, [0, 0, 0, 1, 0, 0]);
  assert.deepEqual(
    races.halfling.subraces[0].abilityBonuses,
    [0, 0, 0, 0, 0, 1],
  );
  assert.deepEqual(races.gnome.subraces[0].abilityBonuses, [0, 0, 1, 0, 0, 0]);
});
