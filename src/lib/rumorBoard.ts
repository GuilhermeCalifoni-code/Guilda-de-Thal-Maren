import type { MasterName } from "./types.ts";

export type RumorTone = "rumor" | "confirmed" | "contested";
/** Confirmado e Contestado ganham o carimbo do Super ADM; o resto é boato ainda solto. */
export const rumorTone = (status: string): RumorTone =>
  status === "Confirmado"
    ? "confirmed"
    : status === "Contestado"
      ? "contested"
      : "rumor";

/** Quem assina o bilhete. Sem o nome (banco antigo ou conta apagada), fica anônimo. */
export function rumorAuthor(
  authorId: string,
  uid: string,
  authors: MasterName[],
): string {
  if (authorId === uid) return "você";
  return (
    authors.find((a) => a.id === authorId)?.display_name?.trim() ||
    "um viajante da Guilda"
  );
}
