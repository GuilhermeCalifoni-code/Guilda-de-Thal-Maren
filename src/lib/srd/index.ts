/**
 * Catálogo do SRD 5.1 em português. Carregue sob demanda, para não pesar na
 * entrada do site: const srd = await import("../../lib/srd/index.ts").
 */
export * from "./attribution.ts";
export { glossary, term, type Term } from "./glossary.ts";
export { races, dragons, backgrounds } from "./races.ts";
export { classes } from "./classes.ts";
export { standardLanguages, exoticLanguages } from "./common.ts";
export * from "./rules.ts";
export type * from "./types.ts";
