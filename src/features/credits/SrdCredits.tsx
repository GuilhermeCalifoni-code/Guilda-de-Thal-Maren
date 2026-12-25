import {
  srdAdaptationNote,
  srdAttribution,
} from "../../lib/srd/attribution.ts";
/** Atribuição exigida pela licença (literal, em inglês) e o aviso da Guilda. */
export function SrdCredits() {
  return (
    <div className="ln-srd-credits">
      <p lang="en">{srdAttribution}</p>
      <p>{srdAdaptationNote}</p>
    </div>
  );
}
