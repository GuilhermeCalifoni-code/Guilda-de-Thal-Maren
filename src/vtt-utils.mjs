export const conditionsList = [
  ["caido", "Caído"],
  ["cego", "Cego"],
  ["surdo", "Surdo"],
  ["amedrontado", "Amedrontado"],
  ["agarrado", "Agarrado"],
  ["incapacitado", "Incapacitado"],
  ["invisivel", "Invisível"],
  ["paralisado", "Paralisado"],
  ["envenenado", "Envenenado"],
  ["impedido", "Impedido"],
  ["atordoado", "Atordoado"],
  ["inconsciente", "Inconsciente"],
  ["enfeiticado", "Enfeitiçado"],
  ["petrificado", "Petrificado"],
].map(([id, label]) => ({ id, label }));
export const distanceMeters = (a, b) =>
  1.5 * Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
export const COLS = 16,
  ROWS = 10;
export const samePoint = (a, b) => a.x === b.x && a.y === b.y;
/** Anda sem sair do mapa. */
export const stepPoint = (p, [dx, dy]) => ({
  x: Math.min(COLS - 1, Math.max(0, p.x + dx)),
  y: Math.min(ROWS - 1, Math.max(0, p.y + dy)),
});
/** Soma dos trechos: contornar custa mais que ir direto. */
export const pathMeters = (path) =>
  path.slice(1).reduce((sum, p, i) => sum + distanceMeters(path[i], p), 0);
/**
 * Deslocamento da ficha, em metros. É texto livre: "9 m", "9", "30 pés". Nulo quando não dá
 * para ter certeza, como em "30", que são quase sempre pés.
 */
export function parseSpeed(text) {
  const [, value, unit = ""] =
    /(\d+(?:[.,]\d+)?)\s*(m\b|metros?|p[ée]s?|ft|feet|')?/i.exec(text || "") ||
    [];
  if (!value) return null;
  const n = Number(value.replace(",", "."));
  if (/^m/i.test(unit)) return n;
  if (unit) return (n * 3) / 10;
  return n <= 18 ? n : null;
}
export function validDiceConfig({ sides, count, modifier, roll_mode }) {
  return (
    [4, 6, 8, 10, 12, 20, 100].includes(sides) &&
    Number.isInteger(count) &&
    count >= 1 &&
    count <= 10 &&
    Number.isInteger(modifier) &&
    modifier >= -50 &&
    modifier <= 50 &&
    ["normal", "advantage", "disadvantage"].includes(roll_mode) &&
    (roll_mode === "normal" || (sides === 20 && count === 1))
  );
}
export function formatRoll(r) {
  const count = r.count ?? 1,
    mod = r.modifier ?? 0,
    mode =
      r.roll_mode === "advantage"
        ? " · vantagem"
        : r.roll_mode === "disadvantage"
          ? " · desvantagem"
          : "";
  const formula =
    count +
    "d" +
    r.sides +
    (mod > 0 ? " + " + mod : mod < 0 ? " − " + Math.abs(mod) : "");
  return (
    formula + mode + (r.dice?.length ? " · [" + r.dice.join(", ") + "]" : "")
  );
}
/**
 * Espera até a próxima leitura da mesa: curta enquanto há movimento, maior com a mesa
 * parada, para não gastar rede à toa. Mesa fechada ou falha espera como antes.
 */
export function pollDelay({ open, failed, changedAt }, now) {
  if (!open || failed) return 5000;
  return now - changedAt < 60000 ? 1000 : 2000;
}
