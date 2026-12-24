import type { Item } from "./types";
export const peg = [
  0, 6, 14, 24, 36, 50, 66, 84, 104, 126, 150, 176, 204, 234, 266, 300, 336,
  374, 414, 456,
];
export const difficulty = ["", "Fácil", "Média", "Difícil", "Mortal"];
export const bands = [1, 5, 9, 13, 17],
  bandNames = [
    "Iniciantes",
    "Experientes",
    "Especialistas",
    "Veteranos",
    "Lendários",
  ];
export const categories = [
    "Armas",
    "Armaduras",
    "Consumíveis",
    "Equipamentos",
    "Itens mágicos",
    "Materiais",
  ],
  loreCats = ["Locais", "NPCs", "Facções", "Bestiário", "História"];
/** Primeiro dia do ciclo mensal de créditos, no fuso da Guilda. */
export function currentCycle(now: Date | number = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).formatToParts(now);
  return (
    parts.find((p) => p.type === "year")?.value +
    "-" +
    parts.find((p) => p.type === "month")?.value +
    "-01"
  );
}
/** Ciclo do carregamento da página; em consultas, prefira currentCycle(). */
export const cycle = currentCycle();
export const sheetFields: [string, string, string][] = [
  ["hp_current", "PV atuais", "combat"],
  ["hp_max", "PV máximos", "combat"],
  ["armor_class", "Classe de armadura", "combat"],
  ["initiative", "Iniciativa", "combat"],
  ["speed", "Deslocamento", "combat"],
  ["saving_throws", "Testes de resistência", "abilities"],
  ["skills", "Perícias", "abilities"],
  ["proficiencies", "Proficiências", "abilities"],
  ["languages", "Idiomas", "abilities"],
  ["features", "Características e habilidades", "abilities"],
  ["feats", "Talentos", "abilities"],
  ["spells", "Magias conhecidas e preparadas", "magic"],
  ["spell_slots", "Espaços de magia", "magic"],
  ["equipment", "Equipamento registrado", "gear"],
  ["alignment", "Tendência", "story"],
  ["appearance", "Aparência", "story"],
  ["personality", "Traços de personalidade", "story"],
  ["ideals", "Ideais", "story"],
  ["bonds", "Vínculos", "story"],
  ["flaws", "Defeitos", "story"],
];
export const sheetSections: [string, string][] = [
  ["combat", "Combate"],
  ["abilities", "Habilidades"],
  ["magic", "Magias"],
  ["gear", "Equipamentos"],
  ["story", "Personalidade"],
];
export const reviewLabel: Record<string, string> = {
  pending: "Aguardando revisão",
  approved: "Ficha aprovada",
  changes_requested: "Revisão solicitada",
};
export const price = (i: Item) =>
  Math.ceil((Number(i.price_cp) * (100 - i.discount)) / 100);
