import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useLocation } from "react-router";
import { LAYERS, TABLE_DUCK, tavern } from "../../lib/tavernAudio";
import { ShellIcon } from "./Icon";

// No modo de teste, os checks de navegador leem o estado do controle.
if (import.meta.env.DEV && import.meta.env.VITE_MOCK === "1")
  (window as unknown as { __tavern?: unknown }).__tavern = tavern();

export function useTavern() {
  const control = tavern();
  const state = useSyncExternalStore(control.subscribe, control.getSnapshot);
  return [state, control] as const;
}

/**
 * Botão "Música da taverna" com o painel de controle. No cabeçalho sempre
 * aparece; na mesa, só depois que a música começa a tocar.
 */
export function TavernMusic({
  variant = "header",
}: {
  variant?: "header" | "table";
}) {
  const [state, control] = useTavern();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const play = useRef<HTMLButtonElement>(null);
  const panelId = useId(),
    titleId = useId(),
    volumeId = useId();
  const location = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    play.current?.focus();
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      setOpen(false);
      opener.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  // Na mesa, o botão aparece quando a música toca e fica até sair da mesa,
  // para o foco ter para onde voltar depois de pausar.
  const [shown, setShown] = useState(state.playing);
  useEffect(() => {
    if (state.playing) setShown(true);
  }, [state.playing]);
  if (variant === "table" && !shown && !open) return null;
  const percent = Math.round(state.settings.volume * 100);
  return (
    <div
      ref={root}
      className={"ln-music ln-music-" + variant}
      data-playing={state.playing ? "true" : "false"}
    >
      <button
        ref={opener}
        type="button"
        className="ln-round ln-music-toggle"
        aria-label={"Música da taverna" + (state.playing ? ", tocando" : "")}
        title="Música da taverna"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <ShellIcon name="music" size={22} />
        {state.playing && (
          <span className="ln-music-on" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
      </button>
      {open && (
        <div
          id={panelId}
          className="ln-music-panel"
          role="dialog"
          aria-labelledby={titleId}
        >
          <div className="ln-music-head">
            <h2 id={titleId}>Música da taverna</h2>
            <button
              type="button"
              className="ln-music-close"
              aria-label="Fechar"
              onClick={() => {
                setOpen(false);
                opener.current?.focus();
              }}
            >
              ×
            </button>
          </div>
          <p className="ln-music-lede">
            Lo-fi de taverna para estudar ou conversar, composto aqui mesmo, sem
            baixar nada.
          </p>
          <button
            ref={play}
            type="button"
            className="ln-music-play"
            onClick={() => control.toggle()}
          >
            <span aria-hidden="true" className="ln-music-glyph">
              {state.playing ? "❚❚" : "▶"}
            </span>
            {state.playing ? "Pausar" : "Tocar"}
          </button>
          <p className="ln-music-status" role="status">
            {state.playing
              ? state.duck < 1
                ? `Tocando baixinho: na mesa fica a ${Math.round(TABLE_DUCK * 100)}% do volume.`
                : "Tocando."
              : "Em silêncio."}
          </p>
          <div className="ln-music-volume">
            <label htmlFor={volumeId}>Volume</label>
            <input
              id={volumeId}
              type="range"
              min={0}
              max={100}
              step={5}
              value={percent}
              aria-valuetext={percent + "%"}
              onChange={(e) => control.setVolume(Number(e.target.value) / 100)}
            />
            <output htmlFor={volumeId}>{percent}%</output>
          </div>
          <fieldset className="ln-music-layers">
            <legend>Ambiente</legend>
            {LAYERS.map((layer) => (
              <label key={layer.id}>
                <input
                  type="checkbox"
                  checked={state.settings[layer.id]}
                  onChange={(e) => control.setLayer(layer.id, e.target.checked)}
                />
                <span>{layer.label}</span>
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  );
}
