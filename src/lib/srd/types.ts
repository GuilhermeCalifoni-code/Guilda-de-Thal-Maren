import type { Term } from "./glossary.ts";
/** Posição do atributo em Char.abilities: FOR, DES, CON, INT, SAB, CAR. */
export type AbilityIndex = 0 | 1 | 2 | 3 | 4 | 5;
export type Feature = {
  /** Nível em que chega ou melhora. */
  level: number;
  /** Termo original, para conferir com o SRD. */
  en: Term;
  name: string;
  /** Uma frase nossa, não a regra completa. */
  summary: string;
};
export type ToolChoice = { count: number; options: string[] };
export type SkillChoice = { count: number; options: string[] };
export type Subrace = {
  id: string;
  name: string;
  /** Página do PDF do SRD 5.1. */
  page: number;
  abilityBonuses: number[];
  extraLanguages?: number;
  weapons?: string[];
  tools?: string[];
  /** PV máximos extras por nível de personagem. */
  hpPerLevel?: number;
  traits: Feature[];
};
export type Race = {
  id: string;
  name: string;
  page: number;
  abilityBonuses: number[];
  /** Bônus à escolha, sempre em atributos diferentes entre si. */
  abilityChoice?: { count: number; amount: number; options: AbilityIndex[] };
  /** Deslocamento em pés, como no SRD; a ficha mostra em metros. */
  speedFeet: number;
  size: string;
  languages: string[];
  extraLanguages: number;
  skills?: string[];
  skillChoice?: SkillChoice;
  weapons?: string[];
  toolChoice?: ToolChoice;
  traits: Feature[];
  subraces: Subrace[];
};
/** Coluna da tabela da classe; posição 0 = nível 1. */
export type Scale = { en: Term; name: string; values: string[] };
export type Subclass = {
  id: string;
  name: string;
  page: number;
  armor?: string[];
  languages?: string[];
  skillChoice?: SkillChoice;
  hpPerLevel?: number;
  features: Feature[];
};
export type SrdClass = {
  id: string;
  name: string;
  page: number;
  hitDie: 6 | 8 | 10 | 12;
  /** Valor fixo de PV por nível depois do 1. */
  hpFixed: 4 | 5 | 6 | 7;
  savingThrows: AbilityIndex[];
  skillChoice: SkillChoice;
  armor: string[];
  weapons: string[];
  tools: string[];
  toolChoice?: ToolChoice;
  languages?: string[];
  abilityIncreaseLevels: number[];
  /** Níveis em que escolhe 2 especializações. */
  expertiseLevels?: number[];
  subclassLevel: number;
  /** Como a classe chama a escolha, por exemplo "Juramento Sagrado". */
  subclassLabel: string;
  subclasses: Subclass[];
  /** Ausente se a classe não conjura. */
  spellcasting?: { level: number; ability: AbilityIndex };
  features: Feature[];
  scales: Scale[];
};
export type Background = {
  id: string;
  name: string;
  page: number;
  skills: string[];
  extraLanguages: number;
  equipment: string;
  traits: Feature[];
};
/** Escolhas do assistente. Atributos são os valores antes de raça e aumentos. */
export type Build = {
  raceId: string;
  subraceId?: string | null;
  classId: string;
  subclassId?: string | null;
  backgroundId?: string | null;
  level: number;
  abilities: number[];
  /** Atributos escolhidos no bônus racial (Meio-Elfo). */
  raceAbilities?: AbilityIndex[];
  /** Um item por Aumento de Atributo: [2, 2] dá +2, [1, 3] dá +1 em cada. */
  abilityIncreases?: { level: number; abilities: AbilityIndex[] }[];
  classSkills?: string[];
  raceSkills?: string[];
  subclassSkills?: string[];
  /** Perícias já treinadas, ou "Ferramentas de ladrão" para o Ladino. */
  expertise?: string[];
  /** Idiomas à escolha, sem repetir os que raça e classe já dão. */
  languages?: string[];
  raceTools?: string[];
  classTools?: string[];
  /** Dragão da Ancestralidade Dracônica (Draconato), pelo id de `dragons`. */
  raceDragon?: string | null;
  /** Dragão da Linhagem Dracônica (Feiticeiro), pelo id de `dragons`. */
  subclassDragon?: string | null;
};
