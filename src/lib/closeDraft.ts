import type { Attendance } from "./attendance.ts";
import { plural } from "./format.ts";

/**
 * Rascunho do encerramento, guardado só nesta aba, por conta e contrato: sobrevive à
 * atualização da página e à falha de rede. Nunca é enviado sozinho.
 */
export type CloseDraft = {
  marks: Record<string, Attendance>;
  result: string;
  narrative: string;
  /** Inscritos (reserva e nome) que o mestre tinha à vista ao preencher. */
  roster?: Record<string, string>;
};
const prefix = "thalmaren:encerramento:";
const store = () => {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
};
export const emptyCloseDraft: CloseDraft = {
  marks: {},
  result: "Sucesso",
  narrative: "",
};
export const closeDraftKey = (uid: string, missionId: string) =>
  prefix + uid + ":" + missionId;
export function readCloseDraft(key: string): CloseDraft | null {
  try {
    const saved = JSON.parse(store()?.getItem(key) ?? "null");
    return saved?.marks ? { ...emptyCloseDraft, ...saved } : null;
  } catch {
    return null;
  }
}
export function writeCloseDraft(key: string, draft: CloseDraft) {
  try {
    store()?.setItem(key, JSON.stringify(draft));
  } catch {
    // Sem armazenamento, o rascunho vive enquanto a tela estiver aberta.
  }
}
export function removeCloseDraft(key: string) {
  try {
    store()?.removeItem(key);
  } catch {
    // Nada guardado.
  }
}
/** Ao sair da conta: o próximo a usar a aba não encontra o relatório de ninguém. */
export function clearCloseDrafts() {
  try {
    const s = store()!;
    for (const key of Object.keys(s))
      if (key.startsWith(prefix)) s.removeItem(key);
  } catch {
    // Nada guardado.
  }
}

/** Quem entrou e quem saiu desde o rascunho; vazio quando a lista é a mesma. */
export function rosterChange(
  saved: Record<string, string> | undefined,
  current: Record<string, string>,
): string {
  if (!saved) return "";
  const names = (from: Record<string, string>, other: Record<string, string>) =>
      Object.keys(from)
        .filter((id) => !(id in other))
        .map((id) => from[id]),
    joined = names(current, saved),
    left = names(saved, current);
  return [
    joined.length &&
      plural(joined.length, "Entrou: ", "Entraram: ") + joined.join(", ") + ".",
    left.length &&
      plural(left.length, "Saiu: ", "Saíram: ") + left.join(", ") + ".",
  ]
    .filter(Boolean)
    .join(" ");
}
