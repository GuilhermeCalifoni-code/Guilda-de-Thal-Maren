import { term, type Term } from "./glossary.ts";
import type { Feature } from "./types.ts";
export const FOR = 0,
  DES = 1,
  CON = 2,
  INT = 3,
  SAB = 4,
  CAR = 5;
export const terms = (...list: Term[]) => list.map(term);
export const feature = (level: number, en: Term, summary: string): Feature => ({
  level,
  en,
  name: term(en),
  summary,
});
/** As 18 perícias, para escolhas livres (p. 78). */
export const anySkill = terms(
  "Acrobatics",
  "Animal Handling",
  "Arcana",
  "Athletics",
  "Performance",
  "Deception",
  "Stealth",
  "History",
  "Intimidation",
  "Insight",
  "Investigation",
  "Medicine",
  "Nature",
  "Perception",
  "Persuasion",
  "Sleight of Hand",
  "Religion",
  "Survival",
);
/** Ferramentas de artesão (p. 70). */
export const artisanTools = terms(
  "Alchemist’s supplies",
  "Brewer’s supplies",
  "Calligrapher’s supplies",
  "Carpenter’s tools",
  "Cartographer’s tools",
  "Cobbler’s tools",
  "Cook’s utensils",
  "Glassblower’s tools",
  "Jeweler’s tools",
  "Leatherworker’s tools",
  "Mason’s tools",
  "Painter’s supplies",
  "Potter’s tools",
  "Smith’s tools",
  "Tinker’s tools",
  "Weaver’s tools",
  "Woodcarver’s tools",
);
/** Instrumentos musicais (p. 70). */
export const instruments = terms(
  "Bagpipes",
  "Drum",
  "Dulcimer",
  "Flute",
  "Lute",
  "Lyre",
  "Horn",
  "Pan flute",
  "Shawm",
  "Viol",
);
/** Idiomas comuns, de escolha livre (p. 59). */
export const standardLanguages = terms(
  "Common",
  "Dwarvish",
  "Elvish",
  "Giant",
  "Gnomish",
  "Goblin",
  "Halfling",
  "Orc",
);
/** Idiomas exóticos: só com permissão do mestre (p. 59). */
export const exoticLanguages = terms(
  "Abyssal",
  "Celestial",
  "Draconic",
  "Deep Speech",
  "Infernal",
  "Primordial",
  "Sylvan",
  "Undercommon",
);
