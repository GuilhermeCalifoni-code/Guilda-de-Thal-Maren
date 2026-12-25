import { test } from "node:test";
import assert from "node:assert/strict";
import * as srd from "../src/lib/srd/index.ts";
import { sheetFields } from "../src/lib/rules.ts";
import {
  parseSavingThrows,
  parseSkills,
  serializeSavingThrows,
  serializeSkills,
} from "../src/lib/sheet.ts";
import { validateDetails } from "../src/lib/sheetDraft.ts";
const base = [10, 10, 10, 10, 10, 10];
/** Humano: +1 em tudo; subtrair 1 deixa o valor final legível no teste. */
const human = (
  classId,
  level,
  final = [10, 10, 10, 10, 10, 10],
  extra = {},
) => ({
  raceId: "human",
  classId,
  level,
  abilities: final.map((v) => v - 1),
  ...extra,
});
/** Primeira escolha válida para tudo o que o personagem precisa. */
function complete(raceId, classId, level, backgroundId = null) {
  const race = srd.getRace(raceId),
    c = srd.getClass(classId);
  const b = {
    raceId,
    subraceId: race.subraces[0]?.id ?? null,
    classId,
    subclassId: c.subclasses[0].id,
    backgroundId,
    level,
    abilities: [15, 14, 13, 12, 10, 8],
    raceAbilities: race.abilityChoice ? [0, 1] : [],
    raceDragon: raceId === "dragonborn" ? "red" : null,
    subclassDragon: classId === "sorcerer" ? "silver" : null,
  };
  const free = (options) => {
    const has = new Set([
      ...srd.trainedSkills(b),
      ...srd.grantedSkills(b),
      ...(b.classSkills ?? []),
    ]);
    return options.filter((s) => !has.has(s));
  };
  if (race.skillChoice) b.raceSkills = free(race.skillChoice.options).slice(-2);
  const pick = srd.classSkillChoice(b);
  b.classSkills = pick.options.slice(0, pick.count);
  const sub = c.subclasses[0].skillChoice;
  if (sub && level >= c.subclassLevel)
    b.subclassSkills = free(sub.options).slice(0, sub.count);
  b.expertise = srd.trainedSkills(b).slice(0, srd.expertiseCount(b));
  b.raceTools = race.toolChoice?.options.slice(0, race.toolChoice.count);
  b.classTools = c.toolChoice?.options.slice(0, c.toolChoice.count);
  const lang = srd.languageChoice(b);
  b.languages = lang.options.slice(0, lang.required);
  return b;
}

test("bônus raciais somam raça e sub-raça sem mexer na entrada", () => {
  const input = [15, 14, 13, 12, 10, 8];
  assert.deepEqual(
    srd.applyRacialBonuses(input, "dwarf", "hill-dwarf"),
    [15, 14, 15, 12, 11, 8],
  );
  assert.deepEqual(
    srd.applyRacialBonuses(input, "human"),
    [16, 15, 14, 13, 11, 9],
  );
  assert.deepEqual(input, [15, 14, 13, 12, 10, 8]);
});
test("Meio-Elfo escolhe dois atributos diferentes, fora Carisma", () => {
  assert.deepEqual(
    srd.applyRacialBonuses(base, "half-elf", null, [0, 2]),
    [11, 10, 11, 10, 10, 12],
  );
  for (const wrong of [[], [0], [0, 0], [0, 5], [0, 1, 2]])
    assert.throws(() => srd.applyRacialBonuses(base, "half-elf", null, wrong));
  assert.throws(() => srd.applyRacialBonuses(base, "elf", null, [0]));
  assert.throws(() => srd.applyRacialBonuses(base, "elf", "hill-dwarf"));
});
test("PV no nível 1 e pelo valor fixo", () => {
  assert.equal(srd.maxHitPoints("fighter", 1, 14), 12);
  assert.equal(srd.maxHitPoints("fighter", 5, 14), 10 + 2 + 4 * 8);
  assert.equal(srd.maxHitPoints("wizard", 1, 8), 5);
  assert.equal(srd.maxHitPoints("wizard", 20, 10), 6 + 19 * 4);
  assert.equal(srd.maxHitPoints("barbarian", 2, 16), 15 + 10);
  // Com o menor atributo aceito (3), o PV não cai ao subir.
  assert.equal(srd.maxHitPoints("wizard", 1, 3), 2);
  assert.equal(srd.maxHitPoints("wizard", 20, 3), 2);
});
test("Robustez Anã e Resiliência Dracônica somam 1 PV por nível", () => {
  const b = {
    raceId: "dwarf",
    subraceId: "hill-dwarf",
    classId: "sorcerer",
    subclassId: "draconic",
    level: 5,
    abilities: base,
  };
  // Constituição 12: 6 + 4x4 + 5 de Constituição + 5 da raça + 5 da linhagem.
  assert.equal(srd.buildHitPoints(b), 37);
  assert.equal(srd.buildHitPoints({ ...b, subclassId: null }), 32);
});
test("aumento de Constituição vale desde o nível 1 (exemplo da p. 56)", () => {
  const b = human("fighter", 7, [10, 10, 17, 10, 10, 10]);
  const up = srd.levelUpChanges(b, {
    abilityIncreases: [{ level: 8, abilities: [2, 0] }],
  });
  // Nível novo: 6 + 4. Níveis antigos: +1 em cada um dos 7.
  assert.equal(up.hitPoints.gain, 17);
  assert.deepEqual(up.abilities.after, [11, 10, 18, 10, 10, 10]);
});
test("aumentos respeitam nível e teto de 20", () => {
  const b = (list, final) =>
    human("fighter", 4, final, { abilityIncreases: list });
  assert.equal(srd.finalAbilities(b([{ level: 4, abilities: [0, 0] }]))[0], 12);
  assert.throws(() => srd.finalAbilities(b([{ level: 3, abilities: [0, 0] }])));
  assert.throws(() => srd.finalAbilities(b([{ level: 4, abilities: [0] }])));
  assert.throws(() =>
    srd.finalAbilities(
      b([{ level: 4, abilities: [0, 0] }], [19, 10, 10, 10, 10, 10]),
    ),
  );
  // Aumento de nível futuro fica guardado, sem contar.
  assert.equal(srd.finalAbilities(b([{ level: 6, abilities: [0, 0] }]))[0], 10);
});
test("Campeão Primitivo dá +4 até 24 e reflete nos PV", () => {
  const b = human("barbarian", 20, [20, 14, 18, 10, 10, 10]);
  assert.deepEqual(srd.finalAbilities(b).slice(0, 3), [24, 14, 22]);
  assert.equal(srd.buildHitPoints(b), 12 + 19 * 7 + 20 * 6);
});
test("CA sem armadura", () => {
  const stats = [10, 14, 16, 10, 16, 10];
  const ac = (id, extra, shield) =>
    srd.unarmoredArmorClass(human(id, 1, stats, extra), shield);
  assert.equal(ac("wizard"), 12);
  assert.equal(ac("wizard", {}, true), 14);
  assert.equal(ac("barbarian"), 15);
  assert.equal(ac("barbarian", {}, true), 17);
  assert.equal(ac("monk"), 15);
  assert.equal(ac("monk", {}, true), 14);
  assert.equal(ac("sorcerer"), 12);
  assert.equal(ac("sorcerer", { subclassId: "draconic" }), 15);
});
test("iniciativa soma Faz-Tudo e Atleta Notável", () => {
  const stats = [10, 14, 10, 10, 10, 10];
  assert.equal(srd.initiativeBonus(human("wizard", 9, stats)), 2);
  assert.equal(srd.initiativeBonus(human("bard", 1, stats)), 2);
  assert.equal(srd.initiativeBonus(human("bard", 5, stats)), 3);
  const champion = { subclassId: "champion" };
  assert.equal(srd.initiativeBonus(human("fighter", 6, stats, champion)), 2);
  assert.equal(srd.initiativeBonus(human("fighter", 7, stats, champion)), 4);
});
test("deslocamento por raça, classe e equipamento", () => {
  const feet = (id, level, gear) => srd.speedFeet(human(id, level), gear);
  assert.deepEqual(
    [1, 2, 5, 6, 9, 10, 13, 14, 17, 18, 20].map((l) => feet("monk", l)),
    [30, 40, 40, 45, 45, 50, 50, 55, 55, 60, 60],
  );
  assert.equal(feet("monk", 2, { shield: true }), 30);
  assert.equal(feet("monk", 2, { armor: "light" }), 30);
  assert.equal(feet("barbarian", 4), 30);
  assert.equal(feet("barbarian", 5, { armor: "medium" }), 40);
  assert.equal(feet("barbarian", 5, { armor: "heavy" }), 30);
  assert.equal(srd.formatSpeed(25), "7,5 m");
  assert.equal(srd.formatSpeed(30), "9 m");
});
test("proficiência e nível inválido", () => {
  assert.deepEqual(
    [1, 4, 5, 8, 9, 13, 17, 20].map(srd.proficiencyAt),
    [2, 2, 3, 3, 4, 5, 6, 6],
  );
  for (const bad of [0, 21, 1.5, NaN])
    assert.throws(() => srd.proficiencyAt(bad), /1 a 20/);
});
test("perícias da classe saem sem as que raça e antecedente já dão", () => {
  const b = {
    raceId: "half-orc",
    classId: "paladin",
    backgroundId: "acolyte",
    level: 1,
    abilities: base,
  };
  assert.deepEqual(srd.classSkillChoice(b), {
    count: 2,
    options: ["Atletismo", "Medicina", "Persuasão"],
  });
  const issues = srd.validateBuild({
    ...b,
    classSkills: ["Intimidação", "Medicina"],
    languages: ["Élfico", "Anão"],
  });
  assert.deepEqual(issues, [
    "Perícias de classe: não disponível: Intimidação.",
  ]);
});
test("resistências ganhas por Monge e Ladino", () => {
  assert.deepEqual(srd.savingThrows("monk", 13), [0, 1]);
  assert.deepEqual(srd.savingThrows("monk", 14), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(srd.savingThrows("rogue", 14), [1, 3]);
  assert.deepEqual(srd.savingThrows("rogue", 15), [1, 3, 4]);
});
test("subir de nível mostra só o que muda", () => {
  const rogue = srd.levelUpChanges(human("rogue", 4));
  assert.deepEqual(
    rogue.features.map((f) => f.name),
    ["Esquiva Sobrenatural"],
  );
  assert.deepEqual(rogue.scales, [
    { name: "Ataque Furtivo", before: "2d6", after: "3d6" },
  ]);
  assert.deepEqual(rogue.proficiency, { before: 2, after: 3 });
  assert.equal(rogue.hitPoints.gain, 5);
  const paladin = srd.levelUpChanges(human("paladin", 1));
  assert.equal(paladin.startsSpellcasting, true);
  assert.equal(paladin.castsSpells, true);
  const bard = srd.levelUpChanges(human("bard", 2), { subclassId: "lore" });
  assert.deepEqual(bard.choices, {
    abilityIncrease: false,
    subclass: true,
    subclassSkills: 3,
    expertise: 2,
    optionalLanguage: false,
  });
  assert.ok(bard.features.some((f) => f.name === "Palavras Cortantes"));
  assert.equal(
    srd.levelUpChanges(human("ranger", 5)).choices.optionalLanguage,
    true,
  );
  assert.deepEqual(srd.levelUpChanges(human("rogue", 14)).newSavingThrows, [4]);
  assert.throws(() => srd.levelUpChanges(human("rogue", 20)), /máximo/);
});
test("traço racial que melhora aparece na subida", () => {
  const b = { ...human("fighter", 2), raceId: "tiefling" };
  assert.ok(
    srd.levelUpChanges(b).features.some((f) => f.name === "Legado Infernal"),
  );
});
test("conferência aponta cada escolha que falta", () => {
  const issues = srd.validateBuild({
    raceId: "dragonborn",
    classId: "sorcerer",
    level: 1,
    abilities: [2, 10, 10, 10, 10, 10],
  });
  assert.deepEqual(issues, [
    "Preencha os seis atributos com valores de 3 a 20.",
    "Escolha: Origem de Feitiçaria.",
    "Escolha o dragão da sua ancestralidade.",
    "Perícias de classe: escolha 2, sem repetir.",
  ]);
  assert.match(
    srd.validateBuild({ ...human("fighter", 1), raceId: "nada" })[0],
    /fora do catálogo/,
  );
  assert.throws(() => srd.buildSheetDetails(human("fighter", 1)));
});
test("ficha completa em toda raça, classe e nível, com os 20 campos", () => {
  const keys = sheetFields.map(([key]) => key);
  for (const race of srd.races)
    for (const c of srd.classes)
      for (const background of [null, "acolyte"])
        for (let level = 1; level <= 20; level++) {
          const b = complete(race.id, c.id, level, background),
            label = [race.id, c.id, level, background].join(" ");
          assert.deepEqual(srd.validateBuild(b), [], label);
          const d = srd.buildSheetDetails(b);
          assert.deepEqual(Object.keys(d), keys, label);
          assert.doesNotThrow(() => validateDetails({ sheet_details: d }, d));
          // O servidor recusa fichas acima de 32.000 bytes.
          assert.ok(Buffer.byteLength(JSON.stringify(d)) < 32000, label);
          // Ida e volta pelo editor sem perder nem mudar nada.
          const s = parseSkills(d.skills),
            r = parseSavingThrows(d.saving_throws);
          assert.equal(s.other + r.other, "", label);
          assert.equal(serializeSkills(s), d.skills, label);
          assert.equal(serializeSavingThrows(r), d.saving_throws, label);
          assert.ok(Number(d.hp_max) > 0, label);
        }
});
test("campos da ficha num caso conhecido", () => {
  const b = {
    raceId: "dwarf",
    subraceId: "hill-dwarf",
    classId: "cleric",
    subclassId: "life",
    backgroundId: "acolyte",
    level: 1,
    abilities: [14, 10, 14, 8, 15, 12],
    classSkills: ["Medicina", "Persuasão"],
    raceTools: ["Ferramentas de ferreiro"],
    languages: ["Élfico", "Orc"],
  };
  const d = srd.buildSheetDetails(b, {
    texts: { alignment: "Leal e bom" },
    armorClass: 18,
  });
  assert.equal(d.hp_max, "12"); // 8 + 3 (Constituição 16) + 1
  assert.equal(d.hp_current, "12");
  assert.equal(d.armor_class, "18");
  assert.equal(d.initiative, "+0");
  assert.equal(d.speed, "7,5 m");
  assert.equal(d.saving_throws, "Sabedoria, Carisma");
  assert.equal(d.skills, "Intuição, Medicina, Persuasão, Religião");
  assert.equal(d.languages, "Comum, Anão, Élfico, Orc");
  assert.match(d.proficiencies, /Armaduras pesadas.*Ferramentas de ferreiro/);
  assert.match(d.features, /Robustez Anã \(nível 1\)/);
  assert.equal(d.alignment, "Leal e bom");
  assert.equal(d.spells, "");
  assert.deepEqual(srd.buildIdentity(b), {
    ancestry: "Anão da Colina",
    class_name: "Clérigo",
    subclass: "Domínio da Vida",
    background: "Acólito",
  });
});
test("especialização marca perícia e ferramenta de ladrão", () => {
  const b = human("rogue", 1, undefined, {
    classSkills: ["Furtividade", "Percepção", "Enganação", "Acrobacia"],
    expertise: ["Furtividade", "Ferramentas de ladrão"],
    languages: ["Anão"],
  });
  const d = srd.buildSheetDetails(b);
  assert.match(d.skills, /Furtividade \(especialista\)/);
  assert.match(d.proficiencies, /Ferramentas de ladrão \(especialista\)/);
});
