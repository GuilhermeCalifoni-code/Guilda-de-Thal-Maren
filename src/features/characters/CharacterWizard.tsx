import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import "../../styles/lanterna/wizard.css";
import { Button, ConfirmDialog, Notice } from "../../components/ui";
import { guildRpc, invalidateAction } from "../../lib/rpc";
import { useFeature } from "../../lib/queries";
import { buildFromChoices } from "../../lib/sheetGuide";
import { spells as srdSpells } from "../../lib/srd/spells";
import { SpellPicker, circleName } from "./SpellPicker";
import { supabase } from "../../lib/supabase";
import { draftKey } from "../../lib/draftKey";
import { abilities, modifier, signed } from "../../lib/sheet";
import {
  backgrounds,
  classes,
  classSkillChoice,
  classToolChoice,
  dragons,
  expertiseCount,
  formatSpeed,
  getBackground,
  getClass,
  getRace,
  getSubclass,
  getSubrace,
  grantedLanguages,
  grantedSkills,
  languageChoice,
  races,
  raceToolChoice,
  type AbilityIndex,
  type Build,
  type Feature,
} from "../../lib/srd";
import {
  bonusSoFar,
  bonusText,
  castsAtCreation,
  wizardSpells,
  classToolOptions,
  creationPayload,
  draftDetails,
  emptyDraft,
  expertiseOptions,
  lostCreation,
  matrix,
  prune,
  readDraft,
  stepIssues,
  steps,
  suggestedAbilities,
  swapAbility,
  type Draft,
  type StatKey,
} from "../../lib/characterWizard";
import { SrdCredits } from "../credits/SrdCredits";
const classCalls: Record<string, string> = {
  barbarian: "Luta movido pela fúria e aguenta o que derrubaria outros.",
  bard: "Encanta, inspira e resolve com música, lábia e magia.",
  cleric: "Cura e protege em nome de uma divindade.",
  druid: "Fala pela natureza e veste a forma das feras.",
  fighter: "Domina armas e armaduras e nunca para de atacar.",
  monk: "Faz do próprio corpo uma arma, veloz e precisa.",
  paladin: "Une espada, cura e um juramento sagrado.",
  ranger: "Caça, rastreia e conhece as terras selvagens.",
  rogue: "Age nas sombras e acerta onde dói.",
  sorcerer: "Carrega a magia no sangue.",
  warlock: "Recebeu poder em troca de um pacto.",
  wizard: "Estuda magia e guarda seus segredos num grimório.",
};
type Option = { value: string; label: string; hint?: string };
function Choice({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
}) {
  const name = useId();
  return (
    <fieldset className="ln-wz-field">
      <legend>{legend}</legend>
      <div className="ln-wz-options">
        {options.map((o) => (
          <label className="ln-wz-option" key={o.value}>
            <input
              type="radio"
              name={name}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            <span>
              <strong>{o.label}</strong>
              {o.hint && <small>{o.hint}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
/** Marcar vários até o limite; cheio, os demais esperam alguém ser desmarcado. */
function Pick({
  legend,
  options,
  value = [],
  count,
  onChange,
  children,
}: {
  legend: string;
  options: string[];
  value?: string[];
  count: number;
  onChange: (value: string[]) => void;
  children?: ReactNode;
}) {
  const full = value.length >= count;
  const box = (name: string) => {
    const checked = value.includes(name);
    return (
      <label
        className={
          "ln-wz-option ln-wz-check" + (full && !checked ? " ln-wz-off" : "")
        }
        key={name}
      >
        <input
          type="checkbox"
          checked={checked}
          disabled={full && !checked}
          onChange={() =>
            onChange(
              checked ? value.filter((v) => v !== name) : [...value, name],
            )
          }
        />
        <span>{name}</span>
      </label>
    );
  };
  return (
    <fieldset className="ln-wz-field">
      <legend>
        {legend}{" "}
        <span className="ln-wz-count" aria-live="polite">
          {value.length} de {count}
        </span>
      </legend>
      {children}
      <div className="ln-wz-options ln-wz-columns">{options.map(box)}</div>
    </fieldset>
  );
}
function Traits({ title, list }: { title: string; list: Feature[] }) {
  if (!list.length) return null;
  return (
    <div className="ln-wz-traits">
      <h4>{title}</h4>
      <dl>
        {list.map((f) => (
          <div key={f.name + f.level}>
            <dt>{f.name}</dt>
            <dd>{f.summary}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
function DragonChoice({
  legend,
  value,
  breath,
  onChange,
}: {
  legend: string;
  value?: string | null;
  breath?: boolean;
  onChange: (id: string) => void;
}) {
  return (
    <Choice
      legend={legend}
      value={value ?? ""}
      onChange={onChange}
      options={dragons.map((d) => ({
        value: d.id,
        label: d.name,
        hint: "Dano: " + d.damage + (breath ? " · " + d.breath : ""),
      }))}
    />
  );
}
export function CharacterWizard({
  uid,
  role,
  onClose,
  onManual,
  onCreated,
}: {
  uid: string;
  role: string;
  onClose: () => void;
  onManual: () => void;
  onCreated: (id: string | undefined, message: string) => void;
}) {
  const client = useQueryClient(),
    key = draftKey(uid);
  const [draft, setDraft] = useState<Draft>(() => {
      try {
        return readDraft(key, window.localStorage);
      } catch {
        return emptyDraft();
      }
    }),
    [issues, setIssues] = useState<string[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [discard, setDiscard] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null),
    alert = useRef<HTMLDivElement>(null),
    done = useRef(false);
  const store = (value: Draft) => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Sem armazenamento, o rascunho vale só enquanto a página estiver aberta.
    }
  };
  useEffect(() => {
    const blank = JSON.stringify(draft) === JSON.stringify(emptyDraft());
    if (!done.current && !blank) store(draft);
  }, [draft]);
  // Ao trocar de passo, quem usa teclado ou leitor de tela começa pelo título.
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current
      ?.closest(".ln-wizard")
      ?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [draft.step]);
  useEffect(() => {
    if (issues.length) alert.current?.focus();
  }, [issues]);
  const step = steps[draft.step],
    b = draft.build,
    race = b.raceId ? getRace(b.raceId) : null,
    c = b.classId ? getClass(b.classId) : null,
    bonus = bonusSoFar(b);
  const change = (patch: Partial<Draft>) => {
    setIssues([]);
    setDraft((d) => ({ ...d, ...patch }));
  };
  /** Raça, classe e atributos refazem as contas: valor trocado à mão cairia velho. */
  const recalculates = ["raceId", "classId", "abilities", "raceAbilities"];
  const build = (patch: Partial<Build>, more: Partial<Draft> = {}) =>
    change({
      ...(recalculates.some((k) => k in patch) ? { stats: {} } : {}),
      ...more,
      build: prune({ ...b, ...patch }),
    });
  const go = (to: number) =>
    change({ step: to, reached: Math.max(draft.reached, to) });
  // Ciclo 22: "Magias" só para quem conjura desde o 1º nível.
  const caster = !!b.classId && castsAtCreation(b.classId),
    shown = steps
      .map((s, i) => ({ ...s, i }))
      .filter((st) => st.id !== "spells" || caster),
    position = shown.findIndex((st) => st.i === draft.step),
    sheetBuildOn = useFeature({ uid, role }, "sheet_build"),
    spellStep = caster ? wizardSpells(draft) : null;
  const skip = (to: number, dir: 1 | -1) =>
    steps[to]?.id === "spells" && !caster ? to + dir : to;
  function next() {
    const found = stepIssues(step.id, draft);
    if (found.length) setIssues(found);
    else go(skip(draft.step + 1, 1));
  }
  let details: Record<string, string> | null = null;
  try {
    details = race && c ? draftDetails(draft) : null;
  } catch {
    // Ainda faltam escolhas: os números aparecem quando fecharem a conta.
  }
  let calculated: Record<string, string> | null = null;
  try {
    calculated = race && c ? draftDetails({ ...draft, stats: {} }) : null;
  } catch {
    // Idem.
  }
  async function leave(id: string | undefined, message: string) {
    done.current = true;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Nada a limpar.
    }
    await invalidateAction(client, uid, role, "character_create").catch(
      () => {},
    );
    onCreated(id, message);
  }
  async function finish() {
    if (busy) return;
    const found = steps.flatMap(({ id }) => stepIssues(id, draft));
    if (found.length) {
      setIssues([...new Set(found)]);
      return;
    }
    setBusy(true);
    setError("");
    const { create, background, subclass } = creationPayload(draft);
    const chosen = caster ? (spellStep?.chosen ?? []) : [];
    if (chosen.length)
      create.details = {
        ...create.details,
        spells: chosen
          .map((x) => srdSpells.find((sp) => sp.id === x)?.name ?? x)
          .join(", "),
      };
    let id = draft.createdId;
    try {
      if (!id) {
        if (!supabase) throw new Error("Banco indisponível.");
        const mine = await supabase
          .from("guild_characters")
          .select("id,name")
          .eq("owner_id", uid);
        if (mine.error)
          throw new Error("Não foi possível consultar seus personagens.");
        const rows = mine.data as { id: string; name: string }[];
        id = lostCreation(draft.before, create.name, rows);
        if (!id) {
          const saved = { ...draft, before: rows.map((r) => r.id) };
          store(saved);
          setDraft(saved);
        }
      }
      if (!id) {
        const created = await guildRpc("character_create", create);
        id = created?.id;
        if (id && (background || subclass)) {
          // Gravado já: se a página cair agora, voltar não cria outro igual.
          const saved = { ...draft, createdId: id };
          store(saved);
          setDraft(saved);
        }
      }
      if (id && (background || subclass))
        await guildRpc("character_edit", {
          id,
          name: create.name,
          bio: create.bio,
          background,
          subclass,
          sheet_notes: "",
        });
      // Ciclo 22: a ficha montada nasce junto. Se falhar, o personagem já existe e a
      // ficha antiga vale; o jogador organiza depois, no editor.
      let organized = true;
      if (id && sheetBuildOn)
        await guildRpc("build_save", {
          character_id: id,
          build: buildFromChoices(b, chosen),
        }).catch(() => (organized = false));
      await leave(
        id,
        create.name +
          " entrou no livro da Guilda. A ficha já está pronta para reservar contratos." +
          (organized
            ? ""
            : " A ficha automática ficou para depois: abra a edição da ficha para organizá-la."),
      );
    } catch (e) {
      const reason =
        e instanceof Error ? e.message : "Não foi possível concluir.";
      setError(
        id
          ? "Seu personagem foi criado, mas faltou registrar o antecedente ou a subclasse. Tente de novo: ele não será criado outra vez. " +
              reason
          : reason,
      );
      if (id)
        void invalidateAction(client, uid, role, "character_create").catch(
          () => {},
        );
      setBusy(false);
    }
  }
  const locked = !!draft.createdId;
  const review = (keyName: StatKey, label: string, mode?: "numeric") => (
    <label>
      {label}
      <input
        value={draft.stats[keyName] ?? calculated?.[keyName] ?? ""}
        inputMode={mode}
        maxLength={20}
        disabled={locked}
        onChange={(e) =>
          change({ stats: { ...draft.stats, [keyName]: e.target.value } })
        }
      />
      <small>Calculado: {calculated?.[keyName] ?? "—"}</small>
    </label>
  );
  const language = race && c ? languageChoice(b) : null,
    skills = race && c ? classSkillChoice(b) : null,
    raceTools = race ? raceToolChoice(b) : null,
    classTools = c ? classToolChoice(b) : null,
    granted = race ? grantedSkills(b) : [],
    subrace = race ? getSubrace(b.raceId, b.subraceId) : null,
    subclass = c ? getSubclass(b.classId, b.subclassId) : null;
  return (
    <section className="ln-wizard" aria-label="Criação de personagem">
      <ol className="ln-wz-steps">
        {shown.map(({ i, ...s }, n) => (
          <li key={s.id}>
            <button
              type="button"
              aria-current={i === draft.step ? "step" : undefined}
              disabled={i > draft.reached || busy || locked}
              onClick={() => go(i)}
            >
              <span aria-hidden="true">{n + 1}</span>
              <span className="ln-wz-step-name">{s.label}</span>
            </button>
          </li>
        ))}
      </ol>
      <header className="ln-wz-head">
        <p>
          Passo {position + 1} de {shown.length} · {step.label}
        </p>
        <h2 ref={heading} tabIndex={-1}>
          {step.title}
        </h2>
      </header>
      <div className="ln-wz-body">
        <div className="ln-wz-main">
          {issues.length > 0 && (
            <div ref={alert} tabIndex={-1} className="ln-wz-alert">
              <Notice alert>
                {issues.map((issue) => (
                  <p key={issue}>{issue}</p>
                ))}
              </Notice>
            </div>
          )}
          {step.id === "race" && (
            <>
              <p>
                Sua raça dá bônus nos atributos, um jeito de andar pelo mundo e
                dons que a acompanham desde o berço.
              </p>
              <Choice
                legend="Raça"
                value={b.raceId}
                onChange={(raceId) => build({ raceId, subraceId: null })}
                options={races.map((r) => {
                  const s = r.subraces[0];
                  return {
                    value: r.id,
                    label: s ? s.name : r.name,
                    hint:
                      bonusText(
                        r.abilityBonuses.map(
                          (v, i) => v + (s?.abilityBonuses[i] ?? 0),
                        ),
                      ) +
                      (r.abilityChoice ? " e +1 em dois à escolha" : "") +
                      " · " +
                      formatSpeed(r.speedFeet),
                  };
                })}
              />
              {race && (
                <Traits
                  title={"O que " + (subrace ?? race).name + " traz"}
                  list={[...race.traits, ...(subrace?.traits ?? [])].filter(
                    (f) => f.level === 1,
                  )}
                />
              )}
              {b.raceId === "dragonborn" && (
                <DragonChoice
                  legend="Seu ancestral dragão"
                  breath
                  value={b.raceDragon}
                  onChange={(raceDragon) => build({ raceDragon })}
                />
              )}
            </>
          )}
          {step.id === "class" && (
            <>
              <p>
                A classe define como você luta, o que aprende a cada nível e
                quanto aguenta de pé.
              </p>
              <Choice
                legend="Classe"
                value={b.classId}
                onChange={(classId) =>
                  build({
                    classId,
                    subclassId: null,
                    ...(draft.arranged
                      ? {}
                      : { abilities: suggestedAbilities(classId) }),
                  })
                }
                options={classes.map((x) => ({
                  value: x.id,
                  label: x.name,
                  hint:
                    classCalls[x.id] +
                    " Dado de vida d" +
                    x.hitDie +
                    (x.spellcasting
                      ? ", conjura desde o nível " + x.spellcasting.level
                      : "") +
                    ".",
                }))}
              />
              {c && (
                <>
                  <Traits
                    title={"No nível 1, " + c.name + " tem"}
                    list={c.features.filter(
                      (f) =>
                        f.level === 1 &&
                        !(c.subclassLevel === 1 && f.name === c.subclassLabel),
                    )}
                  />
                  {c.subclassLevel === 1 && subclass ? (
                    <Traits
                      title={c.subclassLabel + ": " + subclass.name}
                      list={subclass.features.filter((f) => f.level === 1)}
                    />
                  ) : (
                    <p>
                      {c.subclassLabel}: você escolhe no nível {c.subclassLevel}
                      .
                    </p>
                  )}
                </>
              )}
              {b.subclassId === "draconic" && (
                <DragonChoice
                  legend="O dragão da sua linhagem"
                  value={b.subclassDragon}
                  onChange={(subclassDragon) => build({ subclassDragon })}
                />
              )}
            </>
          )}
          {step.id === "abilities" && race && c && (
            <>
              <p>
                Distribua os valores {matrix.join(", ")}. Ao mudar um, o
                atributo que tinha aquele valor recebe o antigo.
              </p>
              {race.abilityChoice && (
                <Pick
                  legend={"Bônus de " + race.name + ": +1 em dois atributos"}
                  count={race.abilityChoice.count}
                  options={race.abilityChoice.options.map((i) => abilities[i])}
                  value={(b.raceAbilities ?? []).map((i) => abilities[i])}
                  onChange={(names) =>
                    build({
                      raceAbilities: names.map(
                        (n) =>
                          (abilities as readonly string[]).indexOf(
                            n,
                          ) as AbilityIndex,
                      ),
                    })
                  }
                />
              )}
              <fieldset className="ln-wz-field">
                <legend>Atributos</legend>
                <div className="ln-wz-abilities">
                  {abilities.map((name, i) => {
                    const total = b.abilities[i] + bonus[i];
                    return (
                      <div key={name} className="ln-wz-ability">
                        <label>
                          <span>{name}</span>
                          <select
                            value={b.abilities[i]}
                            onChange={(e) =>
                              build(
                                {
                                  abilities: swapAbility(
                                    b.abilities,
                                    i,
                                    Number(e.target.value),
                                  ),
                                },
                                { arranged: true },
                              )
                            }
                          >
                            {matrix.map((v) => (
                              <option key={v}>{v}</option>
                            ))}
                          </select>
                        </label>
                        <p>
                          {bonus[i]
                            ? signed(bonus[i]) + " da raça"
                            : "sem bônus"}
                        </p>
                        <strong>
                          {total}{" "}
                          <span>(modificador {signed(modifier(total))})</span>
                        </strong>
                      </div>
                    );
                  })}
                </div>
              </fieldset>
              <Button
                onClick={() =>
                  build(
                    { abilities: suggestedAbilities(b.classId) },
                    { arranged: false },
                  )
                }
              >
                Usar a sugestão para {c.name}
              </Button>
            </>
          )}
          {step.id === "origin" && language && (
            <>
              <p>
                O antecedente é opcional. Se a sua história for outra, siga sem
                ele e escreva depois na ficha.
              </p>
              <Choice
                legend="Antecedente"
                value={b.backgroundId ?? ""}
                onChange={(id) => build({ backgroundId: id || null })}
                options={[
                  { value: "", label: "Escrevo o meu depois" },
                  ...backgrounds.map((x) => ({
                    value: x.id,
                    label: x.name,
                    hint:
                      "Perícias " +
                      x.skills.join(" e ") +
                      ", dois idiomas e equipamento.",
                  })),
                ]}
              />
              {getBackground(b.backgroundId) && (
                <Traits
                  title="O que o antecedente traz"
                  list={getBackground(b.backgroundId)!.traits}
                />
              )}
              <p>Você já fala {grantedLanguages(b).join(", ")}.</p>
              {language.required + language.optional > 0 && (
                <Pick
                  legend={
                    language.required
                      ? "Idiomas à sua escolha"
                      : "Idioma do inimigo favorito (opcional)"
                  }
                  count={language.required + language.optional}
                  options={[...language.options, ...language.withPermission]}
                  value={b.languages}
                  onChange={(languages) => build({ languages })}
                >
                  <p>
                    {language.required > 0 && language.optional > 0
                      ? "Um deles é opcional: o idioma do seu inimigo favorito. "
                      : ""}
                    Combine com o mestre antes de escolher{" "}
                    {language.withPermission.join(", ")}.
                  </p>
                </Pick>
              )}
            </>
          )}
          {step.id === "skills" && race && c && skills && (
            <>
              <p>
                Em perícia treinada, você soma o bônus de proficiência, que
                começa em +2.
              </p>
              {granted.length > 0 && (
                <p>Você já é treinado em {granted.join(", ")}.</p>
              )}
              {race.skillChoice && (
                <Pick
                  legend={"Perícias de " + race.name}
                  count={race.skillChoice.count}
                  options={race.skillChoice.options.filter(
                    (skill) =>
                      !granted.includes(skill) &&
                      !b.classSkills?.includes(skill),
                  )}
                  value={b.raceSkills}
                  onChange={(raceSkills) => build({ raceSkills })}
                />
              )}
              <Pick
                legend={"Perícias de " + c.name}
                count={skills.count}
                options={skills.options}
                value={b.classSkills}
                onChange={(classSkills) => build({ classSkills })}
              />
              {expertiseCount(b) > 0 && (
                <Pick
                  legend="Especialização"
                  count={expertiseCount(b)}
                  options={expertiseOptions(b)}
                  value={b.expertise}
                  onChange={(expertise) => build({ expertise })}
                >
                  <p>Dobra o bônus de proficiência no que você já treinou.</p>
                </Pick>
              )}
              {raceTools && (
                <Pick
                  legend={"Ofício de " + race.name}
                  count={raceTools.count}
                  options={raceTools.options.filter(
                    (t) => !b.classTools?.includes(t),
                  )}
                  value={b.raceTools}
                  onChange={(tools) => build({ raceTools: tools })}
                />
              )}
              {classTools && (
                <Pick
                  legend={
                    c.id === "bard"
                      ? "Instrumentos musicais"
                      : "Ferramenta ou instrumento de " + c.name
                  }
                  count={classTools.count}
                  options={classToolOptions(b)}
                  value={b.classTools}
                  onChange={(tools) => build({ classTools: tools })}
                />
              )}
            </>
          )}
          {step.id === "spells" && race && c && spellStep && (
            <>
              <p>
                {spellStep.prepares
                  ? "Escolha os truques. As magias de " +
                    circleName(1) +
                    " de " +
                    c.name +
                    " entram todas na ficha, e a cada dia você prepara algumas."
                  : c.id === "wizard"
                    ? "Escolha os truques e as seis magias do seu grimório."
                    : "Escolha os truques e as magias que você conhece."}
              </p>
              <SpellPicker
                options={[
                  ...spellStep.avail.cantrips,
                  ...spellStep.avail.leveled,
                ]}
                chosen={spellStep.chosen}
                onChange={(ids) => change({ spells: ids })}
                cantripLimit={spellStep.counts.cantrips.allowed}
                knownLimit={
                  spellStep.prepares ? null : spellStep.counts.known.allowed
                }
                knownLabel={c.id === "wizard" ? "No grimório" : "Conhecidas"}
                disabled={locked}
              />
            </>
          )}
          {step.id === "review" && race && c && (
            <>
              <p>
                Confira os números. Eles saem das suas escolhas, e você pode
                trocar qualquer um, por exemplo a CA se já usa armadura.
              </p>
              <div className="ln-edit-fields">
                <label>
                  Nome
                  <input
                    value={draft.name}
                    maxLength={80}
                    required
                    disabled={locked}
                    onChange={(e) => change({ name: e.target.value })}
                  />
                </label>
                {review("hp_max", "PV máximos", "numeric")}
                {review("armor_class", "Classe de armadura", "numeric")}
                {review("initiative", "Iniciativa")}
                {review("speed", "Deslocamento")}
                <label className="ln-wz-wide">
                  História (opcional)
                  <textarea
                    value={draft.bio}
                    maxLength={5000}
                    rows={4}
                    disabled={locked}
                    onChange={(e) => change({ bio: e.target.value })}
                  />
                </label>
              </div>
              {Object.keys(draft.stats).length > 0 && !locked && (
                <Button onClick={() => change({ stats: {} })}>
                  Voltar aos valores calculados
                </Button>
              )}
              <p>
                Depois de registrar, complete na ficha
                {c.spellcasting?.level === 1 && !spellStep
                  ? " as magias, os espaços de magia e"
                  : ""}{" "}
                o equipamento. O mestre confere a ficha, e você já pode reservar
                enquanto isso.
              </p>
            </>
          )}
        </div>
        <aside className="ln-wz-summary" aria-label="Seu aventureiro até aqui">
          <h3>Seu aventureiro até aqui</h3>
          <p>
            {race ? (subrace ?? race).name : "Raça a escolher"} ·{" "}
            {c ? c.name : "classe a escolher"}
          </p>
          {race && c && (
            <dl>
              {abilities.map((name, i) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{b.abilities[i] + bonus[i]}</dd>
                </div>
              ))}
            </dl>
          )}
          {details ? (
            <>
              <dl>
                <div>
                  <dt>PV</dt>
                  <dd>{details.hp_max}</dd>
                </div>
                <div>
                  <dt>CA</dt>
                  <dd>{details.armor_class}</dd>
                </div>
                <div>
                  <dt>Iniciativa</dt>
                  <dd>{details.initiative}</dd>
                </div>
                <div>
                  <dt>Deslocamento</dt>
                  <dd>{details.speed}</dd>
                </div>
              </dl>
              <p>Perícias: {details.skills}</p>
            </>
          ) : (
            <p>PV, CA e iniciativa aparecem quando as escolhas fecharem.</p>
          )}
        </aside>
      </div>
      {error && <Notice alert>{error}</Notice>}
      <div className="ln-wz-nav">
        {draft.step > 0 && !locked && (
          <Button disabled={busy} onClick={() => go(skip(draft.step - 1, -1))}>
            Voltar
          </Button>
        )}
        {step.id === "review" ? (
          <Button
            variant="primary"
            disabled={busy}
            reason="Registrando seu personagem…"
            onClick={() => void finish()}
          >
            {locked ? "Tentar de novo" : "Registrar personagem"}
          </Button>
        ) : (
          <Button variant="primary" onClick={next}>
            Continuar
          </Button>
        )}
      </div>
      <div className="ln-wz-exits">
        {!locked && (
          <Button variant="ghost" disabled={busy} onClick={onManual}>
            Preencher à mão
          </Button>
        )}
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          Guardar e fechar
        </Button>
        {locked ? (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void leave(
                draft.createdId,
                "Personagem registrado. Escreva o antecedente e a subclasse em Editar ficha.",
              )
            }
          >
            Escrever na ficha depois
          </Button>
        ) : (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => setDiscard(true)}
          >
            Recomeçar
          </Button>
        )}
      </div>
      <SrdCredits />
      {discard && (
        <ConfirmDialog
          title="Recomeçar do zero"
          confirm="Recomeçar"
          onClose={() => setDiscard(false)}
          onConfirm={() => {
            setDiscard(false);
            try {
              window.localStorage.removeItem(key);
            } catch {
              // Nada a limpar.
            }
            change(emptyDraft());
          }}
        >
          <p>As escolhas deste rascunho serão apagadas.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
