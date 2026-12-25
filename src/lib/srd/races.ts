import { term, type Term } from "./glossary.ts";
import type { Background, Race } from "./types.ts";
import {
  CON,
  DES,
  FOR,
  INT,
  SAB,
  anySkill,
  feature as f,
  terms,
} from "./common.ts";
const darkvision = f(
  1,
  "Darkvision",
  "Até 18 m, enxerga na penumbra como em luz plena e no escuro como em penumbra, sem cores.",
);
const feyAncestry = f(
  1,
  "Fey Ancestry",
  "Vantagem para resistir a ser enfeitiçado, e magia não o faz dormir.",
);
export const races: Race[] = [
  {
    // PDF p. 3
    id: "dwarf",
    name: term("Dwarf"),
    page: 3,
    abilityBonuses: [0, 0, 2, 0, 0, 0],
    speedFeet: 25,
    size: term("Medium"),
    languages: terms("Common", "Dwarvish"),
    extraLanguages: 0,
    weapons: terms("Battleaxe", "Handaxe", "Light hammer", "Warhammer"),
    toolChoice: {
      count: 1,
      options: terms("Smith’s tools", "Brewer’s supplies", "Mason’s tools"),
    },
    traits: [
      darkvision,
      f(
        1,
        "Dwarven Resilience",
        "Vantagem nas resistências contra veneno e resistência a dano de veneno.",
      ),
      f(
        1,
        "Dwarven Combat Training",
        "Sabe usar machado de batalha, machadinha, martelo leve e martelo de guerra.",
      ),
      f(
        1,
        "Tool Proficiency",
        "Domina um conjunto de ferramentas: ferreiro, cervejeiro ou pedreiro.",
      ),
      f(
        1,
        "Stonecunning",
        "Em História sobre trabalhos em pedra, conta como treinado e soma o dobro da proficiência.",
      ),
    ],
    subraces: [
      {
        // PDF p. 4
        id: "hill-dwarf",
        name: term("Hill Dwarf"),
        page: 4,
        abilityBonuses: [0, 0, 0, 0, 1, 0],
        hpPerLevel: 1,
        traits: [
          f(1, "Dwarven Toughness", "Ganha 1 PV máximo a mais em cada nível."),
        ],
      },
    ],
  },
  {
    // PDF p. 4
    id: "elf",
    name: term("Elf"),
    page: 4,
    abilityBonuses: [0, 2, 0, 0, 0, 0],
    speedFeet: 30,
    size: term("Medium"),
    languages: terms("Common", "Elvish"),
    extraLanguages: 0,
    skills: terms("Perception"),
    traits: [
      darkvision,
      f(1, "Keen Senses", "É treinado em Percepção."),
      feyAncestry,
      f(
        1,
        "Trance",
        "Medita 4 horas por dia e descansa como um humano que dormiu 8.",
      ),
    ],
    subraces: [
      {
        // PDF p. 4
        id: "high-elf",
        name: term("High Elf"),
        page: 4,
        abilityBonuses: [0, 0, 0, 1, 0, 0],
        extraLanguages: 1,
        weapons: terms("Longsword", "Shortsword", "Shortbow", "Longbow"),
        traits: [
          f(
            1,
            "Elf Weapon Training",
            "Sabe usar espada longa, espada curta, arco curto e arco longo.",
          ),
          f(
            1,
            "Cantrip",
            "Conhece um truque de mago à escolha, lançado com Inteligência.",
          ),
          f(1, "Extra Language", "Fala, lê e escreve mais um idioma."),
        ],
      },
    ],
  },
  {
    // PDF p. 4 e 5
    id: "halfling",
    name: term("Halfling"),
    page: 4,
    abilityBonuses: [0, 2, 0, 0, 0, 0],
    speedFeet: 25,
    size: term("Small"),
    languages: terms("Common", "Halfling"),
    extraLanguages: 0,
    traits: [
      f(
        1,
        "Lucky",
        "Ao tirar 1 no d20 em ataque, teste ou resistência, rola de novo e fica com o novo resultado.",
      ),
      f(1, "Brave", "Vantagem para resistir a ficar amedrontado."),
      f(
        1,
        "Halfling Nimbleness",
        "Atravessa o espaço de criaturas maiores que ele.",
      ),
    ],
    subraces: [
      {
        // PDF p. 5
        id: "lightfoot",
        name: term("Lightfoot Halfling"),
        page: 5,
        abilityBonuses: [0, 0, 0, 0, 0, 1],
        traits: [
          f(
            1,
            "Naturally Stealthy",
            "Pode se esconder atrás de uma criatura pelo menos um tamanho maior.",
          ),
        ],
      },
    ],
  },
  {
    // PDF p. 5
    id: "human",
    name: term("Human"),
    page: 5,
    abilityBonuses: [1, 1, 1, 1, 1, 1],
    speedFeet: 30,
    size: term("Medium"),
    languages: terms("Common"),
    extraLanguages: 1,
    traits: [],
    subraces: [],
  },
  {
    // PDF p. 5 e 6
    id: "dragonborn",
    name: term("Dragonborn"),
    page: 5,
    abilityBonuses: [2, 0, 0, 0, 0, 1],
    speedFeet: 30,
    size: term("Medium"),
    languages: terms("Common", "Draconic"),
    extraLanguages: 0,
    traits: [
      f(
        1,
        "Draconic Ancestry",
        "Escolhe um tipo de dragão, que define o sopro e a resistência.",
      ),
      f(
        1,
        "Breath Weapon",
        "Com uma ação, sopra 2d6 de dano em área; recupera em descanso curto ou longo.",
      ),
      f(
        1,
        "Damage Resistance",
        "Resiste ao tipo de dano ligado à sua ancestralidade.",
      ),
      f(6, "Breath Weapon", "O dano do sopro sobe para 3d6."),
      f(11, "Breath Weapon", "O dano do sopro sobe para 4d6."),
      f(16, "Breath Weapon", "O dano do sopro sobe para 5d6."),
    ],
    subraces: [],
  },
  {
    // PDF p. 6
    id: "gnome",
    name: term("Gnome"),
    page: 6,
    abilityBonuses: [0, 0, 0, 2, 0, 0],
    speedFeet: 25,
    size: term("Small"),
    languages: terms("Common", "Gnomish"),
    extraLanguages: 0,
    traits: [
      darkvision,
      f(
        1,
        "Gnome Cunning",
        "Vantagem nas resistências de Inteligência, Sabedoria e Carisma contra magia.",
      ),
    ],
    subraces: [
      {
        // PDF p. 6
        id: "rock-gnome",
        name: term("Rock Gnome"),
        page: 6,
        abilityBonuses: [0, 0, 1, 0, 0, 0],
        tools: terms("Tinker’s tools"),
        traits: [
          f(
            1,
            "Artificer’s Lore",
            "Em História sobre itens mágicos, alquimia ou tecnologia, soma o dobro da proficiência.",
          ),
          f(
            1,
            "Tinker",
            "Com ferramentas de engenhoqueiro, monta até três pequenos aparelhos de corda.",
          ),
        ],
      },
    ],
  },
  {
    // PDF p. 6 e 7
    id: "half-elf",
    name: term("Half-Elf"),
    page: 6,
    abilityBonuses: [0, 0, 0, 0, 0, 2],
    abilityChoice: { count: 2, amount: 1, options: [FOR, DES, CON, INT, SAB] },
    speedFeet: 30,
    size: term("Medium"),
    languages: terms("Common", "Elvish"),
    extraLanguages: 1,
    skillChoice: { count: 2, options: anySkill },
    traits: [
      darkvision,
      feyAncestry,
      f(1, "Skill Versatility", "É treinado em duas perícias à escolha."),
    ],
    subraces: [],
  },
  {
    // PDF p. 7
    id: "half-orc",
    name: term("Half-Orc"),
    page: 7,
    abilityBonuses: [2, 0, 1, 0, 0, 0],
    speedFeet: 30,
    size: term("Medium"),
    languages: terms("Common", "Orc"),
    extraLanguages: 0,
    skills: terms("Intimidation"),
    traits: [
      darkvision,
      f(1, "Menacing", "É treinado em Intimidação."),
      f(
        1,
        "Relentless Endurance",
        "Uma vez por descanso longo, cai para 1 PV em vez de 0.",
      ),
      f(
        1,
        "Savage Attacks",
        "No crítico corpo a corpo, rola mais um dado de dano da arma.",
      ),
    ],
    subraces: [],
  },
  {
    // PDF p. 7
    id: "tiefling",
    name: term("Tiefling"),
    page: 7,
    abilityBonuses: [0, 0, 0, 1, 0, 2],
    speedFeet: 30,
    size: term("Medium"),
    languages: terms("Common", "Infernal"),
    extraLanguages: 0,
    traits: [
      darkvision,
      f(1, "Hellish Resistance", "Resistência a dano de fogo."),
      f(
        1,
        "Infernal Legacy",
        "Conhece o truque taumaturgia; Carisma rege as magias deste traço.",
      ),
      f(
        3,
        "Infernal Legacy",
        "Lança repreensão infernal como magia de nível 2, uma vez por descanso longo.",
      ),
      f(5, "Infernal Legacy", "Lança escuridão uma vez por descanso longo."),
    ],
    subraces: [],
  },
];
const dragon = (
  id: string,
  color: Term,
  damage: Term,
  shape: "line" | "cone",
  save: typeof DES | typeof CON,
) => ({
  id,
  name: term(color),
  damage: term(damage),
  /** Área do sopro do Draconato. */
  breath: shape === "line" ? "linha de 1,5 por 9 m" : "cone de 4,5 m",
  save,
});
/** Tipos de dragão e dano (PDF p. 5; os mesmos danos na p. 44 e 45). */
export const dragons = [
  dragon("black", "Black", "Acid", "line", DES),
  dragon("blue", "Blue", "Lightning", "line", DES),
  dragon("brass", "Brass", "Fire", "line", DES),
  dragon("bronze", "Bronze", "Lightning", "line", DES),
  dragon("copper", "Copper", "Acid", "line", DES),
  dragon("gold", "Gold", "Fire", "cone", DES),
  dragon("green", "Green", "Poison", "cone", CON),
  dragon("red", "Red", "Fire", "cone", DES),
  dragon("silver", "Silver", "Cold", "cone", CON),
  dragon("white", "White", "Cold", "cone", CON),
];
/** O SRD traz um só antecedente de exemplo (PDF p. 60 e 61). */
export const backgrounds: Background[] = [
  {
    id: "acolyte",
    name: term("Acolyte"),
    page: 60,
    skills: terms("Insight", "Religion"),
    extraLanguages: 2,
    equipment:
      "Símbolo sagrado, livro ou roda de orações, 5 varetas de incenso, vestes cerimoniais, roupas comuns e bolsa com 15 PO.",
    traits: [
      f(
        1,
        "Shelter of the Faithful",
        "Templos da sua fé acolhem e curam o grupo sem cobrar, e os fiéis o sustentam com modéstia.",
      ),
    ],
  },
];
