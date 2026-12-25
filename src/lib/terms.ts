export type TermsKind = "regulamento" | "privacidade";
export type PendingTerms = {
  id: string;
  kind: TermsKind;
  version: number;
  hash: string;
  published_at: string;
};
export type Terms = PendingTerms & { body: string };
export type TermsStatus = { pending: PendingTerms[]; blocks: boolean };
export type Acceptance = {
  owner_id: string;
  terms_id: string;
  accepted_at: string;
};
export const termsNames: Record<TermsKind, string> = {
  regulamento: "Regulamento e Termos de Uso",
  privacidade: "Política de Privacidade",
};
export const termsKinds = Object.keys(termsNames) as TermsKind[];
/** A última versão de cada texto, com o regulamento primeiro. */
export const currentTerms = (all: Terms[]): Terms[] =>
  termsKinds.flatMap(
    (kind) =>
      all
        .filter((t) => t.kind === kind)
        .sort((a, b) => b.version - a.version)[0] ?? [],
  );
/**
 * Os textos pendentes com o corpo que a tela mostra. Nulo se algum não foi lido, ou é outro:
 * só se aceita o que está na tela.
 */
export function readable(
  pending: PendingTerms[],
  all: Terms[],
): Terms[] | null {
  const found = pending.map((p) =>
    all.find((t) => t.id === p.id && t.hash === p.hash),
  );
  return found.every((t) => !!t) ? (found as Terms[]) : null;
}
export const termsPath = (missionId?: string) =>
  "/regras" + (missionId ? "?contrato=" + encodeURIComponent(missionId) : "");
