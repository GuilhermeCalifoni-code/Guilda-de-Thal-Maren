import { useState, type ReactNode } from "react";
import { Button, Notice } from "../../components/ui";
import { useAbilitySupport } from "../../lib/queries";
import { useChunk } from "../../lib/useChunk";
import { ChunkFailure } from "./ChunkFailure";
/**
 * Escolhe entre o assistente e o formulário à mão. Sem a migração do ciclo 7, o
 * servidor ignoraria o bônus de raça: aí só o formulário aparece.
 */
export function CharacterCreation({
  uid,
  role,
  manual,
  onClose,
  onCreated,
}: {
  uid: string;
  role: string;
  /** O formulário de sempre. */
  manual: ReactNode;
  onClose: () => void;
  onCreated: (id: string | undefined, message: string) => void;
}) {
  const [byHand, setByHand] = useState(false),
    support = useAbilitySupport({ uid, role }),
    wizard = useChunk(
      () => import("./CharacterWizard"),
      support.data === true && !byHand,
    );
  if (byHand)
    return (
      <div className="ln-character-content">
        <Button variant="ghost" onClick={() => setByHand(false)}>
          Voltar ao assistente
        </Button>
        {manual}
      </div>
    );
  if (support.data === false) return manual;
  const hand = <Button onClick={() => setByHand(true)}>Preencher à mão</Button>;
  if (support.isError)
    return (
      <>
        <Notice alert>
          <p>Não foi possível preparar o assistente de criação.</p>
          <Button onClick={() => void support.refetch()}>
            Tentar novamente
          </Button>
        </Notice>
        {hand}
      </>
    );
  if (wizard.failed)
    return (
      <>
        <ChunkFailure what="o assistente de criação" />
        {hand}
      </>
    );
  if (!wizard.module)
    return (
      <p role="status" className="portal-loading">
        Abrindo o livro da Guilda…
      </p>
    );
  const { CharacterWizard } = wizard.module;
  return (
    <CharacterWizard
      uid={uid}
      role={role}
      onClose={onClose}
      onManual={() => setByHand(true)}
      onCreated={onCreated}
    />
  );
}
