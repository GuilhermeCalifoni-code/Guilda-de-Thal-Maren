import { useEffect, useRef, useState } from "react";
/**
 * Carrega uma parte da tela sob demanda. `failed` cobre a conexão ruim e o
 * arquivo que deixou de existir porque o site foi publicado de novo.
 */
export function useChunk<T>(load: () => Promise<T>, enabled = true) {
  const [state, setState] = useState<{ module?: T; failed?: boolean }>({}),
    loader = useRef(load);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    loader.current().then(
      (module) => active && setState({ module }),
      () => active && setState({ failed: true }),
    );
    return () => {
      active = false;
    };
  }, [enabled]);
  return state;
}
