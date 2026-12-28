import { rarityLabel } from "../../lib/itemEffects";
import { raritySlug } from "../../lib/market";

/** Raridade escrita e na cor da raridade: a cor nunca é a única pista. */
export function RarityLabel({ rarity }: { rarity: string | undefined }) {
  return (
    <span className={"ln-rarity ln-rarity-" + raritySlug(rarity)}>
      {rarityLabel(rarity)}
    </span>
  );
}
