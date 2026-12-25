import type { Char } from "./types";
/**
 * Até onde a ficha já reflete o personagem. Guardado antes de subir de nível ou
 * aumentar atributo, para calcular só a diferença mesmo se a tela fechar no meio.
 */
export type Basis = { level: number; abilities: number[] };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const key = (id: string) => "thalmaren:evolucao:" + id;
const browserStore = (): Store | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};
export function readBasis(id: string, store = browserStore()): Basis | null {
  try {
    const value = JSON.parse(store?.getItem(key(id)) ?? "null");
    return Number.isInteger(value?.level) &&
      Array.isArray(value.abilities) &&
      value.abilities.length === 6 &&
      value.abilities.every(Number.isInteger)
      ? { level: value.level, abilities: value.abilities }
      : null;
  } catch {
    return null;
  }
}
/** A anotação, se o personagem mudou desde então. */
export function pendingBasis(
  char: Pick<Char, "id" | "level" | "abilities">,
  store = browserStore(),
): Basis | null {
  const basis = readBasis(char.id, store);
  return basis &&
    basis.level <= char.level &&
    (basis.level < char.level ||
      basis.abilities.some((v, i) => v !== char.abilities[i]))
    ? basis
    : null;
}
/** Não troca a anotação pendente: ela é a mais antiga ainda não registrada. */
export function keepBasis(
  char: Pick<Char, "id" | "level" | "abilities">,
  store = browserStore(),
) {
  if (pendingBasis(char, store)) return;
  try {
    store?.setItem(
      key(char.id),
      JSON.stringify({ level: char.level, abilities: char.abilities }),
    );
  } catch {
    // Sem armazenamento, a evolução ainda pode ser registrada à mão.
  }
}
export function clearBasis(id: string, store = browserStore()) {
  try {
    store?.removeItem(key(id));
  } catch {
    // Nada a limpar.
  }
}
