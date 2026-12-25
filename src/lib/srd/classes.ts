import { term, type Term } from "./glossary.ts";
import type { AbilityIndex, Feature, Scale, SrdClass } from "./types.ts";
import {
  CAR,
  CON,
  DES,
  FOR,
  INT,
  SAB,
  anySkill,
  artisanTools,
  feature as f,
  instruments,
  terms,
} from "./common.ts";
const usualIncreases = [4, 8, 12, 16, 19];
const increases = (levels: number[]): Feature[] =>
  levels.map((level) =>
    f(
      level,
      "Ability Score Improvement",
      "Soma 2 em um atributo ou 1 em dois, até o máximo de 20.",
    ),
  );
/** Mesma melhoria em vários níveis. */
const each = (levels: number[], en: Term, summary: string) =>
  levels.map((level) => f(level, en, summary));
/** Coluna de tabela a partir de [quantos níveis, valor]. */
const scale = (en: Term, ...runs: [number, string][]): Scale => ({
  en,
  name: term(en),
  values: runs.flatMap(([count, value]) => Array<string>(count).fill(value)),
});
const sortByLevel = (list: Feature[]) =>
  [...list].sort((a, b) => a.level - b.level);
const extraAttack = f(5, "Extra Attack", "Ataca duas vezes na ação de Atacar.");
const evasion = f(
  7,
  "Evasion",
  "Em resistência de Destreza para metade do dano, não sofre nada se passar e só metade se falhar.",
);
const landsStride = (level: number) =>
  f(
    level,
    "Land’s Stride",
    "Terreno difícil comum e plantas não o atrasam, e resiste com vantagem a plantas mágicas que prendem.",
  );
const styles = (list: string) =>
  "Escolhe um estilo: " + list + ". Não pode repetir.";
type Input = Omit<SrdClass, "abilityIncreaseLevels"> & {
  abilityIncreaseLevels?: number[];
};
function srdClass(input: Input): SrdClass {
  const levels = input.abilityIncreaseLevels ?? usualIncreases;
  return {
    ...input,
    abilityIncreaseLevels: levels,
    features: sortByLevel([...input.features, ...increases(levels)]),
    subclasses: input.subclasses.map((s) => ({
      ...s,
      features: sortByLevel(s.features),
    })),
  };
}
const saves = (a: AbilityIndex, b: AbilityIndex): AbilityIndex[] => [a, b];
export const classes: SrdClass[] = [
  srdClass({
    // PDF p. 8 a 10
    id: "barbarian",
    name: term("Barbarian"),
    page: 8,
    hitDie: 12,
    hpFixed: 7,
    savingThrows: saves(FOR, CON),
    skillChoice: {
      count: 2,
      options: terms(
        "Animal Handling",
        "Athletics",
        "Intimidation",
        "Nature",
        "Perception",
        "Survival",
      ),
    },
    armor: terms("Light armor", "Medium armor", "Shields"),
    weapons: terms("Simple weapons", "Martial weapons"),
    tools: [],
    subclassLevel: 3,
    subclassLabel: term("Primal Path"),
    features: [
      f(
        1,
        "Rage",
        "Com uma ação bônus, por 1 minuto, bate mais forte e resiste a dano de corte, perfuração e impacto.",
      ),
      f(
        1,
        "Unarmored Defense",
        "Sem armadura, a CA é 10 + Destreza + Constituição; pode usar escudo.",
      ),
      f(
        2,
        "Reckless Attack",
        "Ataca com Força com vantagem, mas também é atacado com vantagem até o próximo turno.",
      ),
      f(
        2,
        "Danger Sense",
        "Vantagem em resistências de Destreza contra efeitos que consegue ver.",
      ),
      f(
        3,
        "Primal Path",
        "Escolhe o caminho que dá características nos níveis 3, 6, 10 e 14.",
      ),
      extraAttack,
      f(5, "Fast Movement", "Anda 3 m a mais quando não usa armadura pesada."),
      f(
        7,
        "Feral Instinct",
        "Vantagem na iniciativa e, surpreso, age normalmente se entrar em fúria primeiro.",
      ),
      f(9, "Brutal Critical", "No crítico corpo a corpo, rola 1 dado extra."),
      f(13, "Brutal Critical", "Passa a rolar 2 dados extras no crítico."),
      f(17, "Brutal Critical", "Passa a rolar 3 dados extras no crítico."),
      f(
        11,
        "Relentless Rage",
        "Em fúria, ao cair a 0 PV, testa Constituição (CD 10, mais 5 a cada uso) para ficar com 1.",
      ),
      f(
        15,
        "Persistent Rage",
        "A fúria só acaba antes da hora se desmaiar ou decidir encerrá-la.",
      ),
      f(
        18,
        "Indomitable Might",
        "Em testes de Força, o total nunca fica abaixo do seu valor de Força.",
      ),
      f(
        20,
        "Primal Champion",
        "Força e Constituição sobem 4, com novo máximo de 24.",
      ),
    ],
    scales: [
      scale(
        "Rages",
        [2, "2"],
        [3, "3"],
        [6, "4"],
        [5, "5"],
        [3, "6"],
        [1, "ilimitado"],
      ),
      scale("Rage Damage", [8, "+2"], [7, "+3"], [5, "+4"]),
    ],
    subclasses: [
      {
        // PDF p. 9 e 10
        id: "berserker",
        name: term("Path of the Berserker"),
        page: 9,
        features: [
          f(
            3,
            "Frenzy",
            "Em fúria, ataca corpo a corpo também com a ação bônus, ao custo de 1 nível de exaustão no fim.",
          ),
          f(
            6,
            "Mindless Rage",
            "Em fúria, não pode ser enfeitiçado nem amedrontado.",
          ),
          f(
            10,
            "Intimidating Presence",
            "Com uma ação, amedronta uma criatura a até 9 m que falhar em Sabedoria.",
          ),
          f(
            14,
            "Retaliation",
            "Ao sofrer dano de alguém a até 1,5 m, revida com a reação.",
          ),
        ],
      },
    ],
  }),
  srdClass({
    // PDF p. 11 a 14
    id: "bard",
    name: term("Bard"),
    page: 11,
    hitDie: 8,
    hpFixed: 5,
    savingThrows: saves(DES, CAR),
    skillChoice: { count: 3, options: anySkill },
    armor: terms("Light armor"),
    weapons: terms(
      "Simple weapons",
      "Hand crossbow",
      "Longsword",
      "Rapier",
      "Shortsword",
    ),
    tools: [],
    toolChoice: { count: 3, options: instruments },
    expertiseLevels: [3, 10],
    subclassLevel: 3,
    subclassLabel: term("Bard College"),
    spellcasting: { level: 1, ability: CAR },
    features: [
      f(1, "Spellcasting", "Lança magias de bardo com Carisma."),
      f(
        1,
        "Bardic Inspiration",
        "Com uma ação bônus, dá a um aliado um d6 para somar a uma rolagem.",
      ),
      f(5, "Bardic Inspiration", "O dado de inspiração vira d8."),
      f(10, "Bardic Inspiration", "O dado de inspiração vira d10."),
      f(15, "Bardic Inspiration", "O dado de inspiração vira d12."),
      f(
        2,
        "Jack of All Trades",
        "Soma metade da proficiência, para baixo, em testes de atributo sem proficiência.",
      ),
      f(
        2,
        "Song of Rest",
        "No descanso curto, quem gastar dados de vida ouvindo você recupera mais 1d6 PV.",
      ),
      f(9, "Song of Rest", "A cura extra vira 1d8."),
      f(13, "Song of Rest", "A cura extra vira 1d10."),
      f(17, "Song of Rest", "A cura extra vira 1d12."),
      f(
        3,
        "Bard College",
        "Escolhe o colégio que dá características nos níveis 3, 6 e 14.",
      ),
      f(3, "Expertise", "Dobra a proficiência em duas perícias treinadas."),
      f(10, "Expertise", "Dobra a proficiência em mais duas perícias."),
      f(
        5,
        "Font of Inspiration",
        "Recupera as inspirações também no descanso curto.",
      ),
      f(
        6,
        "Countercharm",
        "Com uma ação, dá a aliados a até 9 m vantagem contra medo e encantamento.",
      ),
      ...each(
        [10, 14, 18],
        "Magical Secrets",
        "Aprende duas magias de qualquer classe.",
      ),
      f(
        20,
        "Superior Inspiration",
        "Ao rolar iniciativa sem inspirações, recupera uma.",
      ),
    ],
    scales: [],
    subclasses: [
      {
        // PDF p. 13 e 14
        id: "lore",
        name: term("College of Lore"),
        page: 13,
        skillChoice: { count: 3, options: anySkill },
        features: [
          f(3, "Bonus Proficiencies", "Treina mais três perícias à escolha."),
          f(
            3,
            "Cutting Words",
            "Com a reação, gasta uma inspiração para reduzir ataque, teste ou dano de uma criatura.",
          ),
          f(
            6,
            "Additional Magical Secrets",
            "Aprende duas magias de qualquer classe, fora do limite de conhecidas.",
          ),
          f(
            14,
            "Peerless Skill",
            "Pode gastar uma inspiração para somá-la ao próprio teste de atributo.",
          ),
        ],
      },
    ],
  }),
  srdClass({
    // PDF p. 15 a 18
    id: "cleric",
    name: term("Cleric"),
    page: 15,
    hitDie: 8,
    hpFixed: 5,
    savingThrows: saves(SAB, CAR),
    skillChoice: {
      count: 2,
      options: terms(
        "History",
        "Insight",
        "Medicine",
        "Persuasion",
        "Religion",
      ),
    },
    armor: terms("Light armor", "Medium armor", "Shields"),
    weapons: terms("Simple weapons"),
    tools: [],
    subclassLevel: 1,
    subclassLabel: term("Divine Domain"),
    spellcasting: { level: 1, ability: SAB },
    features: [
      f(1, "Spellcasting", "Prepara e lança magias de clérigo com Sabedoria."),
      f(
        1,
        "Divine Domain",
        "Escolhe o domínio que dá características nos níveis 1, 2, 6, 8 e 17.",
      ),
      f(
        2,
        "Channel Divinity",
        "Uma vez por descanso, expulsa mortos-vivos ou usa o efeito do seu domínio.",
      ),
      f(6, "Channel Divinity", "Passa a ter dois usos por descanso."),
      f(18, "Channel Divinity", "Passa a ter três usos por descanso."),
      f(
        5,
        "Destroy Undead",
        "Ao expulsar, destrói mortos-vivos de ND 1/2 ou menor que falharem.",
      ),
      f(8, "Destroy Undead", "Passa a destruir os de ND 1 ou menor."),
      f(11, "Destroy Undead", "Passa a destruir os de ND 2 ou menor."),
      f(14, "Destroy Undead", "Passa a destruir os de ND 3 ou menor."),
      f(17, "Destroy Undead", "Passa a destruir os de ND 4 ou menor."),
      f(
        10,
        "Divine Intervention",
        "Pede ajuda à divindade, que atende se o d100 for igual ou menor que seu nível.",
      ),
      f(20, "Divine Intervention", "O pedido de ajuda sempre funciona."),
    ],
    scales: [],
    subclasses: [
      {
        // PDF p. 17 e 18
        id: "life",
        name: term("Life Domain"),
        page: 17,
        armor: terms("Heavy armor"),
        features: [
          f(
            1,
            "Domain Spells",
            "Tem magias do domínio sempre preparadas, fora do limite diário.",
          ),
          ...each(
            [3, 5, 7, 9],
            "Domain Spells",
            "Ganha mais duas magias do domínio.",
          ),
          f(1, "Bonus Proficiency", "Sabe usar armaduras pesadas."),
          f(
            1,
            "Disciple of Life",
            "Suas magias de cura recuperam mais 2 PV + o nível da magia.",
          ),
          f(
            2,
            "Preserve Life",
            "Reparte a até 9 m uma cura de 5 PV por nível, até metade dos PV de cada um.",
          ),
          f(
            6,
            "Blessed Healer",
            "Ao curar outra pessoa com magia, recupera 2 PV + o nível da magia.",
          ),
          f(
            8,
            "Divine Strike",
            "Uma vez por turno, o ataque com arma causa mais 1d8 de dano radiante.",
          ),
          f(14, "Divine Strike", "O dano extra sobe para 2d8."),
          f(
            17,
            "Supreme Healing",
            "Suas magias de cura usam o valor máximo dos dados.",
          ),
        ],
      },
    ],
  }),
  srdClass({
    // PDF p. 19 a 23
    id: "druid",
    name: term("Druid"),
    page: 19,
    hitDie: 8,
    hpFixed: 5,
    savingThrows: saves(INT, SAB),
    skillChoice: {
      count: 2,
      options: terms(
        "Arcana",
        "Animal Handling",
        "Insight",
        "Medicine",
        "Nature",
        "Perception",
        "Religion",
        "Survival",
      ),
    },
    armor: [
      term("Light armor") + " (não de metal)",
      term("Medium armor") + " (não de metal)",
      term("Shields") + " (não de metal)",
    ],
    weapons: terms(
      "Club",
      "Dagger",
      "Dart",
      "Javelin",
      "Mace",
      "Quarterstaff",
      "Scimitar",
      "Sickle",
      "Sling",
      "Spear",
    ),
    tools: terms("Herbalism kit"),
    languages: terms("Druidic"),
    subclassLevel: 2,
    subclassLabel: term("Druid Circle"),
    spellcasting: { level: 1, ability: SAB },
    features: [
      f(
        1,
        "Druidic",
        "Fala a língua secreta dos druidas e deixa mensagens escondidas nela.",
      ),
      f(1, "Spellcasting", "Prepara e lança magias de druida com Sabedoria."),
      f(
        2,
        "Wild Shape",
        "Duas vezes por descanso, vira uma fera de ND até 1/4 que não voe nem nade.",
      ),
      f(4, "Wild Shape", "Vira feras de ND até 1/2 que não voem."),
      f(8, "Wild Shape", "Vira feras de ND até 1, inclusive as que voam."),
      f(
        2,
        "Druid Circle",
        "Escolhe o círculo que dá características nos níveis 2, 6, 10 e 14.",
      ),
      f(18, "Timeless Body", "Envelhece só 1 ano a cada 10 que passam."),
      f(
        18,
        "Beast Spells",
        "Lança muitas das suas magias de druida mesmo em forma de fera.",
      ),
      f(
        20,
        "Archdruid",
        "Usa Forma Selvagem sem limite e dispensa a maioria dos componentes das magias.",
      ),
    ],
    scales: [],
    subclasses: [
      {
        // PDF p. 21 e 22
        id: "land",
        name: term("Circle of the Land"),
        page: 21,
        features: [
          f(2, "Bonus Cantrip", "Aprende mais um truque de druida."),
          f(
            2,
            "Natural Recovery",
            "Uma vez por descanso longo, um descanso curto devolve parte dos espaços de magia.",
          ),
          f(
            3,
            "Circle Spells",
            "Escolhe um terreno e tem as magias dele sempre preparadas.",
          ),
          ...each(
            [5, 7, 9],
            "Circle Spells",
            "Ganha mais duas magias do seu terreno.",
          ),
          landsStride(6),
          f(
            10,
            "Nature’s Ward",
            "Imune a veneno e doença, e elementais e fadas não o enfeitiçam nem amedrontam.",
          ),
          f(
            14,
            "Nature’s Sanctuary",
            "Feras e plantas precisam passar em Sabedoria para atacar você.",
          ),
        ],
      },
    ],
  }),
  srdClass({
    // PDF p. 24 e 25
    id: "fighter",
    name: term("Fighter"),
    page: 24,
    hitDie: 10,
    hpFixed: 6,
    savingThrows: saves(FOR, CON),
    skillChoice: {
      count: 2,
      options: terms(
        "Acrobatics",
        "Animal Handling",
        "Athletics",
        "History",
        "Insight",
        "Intimidation",
        "Perception",
        "Survival",
      ),
    },
    armor: terms("Light armor", "Medium armor", "Heavy armor", "Shields"),
    weapons: terms("Simple weapons", "Martial weapons"),
    tools: [],
    abilityIncreaseLevels: [4, 6, 8, 12, 14, 16, 19],
    subclassLevel: 3,
    subclassLabel: term("Martial Archetype"),
    features: [
      f(
        1,
        "Fighting Style",
        styles(
          "arquearia, defesa, duelo, armas grandes, proteção ou duas armas",
        ),
      ),
      f(
        1,
        "Second Wind",
        "Com uma ação bônus, recupera 1d10 PV + seu nível; volta em descanso curto ou longo.",
      ),
      f(
        2,
        "Action Surge",
        "Uma vez por descanso curto ou longo, ganha uma ação extra no turno.",
      ),
      f(17, "Action Surge", "Passa a ter dois usos entre descansos."),
      f(
        3,
        "Martial Archetype",
        "Escolhe o arquétipo que dá características nos níveis 3, 7, 10, 15 e 18.",
      ),
      extraAttack,
      f(11, "Extra Attack", "Passa a atacar três vezes."),
      f(20, "Extra Attack", "Passa a atacar quatro vezes."),
      f(
        9,
        "Indomitable",
        "Uma vez por descanso longo, rola de novo uma resistência que falhou.",
      ),
      f(13, "Indomitable", "Passa a ter dois usos por descanso longo."),
      f(17, "Indomitable", "Passa a ter três usos por descanso longo."),
    ],
    scales: [],
    subclasses: [
      {
        // PDF p. 25
        id: "champion",
        name: term("Champion"),
        page: 25,
        features: [
          f(
            3,
            "Improved Critical",
            "Ataques com arma são críticos com 19 ou 20.",
          ),
          f(
            7,
            "Remarkable Athlete",
            "Soma metade da proficiência, para cima, em testes de Força, Destreza e Constituição sem ela.",
          ),
          f(
            10,
            "Additional Fighting Style",
            "Escolhe um segundo estilo de luta.",
          ),
          f(
            15,
            "Superior Critical",
            "Ataques com arma são críticos de 18 a 20.",
          ),
          f(
            18,
            "Survivor",
            "Com metade dos PV ou menos, recupera 5 PV + Constituição a cada turno.",
          ),
        ],
      },
    ],
  }),
  srdClass({
    // PDF p. 26 a 29
    id: "monk",
    name: term("Monk"),
    page: 26,
    hitDie: 8,
    hpFixed: 5,
    savingThrows: saves(FOR, DES),
    skillChoice: {
      count: 2,
      options: terms(
        "Acrobatics",
        "Athletics",
        "History",
        "Insight",
        "Religion",
        "Stealth",
      ),
    },
    armor: [],
    weapons: terms("Simple weapons", "Shortsword"),
    tools: [],
    toolChoice: { count: 1, options: [...artisanTools, ...instruments] },
    subclassLevel: 3,
    subclassLabel: term("Monastic Tradition"),
    features: [
      f(
        1,
        "Unarmored Defense",
        "Sem armadura nem escudo, a CA é 10 + Destreza + Sabedoria.",
      ),
      f(
        1,
        "Martial Arts",
        "Luta desarmado e com armas de monge usando Destreza, e golpeia de novo com a ação bônus.",
      ),
      f(
        2,
        "Ki",
        "Gasta pontos de ki em rajada de golpes, defesa paciente ou passo do vento.",
      ),
      f(
        2,
        "Unarmored Movement",
        "Anda 3 m a mais sem armadura nem escudo; o bônus cresce com o nível.",
      ),
      f(
        9,
        "Unarmored Movement",
        "Corre por paredes e sobre líquidos durante o próprio turno.",
      ),
      f(
        3,
        "Monastic Tradition",
        "Escolhe a tradição que dá características nos níveis 3, 6, 11 e 17.",
      ),
      f(
        3,
        "Deflect Missiles",
        "Com a reação, reduz o dano de um projétil e pode devolvê-lo por 1 ki.",
      ),
      f(
        4,
        "Slow Fall",
        "Com a reação, reduz o dano de queda em cinco vezes seu nível.",
      ),
      extraAttack,
      f(
        5,
        "Stunning Strike",
        "Ao acertar corpo a corpo, gasta 1 ki para atordoar quem falhar em Constituição.",
      ),
      f(
        6,
        "Ki-Empowered Strikes",
        "Golpes desarmados contam como mágicos contra resistências e imunidades.",
      ),
      evasion,
      f(
        7,
        "Stillness of Mind",
        "Com uma ação, encerra em si um efeito de medo ou encantamento.",
      ),
      f(10, "Purity of Body", "Fica imune a doença e veneno."),
      f(
        13,
        "Tongue of the Sun and Moon",
        "Entende todo idioma falado e é entendido por quem fale algum.",
      ),
      f(
        14,
        "Diamond Soul",
        "Fica treinado em todas as resistências e pode repetir uma falha por 1 ki.",
      ),
      f(
        15,
        "Timeless Body",
        "Não sofre com a velhice e dispensa comida e água.",
      ),
      f(
        18,
        "Empty Body",
        "Por 4 ki, fica invisível e resistente por 1 minuto; por 8, lança projeção astral.",
      ),
      f(20, "Perfect Self", "Ao rolar iniciativa sem ki, recupera 4 pontos."),
    ],
    scales: [
      scale("Martial Arts", [4, "1d4"], [6, "1d6"], [6, "1d8"], [4, "1d10"]),
      {
        en: "Ki Points",
        name: term("Ki Points"),
        values: Array.from({ length: 20 }, (_, i) => (i ? String(i + 1) : "—")),
      },
    ],
    subclasses: [
      {
        // PDF p. 28 e 29
        id: "open-hand",
        name: term("Way of the Open Hand"),
        page: 28,
        features: [
          f(
            3,
            "Open Hand Technique",
            "Sua rajada de golpes pode derrubar, empurrar até 4,5 m ou tirar a reação do alvo.",
          ),
          f(
            6,
            "Wholeness of Body",
            "Uma vez por descanso longo, recupera três vezes seu nível em PV.",
          ),
          f(
            11,
            "Tranquility",
            "Após o descanso longo, fica sob o efeito de santuário até o próximo.",
          ),
          f(
            17,
            "Quivering Palm",
            "Por 3 ki, planta vibrações que levam a 0 PV ou causam 10d10 de dano necrótico.",
          ),
        ],
      },
    ],
  }),
  srdClass({
    // PDF p. 30 a 34
    id: "paladin",
    name: term("Paladin"),
    page: 30,
    hitDie: 10,
    hpFixed: 6,
    savingThrows: saves(SAB, CAR),
    skillChoice: {
      count: 2,
      options: terms(
        "Athletics",
        "Insight",
        "Intimidation",
        "Medicine",
        "Persuasion",
        "Religion",
      ),
    },
    armor: terms("Light armor", "Medium armor", "Heavy armor", "Shields"),
    weapons: terms("Simple weapons", "Martial weapons"),
    tools: [],
    subclassLevel: 3,
    subclassLabel: term("Sacred Oath"),
    spellcasting: { level: 2, ability: CAR },
    features: [
      f(
        1,
        "Divine Sense",
        "Com uma ação, percebe celestiais, ínferos e mortos-vivos a até 18 m.",
      ),
      f(
        1,
        "Lay on Hands",
        "Tem uma reserva de cura de 5 PV por nível, que também trata doença e veneno.",
      ),
      f(
        2,
        "Fighting Style",
        styles("defesa, duelo, armas grandes ou proteção"),
      ),
      f(2, "Spellcasting", "Prepara e lança magias de paladino com Carisma."),
      f(
        2,
        "Divine Smite",
        "Ao acertar corpo a corpo, gasta um espaço de magia para causar dano radiante extra.",
      ),
      f(3, "Divine Health", "Fica imune a doenças."),
      f(
        3,
        "Sacred Oath",
        "Faz o juramento que dá características nos níveis 3, 7, 15 e 20.",
      ),
      extraAttack,
      f(
        6,
        "Aura of Protection",
        "Você e aliados a até 3 m somam seu Carisma (mínimo +1) às resistências.",
      ),
      f(
        10,
        "Aura of Courage",
        "Você e aliados a até 3 m não podem ser amedrontados.",
      ),
      f(
        11,
        "Improved Divine Smite",
        "Todo acerto corpo a corpo com arma causa mais 1d8 de dano radiante.",
      ),
      f(
        14,
        "Cleansing Touch",
        "Com uma ação, encerra uma magia em si ou em alguém que aceite o toque.",
      ),
      f(18, "Aura improvements", "Suas auras passam a alcançar 9 m."),
    ],
    scales: [],
    subclasses: [
      {
        // PDF p. 32 e 33
        id: "devotion",
        name: term("Oath of Devotion"),
        page: 32,
        features: [
          f(
            3,
            "Oath Spells",
            "Tem magias do juramento sempre preparadas, fora do limite diário.",
          ),
          ...each(
            [5, 9, 13, 17],
            "Oath Spells",
            "Ganha mais duas magias do juramento.",
          ),
          f(
            3,
            "Channel Divinity",
            "Uma vez por descanso, consagra a arma com seu Carisma ou expulsa ínferos e mortos-vivos.",
          ),
          f(
            7,
            "Aura of Devotion",
            "Você e aliados a até 3 m não podem ser enfeitiçados.",
          ),
          f(
            15,
            "Purity of Spirit",
            "Fica sempre sob proteção contra o bem e o mal.",
          ),
          f(
            20,
            "Holy Nimbus",
            "Uma vez por descanso longo, brilha por 1 minuto e causa 10 de dano radiante a inimigos na luz.",
          ),
        ],
      },
    ],
  }),
  srdClass({
    // PDF p. 35 a 38
    id: "ranger",
    name: term("Ranger"),
    page: 35,
    hitDie: 10,
    hpFixed: 6,
    savingThrows: saves(FOR, DES),
    skillChoice: {
      count: 3,
      options: terms(
        "Animal Handling",
        "Athletics",
        "Insight",
        "Investigation",
        "Nature",
        "Perception",
        "Stealth",
        "Survival",
      ),
    },
    armor: terms("Light armor", "Medium armor", "Shields"),
    weapons: terms("Simple weapons", "Martial weapons"),
    tools: [],
    subclassLevel: 3,
    subclassLabel: term("Ranger Archetype"),
    spellcasting: { level: 2, ability: SAB },
    features: [
      f(
        1,
        "Favored Enemy",
        "Rastreia e conhece melhor um tipo de inimigo e pode aprender um idioma dele.",
      ),
      ...each(
        [6, 14],
        "Favored Enemy",
        "Escolhe mais um inimigo favorito e pode aprender um idioma dele.",
      ),
      f(
        1,
        "Natural Explorer",
        "Escolhe um terreno em que viaja melhor e dobra a proficiência nas perícias treinadas.",
      ),
      ...each([6, 10], "Natural Explorer", "Escolhe mais um terreno favorito."),
      f(2, "Fighting Style", styles("arquearia, defesa, duelo ou duas armas")),
      f(2, "Spellcasting", "Lança magias de patrulheiro com Sabedoria."),
      f(
        3,
        "Ranger Archetype",
        "Escolhe o arquétipo que dá características nos níveis 3, 7, 11 e 15.",
      ),
      f(
        3,
        "Primeval Awareness",
        "Gasta um espaço de magia para sentir se há criaturas sobrenaturais na região.",
      ),
      extraAttack,
      landsStride(8),
      f(
        10,
        "Hide in Plain Sight",
        "Camuflado e parado, soma 10 em Furtividade.",
      ),
      f(
        14,
        "Vanish",
        "Esconde-se com a ação bônus e só é rastreado por magia.",
      ),
      f(
        18,
        "Feral Senses",
        "Ataca sem desvantagem quem não vê e percebe invisíveis a até 9 m.",
      ),
      f(
        20,
        "Foe Slayer",
        "Uma vez por turno, soma Sabedoria ao ataque ou ao dano contra inimigo favorito.",
      ),
    ],
    scales: [],
    subclasses: [
      {
        // PDF p. 37 e 38
        id: "hunter",
        name: term("Hunter"),
        page: 37,
        features: [
          f(
            3,
            "Hunter’s Prey",
            "Escolhe entre ferir mais quem já está ferido, revidar em gigantes ou atacar dois vizinhos.",
          ),
          f(
            7,
            "Defensive Tactics",
            "Escolhe entre escapar da horda, defender-se de ataques seguidos ou resistir ao medo.",
          ),
          f(
            11,
            "Multiattack",
            "Escolhe entre atirar em todos numa área ou golpear todos à sua volta.",
          ),
          f(
            15,
            "Superior Hunter’s Defense",
            "Escolhe entre evasão, desviar o golpe errado para outro ou reduzir dano à metade.",
          ),
        ],
      },
    ],
  }),
  srdClass({
    // PDF p. 39 a 41
    id: "rogue",
    name: term("Rogue"),
    page: 39,
    hitDie: 8,
    hpFixed: 5,
    savingThrows: saves(DES, INT),
    skillChoice: {
      count: 4,
      options: terms(
        "Acrobatics",
        "Athletics",
        "Deception",
        "Insight",
        "Intimidation",
        "Investigation",
        "Perception",
        "Performance",
        "Persuasion",
        "Sleight of Hand",
        "Stealth",
      ),
    },
    armor: terms("Light armor"),
    weapons: terms(
      "Simple weapons",
      "Hand crossbow",
      "Longsword",
      "Rapier",
      "Shortsword",
    ),
    tools: terms("Thieves’ tools"),
    languages: terms("Thieves’ Cant"),
    // Um aumento a mais que o comum, no nível 10 (p. 40).
    abilityIncreaseLevels: [4, 8, 10, 12, 16, 19],
    expertiseLevels: [1, 6],
    subclassLevel: 3,
    subclassLabel: term("Roguish Archetype"),
    features: [
      f(
        1,
        "Expertise",
        "Dobra a proficiência em duas perícias, ou em uma e nas ferramentas de ladrão.",
      ),
      f(6, "Expertise", "Dobra a proficiência em mais duas escolhas."),
      f(
        1,
        "Sneak Attack",
        "Uma vez por turno, causa dano extra com vantagem ou com um aliado junto ao alvo.",
      ),
      f(
        1,
        "Thieves’ Cant",
        "Entende e passa mensagens escondidas na gíria e nos sinais dos ladrões.",
      ),
      f(
        2,
        "Cunning Action",
        "Com a ação bônus, corre, desengaja ou se esconde.",
      ),
      f(
        3,
        "Roguish Archetype",
        "Escolhe o arquétipo que dá características nos níveis 3, 9, 13 e 17.",
      ),
      f(
        5,
        "Uncanny Dodge",
        "Com a reação, reduz à metade o dano de um ataque que o acertou.",
      ),
      evasion,
      f(
        11,
        "Reliable Talent",
        "Em testes com proficiência, um d20 de 9 ou menos vale 10.",
      ),
      f(
        14,
        "Blindsense",
        "Se puder ouvir, percebe quem está escondido ou invisível a até 3 m.",
      ),
      f(15, "Slippery Mind", "Fica treinado em resistências de Sabedoria."),
      f(
        18,
        "Elusive",
        "Ninguém ataca você com vantagem enquanto não estiver incapacitado.",
      ),
      f(
        20,
        "Stroke of Luck",
        "Uma vez por descanso, transforma um erro em acerto ou um teste falho em 20 no dado.",
      ),
    ],
    scales: [
      {
        en: "Sneak Attack",
        name: term("Sneak Attack"),
        values: Array.from(
          { length: 20 },
          (_, i) => Math.ceil((i + 1) / 2) + "d6",
        ),
      },
    ],
    subclasses: [
      {
        // PDF p. 40 e 41
        id: "thief",
        name: term("Thief"),
        page: 40,
        features: [
          f(
            3,
            "Fast Hands",
            "Com a Ação Ardilosa, usa prestidigitação, ferramentas de ladrão ou um objeto.",
          ),
          f(
            3,
            "Second-Story Work",
            "Escala sem gastar movimento extra e salta mais longe na corrida.",
          ),
          f(
            9,
            "Supreme Sneak",
            "Vantagem em Furtividade se andar até metade do deslocamento.",
          ),
          f(
            13,
            "Use Magic Device",
            "Ignora exigências de classe, raça e nível para usar itens mágicos.",
          ),
          f(
            17,
            "Thief’s Reflexes",
            "Age duas vezes na primeira rodada, a segunda com iniciativa 10 menor.",
          ),
        ],
      },
    ],
  }),
  srdClass({
    // PDF p. 42 a 45
    id: "sorcerer",
    name: term("Sorcerer"),
    page: 42,
    hitDie: 6,
    hpFixed: 4,
    savingThrows: saves(CON, CAR),
    skillChoice: {
      count: 2,
      options: terms(
        "Arcana",
        "Deception",
        "Insight",
        "Intimidation",
        "Persuasion",
        "Religion",
      ),
    },
    armor: [],
    weapons: terms("Dagger", "Dart", "Sling", "Quarterstaff", "Light crossbow"),
    tools: [],
    subclassLevel: 1,
    subclassLabel: term("Sorcerous Origin"),
    spellcasting: { level: 1, ability: CAR },
    features: [
      f(1, "Spellcasting", "Lança magias de feiticeiro com Carisma."),
      f(
        1,
        "Sorcerous Origin",
        "Escolhe a origem que dá características nos níveis 1, 6, 14 e 18.",
      ),
      f(
        2,
        "Font of Magic",
        "Ganha pontos de feitiçaria, que troca por espaços de magia e vice-versa.",
      ),
      f(3, "Metamagic", "Escolhe duas formas de alterar suas magias."),
      ...each([10, 17], "Metamagic", "Escolhe mais uma opção de metamagia."),
      f(
        20,
        "Sorcerous Restoration",
        "Recupera 4 pontos de feitiçaria a cada descanso curto.",
      ),
    ],
    scales: [
      {
        en: "Sorcery Points",
        name: term("Sorcery Points"),
        values: Array.from({ length: 20 }, (_, i) => (i ? String(i + 1) : "—")),
      },
    ],
    subclasses: [
      {
        // PDF p. 44 e 45
        id: "draconic",
        name: term("Draconic Bloodline"),
        page: 44,
        languages: terms("Draconic"),
        hpPerLevel: 1,
        features: [
          f(
            1,
            "Dragon Ancestor",
            "Escolhe um dragão, fala dracônico e lida melhor com dragões.",
          ),
          f(
            1,
            "Draconic Resilience",
            "Ganha 1 PV máximo a mais por nível e, sem armadura, tem CA 13 + Destreza.",
          ),
          f(
            6,
            "Elemental Affinity",
            "Soma Carisma ao dano do tipo do seu dragão e, por 1 ponto, resiste a ele por 1 hora.",
          ),
          f(
            14,
            "Dragon Wings",
            "Com a ação bônus, abre asas e voa com o seu deslocamento.",
          ),
          f(
            18,
            "Draconic Presence",
            "Por 5 pontos, cria uma aura de 18 m que encanta ou amedronta inimigos.",
          ),
        ],
      },
    ],
  }),
  srdClass({
    // PDF p. 46 a 51
    id: "warlock",
    name: term("Warlock"),
    page: 46,
    hitDie: 8,
    hpFixed: 5,
    savingThrows: saves(SAB, CAR),
    skillChoice: {
      count: 2,
      options: terms(
        "Arcana",
        "Deception",
        "History",
        "Intimidation",
        "Investigation",
        "Nature",
        "Religion",
      ),
    },
    armor: terms("Light armor"),
    weapons: terms("Simple weapons"),
    tools: [],
    subclassLevel: 1,
    subclassLabel: term("Otherworldly Patron"),
    spellcasting: { level: 1, ability: CAR },
    features: [
      f(
        1,
        "Otherworldly Patron",
        "Escolhe o patrono que dá características nos níveis 1, 6, 10 e 14.",
      ),
      f(
        1,
        "Pact Magic",
        "Lança magias de bruxo com Carisma e recupera os espaços em descanso curto.",
      ),
      f(
        2,
        "Eldritch Invocations",
        "Aprende duas invocações, que dão poderes permanentes; ganha outras com o nível.",
      ),
      f(3, "Pact Boon", "Recebe o pacto da corrente, da lâmina ou do tomo."),
      f(
        11,
        "Mystic Arcanum",
        "Escolhe uma magia de nível 6 para lançar uma vez por descanso longo.",
      ),
      f(13, "Mystic Arcanum", "Ganha também uma magia de nível 7."),
      f(15, "Mystic Arcanum", "Ganha também uma magia de nível 8."),
      f(17, "Mystic Arcanum", "Ganha também uma magia de nível 9."),
      f(
        20,
        "Eldritch Master",
        "Uma vez por descanso longo, recupera todos os espaços do pacto em 1 minuto.",
      ),
    ],
    scales: [
      scale(
        "Eldritch Invocations",
        [1, "—"],
        [3, "2"],
        [2, "3"],
        [2, "4"],
        [3, "5"],
        [3, "6"],
        [3, "7"],
        [3, "8"],
      ),
    ],
    subclasses: [
      {
        // PDF p. 50 e 51
        id: "fiend",
        name: term("The Fiend"),
        page: 50,
        features: [
          f(
            1,
            "Expanded Spell List",
            "Pode aprender magias a mais, ligadas ao patrono.",
          ),
          f(
            1,
            "Dark One’s Blessing",
            "Ao derrubar um inimigo, ganha PV temporários iguais a Carisma + nível (mínimo 1).",
          ),
          f(
            6,
            "Dark One’s Own Luck",
            "Uma vez por descanso, soma 1d10 a um teste ou resistência.",
          ),
          f(
            10,
            "Fiendish Resilience",
            "A cada descanso, escolhe um tipo de dano a que resiste.",
          ),
          f(
            14,
            "Hurl Through Hell",
            "Uma vez por descanso longo, o alvo atingido passa pelos planos inferiores e sofre 10d10 psíquico.",
          ),
        ],
      },
    ],
  }),
  srdClass({
    // PDF p. 52 a 55
    id: "wizard",
    name: term("Wizard"),
    page: 52,
    hitDie: 6,
    hpFixed: 4,
    savingThrows: saves(INT, SAB),
    skillChoice: {
      count: 2,
      options: terms(
        "Arcana",
        "History",
        "Insight",
        "Investigation",
        "Medicine",
        "Religion",
      ),
    },
    armor: [],
    weapons: terms("Dagger", "Dart", "Sling", "Quarterstaff", "Light crossbow"),
    tools: [],
    subclassLevel: 2,
    subclassLabel: term("Arcane Tradition"),
    spellcasting: { level: 1, ability: INT },
    features: [
      f(
        1,
        "Spellcasting",
        "Prepara magias do seu grimório e as lança com Inteligência.",
      ),
      f(
        1,
        "Arcane Recovery",
        "Uma vez por dia, um descanso curto devolve parte dos espaços de magia.",
      ),
      f(
        2,
        "Arcane Tradition",
        "Escolhe a tradição que dá características nos níveis 2, 6, 10 e 14.",
      ),
      f(
        18,
        "Spell Mastery",
        "Lança à vontade uma magia de nível 1 e uma de nível 2 do grimório.",
      ),
      f(
        20,
        "Signature Spells",
        "Tem duas magias de nível 3 sempre prontas e lança cada uma de graça por descanso.",
      ),
    ],
    scales: [],
    subclasses: [
      {
        // PDF p. 54
        id: "evocation",
        name: term("School of Evocation"),
        page: 54,
        features: [
          f(
            2,
            "Evocation Savant",
            "Copiar magias de evocação custa metade do ouro e do tempo.",
          ),
          f(
            2,
            "Sculpt Spells",
            "Protege criaturas escolhidas do efeito das suas magias de evocação.",
          ),
          f(
            6,
            "Potent Cantrip",
            "Quem resiste ao seu truque de dano ainda sofre metade.",
          ),
          f(
            10,
            "Empowered Evocation",
            "Soma Inteligência a uma rolagem de dano da magia de evocação.",
          ),
          f(
            14,
            "Overchannel",
            "Causa dano máximo com magia de nível 1 a 5; repetir antes do descanso longo fere você.",
          ),
        ],
      },
    ],
  }),
];
