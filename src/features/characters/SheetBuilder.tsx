/**
 * Ficha automática (ciclo 22): as seções guiadas do editor e o painel de jogo da ficha.
 * Carregado sob demanda, com as listas do SRD.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import "../../styles/lanterna/sheet-build.css";
import type { Char, Inventory, Item } from "../../lib/types";
import { Button, Card, Notice } from "../../components/ui";
import { abilities, abilityShort, signed, skills } from "../../lib/sheet";
import { sheetFields } from "../../lib/rules";
import { plural } from "../../lib/format";
import { guildRpc, invalidateAction } from "../../lib/rpc";
import { attackText, gearEntries, statsFor } from "../../lib/gear";
import { acText, type Stats } from "../../lib/stats";
import {
  acFormulas,
  armorKinds,
  emptySlots,
  fightingStyles,
  hasBuild,
  playProblem,
  type SheetBuild,
  type SheetPlay,
} from "../../lib/sheetBuild";
import {
  alwaysPrepared,
  armorLabels,
  attackSpells,
  autoSpells,
  casterOf,
  defaultBuild,
  grantedProficiencies,
  guideOf,
  skillGuide,
  spellModifier,
  spells,
  syncBuild,
  weaponLabel,
  weaponOptions,
  type Guide,
} from "../../lib/sheetGuide";
import {
  availableSpells,
  casters,
  maxSpellLevel,
  slotsFor,
  spellCounts,
} from "../../lib/srd/spellRules";
import { Counter, SpellDetails, SpellPicker, circleName } from "./SpellPicker";

const asBuild = (v: unknown): SheetBuild =>
  hasBuild(v) ? (v as SheetBuild) : {};
const asPlay = (v: unknown): SheetPlay =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as SheetPlay) : {};
const uniq = <T,>(list: T[]) => [...new Set(list)];

/** Ataques prontos: armas equipadas e magias que rolam, com a conta já feita. */
export function AttackList({ stats }: { stats: Stats }) {
  if (!stats.attacks.length && !stats.spell_attacks.length)
    return (
      <p>
        Nenhum ataque ainda. Equipe uma arma na mochila
        {stats.spell ? " ou escolha uma magia que role dano" : ""}.
      </p>
    );
  return (
    <ul className="ln-sb-attacks">
      {stats.attacks.map((a, i) => (
        <li key={"w" + i}>
          <strong>{a.name}</strong>
          <span>{attackText(a)}</span>
          {!a.proficient && (
            <small className="ln-sb-warn">
              Sem proficiência: o bônus de {signed(stats.pb)} não entra.
            </small>
          )}
        </li>
      ))}
      {stats.spell_attacks.map((sp, i) => (
        <li key={"s" + i}>
          <strong>{sp.name}</strong>
          <span>
            {[
              circleName(sp.level),
              sp.to_hit !== null
                ? signed(sp.to_hit) + " para acertar"
                : sp.dc !== null
                  ? "CD " +
                    sp.dc +
                    (sp.save !== null ? " de " + abilities[sp.save] : "")
                  : sp.mode === "cura"
                    ? "cura"
                    : "acerta sempre",
              sp.damage +
                (sp.mode === "cura" ? " PV" : sp.type ? " " + sp.type : "") +
                (sp.beams > 1 ? " por raio, " + sp.beams + " raios" : ""),
            ].join(" · ")}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Espaços de magia e preparadas: grava na hora, sem revisão do mestre. */
export function SpellPlay({
  char,
  guide,
  uid,
  role,
}: {
  char: Char;
  guide: Guide;
  uid: string;
  role: string;
}) {
  const client = useQueryClient(),
    build = asBuild(char.sheet_build),
    saved = asPlay(char.sheet_play),
    [play, setPlay] = useState<SheetPlay>(saved),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => setPlay(asPlay(char.sheet_play)), [char.sheet_play]);
  const cls = casterOf(guide),
    slots = slotsFor(guide.classId ?? "", char.level),
    used = play.slots_used ?? emptySlots(),
    pact = cls === "warlock";
  const known = (build.spells_known ?? [])
      .map((id) => spells.find((sp) => sp.id === id))
      .filter((sp) => !!sp),
    always = alwaysPrepared(guide),
    prepares = !!cls && casters[cls].learns !== "known",
    prepared = play.prepared ?? [],
    counts = cls
      ? spellCounts(
          spells,
          cls,
          char.level,
          spellModifier(char, build),
          build.spells_known ?? [],
          prepared,
          guide.subclassId,
        )
      : null;
  async function store(next: SheetPlay) {
    const problem = playProblem(next, build);
    if (problem) return setError(problem);
    const before = play;
    setPlay(next);
    setBusy(true);
    setError("");
    try {
      await guildRpc("play_save", { character_id: char.id, play: next });
      await invalidateAction(client, uid, role, "play_save");
    } catch (e) {
      setPlay(before);
      setError(e instanceof Error ? e.message : "Não foi possível gravar.");
    } finally {
      setBusy(false);
    }
  }
  const setUsed = (level: number, n: number) => {
    const next = [...used];
    next[level] = n;
    void store({ ...play, slots_used: next });
  };
  const any = slots.some((n) => n > 0);
  return (
    <div className="ln-sb-play">
      {error && <Notice alert>{error}</Notice>}
      {any && (
        <div className="ln-sb-slots">
          <h3>{pact ? "Espaços do pacto" : "Espaços de magia"}</h3>
          {slots.map((n, level) =>
            n ? (
              <div key={level} className="ln-sb-slot-row">
                <span>
                  {circleName(level + 1)}
                  <small>
                    {Math.max(0, n - (used[level] ?? 0))} de {n}{" "}
                    {plural(n, "livre", "livres")}
                  </small>
                </span>
                <div className="ln-sb-slot-marks">
                  {Array.from({ length: n }, (_, i) => {
                    const spent = i < (used[level] ?? 0);
                    return (
                      <button
                        key={i}
                        type="button"
                        aria-pressed={spent}
                        disabled={busy}
                        aria-label={
                          "Espaço " +
                          (i + 1) +
                          " de " +
                          n +
                          " do " +
                          circleName(level + 1) +
                          (spent ? ", gasto" : ", livre")
                        }
                        onClick={() => setUsed(level, spent ? i : i + 1)}
                      >
                        <span aria-hidden="true">{spent ? "✕" : "◇"}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null,
          )}
          <Button
            disabled={busy || used.every((n) => !n)}
            reason={busy ? "Gravando…" : "Nenhum espaço gasto."}
            onClick={() => void store({ ...play, slots_used: emptySlots() })}
          >
            {pact ? "Descanso curto ou longo" : "Descanso longo"}
          </Button>
        </div>
      )}
      {prepares && counts?.prepared && (
        <div className="ln-sb-prepared">
          <h3>Preparadas hoje</h3>
          <Counter
            label="Preparadas"
            chosen={counts.prepared.chosen}
            allowed={counts.prepared.allowed}
            one="magia"
            many="magias"
          />
          {always.length > 0 && (
            <p>
              Sempre preparadas pela subclasse:{" "}
              {always
                .map((id) => spells.find((sp) => sp.id === id)?.name ?? id)
                .join(", ")}
              .
            </p>
          )}
          <ul className="ln-sb-spells">
            {known
              .filter((sp) => sp.level > 0 && !always.includes(sp.id))
              .map((sp) => {
                const on = prepared.includes(sp.id),
                  full =
                    !on && counts.prepared!.chosen >= counts.prepared!.allowed;
                return (
                  <li key={sp.id} className={on ? "ln-sb-on" : ""}>
                    <label>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={busy || full}
                        onChange={() =>
                          void store({
                            ...play,
                            prepared: on
                              ? prepared.filter((x) => x !== sp.id)
                              : [...prepared, sp.id],
                          })
                        }
                      />
                      <span>
                        <strong>{sp.name}</strong>
                        <small>
                          {circleName(sp.level)} · {sp.school}
                          {full ? " · limite alcançado" : ""}
                        </small>
                      </span>
                    </label>
                  </li>
                );
              })}
          </ul>
        </div>
      )}
      {known.length > 0 && (
        <div className="ln-sb-known">
          <h3>{prepares ? "Truques e repertório" : "Magias da ficha"}</h3>
          <ul className="ln-sb-spells">
            {known
              .filter(
                (sp) =>
                  !prepares ||
                  sp.level === 0 ||
                  prepared.includes(sp.id) ||
                  always.includes(sp.id),
              )
              .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
              .map((sp) => (
                <li key={sp.id}>
                  <span>
                    <strong>{sp.name}</strong>
                    <small>
                      {circleName(sp.level)} · {sp.school}
                    </small>
                  </span>
                  <SpellDetails spell={sp} />
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** A ficha calculada da tela de leitura: ataques e magias. */
export function BuiltSheet({
  char,
  inventory,
  items,
  uid,
  role,
  part,
}: {
  char: Char;
  inventory: Inventory[];
  items: Item[];
  uid: string;
  role: string;
  part: "attacks" | "spells";
}) {
  const guide = guideOf(char),
    build = asBuild(char.sheet_build),
    stats = statsFor(
      char,
      gearEntries(inventory, items),
      build,
      attackSpells(build, asPlay(char.sheet_play), guide),
    );
  if (part === "attacks") return <AttackList stats={stats} />;
  return (
    <>
      {stats.spell && (
        <p className="ln-sb-spellline">
          {abilities[stats.spell.ability]}: {signed(stats.spell.attack)} para
          acertar · CD {stats.spell.dc}
        </p>
      )}
      <SpellPlay char={char} guide={guide} uid={uid} role={role} />
      {!casterOf(guide) && !(build.spells_known ?? []).length && (
        <p>Sem magias na ficha.</p>
      )}
    </>
  );
}

function Check({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: ReactNode;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <label className="ln-sb-check">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

/**
 * Seções guiadas do editor. A ficha montada nasce do texto antigo e da classe na
 * primeira abertura; o editor grava com "build_save" junto com o resto.
 */
export function SheetBuilder({
  char,
  build: value,
  onChange,
  inventory,
  items,
  uid,
  role,
  ids,
  extra,
  onUseCombat,
}: {
  char: Char;
  build: SheetBuild | null;
  onChange: (build: SheetBuild) => void;
  inventory: Inventory[];
  items: Item[];
  uid: string;
  role: string;
  /** Ids dos títulos, para a navegação do editor. */
  ids: {
    skills: string;
    prof: string;
    spells: string;
    attacks: string;
    gear: string;
  };
  /** Campos de texto que continuam livres, no fim de "Perícias e resistências". */
  extra: ReactNode;
  onUseCombat: (values: Record<string, string>) => void;
}) {
  const guide = guideOf(char),
    fresh = !hasBuild(char.sheet_build);
  // Primeira abertura: nasce do texto antigo. Depois de subir de nível, acompanha a tabela
  // (Faz-Tudo, resistências do nível, lista de quem prepara da classe inteira).
  useEffect(() => {
    if (!value) onChange(defaultBuild(char, guide));
    else {
      const synced = syncBuild(value, guide);
      if (JSON.stringify(synced) !== JSON.stringify(value)) onChange(synced);
    }
  }, []);
  if (!value) return null;
  const b = value,
    set = (patch: Partial<SheetBuild>) => onChange({ ...b, ...patch });
  const sg = skillGuide(guide),
    trained = b.skills ?? {},
    known = guide.classId !== null,
    classChosen = Object.keys(trained).filter(
      (sp) => sg.options.includes(sp) && !sg.granted.includes(sp),
    ).length,
    experts = Object.values(trained).filter((t) => t === "expert").length,
    classSaves = guide.classId ? grantedSaves(guide) : [];
  const granted = grantedProficiencies(guide),
    cls = casterOf(guide),
    level = char.level,
    mod = spellModifier(char, b),
    avail = cls
      ? availableSpells(spells, cls, level, guide.subclassId)
      : {
          cantrips: spells.filter((sp) => sp.level === 0),
          leveled: spells.filter((sp) => sp.level > 0),
        },
    counts = cls
      ? spellCounts(
          spells,
          cls,
          level,
          mod,
          b.spells_known ?? [],
          [],
          guide.subclassId,
        )
      : null,
    prepares = !!cls && casters[cls].learns === "prepared";
  const stats = statsFor(
    char,
    gearEntries(inventory, items),
    b,
    attackSpells(b, asPlay(char.sheet_play), guide),
  );
  const savedSame =
    JSON.stringify(asBuild(char.sheet_build)) === JSON.stringify(b);
  function toggleSkill(name: string, kind: "proficient" | "expert") {
    const next = { ...trained };
    if (kind === "expert") {
      if (!next[name]) return;
      next[name] = next[name] === "expert" ? "proficient" : "expert";
    } else if (next[name]) delete next[name];
    else next[name] = "proficient";
    set({ skills: next });
  }
  const weaponLeft = weaponOptions.filter(
    ([id]) => !(b.weapon_prof ?? []).includes(id),
  );
  const showStyle =
    ["fighter", "paladin", "ranger"].includes(guide.classId ?? "") ||
    !!b.fighting_style;
  return (
    <>
      {fresh && (
        <Notice>
          Primeira vez na ficha automática: as escolhas abaixo já vêm do que a
          ficha antiga e a classe dizem. Confira e salve para o mestre revisar.
        </Notice>
      )}
      <Card>
        <h2 id={ids.skills}>Perícias e resistências</h2>
        {!known && (
          <p className="ln-sb-note">
            {char.class_name || "A classe"} não está no SRD 5.1: escolha livre,
            e o mestre confere.
          </p>
        )}
        <div className="ln-edit-fields">
          <div>
            <h3>Perícias</h3>
            <div className="ln-sb-counters" aria-live="polite">
              {known && sg.count > 0 && (
                <Counter
                  label="Da classe"
                  chosen={classChosen}
                  allowed={sg.count}
                  one="perícia"
                  many="perícias"
                />
              )}
              {sg.expertise > 0 && (
                <Counter
                  label="Especializações"
                  chosen={experts}
                  allowed={sg.expertise}
                  one="especialização"
                  many="especializações"
                />
              )}
            </div>
            <div className="ln-training-list">
              {skills.map(([name, at]) => {
                const on = !!trained[name],
                  from = sg.granted.includes(name)
                    ? "da raça ou do antecedente"
                    : sg.options.includes(name)
                      ? "opção da classe"
                      : on && known
                        ? "fora das opções: o mestre confere"
                        : "",
                  blocked =
                    known &&
                    !on &&
                    (sg.granted.includes(name)
                      ? false
                      : !sg.options.includes(name) || classChosen >= sg.count);
                const starOk =
                  on && (trained[name] === "expert" || experts < sg.expertise);
                return (
                  <div className="ln-training-row" key={name}>
                    <label>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={blocked}
                        onChange={() => toggleSkill(name, "proficient")}
                      />
                      <span>
                        {name}
                        <small>{abilityShort[at]}</small>
                        {from && <small>{from}</small>}
                      </span>
                    </label>
                    {(sg.expertise > 0 || trained[name] === "expert") && (
                      <button
                        type="button"
                        className="ln-training-star"
                        aria-label={"Especialização em " + name}
                        aria-pressed={trained[name] === "expert"}
                        disabled={!starOk}
                        title={
                          !on
                            ? "Exige proficiência"
                            : !starOk
                              ? "Limite de especializações alcançado"
                              : undefined
                        }
                        onClick={() => toggleSkill(name, "expert")}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.9-6.2-3.3-6.2 3.3 1.2-6.9-5-4.9 6.9-1Z" />
                        </svg>
                      </button>
                    )}
                    <strong>{signed(stats.skill_bonus[name] ?? 0)}</strong>
                  </div>
                );
              })}
            </div>
            {guide.classId === "bard" || b.half_prof ? (
              <Check
                label="Faz-Tudo"
                hint="Metade da proficiência nas perícias sem treino e na iniciativa."
                checked={!!b.half_prof}
                onChange={() => set({ half_prof: !b.half_prof })}
              />
            ) : null}
          </div>
          <div>
            <h3>Testes de resistência</h3>
            {classSaves.length > 0 && (
              <p className="ln-sb-note">
                Da classe: {classSaves.map((i) => abilities[i]).join(" e ")}.
              </p>
            )}
            <div className="ln-training-list">
              {abilities.map((name, i) => (
                <div className="ln-training-row" key={name}>
                  <label>
                    <input
                      type="checkbox"
                      checked={(b.saves ?? []).includes(i)}
                      onChange={() =>
                        set({
                          saves: (b.saves ?? []).includes(i)
                            ? (b.saves ?? []).filter((x) => x !== i)
                            : [...(b.saves ?? []), i].sort((x, y) => x - y),
                        })
                      }
                    />
                    <span>
                      {name}
                      {classSaves.includes(i) && <small>da classe</small>}
                    </span>
                  </label>
                  <strong>{signed(stats.save_bonus[i])}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
        {extra}
      </Card>
      <Card>
        <h2 id={ids.prof}>Proficiências</h2>
        <fieldset className="ln-sb-fieldset">
          <legend>Armaduras</legend>
          <div className="ln-sb-checks">
            {armorKinds.map((k) => (
              <Check
                key={k}
                label={armorLabels[k]}
                hint={granted.armor.includes(k) ? "da classe" : undefined}
                checked={(b.armor_prof ?? []).includes(k)}
                onChange={() =>
                  set({
                    armor_prof: (b.armor_prof ?? []).includes(k)
                      ? (b.armor_prof ?? []).filter((x) => x !== k)
                      : [...(b.armor_prof ?? []), k],
                  })
                }
              />
            ))}
          </div>
        </fieldset>
        <fieldset className="ln-sb-fieldset">
          <legend>Armas</legend>
          <ul className="ln-sb-tags">
            {(b.weapon_prof ?? []).map((w) => (
              <li key={w}>
                <span>
                  {weaponLabel(w)}
                  {granted.weapons.includes(w) && (
                    <small> · da classe ou raça</small>
                  )}
                </span>
                <button
                  type="button"
                  aria-label={"Tirar " + weaponLabel(w)}
                  onClick={() =>
                    set({
                      weapon_prof: (b.weapon_prof ?? []).filter((x) => x !== w),
                    })
                  }
                >
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
          <label>
            Acrescentar arma
            <select
              value=""
              onChange={(e) =>
                e.target.value &&
                set({
                  weapon_prof: uniq([
                    ...(b.weapon_prof ?? []),
                    e.target.value,
                  ]).slice(0, 40),
                })
              }
            >
              <option value="">Escolha…</option>
              {weaponLeft.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {known && (
            <Button
              variant="ghost"
              onClick={() =>
                set({ weapon_prof: granted.weapons, armor_prof: granted.armor })
              }
            >
              Voltar ao que a classe e a raça dão
            </Button>
          )}
        </fieldset>
        <div className="ln-edit-fields">
          <label>
            Classe de armadura sem armadura
            <select
              value={b.ac_formula ?? "armadura"}
              onChange={(e) =>
                set({ ac_formula: e.target.value as SheetBuild["ac_formula"] })
              }
            >
              {acFormulas.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {showStyle && (
            <label>
              Estilo de luta
              <select
                value={b.fighting_style ?? ""}
                onChange={(e) =>
                  set({
                    fighting_style: (e.target.value ||
                      null) as SheetBuild["fighting_style"],
                  })
                }
              >
                <option value="">Nenhum</option>
                {fightingStyles.map(([k, label, hint]) => (
                  <option key={k} value={k}>
                    {label}: {hint}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Atributo de conjuração
            <select
              value={b.spell_ability ?? ""}
              onChange={(e) =>
                set({
                  spell_ability:
                    e.target.value === "" ? null : Number(e.target.value),
                })
              }
            >
              <option value="">Nenhum</option>
              {abilities.map((a, i) => (
                <option key={a} value={i}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          {(["initiative", "ac"] as const).map((k) => (
            <label key={k}>
              {k === "ac"
                ? "Outro bônus na CA (talento, magia)"
                : "Outro bônus na iniciativa"}
              <select
                value={b.bonus?.[k] ?? 0}
                onChange={(e) =>
                  set({ bonus: { ...b.bonus, [k]: Number(e.target.value) } })
                }
              >
                {Array.from({ length: 16 }, (_, i) => i - 5).map((v) => (
                  <option key={v} value={v}>
                    {v === 0 ? "Nenhum" : signed(v)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </Card>
      <Card>
        <h2 id={ids.spells}>Magias</h2>
        {cls || (b.spells_known ?? []).length ? (
          <>
            {cls && (
              <p className="ln-sb-note">
                Lista de {char.class_name}
                {maxSpellLevel(cls, level)
                  ? ", até o " + circleName(maxSpellLevel(cls, level))
                  : ", ainda só truques"}
                .{" "}
                {prepares &&
                  "Toda a lista desses círculos fica na ficha: escolha as do dia em “Preparadas hoje”."}
              </p>
            )}
            <SpellPicker
              options={[...avail.cantrips, ...avail.leveled]}
              chosen={b.spells_known ?? []}
              onChange={(ids) =>
                set({
                  spells_known: uniq(
                    prepares ? [...ids, ...autoSpells(guide)] : ids,
                  ).slice(0, 100),
                })
              }
              cantripLimit={counts ? counts.cantrips.allowed : 99}
              knownLimit={
                counts ? (prepares ? null : counts.known.allowed) : 100
              }
              knownLabel={cls === "wizard" ? "No grimório" : "Conhecidas"}
              locked={alwaysPrepared(guide)}
            />
            {savedSame && hasBuild(char.sheet_build) ? (
              <SpellPlay char={char} guide={guide} uid={uid} role={role} />
            ) : (
              <p className="ln-sb-note">
                Espaços de magia e preparadas ficam na ficha, aba Magias, depois
                de salvar.
              </p>
            )}
          </>
        ) : (
          <p>{char.class_name || "A classe"} não conjura magias neste nível.</p>
        )}
      </Card>
      <Card>
        <h2 id={ids.attacks}>Ataques</h2>
        <AttackList stats={stats} />
        <p className="ln-sb-note">
          {acText(stats)} · Iniciativa {signed(stats.initiative)}
        </p>
        <Button
          onClick={() =>
            onUseCombat({
              armor_class: String(stats.ac.total),
              initiative: signed(stats.initiative),
            })
          }
        >
          Usar a CA e a iniciativa calculadas
        </Button>
        {stats.warnings.length > 0 && (
          <ul className="ln-sb-warnings">
            {stats.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <h2 id={ids.gear}>Equipamento</h2>
        <p>
          O equipamento vem da mochila: o que está equipado entra nos ataques e
          na CA.{" "}
          <Link to={"/personagens/" + encodeURIComponent(char.id)}>
            Abrir a mochila na ficha
          </Link>
        </p>
        {inventory.length > 0 && (
          <ul className="ln-sb-gear">
            {gearEntries(inventory, items).map((e) => (
              <li key={e.item_id}>
                {e.name} <small>×{e.quantity}</small>
                {e.equipped > 0 && <small> · equipado</small>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <details className="ln-sb-old">
        <summary>Anotações da versão anterior</summary>
        <p className="ln-sb-note">
          O que estava escrito à mão antes da ficha automática. Fica guardado e
          a mesa virtual continua lendo.
        </p>
        {[
          "skills",
          "saving_throws",
          "proficiencies",
          "spells",
          "spell_slots",
          "equipment",
          "armor_class",
        ].map((k) => (
          <div key={k}>
            <h4>{sheetFields.find(([key]) => key === k)?.[1]}</h4>
            <p className="ln-preserve">
              {char.sheet_details?.[k] || "Não registrado"}
            </p>
          </div>
        ))}
      </details>
    </>
  );
}
function grantedSaves(g: Guide): number[] {
  return syncBuild({ saves: [] }, g).saves ?? [];
}

/**
 * Magias novas ao subir de nível (ciclo 22): só aparece com a ficha montada e quando a
 * tabela da classe dá truques ou magias a mais.
 */
export function EvolutionSpells({
  char,
  uid,
  role,
}: {
  char: Char;
  uid: string;
  role: string;
}) {
  const client = useQueryClient(),
    guide = guideOf(char),
    cls = casterOf(guide),
    saved = asBuild(char.sheet_build),
    [build, setBuild] = useState<SheetBuild>(() => syncBuild(saved, guide)),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState(false);
  if (!cls || !hasBuild(char.sheet_build)) return null;
  const counts = spellCounts(
      spells,
      cls,
      char.level,
      spellModifier(char, build),
      build.spells_known ?? [],
      [],
      guide.subclassId,
    ),
    prepares = casters[cls].learns === "prepared",
    avail = availableSpells(spells, cls, char.level, guide.subclassId);
  const open =
    counts.cantrips.chosen < counts.cantrips.allowed ||
    (!prepares &&
      counts.known.allowed !== null &&
      counts.known.chosen < counts.known.allowed);
  const changed = JSON.stringify(build) !== JSON.stringify(saved);
  if (!open && !changed && !done) return null;
  async function save() {
    setBusy(true);
    setError("");
    try {
      await guildRpc("build_save", {
        character_id: char.id,
        build,
        expected: saved,
      });
      await invalidateAction(client, uid, role, "build_save");
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível gravar.");
    } finally {
      setBusy(false);
    }
  }
  if (done)
    return (
      <Notice>
        Magias novas registradas. A ficha foi para a revisão do mestre.
      </Notice>
    );
  return (
    <div className="ln-sb-evolution">
      <h3>Magias novas</h3>
      <p className="ln-sb-note">
        No nível {char.level}, a tabela de {char.class_name} dá:{" "}
        {counts.cantrips.allowed}{" "}
        {plural(counts.cantrips.allowed, "truque", "truques")}
        {counts.known.allowed !== null && !prepares
          ? " e " +
            counts.known.allowed +
            " " +
            plural(counts.known.allowed, "magia", "magias")
          : ""}
        {prepares ? "; a lista da classe já foi atualizada" : ""}.
      </p>
      <SpellPicker
        options={[...avail.cantrips, ...avail.leveled]}
        chosen={build.spells_known ?? []}
        onChange={(ids) =>
          setBuild({
            ...build,
            spells_known: uniq(
              prepares ? [...ids, ...autoSpells(guide)] : ids,
            ).slice(0, 100),
          })
        }
        cantripLimit={counts.cantrips.allowed}
        knownLimit={prepares ? null : counts.known.allowed}
        knownLabel={cls === "wizard" ? "No grimório" : "Conhecidas"}
        locked={alwaysPrepared(guide)}
        disabled={busy}
      />
      {error && <Notice alert>{error}</Notice>}
      <Button
        variant="primary"
        disabled={busy || !changed}
        reason={busy ? "Gravando…" : "Escolha as magias novas para gravar."}
        onClick={() => void save()}
      >
        Gravar magias novas
      </Button>
    </div>
  );
}
