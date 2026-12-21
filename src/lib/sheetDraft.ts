import type { Char } from "./types";
import { sheetFields } from "./rules.ts";
export const identityKeys = [
  "name",
  "background",
  "subclass",
  "bio",
  "sheet_notes",
] as const;
export type Identity = Pick<Char, (typeof identityKeys)[number]>;
export const identityOf = (char: Char): Identity => ({
  name: char.name || "",
  background: char.background || "",
  subclass: char.subclass || "",
  bio: char.bio || "",
  sheet_notes: char.sheet_notes || "",
});
export const detailsOf = (char: Char): Record<string, string> =>
  Object.fromEntries(
    sheetFields.map(([key]) => [key, char.sheet_details?.[key] ?? ""]),
  );
export function mergeDraft(
  base: Record<string, string>,
  draft: Record<string, string>,
  latest: Record<string, string>,
) {
  const result = { ...latest };
  for (const key of Object.keys(draft)) {
    if (draft[key] === base[key]) continue;
    if (latest[key] !== base[key] && latest[key] !== draft[key])
      throw new Error(
        "Uma alteração simultânea foi encontrada em " +
          key +
          ". Sua edição continua aqui. Copie seus ajustes antes de recarregar a ficha.",
      );
    result[key] = draft[key];
  }
  return result;
}
export function validateDetails(char: Char, details: Record<string, string>) {
  const allowed = new Set(sheetFields.map(([key]) => key));
  if (Object.keys(char.sheet_details || {}).some((key) => !allowed.has(key)))
    throw new Error(
      "A ficha contém campos antigos não aceitos pelo salvamento atual. Nada foi gravado, para preservar esses dados.",
    );
  if (
    Object.keys(details).length !== 20 ||
    Object.values(details).some(
      (value) => typeof value !== "string" || value.length > 4000,
    )
  )
    throw new Error(
      "A ficha contém um campo com mais de 4.000 caracteres ou um valor incompatível. Nada foi gravado.",
    );
}
