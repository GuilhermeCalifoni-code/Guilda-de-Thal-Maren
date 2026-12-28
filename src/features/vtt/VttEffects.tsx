import { useState, type FormEvent } from "react";
import {
  GM_DICE,
  PRESETS,
  effectSummary,
  gmEffectProblem,
  type PresetId,
  type TableEffect,
} from "../../lib/effects";
import { plural } from "../../lib/format";

type Token = { id: string; name: string };
type Act = (action: string, extra: Record<string, unknown>) => Promise<boolean>;

const diceFields: [string, string][] = [
  ["attack_dice", "Dado nos ataques"],
  ["save_dice", "Dado nas resistências"],
  ["check_dice", "Dado nos testes de atributo"],
];
const flatFields: [string, string][] = [
  ["ac", "CA"],
  ["attack", "Acerto"],
  ["damage", "Dano"],
];
const diceLabel = (d: string) =>
  d.startsWith("-") ? "−" + d.slice(1) : "+" + d;

/**
 * Efeitos na ficha do personagem ativo: o que ele recebeu (e de quem), retirar (quem aplicou
 * ou o mestre) e "Aplicar efeito", com a magia e os alvos entre os bonecos da mesa.
 */
export function TableEffects({
  effects,
  tokens,
  activeId,
  activeName,
  ready,
  gm,
  busy,
  act,
}: {
  effects: TableEffect[];
  tokens: Token[];
  activeId: string;
  activeName: string;
  ready: string[];
  gm: boolean;
  busy: boolean;
  act: Act;
}) {
  const [open, setOpen] = useState(false),
    [preset, setPreset] = useState<PresetId | "">(""),
    [targets, setTargets] = useState<string[]>([]),
    [label, setLabel] = useState(""),
    [mods, setMods] = useState<Record<string, string>>({}),
    [uses, setUses] = useState(""),
    [problem, setProblem] = useState("");
  const here = effects.filter((e) => e.target_character === activeId);
  const nameOf = (id: string | null) =>
    id ? (tokens.find((t) => t.id === id)?.name ?? "alguém") : "Mestre";
  const options = [
    ...(ready.filter((p) => p in PRESETS) as PresetId[]),
    ...(gm ? (["gm"] as PresetId[]) : []),
  ];
  const chosen = preset ? PRESETS[preset] : null;
  const gmMods = () =>
    Object.fromEntries(
      Object.entries(mods)
        .filter(([, v]) => v !== "")
        .map(([k, v]) => [k, k.endsWith("_dice") ? v : Number(v)]),
    );
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!chosen || !preset) return setProblem("Escolha o efeito.");
    if (!targets.length || targets.length > chosen.targets)
      return setProblem(
        chosen.targets === 1
          ? "Escolha 1 alvo."
          : "Escolha de 1 a " + chosen.targets + " alvos.",
      );
    let extra: Record<string, unknown> = {};
    if (preset === "gm") {
      const m = gmMods(),
        u = uses ? Number(uses) : null,
        bad = gmEffectProblem(label, m, u);
      if (bad) return setProblem(bad + ".");
      extra = { label: label.trim(), mods: m, uses: u };
    } else extra = { source_character: activeId };
    setProblem("");
    if (await act("effect_add", { preset, targets, ...extra })) {
      setOpen(false);
      setPreset("");
      setTargets([]);
    }
  };
  return (
    <section className="ln-effects" aria-label={"Efeitos em " + activeName}>
      <h3>Efeitos ({here.length})</h3>
      {here.length ? (
        <ul className="ln-effect-list">
          {here.map((e) => (
            <li key={e.id}>
              <span className="ln-effect-badge">{e.label}</span>
              <span className="ln-effect-detail">
                {e.preset === "gm"
                  ? "do Mestre"
                  : "de " + nameOf(e.source_character)}
                {" · "}
                {effectSummary(e.mods)}
                {e.uses != null &&
                  " · " + e.uses + " " + plural(e.uses, "uso", "usos")}
                {e.concentration && " · concentração"}
              </span>
              {(e.mine || gm) && (
                <button
                  type="button"
                  className="ln-effect-remove"
                  disabled={busy}
                  aria-label={"Retirar " + e.label + " de " + activeName}
                  onClick={() => void act("effect_remove", { effect_id: e.id })}
                >
                  Retirar
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>Nenhum efeito ativo.</p>
      )}
      {options.length > 0 && (
        <button
          type="button"
          className="small-action ln-effect-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Fechar efeitos" : "Aplicar efeito"}
        </button>
      )}
      {gm && effects.length > 0 && (
        <button
          type="button"
          className="small-action ln-effect-toggle"
          disabled={busy}
          onClick={() => {
            if (window.confirm("Retirar todos os efeitos da mesa?"))
              void act("effect_clear", {});
          }}
        >
          Limpar efeitos da mesa
        </button>
      )}
      {open && (
        <form className="ln-effect-form" onSubmit={submit}>
          <fieldset>
            <legend>
              {preset === "gm" ? "Efeito" : "Magia de " + activeName}
            </legend>
            {options.map((id) => (
              <label key={id} className="ln-effect-option">
                <input
                  type="radio"
                  name="ln-effect-preset"
                  value={id}
                  checked={preset === id}
                  onChange={() => {
                    setPreset(id);
                    setTargets((t) => t.slice(0, PRESETS[id].targets));
                  }}
                />
                <span>
                  {PRESETS[id].label}
                  <small>
                    {id === "gm"
                      ? "Nome e bônus seus, até 1d6 ou ±5"
                      : effectSummary(PRESETS[id].mods) +
                        (PRESETS[id].targets > 1
                          ? " · até " + PRESETS[id].targets + " alvos"
                          : "")}
                  </small>
                </span>
              </label>
            ))}
          </fieldset>
          {preset === "gm" && (
            <fieldset className="ln-effect-gm">
              <legend>Efeito do mestre</legend>
              <label>
                Nome
                <input
                  value={label}
                  maxLength={40}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </label>
              {diceFields.map(([k, text]) => (
                <label key={k}>
                  {text}
                  <select
                    value={mods[k] ?? ""}
                    onChange={(e) =>
                      setMods((m) => ({ ...m, [k]: e.target.value }))
                    }
                  >
                    <option value="">Nenhum</option>
                    {GM_DICE.map((d) => (
                      <option key={d} value={d}>
                        {diceLabel(d)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {flatFields.map(([k, text]) => (
                <label key={k}>
                  {text}
                  <select
                    value={mods[k] ?? ""}
                    onChange={(e) =>
                      setMods((m) => ({ ...m, [k]: e.target.value }))
                    }
                  >
                    <option value="">Nenhum</option>
                    {[-5, -4, -3, -2, -1, 1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n > 0 ? "+" + n : "−" + Math.abs(n)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <label>
                Usos
                <select value={uses} onChange={(e) => setUses(e.target.value)}>
                  <option value="">Até retirar</option>
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      {n + " " + plural(n, "rolagem", "rolagens")}
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>
          )}
          {chosen && (
            <fieldset>
              <legend>
                Alvos ({targets.length} de {chosen.targets})
              </legend>
              {tokens.map((t) => (
                <label key={t.id} className="ln-effect-option">
                  <input
                    type="checkbox"
                    checked={targets.includes(t.id)}
                    disabled={
                      !targets.includes(t.id) &&
                      targets.length >= chosen.targets
                    }
                    onChange={(e) =>
                      setTargets((list) =>
                        e.target.checked
                          ? [...list, t.id]
                          : list.filter((x) => x !== t.id),
                      )
                    }
                  />
                  <span>{t.name}</span>
                </label>
              ))}
            </fieldset>
          )}
          {chosen?.concentration && (
            <p className="ln-effect-note">
              Concentração: outra magia de concentração de {activeName} encerra
              esta.
            </p>
          )}
          {problem && (
            <p className="ln-effect-problem" role="alert">
              {problem}
            </p>
          )}
          <button type="submit" disabled={busy || !chosen || !targets.length}>
            Aplicar
          </button>
        </form>
      )}
    </section>
  );
}
