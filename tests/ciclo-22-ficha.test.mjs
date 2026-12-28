import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createMockSupabase } from "../src/dev/mockSupabase.ts";
import { spells, rolls, schools } from "../src/lib/srd/spells.ts";
import {
  availableSpells,
  cantripsKnown,
  maxSpellLevel,
  preparedCount,
  slotsFor,
  spellCounts,
  spellsKnown,
  subclassSpells,
} from "../src/lib/srd/spellRules.ts";
import { buildProblem, playProblem } from "../src/lib/sheetBuild.ts";
import {
  buildFromChoices,
  defaultBuild,
  grantedProficiencies,
  guideOf,
  spellsFromText,
  syncBuild,
  weaponOptions,
} from "../src/lib/sheetGuide.ts";
import { classes } from "../src/lib/srd/index.ts";
import { srdItems } from "../src/lib/srd/items.ts";
import {
  migrationBlock,
  migrationPath,
  spellRows,
  spellsSql,
} from "../scripts/srd-spells-sql.mjs";

const migration = readFileSync(migrationPath, "utf8");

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
const call = async (db, f, a, b) => {
  const { data, error } = await db.rpc(f, { a, b });
  return error?.message ?? data;
};
const char = async (db, id) =>
  (await db.from("guild_characters").select("*")).data.find((c) => c.id === id);

test("magias: catálogo do SRD com todos os círculos e as oito classes", () => {
  assert.ok(
    spells.length >= 300,
    "pelo menos 300 magias, deu " + spells.length,
  );
  const ids = new Set(spells.map((s) => s.id));
  assert.equal(ids.size, spells.length, "sem id repetido");
  for (const s of spells) {
    assert.match(s.id, /^[a-z0-9-]{1,60}$/, s.id);
    assert.ok(s.level >= 0 && s.level <= 9, s.id);
    assert.ok(Object.values(schools).includes(s.school), s.id + " escola");
    assert.ok(
      s.classes.length > 0 && s.classes.every(Boolean),
      s.id + " classes",
    );
    assert.ok(
      s.summary.length > 10 && s.summary.length <= 200,
      s.id + " resumo curto",
    );
    assert.ok(s.name && s.en && s.range && s.duration && s.components, s.id);
  }
  for (let l = 0; l <= 9; l++)
    assert.ok(
      spells.some((s) => s.level === l),
      "círculo " + l,
    );
  for (const c of ["bard", "cleric", "druid", "sorcerer", "warlock", "wizard"])
    assert.ok(
      spells.filter((s) => s.level === 0 && s.classes.includes(c)).length >= 3,
      c + " tem truques",
    );
  for (const c of ["paladin", "ranger"])
    assert.ok(
      spells.some((s) => s.level === 1 && s.classes.includes(c)),
      c,
    );
  // Listas conhecidas do SRD.
  const of = (id) => spells.find((s) => s.id === id).classes;
  assert.deepEqual(of("cure-wounds").sort(), [
    "bard",
    "cleric",
    "druid",
    "paladin",
    "ranger",
  ]);
  assert.deepEqual(of("eldritch-blast"), ["warlock"]);
  assert.ok(
    !of("entangle").includes("ranger"),
    "Constrição não é do patrulheiro no SRD",
  );
  assert.doesNotMatch(JSON.stringify(spells), /D&D|Dungeons|Wizards/i);
});

test("magias que rolam: conta coerente e igual à da migração", () => {
  for (const [id, r] of Object.entries(rolls)) {
    const s = spells.find((x) => x.id === id);
    assert.ok(s, id);
    assert.match(
      r.dice,
      /^\d{1,2}d\d{1,2}(\+\d{1,2}d\d{1,2})?(\+\d{1,2})?$/,
      id,
    );
    assert.equal(
      r.mode === "resistencia",
      r.save !== null,
      id + " resistência",
    );
    assert.ok(
      r.cantrip_scale === null || s.level === 0,
      id + " só truque escala",
    );
  }
  assert.equal(rolls["fire-bolt"].cantrip_scale, "dados");
  assert.equal(rolls["eldritch-blast"].cantrip_scale, "raios");
  assert.equal(rolls["fireball"].save, 1);
  assert.ok(rolls["cure-wounds"].add_mod);
  // A migração tem exatamente o trecho que o script gera.
  assert.equal(
    migrationBlock(migration),
    spellsSql(),
    "rode node scripts/srd-spells-sql.mjs",
  );
  // E relida do SQL, a tabela é igual aos dados do front.
  const rows = [...migrationBlock(migration).matchAll(/^\((.*)\)[,;]$/gm)].map(
    ([, t]) => {
      const values = [
        ...t.matchAll(/'((?:[^']|'')*)'|null|true|false|-?\d+/g),
      ].map((m) =>
        m[1] !== undefined
          ? m[1].replace(/''/g, "'")
          : m[0] === "null"
            ? null
            : m[0] === "true"
              ? true
              : m[0] === "false"
                ? false
                : Number(m[0]),
      );
      const [
        id,
        name,
        level,
        mode,
        save_ability,
        dice,
        damage_type,
        add_mod,
        cantrip_scale,
        upcast_dice,
      ] = values;
      return {
        id,
        name,
        level,
        mode,
        save_ability,
        dice,
        damage_type,
        add_mod,
        cantrip_scale,
        upcast_dice,
      };
    },
  );
  assert.equal(rows.length, Object.keys(rolls).length);
  assert.deepEqual(rows, spellRows());
});

test("tabelas de conjuração do SRD", () => {
  assert.deepEqual(slotsFor("wizard", 1), [2, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(slotsFor("wizard", 5), [4, 3, 2, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(slotsFor("cleric", 20), [4, 3, 3, 3, 3, 2, 2, 1, 1]);
  assert.deepEqual(slotsFor("paladin", 1), Array(9).fill(0));
  assert.deepEqual(slotsFor("paladin", 2), [2, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(slotsFor("ranger", 9), [4, 3, 2, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(slotsFor("warlock", 1), [1, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(slotsFor("warlock", 5), [0, 0, 2, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(slotsFor("warlock", 17), [0, 0, 0, 0, 4, 0, 0, 0, 0]);
  assert.deepEqual(slotsFor("fighter", 10), Array(9).fill(0));
  for (const c of classes)
    for (let l = 1; l <= 20; l++)
      assert.ok(
        slotsFor(c.id, l).every((n) => n >= 0 && n <= 4),
        c.id + l,
      );
  assert.equal(maxSpellLevel("wizard", 17), 9);
  assert.equal(maxSpellLevel("paladin", 17), 5);
  assert.equal(maxSpellLevel("warlock", 11), 5);
  assert.equal(cantripsKnown("sorcerer", 1), 4);
  assert.equal(cantripsKnown("cleric", 10), 5);
  assert.equal(cantripsKnown("paladin", 10), 0);
  assert.equal(spellsKnown("bard", 10), 14);
  assert.equal(spellsKnown("sorcerer", 1), 2);
  assert.equal(spellsKnown("warlock", 20), 15);
  assert.equal(spellsKnown("ranger", 1), 0);
  assert.equal(spellsKnown("wizard", 3), 10);
  assert.equal(spellsKnown("cleric", 5), null);
  assert.equal(preparedCount("cleric", 1, 3), 4);
  assert.equal(preparedCount("cleric", 1, -2), 1);
  assert.equal(preparedCount("paladin", 5, 2), 4);
  assert.equal(preparedCount("bard", 5, 3), null);
  // Lista filtrada: só a classe e só os círculos ao alcance; Arcana Mística do bruxo.
  const wiz3 = availableSpells(spells, "wizard", 3);
  assert.ok(
    wiz3.leveled.every((s) => s.level <= 2 && s.classes.includes("wizard")),
  );
  assert.ok(!wiz3.leveled.some((s) => s.id === "fireball"));
  const lock11 = availableSpells(spells, "warlock", 11);
  assert.ok(lock11.leveled.some((s) => s.level === 6));
  assert.ok(!lock11.leveled.some((s) => s.level === 7));
  // O Corruptor abre opções; a Vida deixa sempre preparadas.
  assert.ok(
    availableSpells(spells, "warlock", 1, "fiend").leveled.some(
      (s) => s.id === "burning-hands",
    ),
  );
  for (const s of Object.values(subclassSpells))
    for (const [, ids] of s.byLevel)
      for (const id of ids)
        assert.ok(
          spells.some((x) => x.id === id),
          id,
        );
  const counts = spellCounts(
    spells,
    "cleric",
    1,
    3,
    ["sacred-flame", "bless", "cure-wounds", "guidance"],
    ["bless", "cure-wounds", "healing-word"],
    "life",
  );
  assert.deepEqual(counts.cantrips, { chosen: 2, allowed: 3 });
  assert.deepEqual(
    counts.prepared,
    { chosen: 1, allowed: 4 },
    "as do domínio não contam",
  );
});

test("ficha montada: validação igual à do servidor", () => {
  const good = {
    saves: [3, 4],
    skills: { Arcanismo: "proficient", História: "expert" },
    half_prof: false,
    weapon_prof: ["simples", "longsword"],
    armor_prof: ["leve", "escudo"],
    ac_formula: "armadura",
    fighting_style: null,
    spell_ability: 3,
    spells_known: ["fire-bolt"],
    bonus: { initiative: 0, ac: 1 },
  };
  assert.equal(buildProblem(good), null);
  assert.equal(buildProblem({}), null);
  const cases = [
    [[], "A ficha montada está em formato inválido"],
    [{ cor: 1 }, "Campo desconhecido na ficha: cor"],
    [{ saves: [0, 0] }, "Resistências: atributos de 0 a 5, sem repetir"],
    [{ skills: { Voar: "proficient" } }, "Perícia desconhecida: Voar"],
    [
      { skills: { Arcanismo: "mestre" } },
      "Perícia Arcanismo: proficiente ou especialista",
    ],
    [{ half_prof: 1 }, "Faz-Tudo é sim ou não"],
    [
      { weapon_prof: ["Espada Longa"] },
      "Proficiência em armas: até 40 grupos ou armas do SRD, sem repetir",
    ],
    [
      { armor_prof: ["completa"] },
      "Proficiência em armaduras: leve, média, pesada e escudo",
    ],
    [{ ac_formula: "mago" }, "Conta da CA desconhecida"],
    [{ fighting_style: "proteção" }, "Estilo de luta desconhecido"],
    [{ spell_ability: 6 }, "Atributo de conjuração: de 0 a 5, ou nenhum"],
    [
      { spells_known: ["a", "a"] },
      "Magias: até 100, pelo identificador do SRD, sem repetir",
    ],
    [{ bonus: { ac: 11 } }, "Os bônus vão de −5 a +10"],
    [{ bonus: { speed: 1 } }, "Bônus desconhecido: speed"],
  ];
  for (const [b, message] of cases)
    assert.equal(buildProblem(b), message, JSON.stringify(b));
  // Cada mensagem está na migração, letra por letra.
  for (const [, message] of cases)
    assert.ok(
      migration.includes(message) ||
        migration.includes(message.replace(/: [^:]+$/, ": %")) ||
        migration.includes(message.replace("Arcanismo", "%")),
      message,
    );
  assert.equal(
    playProblem(
      { slots_used: [0, 0, 0, 0, 0, 0, 0, 0, 0], prepared: ["fire-bolt"] },
      good,
    ),
    null,
  );
  assert.equal(
    playProblem({ prepared: ["fireball"] }, good),
    "Só prepara magia da ficha: fireball não está nela",
  );
  assert.equal(
    playProblem({ slots_used: [5, 0, 0, 0, 0, 0, 0, 0, 0] }, good),
    "Espaços gastos: nove números de 0 a 4",
  );
  assert.equal(
    playProblem({ hp: 1 }, good),
    "Campo desconhecido no estado de jogo: hp",
  );
  assert.equal(
    playProblem({ prepared: ["a", "a"] }, good),
    "Preparadas: até 60 magias, sem repetir",
  );
});

test("ficha montada nasce do assistente válida para toda classe", () => {
  for (const c of classes) {
    const b = buildFromChoices(
      {
        raceId: "human",
        classId: c.id,
        level: 1,
        abilities: [15, 14, 13, 12, 10, 8],
        subclassId: c.subclassLevel <= 1 ? c.subclasses[0].id : null,
      },
      [],
    );
    assert.equal(buildProblem(b), null, c.id);
    assert.deepEqual(
      b.saves,
      [...c.savingThrows].sort((x, y) => x - y),
      c.id,
    );
  }
  const fighter = buildFromChoices(
    {
      raceId: "human",
      classId: "fighter",
      level: 1,
      abilities: [15, 14, 13, 12, 10, 8],
    },
    [],
  );
  assert.deepEqual(fighter.weapon_prof, ["simples", "marciais"]);
  assert.deepEqual(fighter.armor_prof, ["leve", "media", "pesada", "escudo"]);
  const elf = buildFromChoices(
    {
      raceId: "elf",
      subraceId: "high-elf",
      classId: "wizard",
      level: 1,
      abilities: [8, 15, 13, 14, 12, 10],
    },
    ["fire-bolt"],
  );
  assert.ok(
    elf.weapon_prof.includes("longsword") && elf.weapon_prof.includes("dagger"),
  );
  assert.equal(elf.spell_ability, 3);
  const druid = buildFromChoices(
    {
      raceId: "human",
      classId: "druid",
      level: 1,
      abilities: [15, 14, 13, 12, 10, 8],
    },
    ["druidcraft"],
  );
  assert.deepEqual(
    druid.armor_prof,
    ["leve", "media", "escudo"],
    "(não de metal) conta igual",
  );
  assert.ok(
    druid.spells_known.includes("goodberry"),
    "quem prepara leva a lista do círculo",
  );
  assert.equal(
    buildFromChoices(
      {
        raceId: "human",
        classId: "monk",
        level: 1,
        abilities: [15, 14, 13, 12, 10, 8],
      },
      [],
    ).ac_formula,
    "monge",
  );
  for (const [id] of weaponOptions.slice(2))
    assert.ok(
      srdItems.some((i) => i.effects.srd_id === id),
      id,
    );
});

test("ficha antiga vira ficha montada: texto, classe e nível", () => {
  const char = {
    id: "x",
    owner_id: "u",
    name: "Lyra",
    ancestry: "Anão da Colina",
    class_name: "Clérigo",
    subclass: "Domínio da Vida",
    background: "Acólito",
    level: 3,
    abilities: [14, 8, 15, 10, 16, 12],
    sheet_details: {
      skills: "Intuição, Religião (especialista), anotação +2",
      saving_throws: "Sabedoria, CAR",
      spells: "Chama Sagrada, Bênção; Curar Ferimentos\nMagia inventada",
    },
  };
  const g = guideOf(char);
  assert.deepEqual(
    [g.classId, g.subclassId, g.raceId, g.backgroundId],
    ["cleric", "life", "dwarf", "acolyte"],
  );
  const b = defaultBuild(char, g);
  assert.equal(buildProblem(b), null);
  assert.deepEqual(b.saves, [4, 5]);
  assert.deepEqual(b.skills, { Intuição: "proficient", Religião: "expert" });
  assert.deepEqual(grantedProficiencies(g).armor, [
    "leve",
    "media",
    "escudo",
    "pesada",
  ]);
  assert.ok(b.spells_known.includes("sacred-flame"));
  assert.ok(
    b.spells_known.includes("spiritual-weapon"),
    "lista do clérigo até o 2º círculo",
  );
  assert.deepEqual(
    spellsFromText("Raio de fogo, Fire Bolt, mísseis mágicos (1º)", "wizard"),
    ["fire-bolt", "magic-missile"],
  );
  // Subir de nível acompanha a tabela.
  const bard = { ...char, class_name: "Bardo", subclass: "", level: 2 };
  assert.equal(syncBuild({}, guideOf(bard)).half_prof, true);
  assert.deepEqual(
    syncBuild(
      { saves: [1, 5] },
      guideOf({ ...char, class_name: "Ladino", level: 15 }),
    ).saves,
    [1, 3, 4, 5],
  );
});

test("modo de teste: build_save e play_save como o servidor", async () => {
  const db = mock("c22_player");
  const features = (await db.rpc("guild_features")).data;
  assert.equal(features.sheet_build, true);
  const before = await char(db, "mock-char-2");
  assert.deepEqual(before.sheet_build, {});
  assert.equal(
    await call(db, "guild_sheet", "build_save", {
      character_id: "mock-char-2",
      build: { cor: 1 },
    }),
    "Campo desconhecido na ficha: cor",
  );
  assert.equal(
    await call(db, "guild_sheet", "build_save", {
      character_id: "mock-char-2",
      build: { saves: [4, 5] },
      expected: { saves: [0] },
    }),
    "A ficha mudou enquanto você editava. Abra de novo para ver a versão atual.",
  );
  const ok = await call(db, "guild_sheet", "build_save", {
    character_id: "mock-char-2",
    build: {
      saves: [4, 5],
      spell_ability: 4,
      spells_known: ["bless", "cure-wounds", "sacred-flame"],
    },
    expected: {},
  });
  assert.equal(ok.ok, true);
  let c = await char(db, "mock-char-2");
  assert.equal(c.sheet_review, "pending");
  assert.deepEqual(c.sheet_build.saves, [4, 5]);
  assert.equal(
    await call(db, "guild_sheet", "play_save", {
      character_id: "mock-char-2",
      play: { prepared: ["fireball"] },
    }),
    "Só prepara magia da ficha: fireball não está nela",
  );
  assert.equal(
    (
      await call(db, "guild_sheet", "play_save", {
        character_id: "mock-char-2",
        play: {
          prepared: ["bless", "cure-wounds"],
          slots_used: [1, 0, 0, 0, 0, 0, 0, 0, 0],
        },
      })
    ).ok,
    true,
  );
  // Tirar uma magia da ficha desprepara.
  await call(db, "guild_sheet", "build_save", {
    character_id: "mock-char-2",
    build: {
      saves: [4, 5],
      spell_ability: 4,
      spells_known: ["cure-wounds", "sacred-flame"],
    },
  });
  c = await char(db, "mock-char-2");
  assert.deepEqual(c.sheet_play.prepared, ["cure-wounds"]);
  assert.equal(
    await call(db, "guild_sheet", "build_save", {
      character_id: "mock-char-x",
      build: {},
    }),
    "Personagem não encontrado",
  );
  // Sem a migração: nem coluna nem interruptor.
  const old = mock("c22_no_migration");
  assert.equal((await old.rpc("guild_features")).data.sheet_build, undefined);
  assert.equal((await char(old, "mock-char-1")).sheet_build, undefined);
});

test("a ficha do jogador continua a mesma para a mesa virtual", () => {
  for (const f of readdirSync(new URL("../src/features/vtt/", import.meta.url)))
    assert.doesNotMatch(
      readFileSync(
        new URL("../src/features/vtt/" + f, import.meta.url),
        "utf8",
      ),
      /sheet_build|sheet_play/,
      f,
    );
  assert.match(migration, /lock_timeout='3s'/);
  assert.doesNotMatch(migration, /^\s*(begin|commit)\s*;/im);
});
