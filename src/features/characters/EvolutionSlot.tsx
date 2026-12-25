import { useEffect, useRef } from "react";
import { pendingBasis, settleBasis } from "../../lib/evolutionBasis";
import type { Char } from "../../lib/types";
import { useChunk } from "../../lib/useChunk";
import { ChunkFailure } from "./ChunkFailure";
/**
 * Só busca o catálogo quando há o que evoluir: nível recém-ganho, bônus de raça
 * nunca aplicado ou nível em que alguma classe já teve aumento de atributo.
 */
export function EvolutionSlot({
  char,
  uid,
  role,
}: {
  char: Char;
  uid: string;
  role: string;
}) {
  const basis = pendingBasis(char),
    increases = char.ability_increases,
    opened = useRef(false);
  if (basis || (increases && (!increases.race || char.level >= 4)))
    opened.current = true;
  useEffect(() => settleBasis(char), [char]);
  // Depois de registrar nada mais está pendente, mas o resumo continua na tela.
  const wanted = opened.current,
    chunk = useChunk(() => import("./CharacterEvolution"), wanted);
  if (!wanted) return null;
  // Sem nível novo, a ficha funciona normalmente sem esta parte.
  if (chunk.failed) return basis ? <ChunkFailure what="a evolução" /> : null;
  if (!chunk.module) return null;
  const { CharacterEvolution } = chunk.module;
  return (
    <CharacterEvolution
      // Ao subir de nível, as escolhas recomeçam.
      key={char.id + ":" + char.level}
      char={char}
      uid={uid}
      role={role}
      basis={basis}
    />
  );
}
