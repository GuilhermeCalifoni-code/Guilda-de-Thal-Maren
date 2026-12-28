import { useEffect, useRef, useState } from "react";
import { Link, useBlocker, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { Char, Inventory, Item } from "../../lib/types";
import {
  abilities,
  abilityShort,
  skills,
  modifier,
  skillBonus,
  signed,
  parseSkills,
  parseSavingThrows,
  serializeSkills,
  serializeSavingThrows,
  toggleTraining,
  type Training,
} from "../../lib/sheet";
import {
  identityKeys,
  identityOf,
  detailsOf,
  hpOnlyDetails,
  mergeDraft,
  validateDetails,
  type Identity,
} from "../../lib/sheetDraft";
import { sheetFields } from "../../lib/rules";
import { firstMissingHp } from "../../lib/sessionLevel";
import { plural } from "../../lib/format";
import { useFeature } from "../../lib/queries";
import { guildRpc, invalidateAction } from "../../lib/rpc";
import { supabase } from "../../lib/supabase";
import { registerDraftGuard } from "../../lib/draftGuard";
import { useChunk } from "../../lib/useChunk";
import { buildProblem, hasBuild, type SheetBuild } from "../../lib/sheetBuild";
import { ChunkFailure } from "./ChunkFailure";
import {
  Button,
  Card,
  Notice,
  StickyActionBar,
  ConfirmDialog,
} from "../../components/ui";
const sections = [
  "Identidade",
  "Combate",
  "Perícias e resistências",
  "Magias",
  "Equipamento",
  "Personalidade",
  "Anotações",
];
/** Com a ficha automática (ciclo 22). */
const builtSections = [
  "Identidade",
  "Combate",
  "Perícias e resistências",
  "Proficiências",
  "Magias",
  "Ataques",
  "Equipamento",
  "Personalidade",
  "Anotações",
];
const headingId = (i: number) => "ln-edit-section-" + i;
function TrainingFields({
  value,
  onChange,
  char,
  save = false,
}: {
  value: Training;
  onChange: (v: Training) => void;
  char: Char;
  save?: boolean;
}) {
  const rows = save ? abilities.map((name, i) => [name, i] as const) : skills;
  function toggle(name: string, kind: "proficient" | "expert") {
    onChange(toggleTraining(value, name, kind));
  }
  return (
    <>
      <div className="ln-training-list">
        {rows.map(([name, i]) => (
          <div className="ln-training-row" key={name}>
            <label>
              <input
                type="checkbox"
                checked={!!value.trained[name]}
                onChange={() => toggle(name, "proficient")}
              />
              <span>
                {name}
                <small>{abilityShort[i]}</small>
              </span>
            </label>
            {!save && (
              <button
                type="button"
                className="ln-training-star"
                aria-label={"Especialização em " + name}
                aria-pressed={value.trained[name] === "expert"}
                disabled={!value.trained[name]}
                title={!value.trained[name] ? "Exige proficiência" : undefined}
                onClick={() => toggle(name, "expert")}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.9-6.2-3.3-6.2 3.3 1.2-6.9-5-4.9 6.9-1Z" />
                </svg>
              </button>
            )}
            <strong>
              {signed(
                skillBonus(
                  char.abilities[i] ?? 10,
                  char.level,
                  !!value.trained[name],
                  value.trained[name] === "expert",
                ),
              )}
            </strong>
          </div>
        ))}
      </div>
      <label>
        {save
          ? "Outras anotações de resistências"
          : "Outras anotações de perícias"}
        <textarea
          rows={3}
          value={value.other}
          onChange={(e) => onChange({ ...value, other: e.target.value })}
        />
      </label>
    </>
  );
}
export function CharacterEditor({
  char,
  uid,
  role,
  inventory = [],
  items = [],
}: {
  char: Char;
  uid: string;
  role: string;
  inventory?: Inventory[];
  items?: Item[];
}) {
  const client = useQueryClient(),
    navigate = useNavigate();
  const [baseIdentity, setBaseIdentity] = useState(() => identityOf(char)),
    [identity, setIdentity] = useState(() => identityOf(char));
  const [baseDetails] = useState(() => detailsOf(char)),
    [details, setDetails] = useState(() => detailsOf(char));
  const [skillTraining, setSkillTraining] = useState(() =>
      parseSkills(baseDetails.skills),
    ),
    [saveTraining, setSaveTraining] = useState(() =>
      parseSavingThrows(baseDetails.saving_throws),
    );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [pendingReview, setPendingReview] = useState(false),
    // A ficha montada entrou e o resto não: falta reenviar, mesmo sem outra alteração.
    [pendingSheet, setPendingSheet] = useState(false);
  const bypass = useRef(false),
    busyRef = useRef(false),
    dirtyRef = useRef(false);
  // Ciclo 22: ficha automática, com a migração e a função ligadas.
  const buildOn =
      useFeature({ uid, role }, "sheet_build") &&
      char.sheet_build !== undefined,
    builder = useChunk(() => import("./SheetBuilder"), buildOn),
    guided = buildOn && !builder.failed,
    [baseBuild, setBaseBuild] = useState<SheetBuild>(() =>
      hasBuild(char.sheet_build) ? (char.sheet_build as SheetBuild) : {},
    ),
    [build, setBuild] = useState<SheetBuild | null>(() =>
      hasBuild(char.sheet_build) ? (char.sheet_build as SheetBuild) : null,
    ),
    buildChanged =
      guided && !!build && JSON.stringify(build) !== JSON.stringify(baseBuild);
  const outgoing: Record<string, string> = {
    ...details,
    skills:
      JSON.stringify(skillTraining) ===
      JSON.stringify(parseSkills(baseDetails.skills))
        ? baseDetails.skills
        : serializeSkills(skillTraining),
    saving_throws:
      JSON.stringify(saveTraining) ===
      JSON.stringify(parseSavingThrows(baseDetails.saving_throws))
        ? baseDetails.saving_throws
        : serializeSavingThrows(saveTraining),
  };
  // A mesa virtual lê o texto: ele acompanha a ficha montada, guardando as anotações soltas.
  if ((buildChanged || pendingSheet) && build) {
    outgoing.skills = serializeSkills({
      trained: { ...(build.skills ?? {}) },
      other: parseSkills(baseDetails.skills).other,
    });
    outgoing.saving_throws = serializeSavingThrows({
      trained: Object.fromEntries(
        (build.saves ?? []).map((i) => [abilities[i], "proficient" as const]),
      ),
      other: parseSavingThrows(baseDetails.saving_throws).other,
    });
  }
  // Com a função ligada, o servidor não pede revisão se só o PV atual mudou.
  const hpFree = useFeature({ uid, role }, "hp_no_review"),
    onlyHp =
      hpFree &&
      !pendingReview &&
      !pendingSheet &&
      !buildChanged &&
      identityKeys.every((key) => identity[key] === baseIdentity[key]) &&
      !!hpOnlyDetails({ ...char, sheet_details: baseDetails }, outgoing);
  const changes =
    Object.keys(identity).filter(
      (key) =>
        identity[key as keyof Identity] !== baseIdentity[key as keyof Identity],
    ).length +
    // O texto refeito das perícias acompanha a ficha montada: conta como uma alteração só.
    Object.keys(outgoing).filter(
      (key) =>
        outgoing[key] !== baseDetails[key] &&
        !(
          (buildChanged || pendingSheet) &&
          (key === "skills" || key === "saving_throws")
        ),
    ).length +
    (buildChanged || pendingSheet ? 1 : 0) +
    (pendingReview ? 1 : 0);
  dirtyRef.current = changes > 0;
  busyRef.current = busy;
  const blocker = useBlocker(
    () => !bypass.current && (dirtyRef.current || busyRef.current),
  );
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (!bypass.current && (dirtyRef.current || busyRef.current)) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const unregister = registerDraftGuard(() =>
      busyRef.current
        ? false
        : !dirtyRef.current ||
          window.confirm("Há alterações não salvas. Sair mesmo assim?"),
    );
    window.addEventListener("beforeunload", unload);
    return () => {
      unregister();
      window.removeEventListener("beforeunload", unload);
    };
  }, []);
  useEffect(() => {
    if (window.location.hash !== "#pv") return;
    const input = document.getElementById(
      firstMissingHp({ sheet_details: baseDetails }),
    );
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: "center", behavior: "instant" });
  }, []);
  function setField(key: string, value: string) {
    setDetails((prev) => ({ ...prev, [key]: value }));
  }
  function textField(key: string, rows = 3) {
    return (
      <label key={key}>
        {sheetFields.find(([k]) => k === key)?.[1]}
        <textarea
          rows={rows}
          maxLength={4000}
          value={details[key]}
          onChange={(e) => setField(key, e.target.value)}
        />
      </label>
    );
  }
  function identityField(
    key: keyof Identity,
    label: string,
    maxLength: number,
    rows?: number,
  ) {
    return (
      <label key={key}>
        {label}
        {rows ? (
          <textarea
            rows={rows}
            maxLength={maxLength}
            value={identity[key]}
            onChange={(e) =>
              setIdentity((prev) => ({ ...prev, [key]: e.target.value }))
            }
          />
        ) : (
          <input
            required={key === "name"}
            maxLength={maxLength}
            value={identity[key]}
            onChange={(e) =>
              setIdentity((prev) => ({ ...prev, [key]: e.target.value }))
            }
          />
        )}
      </label>
    );
  }
  async function save() {
    if (busyRef.current || !changes) return;
    if (!identity.name.trim()) {
      setError("Informe o nome do personagem.");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    let identitySaved = pendingReview,
      buildSaved = false;
    try {
      if (!supabase) throw new Error("Banco indisponível.");
      const result = await supabase
        .from("guild_characters")
        .select("*")
        .eq("id", char.id)
        .single();
      if (result.error || !result.data || result.data.owner_id !== uid)
        throw new Error(
          "Não foi possível verificar a versão atual da ficha. Nenhuma alteração foi enviada.",
        );
      const latest = result.data as Char;
      const finalIdentity = mergeDraft(
        baseIdentity,
        identity,
        identityOf(latest),
      ) as Identity;
      const finalDetails = mergeDraft(baseDetails, outgoing, detailsOf(latest));
      validateDetails(latest, finalDetails);
      if (buildChanged && build) {
        const problem = buildProblem(build);
        if (problem)
          throw new Error(problem + ". Nenhuma alteração foi enviada.");
        await guildRpc("build_save", {
          character_id: char.id,
          build,
          expected: baseBuild,
        });
        buildSaved = true;
        setPendingSheet(true);
        setBaseBuild(build);
      }
      if (
        Object.keys(identity).some(
          (key) =>
            identity[key as keyof Identity] !==
            baseIdentity[key as keyof Identity],
        )
      ) {
        await guildRpc("character_edit", { id: char.id, ...finalIdentity });
        identitySaved = true;
        setPendingReview(true);
        setBaseIdentity(finalIdentity);
        setIdentity(finalIdentity);
      }
      // A second fresh read prevents overwriting PV and other changes between the two RPCs.
      const checked = await supabase
        .from("guild_characters")
        .select("*")
        .eq("id", char.id)
        .single();
      if (checked.error || !checked.data || checked.data.owner_id !== uid)
        throw new Error("Não foi possível verificar a ficha antes do envio.");
      const latestSheet = checked.data as Char;
      const merged = mergeDraft(baseDetails, outgoing, detailsOf(latestSheet));
      validateDetails(latestSheet, merged);
      await guildRpc("sheet_save", {
        id: char.id,
        details: (onlyHp && hpOnlyDetails(latestSheet, merged)) || merged,
      });
      await invalidateAction(client, uid, role, "sheet_save");
      bypass.current = true;
      dirtyRef.current = false;
      busyRef.current = false;
      navigate("/personagens/" + encodeURIComponent(char.id), {
        replace: true,
      });
    } catch (e) {
      if (buildSaved)
        await invalidateAction(client, uid, role, "build_save").catch(() => {});
      if (identitySaved) {
        setPendingReview(true);
        await invalidateAction(client, uid, role, "character_edit").catch(
          () => {},
        );
      }
      setError(
        (identitySaved
          ? "Identidade salva. A ficha não foi enviada para revisão. Seus ajustes permanecem nesta página. "
          : buildSaved
            ? "A ficha montada foi salva, mas o resto não. Seus ajustes permanecem nesta página. "
            : "") +
          (e instanceof Error ? e.message : "Não foi possível salvar."),
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="ln-r2 ln-sheet-editor">
      <header className="ln-r2-pagehead">
        <div>
          <Link to={"/personagens/" + encodeURIComponent(char.id)}>
            ← Ficha de {char.name}
          </Link>
          <h1>Editar ficha</h1>
        </div>
      </header>
      <Notice>
        Ao salvar, a ficha volta para revisão do mestre. Enquanto isso ela
        aparece como “Aguardando revisão”, mas você continua podendo reservar
        contratos.
        {hpFree &&
          " Se você mudar só os PV atuais, a ficha não volta para revisão."}
      </Notice>
      {error && <Notice alert>{error}</Notice>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="ln-edit-layout"
      >
        <nav className="ln-edit-navigation" aria-label="Seções da ficha">
          {(guided ? builtSections : sections).map((section, i) => (
            <button
              type="button"
              key={section}
              onClick={() =>
                document
                  .getElementById(headingId(i))
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              {section}
            </button>
          ))}
        </nav>
        <div className="ln-edit-sections">
          <Card>
            <h2 id={headingId(0)}>Identidade</h2>
            <div className="ln-edit-fields">
              {identityField("name", "Nome", 80)}
              {identityField("background", "Antecedente", 120)}
              {identityField("subclass", "Subclasse", 120)}
            </div>
            {identityField("bio", "História", 5000, 5)}
          </Card>
          <Card>
            <h2 id={headingId(1)}>Combate</h2>
            <div className="ln-edit-fields">
              {["hp_current", "hp_max", "armor_class"].map((key) => (
                <label key={key}>
                  {sheetFields.find(([k]) => k === key)?.[1]}
                  <input
                    id={key}
                    type="number"
                    min={0}
                    step="1"
                    value={
                      details[key].trim() &&
                      Number.isFinite(Number(details[key]))
                        ? details[key]
                        : ""
                    }
                    onChange={(e) => setField(key, e.target.value)}
                  />
                  {details[key] && !Number.isFinite(Number(details[key])) && (
                    <small>Valor anterior preservado: {details[key]}</small>
                  )}
                </label>
              ))}
              <label>
                Iniciativa
                <input
                  value={details.initiative}
                  maxLength={4000}
                  onChange={(e) => setField("initiative", e.target.value)}
                />
                <small>
                  Sugerido: {signed(modifier(char.abilities[1] ?? 10))}{" "}
                  (Destreza)
                </small>
              </label>
              <label>
                Deslocamento
                <input
                  value={details.speed}
                  maxLength={4000}
                  onChange={(e) => setField("speed", e.target.value)}
                />
              </label>
            </div>
          </Card>
          {guided ? (
            builder.module ? (
              <builder.module.SheetBuilder
                char={char}
                build={build}
                onChange={setBuild}
                inventory={inventory}
                items={items}
                uid={uid}
                role={role}
                ids={{
                  skills: headingId(2),
                  prof: headingId(3),
                  spells: headingId(4),
                  attacks: headingId(5),
                  gear: headingId(6),
                }}
                extra={["languages", "features", "feats"].map((key) =>
                  textField(key),
                )}
                onUseCombat={(values) =>
                  setDetails((prev) => ({ ...prev, ...values }))
                }
              />
            ) : (
              <p role="status" className="portal-loading">
                Abrindo a ficha automática…
              </p>
            )
          ) : (
            <>
              {builder.failed && <ChunkFailure what="a ficha automática" />}
              <Card>
                <h2 id={headingId(2)}>Perícias e resistências</h2>
                <div className="ln-edit-fields">
                  <div>
                    <h3>Perícias</h3>
                    <TrainingFields
                      char={char}
                      value={skillTraining}
                      onChange={setSkillTraining}
                    />
                  </div>
                  <div>
                    <h3>Testes de resistência</h3>
                    <TrainingFields
                      char={char}
                      value={saveTraining}
                      onChange={setSaveTraining}
                      save
                    />
                  </div>
                </div>
                {["proficiencies", "languages", "features", "feats"].map(
                  (key) => textField(key),
                )}
              </Card>
              <Card>
                <h2 id={headingId(3)}>Magias</h2>
                {textField("spells", 5)}
                {textField("spell_slots")}
              </Card>
              <Card>
                <h2 id={headingId(4)}>Equipamento</h2>
                {textField("equipment", 5)}
              </Card>
            </>
          )}
          <Card>
            <h2 id={headingId(guided ? 7 : 5)}>Personalidade</h2>
            {[
              "alignment",
              "appearance",
              "personality",
              "ideals",
              "bonds",
              "flaws",
            ].map((key) => textField(key))}
          </Card>
          <Card>
            <h2 id={headingId(guided ? 8 : 6)}>Anotações</h2>
            {identityField("sheet_notes", "Anotações de ficha", 12000, 7)}
          </Card>
        </div>
        <StickyActionBar className="ln-save-bar">
          <span aria-live="polite">
            {changes
              ? changes +
                " " +
                plural(changes, "alteração não salva", "alterações não salvas")
              : "Nenhuma alteração não salva"}
          </span>
          <Button
            disabled={busy}
            reason="Aguarde o salvamento."
            onClick={() =>
              navigate("/personagens/" + encodeURIComponent(char.id))
            }
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={busy || !changes}
            reason={
              busy ? "Salvando a ficha…" : "Faça uma alteração para salvar."
            }
          >
            {onlyHp ? "Salvar os PV atuais" : "Salvar e enviar para revisão"}
          </Button>
        </StickyActionBar>
      </form>
      {blocker.state === "blocked" && (
        <ConfirmDialog
          title={busy ? "Salvamento em andamento" : "Descartar alterações?"}
          confirm={busy ? "Continuar na ficha" : "Sair sem salvar"}
          onClose={() => blocker.reset()}
          onConfirm={() => (busy ? blocker.reset() : blocker.proceed())}
        >
          <p>
            {busy
              ? "Aguarde a conclusão da operação para sair."
              : "As alterações não salvas serão perdidas."}
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}
