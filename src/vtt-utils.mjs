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
