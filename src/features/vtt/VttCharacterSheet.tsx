import { useEffect, useRef, useState, type FormEvent } from "react";
export type QuickCharacter = {
  id: string;
  name: string;
  level: number;
  class_name: string;
  ancestry: string;
  hp_current: string | null;
  hp_max: string | null;
  armor_class: string | null;
  initiative: string | null;
  speed: string | null;
};
export type FullSheet = {
  id: string;
  name: string;
  level: number;
  ancestry: string;
  class_name: string;
  background: string;
  subclass: string;
  bio: string;
  abilities: number[];
  peg: number;
  gold_cp: number;
  sheet_review: string;
  sheet_notes: string;
  details: Record<string, string>;
  inventory: { name: string; quantity: number }[];
};
type Act = (action: string, extra: Record<string, unknown>) => void;
const integer = (v: string | null | undefined) =>
  v != null &&
  v.trim() !== "" &&
  Number.isInteger(Number(v)) &&
  Number(v) >= 0 &&
  Number(v) <= 9999
    ? Number(v)
    : null;
const show = (v: string | null | undefined) => v?.trim() || "—";
export function QuickSheet({
  character: c,
  busy,
  act,
}: {
  character: QuickCharacter;
  busy: boolean;
  act: Act;
}) {
  const [amount, setAmount] = useState("1"),
    [max, setMax] = useState(c.hp_max || ""),
    [current, setCurrent] = useState(c.hp_current || "");
  const hp = integer(c.hp_current),
    cap = integer(c.hp_max),
    ready = hp !== null && cap !== null && cap > 0 && hp <= cap;
  const delta = integer(amount),
    valid = delta !== null && delta > 0;
  const hpAction = (n: number) =>
    act("hp_adjust", { character_id: c.id, delta: n });
  const setup = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const m = integer(max),
      v = integer(current);
    if (m !== null && v !== null && m > 0 && v <= m)
      act("hp_setup", { character_id: c.id, max: m, current: v });
  };
  return (
    <section
      className="vtt-quick-sheet"
      aria-label={"Ficha rápida de " + c.name}
    >
      <header>
        <span className="vtt-sheet-emblem" aria-hidden="true">
          {c.name.slice(0, 2).toUpperCase()}
        </span>
        <div>
          <span className="kicker">FICHA RÁPIDA</span>
          <h2>{c.name}</h2>
          <small>
            {c.ancestry} · {c.class_name} · Nv. {c.level}
          </small>
        </div>
      </header>
      <div className="vtt-health">
        <div className="vtt-health-title">
          <span>Pontos de vida</span>
          <strong>
            {ready ? hp : "—"} / {ready ? cap : "—"}
          </strong>
        </div>
        {ready ? (
          <>
            <div
              className={
                "vtt-health-meter " +
                (hp === 0 ? "empty" : hp / cap <= 0.25 ? "critical" : "")
              }
              role="progressbar"
              aria-label="Pontos de vida"
              aria-valuemin={0}
              aria-valuemax={cap}
              aria-valuenow={hp}
            >
              <i style={{ width: (hp / cap) * 100 + "%" }} />
            </div>
            {hp === 0 && (
              <small className="vtt-zero-hp">
                0 PV · verifique as regras de inconsciência.
              </small>
            )}
            <div className="vtt-hp-step">
              <button
                type="button"
                disabled={busy || hp === 0}
                aria-label="Perder um ponto de vida"
                onClick={() => hpAction(-1)}
              >
                −1
              </button>
              <button
                type="button"
                disabled={busy || hp === cap}
                aria-label="Recuperar um ponto de vida"
                onClick={() => hpAction(1)}
              >
                +1
              </button>
            </div>
            <div className="vtt-hp-actions">
              <label>
                Quantidade
                <input
                  aria-label="Quantidade de dano ou cura"
                  type="number"
                  min="1"
                  max="9999"
                  step="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="vtt-damage"
                disabled={busy || !valid || hp === 0}
                onClick={() => hpAction(-Number(amount))}
              >
                Dano
              </button>
              <button
                type="button"
                className="vtt-heal"
                disabled={busy || !valid || hp === cap}
                onClick={() => hpAction(Number(amount))}
              >
                Curar
              </button>
            </div>
          </>
        ) : (
          <form className="vtt-hp-setup" onSubmit={setup}>
            <p>Os PV ainda não foram registrados na ficha.</p>
            <label>
              PV máximos
              <input
                type="number"
                min="1"
                max="9999"
                value={max}
                onChange={(e) => setMax(e.target.value)}
                required
              />
            </label>
            <label>
              PV atuais
              <input
                type="number"
                min="0"
                max={max || 9999}
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                required
              />
            </label>
            <button type="submit" disabled={busy}>
              Configurar vida
            </button>
          </form>
        )}
      </div>
      <div className="vtt-sheet-stats">
        <div>
          <small>CA</small>
          <strong>{show(c.armor_class)}</strong>
        </div>
        <div>
          <small>Iniciativa</small>
          <strong>{show(c.initiative)}</strong>
        </div>
        <div>
          <small>Desloc.</small>
          <strong>{show(c.speed)}</strong>
        </div>
      </div>
      <button
        type="button"
        className="vtt-sheet-open"
        disabled={busy}
        onClick={() => act("sheet", { character_id: c.id })}
      >
        Consultar ficha completa →
      </button>
      <small className="vtt-sheet-save">
        Alterações de vida salvas na ficha original.
      </small>
    </section>
  );
}
const fields: [string, [string, string][]][] = [
  [
    "Combate",
    [
      ["hp_current", "PV atuais"],
      ["hp_max", "PV máximos"],
      ["armor_class", "Classe de armadura"],
      ["initiative", "Iniciativa"],
      ["speed", "Deslocamento"],
    ],
  ],
  [
    "Habilidades",
    [
      ["saving_throws", "Testes de resistência"],
      ["skills", "Perícias"],
      ["proficiencies", "Proficiências"],
      ["languages", "Idiomas"],
      ["features", "Características e habilidades"],
      ["feats", "Talentos"],
    ],
  ],
  [
    "Magia",
    [
      ["spells", "Magias"],
      ["spell_slots", "Espaços de magia"],
    ],
  ],
  ["Equipamentos", [["equipment", "Equipamento registrado"]]],
  [
    "Personalidade",
    [
      ["alignment", "Tendência"],
      ["appearance", "Aparência"],
      ["personality", "Traços"],
      ["ideals", "Ideais"],
      ["bonds", "Vínculos"],
      ["flaws", "Defeitos"],
    ],
  ],
];
export function SheetDialog({
  sheet,
  quick,
  onClose,
  initialTab = "Combate",
}: {
  sheet: FullSheet;
  quick?: QuickCharacter;
  onClose: () => void;
  initialTab?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    [tab, setTab] = useState(initialTab);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => {
      if (el?.open) el.close();
    };
  }, []);
  const details: Record<string, string> = {
    ...sheet.details,
    ...(quick
      ? {
          hp_current: quick.hp_current || "",
          hp_max: quick.hp_max || "",
          armor_class: quick.armor_class || "",
          initiative: quick.initiative || "",
          speed: quick.speed || "",
        }
      : {}),
  };
  return (
    <dialog
      ref={ref}
      className="vtt-full-sheet"
      aria-labelledby="vtt-sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header>
        <div>
          <span className="kicker">REGISTRO DO AVENTUREIRO</span>
          <h2 id="vtt-sheet-title">{sheet.name}</h2>
          <p>
            {sheet.ancestry} · {sheet.class_name}{" "}
            {sheet.subclass && "· " + sheet.subclass} · Nível {sheet.level}
          </p>
        </div>
        <button type="button" aria-label="Fechar ficha" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="vtt-sheet-overview">
        <span>{sheet.background || "Antecedente não registrado"}</span>
        <span>{sheet.peg} PEG</span>
        <span>{(sheet.gold_cp / 100).toLocaleString("pt-BR")} PO</span>
        <span>
          {sheet.sheet_review === "approved"
            ? "Ficha aprovada"
            : sheet.sheet_review === "changes_requested"
              ? "Revisão solicitada"
              : "Aguardando revisão"}
        </span>
      </div>
      <div className="vtt-attributes">
        {sheet.abilities.map((v, i) => (
          <div key={i}>
            <small>{["FOR", "DES", "CON", "INT", "SAB", "CAR"][i]}</small>
            <strong>{v}</strong>
            <span>
              {Math.floor((v - 10) / 2) >= 0 ? "+" : ""}
              {Math.floor((v - 10) / 2)}
            </span>
          </div>
        ))}
      </div>
      <nav className="vtt-sheet-tabs" aria-label="Seções da ficha">
        {[...fields.map(([name]) => name), "História"].map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={tab === name}
            className={tab === name ? "active" : ""}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </nav>
      <div className="vtt-sheet-content">
        {fields
          .filter(([name]) => name === tab)
          .map(([name, items]) => (
            <section key={name}>
              <h3>{name}</h3>
              <div className="vtt-sheet-fields">
                {items.map(([key, label]) => (
                  <div key={key}>
                    <small>{label}</small>
                    <p>{show(details[key])}</p>
                  </div>
                ))}
              </div>
            </section>
          ))}
        {tab === "Equipamentos" && (
          <section>
            <h3>Mochila da Guilda</h3>
            {sheet.inventory.length ? (
              sheet.inventory.map((i, k) => (
                <p key={k}>
                  {i.name} × {i.quantity}
                </p>
              ))
            ) : (
              <p>Nenhum item registrado no inventário.</p>
            )}
          </section>
        )}
        {tab === "História" && (
          <section>
            <h3>História</h3>
            <p>{sheet.bio || "Não registrada."}</p>
            <h3>Anotações</h3>
            <p>{sheet.sheet_notes || "Sem anotações."}</p>
          </section>
        )}
      </div>
      <footer>
        <small>
          Consulta da ficha registrada nos Alojamentos. Edite os dados
          permanentes lá; a vida pode ser controlada no card rápido.
        </small>
        <button type="button" onClick={onClose}>
          Voltar à mesa
        </button>
      </footer>
    </dialog>
  );
}
