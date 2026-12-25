import type { Char, Mission } from "./types";

type Leveled = Pick<Mission, "band" | "session_level">;

/**
 * O banco sem a migração do ciclo 5 não tem a coluna do nível. Ela chega junto com a
 * exigência de ficha pronta e a correção de falta, então serve de sinal para as três.
 */
export const hasSessionLevel = (m: Leveled) => m.session_level !== undefined;

/** Níveis aceitos: de 1 abaixo a 1 acima do nível da sessão; sem nível, a faixa. */
export const levelRange = (m: Leveled): [number, number] =>
  m.session_level == null
    ? [m.band, m.band + 3]
    : [Math.max(1, m.session_level - 1), Math.min(20, m.session_level + 1)];
export const levelText = (m: Leveled) => {
  const range = levelRange(m).join(" a ");
  return m.session_level == null
    ? "Níveis " + range
    : "Nível " + m.session_level + " (aceita " + range + ")";
};

/** O que falta para a ficha servir na mesa: o mesmo critério e texto do servidor. */
export function sheetMissing(c: Pick<Char, "sheet_details">): string {
  const read = (key: string) => {
    const value = String(c.sheet_details?.[key] ?? "");
    return /^[0-9]{1,4}$/.test(value) ? Number(value) : null;
  };
  const max = read("hp_max"),
    hp = read("hp_current");
  return [
    !max && "PV máximos",
    hp === null
      ? "PV atuais"
      : max && hp > max && "PV atuais (no máximo " + max + ")",
  ]
    .filter(Boolean)
    .join(" e ");
}
/** Primeiro campo de PV a preencher, na ordem da ficha. */
export const firstMissingHp = (c: Pick<Char, "sheet_details">) =>
  sheetMissing(c) === "PV máximos" ? "hp_max" : "hp_current";
export const sheetLink = (c: Pick<Char, "id">) =>
  "/personagens/" + encodeURIComponent(c.id) + "/editar#pv";

/** Campos de nível do formulário do mestre; `band` é a faixa atual ao editar. */
export function levelBody(form: FormData, band = 1) {
  if (!form.has("session_level")) return { band: Number(form.get("band")) };
  const level = Number(form.get("session_level")) || null;
  return {
    band: level ? Math.floor((level - 1) / 4) * 4 + 1 : band,
    session_level: level,
  };
}
