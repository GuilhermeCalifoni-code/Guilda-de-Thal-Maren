import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as srd from "../src/lib/srd/index.ts";
import * as w from "../src/lib/characterWizard.ts";
import * as evo from "../src/lib/characterEvolution.ts";
import * as basis from "../src/lib/evolutionBasis.ts";
import { sheetFields } from "../src/lib/rules.ts";
const memory = (start = {}) => {
  const data = { ...start };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  };
};
/** Preenche o rascunho com a primeira opção de cada escolha. */
function filled(raceId, classId, extra = {}) {
  const race = srd.getRace(raceId);
  let b = w.prune({
    raceId,
    classId,
    level: 1,
    abilities: w.suggestedAbilities(classId),
    backgroundId: extra.backgroundId ?? null,
    raceAbilities: race.abilityChoice?.options.slice(0, 2),
    raceDragon: raceId === "dragonborn" ? "red" : null,
    subclassDragon: classId === "sorcerer" ? "gold" : null,
  });
  const set = (patch) => (b = w.prune({ ...b, ...patch }));
  if (race.skillChoice)
    set({
      raceSkills: race.skillChoice.options
        .filter((s) => !srd.grantedSkills(b).includes(s))
        .slice(-2),
    });
  const skills = srd.classSkillChoice(b);
  set({ classSkills: skills.options.slice(0, skills.count) });
  set({ expertise: w.expertiseOptions(b).slice(0, srd.expertiseCount(b)) });
  const language = srd.languageChoice(b);
  set({ languages: language.options.slice(0, language.required) });
  set({ raceTools: srd.raceToolChoice(b)?.options.slice(0, 1) });
  set({
    classTools: w
      .classToolOptions(b)
      .slice(0, srd.classToolChoice(b)?.count ?? 0),
  });
  const draft = { ...w.emptyDraft(), name: "Lia", build: b };
  // Ciclo 22: quem conjura no 1º nível escolhe truques e magias.
  const sp = w.wizardSpells(draft);
  if (sp)
    draft.spells = [
      ...sp.avail.cantrips.slice(0, sp.counts.cantrips.allowed),
      ...(sp.prepares ? [] : sp.avail.leveled.slice(0, sp.counts.known.allowed)),
    ].map((x) => x.id);
  return draft;
}

test("toda raça com toda classe fecha os seis passos e o que o servidor aceita", () => {
  const keys = sheetFields.map(([k]) => k).sort();
  for (const race of srd.races)
    for (const c of srd.classes)
      for (const backgroundId of [null, "acolyte"]) {
        const draft = filled(race.id, c.id, { backgroundId }),
          label = [race.id, c.id, backgroundId].join(" ");
        for (const step of w.steps)
          assert.deepEqual(w.stepIssues(step.id, draft), [], label + step.id);
        const { create } = w.creationPayload(draft);
        assert.equal(
          [...create.abilities].sort((x, y) => y - x).join(),
          w.matrix.join(),
        );
        // As regras de private.guild_ability_bonus.
        const total = create.bonus.reduce((x, y) => x + y, 0);
        assert.ok(
          create.bonus.every((v) => v >= 0 && v <= 2),
          label,
        );
        assert.ok(
          create.bonus.every((v) => v === 1) || (total >= 1 && total <= 4),
          label,
        );
        assert.deepEqual(Object.keys(create.details).sort(), keys);
        assert.ok(Number(create.details.hp_max) > 0);
        assert.equal(create.details.hp_current, create.details.hp_max);
      }
});
test("sugestão usa a matriz inteira e trocar um valor nunca repete outro", () => {
  for (const c of srd.classes)
    assert.deepEqual(
      [...w.suggestedAbilities(c.id)].sort((x, y) => y - x),
      w.matrix,
    );
  assert.deepEqual(
    w.swapAbility([15, 14, 13, 12, 10, 8], 5, 15),
    [8, 14, 13, 12, 10, 15],
  );
});
test("trocar raça, classe ou antecedente solta só o que deixou de valer", () => {
  const b = filled("half-elf", "rogue").build;
  const other = w.prune({ ...b, raceId: "elf", subraceId: null });
  assert.deepEqual(other.raceAbilities, []);
  assert.deepEqual(other.raceSkills, []);
  assert.equal(other.subraceId, "high-elf");
  assert.deepEqual(other.classSkills, b.classSkills);
  const cleric = w.prune({ ...b, classId: "cleric", subclassId: null });
  assert.equal(cleric.subclassId, "life");
  assert.deepEqual(cleric.expertise, []);
  assert.ok(cleric.classSkills.length < 2);
});
test("cada pendência aparece no passo certo", () => {
  const empty = w.emptyDraft();
  assert.equal(w.stepIssues("race", empty).length, 1);
  assert.equal(w.stepIssues("class", empty).length, 1);
  const draft = (race, c) => ({
    ...empty,
    build: w.prune({ ...empty.build, raceId: race, classId: c }),
  });
  assert.match(
    w.stepIssues("race", draft("dragonborn", "wizard"))[0],
    /dragão/,
  );
  assert.match(w.stepIssues("class", draft("elf", "sorcerer"))[0], /linhagem/);
  assert.match(
    w.stepIssues("abilities", draft("half-elf", "wizard"))[0],
    /atributos diferentes/,
  );
  assert.match(w.stepIssues("origin", draft("human", "wizard"))[0], /Idiomas/);
  assert.ok(w.stepIssues("skills", draft("human", "rogue")).length >= 2);
});
test("valores trocados à mão valem na ficha e são conferidos", () => {
  const draft = filled("human", "fighter");
  draft.stats = { hp_max: "14", armor_class: "18" };
  const d = w.draftDetails(draft);
  assert.deepEqual([d.hp_max, d.hp_current, d.armor_class], ["14", "14", "18"]);
  for (const bad of ["", "0", "abc", "-3"])
    assert.ok(
      w
        .stepIssues("review", { ...draft, stats: { hp_max: bad } })
        .some((x) => /PV/.test(x)),
      bad,
    );
});
test("rascunho volta como estava e rascunho estragado não quebra", () => {
  const draft = { ...filled("elf", "wizard"), step: 3, reached: 4 };
  const read = (value) => w.readDraft("k", { getItem: () => value });
  assert.deepEqual(read(JSON.stringify(draft)), draft);
  const fresh = w.emptyDraft();
  for (const bad of [
    null,
    "{",
    '{"version":2}',
    '{"version":1}x',
    JSON.stringify({ ...draft, build: { ...draft.build, raceId: "nada" } }),
    JSON.stringify({
      ...draft,
      build: { ...draft.build, abilities: [20, 20, 20, 20, 20, 20] },
    }),
    JSON.stringify({ ...draft, step: 99 }),
  ])
    assert.deepEqual(read(bad), fresh, String(bad));
});
test("resposta perdida na criação: acha o personagem em vez de criar outro", () => {
  const rows = [
    { id: "a", name: "Lia" },
    { id: "b", name: "Lia" },
  ];
  assert.equal(w.lostCreation(undefined, "Lia", rows), undefined);
  assert.equal(w.lostCreation(["a", "b"], "Lia", rows), undefined);
  assert.equal(w.lostCreation(["a"], "Lia", rows), "b");
  assert.equal(w.lostCreation(["a"], "Rui", rows), undefined);
});

const char = (extra) => ({
  id: "x",
  ancestry: "Humano",
  class_name: "Guerreiro",
  subclass: "",
  level: 4,
  abilities: [16, 14, 14, 12, 10, 8],
  ability_increases: {},
  ...extra,
});
test("reconhece nomes escritos à mão e deixa o resto no modo manual", () => {
  const id = (ancestry, class_name, subclass = "") =>
    evo.identify(char({ ancestry, class_name, subclass }));
  assert.equal(id("anã da colina", "MAGA").subraceId, "hill-dwarf");
  assert.equal(id("anã da colina", "MAGA").classId, "wizard");
  assert.equal(id("Meio Elfa", "Monja").raceId, "half-elf");
  assert.equal(id("Meio Elfa", "Monja").classId, "monk");
  assert.equal(id("Elfo", "Guerreira", "campeã").classId, "fighter");
  assert.equal(id("Elfo", "Guerreira", "Campeão").subclassId, "champion");
  assert.deepEqual(id("Aasimar", "Artífice"), {
    raceId: null,
    subraceId: null,
    classId: null,
    subclassId: null,
  });
  assert.equal(id("", "").classId, null);
  assert.equal(
    evo.identify(
      char({
        ancestry: "Anão",
        ability_increases: { race: [0, 0, 2, 0, 1, 0] },
      }),
    ).subraceId,
    "hill-dwarf",
  );
  const manual = evo.evolve(
    id("Aasimar", "Artífice"),
    { level: 4, abilities: char().abilities },
    { level: 5, abilities: char().abilities },
    { hp_max: "30" },
  );
  assert.equal(manual.manual, true);
  assert.deepEqual(manual.details, { hp_max: "30" });
  assert.equal(manual.rows[0].after, "+3");
});
test("subir de nível soma ao que está na ficha, sem trocar texto do jogador", () => {
  const c = char(),
    known = evo.identify(c),
    current = {
      hp_max: "41", // dado rolado, diferente do cálculo
      hp_current: "9", // ferido na mesa
      armor_class: "18", // com armadura
      initiative: "+2",
      speed: "9 m",
      features: "Meu juramento secreto.",
    };
  const r = evo.evolve(
    known,
    { level: 4, abilities: c.abilities },
    { level: 5, abilities: c.abilities },
    current,
  );
  assert.equal(r.details.hp_max, "49"); // 6 + 2
  assert.equal(r.details.hp_current, "17");
  assert.equal(r.details.armor_class, "18");
  assert.match(
    r.details.features,
    /^Meu juramento secreto\.\nAtaque Extra \(nível 5\): /,
  );
  // Registrar de novo não repete a característica.
  const again = evo.evolve(
    known,
    { level: 4, abilities: c.abilities },
    { level: 5, abilities: c.abilities },
    r.details,
  );
  assert.equal(again.details.features, r.details.features);
});
test("aumento de Constituição e raça da colina contam desde o nível 1", () => {
  const c = char({ ancestry: "Anão da Colina" });
  const r = evo.evolve(
    evo.identify(c),
    { level: 3, abilities: [16, 14, 14, 12, 10, 8] },
    { level: 4, abilities: [16, 14, 16, 12, 10, 8] },
    { hp_max: "30", hp_current: "30" },
  );
  // Nível novo 6 + 3 + 1; os três antigos, +1 cada.
  assert.equal(r.details.hp_max, "43");
});
test("CA e iniciativa calculadas acompanham; as do jogador viram aviso", () => {
  const known = evo.identify(char()),
    from = { level: 4, abilities: [16, 14, 14, 12, 10, 8] },
    to = { level: 4, abilities: [16, 16, 14, 12, 10, 8] };
  const auto = evo.evolve(known, from, to, {
    armor_class: "12",
    initiative: "+2",
  });
  assert.deepEqual(
    [auto.details.armor_class, auto.details.initiative],
    ["13", "+3"],
  );
  const own = evo.evolve(known, from, to, { armor_class: "18" });
  assert.equal(own.details.armor_class, "18");
  assert.ok(own.todo.some((x) => /armadura/.test(x)));
});
test("resistências novas entram sem apagar anotações", () => {
  const known = evo.identify(char({ class_name: "Ladino" })),
    a = [10, 10, 10, 10, 10, 10];
  const go = (saving_throws) =>
    evo.evolve(
      known,
      { level: 14, abilities: a },
      { level: 15, abilities: a },
      { saving_throws },
    ).details.saving_throws;
  assert.equal(
    go("Destreza, Inteligência"),
    "Destreza, Inteligência, Sabedoria",
  );
  assert.equal(
    go("Destreza, anel +1 em tudo"),
    "Destreza, anel +1 em tudo, Sabedoria",
  );
});
test("campo cheio não perde texto e vira aviso", () => {
  const c = char(),
    full = "x".repeat(3990),
    r = evo.evolve(
      evo.identify(c),
      { level: 4, abilities: c.abilities },
      { level: 5, abilities: c.abilities },
      { features: full },
    );
  assert.equal(r.details.features, full);
  assert.ok(r.todo.some((x) => /cheio/.test(x)));
});
test("aumentos pendentes: só com a coluna nova e só os níveis da classe", () => {
  const p = (extra) => {
    const c = char(extra);
    return evo.pendingIncreases(c, evo.identify(c));
  };
  assert.deepEqual(p({ level: 8 }), [4, 6, 8]);
  assert.deepEqual(p({ level: 8, ability_increases: { 4: [] } }), [6, 8]);
  assert.deepEqual(p({ class_name: "Ladino", level: 10 }), [4, 8, 10]);
  assert.deepEqual(p({ level: 8, ability_increases: undefined }), []);
  assert.deepEqual(p({ class_name: "Artífice", level: 8 }), []);
  assert.deepEqual(evo.bonusOf([2, 2]), [0, 0, 2, 0, 0, 0]);
  assert.deepEqual(evo.bonusOf([0, 5]), [1, 0, 0, 0, 0, 1]);
});
test("a anotação guarda o ponto mais antigo e sobrevive a falhas", () => {
  const store = memory(),
    c = char();
  basis.keepBasis(c, store);
  assert.equal(basis.pendingBasis(c, store), null);
  const up = { ...c, level: 5 };
  assert.equal(basis.pendingBasis(up, store).level, 4);
  basis.keepBasis(up, store);
  assert.equal(basis.pendingBasis({ ...c, level: 6 }, store).level, 4);
  basis.clearBasis(c.id, store);
  assert.equal(basis.pendingBasis(up, store), null);
  store.setItem("thalmaren:evolucao:x", "{");
  assert.equal(basis.readBasis("x", store), null);
});
test("gravação que perdeu a resposta não volta a somar", () => {
  const store = memory(),
    c = { ...char({ level: 5 }), id: "x", sheet_details: { hp_max: "22" } },
    old = { level: 4, abilities: c.abilities };
  basis.writeBasis(
    "x",
    {
      ...old,
      attempt: {
        level: 5,
        abilities: c.abilities,
        changes: { hp_max: "29", hp_current: "29" },
        todo: [],
      },
    },
    store,
  );
  // Não entrou: a conta continua do ponto antigo. PV atuais não provam nada.
  assert.equal(basis.pendingBasis(c, store).level, 4);
  c.sheet_details = { hp_max: "22", hp_current: "29" };
  assert.equal(basis.pendingBasis(c, store).level, 4);
  // Entrou, e a mesa já tirou PV depois.
  c.sheet_details = { hp_max: "29", hp_current: "3" };
  assert.equal(basis.pendingBasis(c, store), null);
  // Outro nível depois disso: conta só o que falta.
  assert.equal(basis.pendingBasis({ ...c, level: 6 }, store).level, 5);
  // Reconhecida, a gravação sai da anotação: editar os PV depois não a traz de volta.
  basis.settleBasis(c, store);
  assert.equal(basis.readBasis("x", store), null);
  c.sheet_details = { hp_max: "31" };
  assert.equal(basis.pendingBasis(c, store), null);
});
test("PV que já contam o bônus antigo ficam como estão", () => {
  const c = char({ abilities: [15, 14, 13, 12, 10, 8], level: 4 }),
    from = { level: 4, abilities: c.abilities },
    bonus = { race: [0, 0, 1, 0, 0, 0] },
    now = { level: 4, abilities: evo.addBonus(c.abilities, bonus.race) },
    go = (counted) =>
      evo.evolve(
        evo.identify(c),
        from,
        now,
        { hp_max: "30" },
        evo.countedAbilities(from, counted, bonus),
      ).details.hp_max;
  assert.equal(go([]), "34");
  assert.equal(go(["race"]), "30");
  assert.equal(go(["race", "race"]), "30");
});
test("catálogo e assistente ficam fora do pacote inicial", () => {
  for (const file of [
    "src/features/characters/CharactersScreen.tsx",
    "src/features/characters/CharacterCreation.tsx",
    "src/features/characters/EvolutionSlot.tsx",
  ]) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(
      text,
      /from "[^"]*(lib\/srd|characterWizard|characterEvolution|CharacterWizard|CharacterEvolution)"/,
    );
  }
  const layout = readFileSync("src/app/Layout.tsx", "utf8");
  assert.match(layout, /Compatível com a quinta edição/);
  assert.doesNotMatch(layout, /D&D/);
});
