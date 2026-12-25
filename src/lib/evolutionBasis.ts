import type { Char } from "./types";
/**
 * Até onde a ficha já reflete o personagem. Guardado antes de subir de nível ou
 * aumentar atributo, para calcular só a diferença mesmo se a tela fechar no meio.
 */
export type Basis = {
  level: number;
  abilities: number[];
  /** Aumentos que o jogador disse já contar nos PV da ficha ("race", "4"…). */
  counted?: string[];
  /** Última gravação tentada: se a ficha já a tem, a resposta é que se perdeu. */
  attempt?: Attempt;
};
export type Attempt = {
  level: number;
  abilities: number[];
  changes: Record<string, string>;
  todo: string[];
};
type Watched = Pick<Char, "id" | "level" | "abilities"> & {
  sheet_details?: Char["sheet_details"];
};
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
      ? (value as Basis)
      : null;
  } catch {
    return null;
  }
}
/**
 * A ficha é gravada de uma vez: basta um valor tentado estar lá para saber que tudo
 * entrou. Os PV atuais ficam de fora, porque a mesa os muda a toda hora.
 */
export function wasSaved(basis: Basis | null, details: unknown) {
  const now = (details ?? {}) as Record<string, unknown>;
  return Object.entries(basis?.attempt?.changes ?? {}).some(
    ([k, v]) => k !== "hp_current" && now[k] === v,
  );
}
/** A anotação, se o personagem mudou desde então. */
export function pendingBasis(
  char: Watched,
  store = browserStore(),
): Basis | null {
  const noted = readBasis(char.id, store),
    basis: Basis | null =
      noted?.attempt && wasSaved(noted, char.sheet_details)
        ? { level: noted.attempt.level, abilities: noted.attempt.abilities }
        : noted;
  return basis &&
    basis.level <= char.level &&
    (basis.level < char.level ||
      basis.abilities.some((v, i) => v !== char.abilities[i]))
    ? basis
    : null;
}
/** Não troca a anotação pendente: ela é a mais antiga ainda não registrada. */
export function keepBasis(char: Watched, store = browserStore()) {
  writeBasis(
    char.id,
    pendingBasis(char, store) ?? {
      level: char.level,
      abilities: char.abilities,
    },
    store,
  );
}
export function writeBasis(id: string, basis: Basis, store = browserStore()) {
  try {
    store?.setItem(key(id), JSON.stringify(basis));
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
