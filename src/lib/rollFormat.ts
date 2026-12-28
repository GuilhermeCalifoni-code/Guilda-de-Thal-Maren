/**
 * Como a mesa escreve uma rolagem pela ficha (ciclo 23):
 * "1d20 (14) + 5 DES + 2 prof + 1 Espada +1 + 1d4 Bênção (3) = 25".
 * As partes vêm prontas do servidor (`breakdown`); aqui só se escreve.
 */
export type RollPart = {
  label: string;
  value: number;
  dice?: number[];
  kept?: number;
  sides?: number;
};
export type RollKind =
  "check" | "save" | "initiative" | "attack" | "damage" | "heal";
export type SheetRoll = {
  id: string;
  name: string;
  sides: number;
  result: number;
  at: string;
  count?: number;
  modifier?: number;
  roll_mode?: string;
  dice?: number[];
  kind?: RollKind;
  label?: string;
  breakdown?: RollPart[];
  total?: number;
  crit?: boolean;
  fumble?: boolean;
  review?: string;
  mode?: string;
  mode_reasons?: string[];
  mine?: boolean;
  damage_done?: boolean;
  damage_type?: string | null;
  dc?: number;
  save?: string;
};

const short: Record<string, string> = { Proficiência: "prof" };
const isFormula = (label: string) => /^\d+d\d+/.test(label);

/** Uma parte, sem o sinal: "1d20 (14)", "2d20, maior (14, 7)", "5 DES", "1d4 Bênção (3)". */
function partText(p: RollPart, first: boolean): string {
  const label = short[p.label] ?? p.label;
  if (p.dice?.length) {
    const values = p.dice.join(", ");
    if (p.label === "d20") {
      if (p.dice.length === 1) return "1d20 (" + values + ")";
      const high = p.kept === Math.max(...p.dice);
      return "2d20, " + (high ? "maior" : "menor") + " (" + values + ")";
    }
    if (isFormula(p.label)) return label + " (" + values + ")";
    return (
      p.dice.length + "d" + (p.sides ?? "?") + " " + label + " (" + values + ")"
    );
  }
  const n = first ? p.value : Math.abs(p.value);
  return label ? n + " " + label : String(n);
}

/** A conta inteira numa linha, com o total. */
export function breakdownLine(parts: RollPart[], total?: number): string {
  if (!parts.length) return total == null ? "" : "= " + total;
  const sum = total ?? parts.reduce((s, p) => s + p.value, 0);
  const text = parts
    .map((p, i) => {
      if (i === 0) return partText(p, true);
      return (p.value < 0 ? " − " : " + ") + partText(p, false);
    })
    .join("");
  return text + " = " + sum;
}

/** "Crítico!", "Falha crítica", "20 natural" ou "1 natural"; vazio fora disso. */
export function naturalText(r: SheetRoll): string {
  if (r.kind === "attack")
    return r.crit ? "Crítico!" : r.fumble ? "Falha crítica" : "";
  if (r.kind === "damage" || r.kind === "heal") return "";
  return r.crit ? "20 natural" : r.fumble ? "1 natural" : "";
}

/** O modo final, quando não é normal ou quando a escolha foi anulada. */
export function modeText(r: SheetRoll): string {
  if (r.mode === "vantagem") return "com vantagem";
  if (r.mode === "desvantagem") return "com desvantagem";
  const reasons = r.mode_reasons ?? [];
  if (
    reasons.some((x) => x.includes(": vantagem")) &&
    reasons.some((x) => x.includes(": desvantagem"))
  )
    return "vantagem e desvantagem se anulam";
  return "";
}

/** Rolagem pela ficha (tem as partes) ou dado livre. */
export const isSheetRoll = (r: SheetRoll) =>
  Array.isArray(r.breakdown) && typeof r.label === "string";

/** O dado que a animação mostra: o d20 do teste ou o primeiro dado do dano. */
export function shownDie(r: SheetRoll): { sides: number; value: number } {
  const main = r.breakdown?.find((p) => p.dice?.length);
  if (main)
    return { sides: main.sides ?? r.sides, value: main.kept ?? main.value };
  const dice = r.dice ?? [];
  if (r.roll_mode === "advantage" && dice.length === 2)
    return { sides: r.sides, value: Math.max(...dice) };
  if (r.roll_mode === "disadvantage" && dice.length === 2)
    return { sides: r.sides, value: Math.min(...dice) };
  return { sides: r.sides, value: dice.length === 1 ? dice[0] : r.result };
}
