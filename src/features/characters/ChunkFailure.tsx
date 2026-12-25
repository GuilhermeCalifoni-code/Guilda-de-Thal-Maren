import { Button, Notice } from "../../components/ui";
/** O arquivo desta parte não carregou: conexão ruim ou site publicado de novo. */
export function ChunkFailure({ what }: { what: string }) {
  return (
    <Notice alert>
      <p>
        Não foi possível abrir {what}. O portal pode ter sido atualizado
        enquanto esta página estava aberta. Recarregue para continuar.
      </p>
      <Button onClick={() => window.location.reload()}>Recarregar</Button>
    </Notice>
  );
}
