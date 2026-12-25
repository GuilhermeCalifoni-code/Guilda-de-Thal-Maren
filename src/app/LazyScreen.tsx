import type { ComponentType } from "react";
import type { Profile } from "./roles";
import { ChunkFailure } from "../features/characters/ChunkFailure";
import { useChunk } from "../lib/useChunk";
type Props = { uid: string; profile: Profile };
/** Página pouco visitada: baixa só quando é aberta, e avisa se o arquivo sumiu. */
export function lazyScreen(
  load: () => Promise<{ default: ComponentType<Props> }>,
  what: string,
) {
  return function LazyScreen(props: Props) {
    const { module, failed } = useChunk(load);
    if (failed) return <ChunkFailure what={what} />;
    if (!module)
      return (
        <p role="status" className="portal-loading">
          Abrindo a página…
        </p>
      );
    return <module.default {...props} />;
  };
}
