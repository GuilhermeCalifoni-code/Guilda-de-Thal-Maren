import {
  srdAttribution,
  srdAttributionPt,
} from "../../lib/srd/attribution.ts";
/**
 * Atribuição da licença CC-BY 4.0: em português, com o texto original (literal, em
 * inglês) logo abaixo, recolhido para não pesar na página.
 */
export function SrdCredits() {
  return (
    <div className="ln-srd-credits">
      <p>{srdAttributionPt}</p>
      <details>
        <summary>Texto original da licença, em inglês</summary>
        <p lang="en">{srdAttribution}</p>
      </details>
    </div>
  );
}
