import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { attendanceText } from "../../lib/attendance";
import type { Profile } from "../../app/roles";
import { selectedRouteId } from "../../app/routes";
import type { Char, Data } from "../../lib/types";
import { usePortalData, usePurchases } from "../../lib/queries";
import { guildRpc, invalidateAction } from "../../lib/rpc";
import { peg, sheetFields } from "../../lib/rules";
import {
  fmt,
  money,
  plural,
  field,
  n,
  formatContractDate,
} from "../../lib/format";
import {
  abilities,
  abilityShort,
  skills,
  modifier,
  proficiencyBonus,
  skillBonus,
  signed,
  parseSkills,
  parseSavingThrows,
} from "../../lib/sheet";
import {
  Button,
  Card,
  StatTile,
  Tabs,
  Notice,
  EmptyState,
  StatusBadge,
  Monogram,
  ConfirmDialog,
} from "../../components/ui";
import { RecordError } from "../../components/ui/LanternaRecords";
import { hasDraft } from "../../lib/draftKey";
import { keepBasis } from "../../lib/evolutionBasis";
import { CharacterEditor } from "./CharacterEditor";
import { CharacterCreation } from "./CharacterCreation";
import { EvolutionSlot } from "./EvolutionSlot";
const tabs = [
  "Visão geral",
  "Magias",
  "Equipamento",
  "Personalidade",
  "Anotações",
];
const standard = [15, 14, 13, 12, 10, 8];
function Creation({
  onClose,
  create,
  busy,
}: {
  onClose: () => void;
  create: (e: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
}) {
  return (
    <Card className="ln-create-character">
      <h2>Registrar personagem — nível 1</h2>
      <form onSubmit={create}>
        <div className="ln-edit-fields">
          <label>
            Nome
            <input name="name" maxLength={80} required />
          </label>
          <label>
            Raça / ancestralidade
            <input name="ancestry" maxLength={80} required />
          </label>
          <label>
            Classe
            <input name="class_name" maxLength={80} required />
          </label>
          <label>
            História
            <textarea name="bio" maxLength={5000} rows={3} />
          </label>
        </div>
        <p>
          Distribua a matriz padrão 15, 14, 13, 12, 10, 8, usando cada valor uma
          vez.
        </p>
        <div className="ln-ability-grid">
          {abilityShort.map((key, i) => (
            <label key={key}>
              {abilities[i]}
              <select name={key} defaultValue={standard[i]}>
                {standard.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="ln-sheet-actions">
          <Button onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={busy}>
            Criar ficha
          </Button>
        </div>
      </form>
    </Card>
  );
}
function Fields({ char, keys }: { char: Char; keys: string[] }) {
  return (
    <div className="ln-sheet-fields">
      {keys.map((key) => (
        <div key={key}>
          <h4>{sheetFields.find(([k]) => k === key)?.[1]}</h4>
          <p className="ln-preserve">
            {char.sheet_details?.[key] || "Não registrado"}
          </p>
        </div>
      ))}
    </div>
  );
}
function CharacterRead({
  char,
  data,
  role,
  levelUp,
  busy,
}: {
  char: Char;
  data: Data;
  role: string;
  levelUp: () => void;
  busy: boolean;
}) {
  const [tab, setTab] = useState("Visão geral");
  const d = char.sheet_details || {},
    training = parseSkills(d.skills || ""),
    saves = parseSavingThrows(d.saving_throws || "");
  const next = peg[char.level],
    previous = peg[Math.max(0, char.level - 1)] ?? 0,
    remaining = next === undefined ? 0 : Math.max(0, next - char.peg),
    progress =
      next === undefined
        ? 100
        : Math.max(
            0,
            Math.min(100, (100 * (char.peg - previous)) / (next - previous)),
          );
  const inventory = data.inventory.filter((i) => i.character_id === char.id),
    history = data.reservations.filter(
      (r) =>
        r.character_id === char.id && ["attended", "absent"].includes(r.status),
    );
  const purchases = usePurchases({ uid: char.owner_id, role }, true, char.id);
  const recent = (purchases.data ?? []) as import("../../lib/types").Purchase[];
  const hp = Number(d.hp_current),
    hpMax = Number(d.hp_max);
  const route = "/personagens/" + encodeURIComponent(char.id);
  return (
    <div className="ln-character-record">
      <header className="ln-sheet-heading">
        <div className="ln-sheet-portrait">
          <svg viewBox="0 0 116 116" aria-hidden="true">
            <circle cx="58" cy="58" r="55" className="ln-ring-track" />
            <circle
              cx="58"
              cy="58"
              r="55"
              pathLength="100"
              strokeDasharray={progress + " 100"}
              className="ln-ring-progress"
              transform="rotate(-90 58 58)"
            />
          </svg>
          <Monogram name={char.name} size="large" />
        </div>
        <div className="ln-sheet-identity">
          <h1>{char.name}</h1>
          <p>
            {char.ancestry} · {char.class_name}
            {char.subclass ? " (" + char.subclass + ")" : ""} · Nível{" "}
            {char.level} · {char.background || "Sem antecedente"}
          </p>
          <StatusBadge state={char.sheet_review} />
        </div>
        <div className="ln-sheet-actions">
          <Link className="ln-ui-button ln-ui-secondary" to={route + "/editar"}>
            Editar ficha
          </Link>
          <Button
            variant="primary"
            onClick={levelUp}
            disabled={busy || next === undefined || remaining > 0}
            reason={
              busy
                ? "Aguarde a conclusão da operação."
                : next === undefined
                  ? "Nível máximo alcançado."
                  : "Faltam " + remaining + " PEG para subir de nível"
            }
          >
            {next === undefined
              ? "Nível máximo"
              : "Subir para o nível " + (char.level + 1)}
          </Button>
        </div>
      </header>
      {char.sheet_review === "changes_requested" && (
        <Notice alert>
          O mestre pediu ajustes na ficha. Edite e envie de novo.
          {char.review_comment && (
            <p className="ln-preserve">Comentário: {char.review_comment}</p>
          )}
        </Notice>
      )}
      <EvolutionSlot char={char} uid={char.owner_id} role={role} />
      <div className="ln-combat-grid">
        <StatTile
          label="Pontos de vida"
          value={(d.hp_current || "—") + " / " + (d.hp_max || "—")}
        >
          {hpMax > 0 && Number.isFinite(hp) && (
            <progress
              aria-label="Pontos de vida"
              value={Math.max(0, Math.min(hp, hpMax))}
              max={hpMax}
            />
          )}
        </StatTile>
        <StatTile label="Classe de armadura" value={d.armor_class || "—"} />
        <StatTile
          label="Iniciativa"
          value={d.initiative || signed(modifier(char.abilities[1] ?? 10))}
        />
        <StatTile label="Deslocamento" value={d.speed || "—"} />
        <StatTile
          label="Proficiência"
          value={signed(proficiencyBonus(char.level))}
        />
      </div>
      <div className="ln-ability-grid">
        {abilities.map((ability, i) => (
          <StatTile
            key={ability}
            label={ability}
            value={signed(modifier(char.abilities[i] ?? 10))}
            detail={char.abilities[i] ?? 10}
            highlight={!!saves.trained[ability]}
          />
        ))}
      </div>
      <Tabs
        label="Seções da ficha"
        items={tabs}
        value={tab}
        onChange={setTab}
      />
      <div role="tabpanel" id="ln-sheet-tabpanel" aria-label={tab}>
        {tab === "Visão geral" && (
          <div className="ln-overview-grid">
            <div>
              <Card>
                <h3>Perícias</h3>
                <div className="ln-training-list">
                  {skills.map(([name, i]) => (
                    <div className="ln-training-row" key={name}>
                      <span
                        className={
                          training.trained[name] ? "ln-skill-trained" : ""
                        }
                      >
                        {training.trained[name] === "expert"
                          ? "★"
                          : training.trained[name]
                            ? "●"
                            : "○"}{" "}
                        {name}
                        <small>{abilityShort[i]}</small>
                      </span>
                      <strong>
                        {signed(
                          skillBonus(
                            char.abilities[i] ?? 10,
                            char.level,
                            !!training.trained[name],
                            training.trained[name] === "expert",
                          ),
                        )}
                      </strong>
                    </div>
                  ))}
                </div>
                {training.other && (
                  <>
                    <h4>Outras anotações de perícias</h4>
                    <p className="ln-preserve">{training.other}</p>
                  </>
                )}
              </Card>
              <Card>
                <h3>Características</h3>
                <Fields
                  char={char}
                  keys={["features", "feats", "proficiencies", "languages"]}
                />
              </Card>
            </div>
            <div>
              <Card>
                <h3>Testes de resistência</h3>
                <div className="ln-training-list">
                  {abilities.map((ability, i) => (
                    <div className="ln-training-row" key={ability}>
                      <span
                        className={
                          saves.trained[ability] ? "ln-skill-trained" : ""
                        }
                      >
                        {saves.trained[ability] ? "●" : "○"} {ability}
                      </span>
                      <strong>
                        {signed(
                          skillBonus(
                            char.abilities[i] ?? 10,
                            char.level,
                            !!saves.trained[ability],
                          ),
                        )}
                      </strong>
                    </div>
                  ))}
                </div>
                {saves.other && <p className="ln-preserve">{saves.other}</p>}
              </Card>
              <Card>
                <h3>Progressão</h3>
                <p>
                  Nível {char.level} · {char.peg} PEG{" "}
                  {next !== undefined ? " / " + next : ""}
                </p>
                <progress
                  aria-label="Progresso de nível"
                  value={progress}
                  max={100}
                />
                <small>
                  {next === undefined
                    ? "Nível máximo"
                    : remaining
                      ? remaining + " PEG até o próximo nível"
                      : "Pronto para subir de nível"}
                </small>
              </Card>
              <Card>
                <h3>Bolsa e mochila</h3>
                <strong>{money(char.gold_cp)}</strong>
                {inventory.length ? (
                  <ul className="ln-sheet-inventory">
                    {inventory.map((item, i) => (
                      <li key={item.item_id + "-" + i}>
                        {data.items.find((entry) => entry.id === item.item_id)
                          ?.name || "Item"}{" "}
                        <span>×{item.quantity}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Nenhum item na mochila.</p>
                )}
                <div className="ln-recent-purchases">
                  <h4>Compras recentes</h4>
                  {purchases.isPending ? (
                    <p>Consultando compras…</p>
                  ) : purchases.isError ? (
                    <Notice alert>Não foi possível consultar compras.</Notice>
                  ) : recent.length ? (
                    <ul>
                      {recent.map((p) => (
                        <li key={p.id}>
                          <span>
                            <strong>
                              {data.items.find((item) => item.id === p.item_id)
                                ?.name || "Item"}
                            </strong>
                            <small>{formatContractDate(p.created_at)}</small>
                          </span>
                          <span>{money(p.price_cp)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>Nenhuma compra registrada.</p>
                  )}
                </div>
              </Card>
              <Card>
                <h3>Histórico de aventuras</h3>
                {history.length ? (
                  <ul className="ln-sheet-history">
                    {history.map((r) => {
                      const mission = data.missions.find(
                        (m) => m.id === r.mission_id,
                      );
                      return (
                        <li key={r.id}>
                          <Link
                            to={
                              "/contratos/" + encodeURIComponent(r.mission_id)
                            }
                          >
                            {mission?.title || "Contrato"}
                          </Link>
                          <small>
                            {attendanceText(r)}
                            {mission ? " · " + fmt(mission.starts_at) : ""}
                          </small>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p>Nenhuma aventura registrada.</p>
                )}
              </Card>
            </div>
          </div>
        )}
        {tab === "Magias" && (
          <Card>
            <Fields char={char} keys={["spells", "spell_slots"]} />
          </Card>
        )}
        {tab === "Equipamento" && (
          <Card>
            <Fields char={char} keys={["equipment"]} />
            <h3>Inventário</h3>
            <p>{money(char.gold_cp)}</p>
            {inventory.map((item, i) => (
              <p key={item.item_id + "-" + i}>
                {data.items.find((entry) => entry.id === item.item_id)?.name ||
                  "Item"}{" "}
                · ×{item.quantity}
              </p>
            ))}
          </Card>
        )}
        {tab === "Personalidade" && (
          <Card>
            <Fields
              char={char}
              keys={[
                "alignment",
                "appearance",
                "personality",
                "ideals",
                "bonds",
                "flaws",
              ]}
            />
            <h4>História</h4>
            <p className="ln-preserve">{char.bio || "Não registrada"}</p>
          </Card>
        )}
        {tab === "Anotações" && (
          <Card>
            <h3>Anotações de ficha</h3>
            <p className="ln-preserve">
              {char.sheet_notes || "Nenhuma anotação."}
            </p>
          </Card>
        )}
      </div>
    </div>
  );
}
export function CharactersScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const {
      data,
      loading,
      error: queryError,
      refresh,
    } = usePortalData("characters", uid, profile.role),
    client = useQueryClient(),
    location = useLocation(),
    navigate = useNavigate();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [location.pathname]);
  const chars = data.characters.filter((c) => c.owner_id === uid),
    id = selectedRouteId(location.pathname),
    char = id ? chars.find((c) => c.id === id) : chars[0],
    editing = location.pathname.endsWith("/editar");
  const [showForm, setShowForm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [confirm, setConfirm] = useState(false);
  // Escolher um personagem na lista fecha a criação; o rascunho fica guardado.
  useEffect(() => setShowForm(false), [location.key]);
  const newLabel =
    !showForm && hasDraft(uid) ? "Continuar rascunho" : "+ Novo personagem";
  async function act(
    action: string,
    body: Record<string, unknown>,
    message: string,
  ) {
    if (busy) return false;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await guildRpc(action, body);
      await invalidateAction(client, uid, profile.role, action);
      setNotice(message);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      scores = abilityShort.map((key) => n(f, key));
    if (new Set(scores).size !== 6) {
      setError("Use cada valor da matriz padrão uma única vez.");
      return;
    }
    if (
      await act(
        "character_create",
        {
          name: field(f, "name"),
          ancestry: field(f, "ancestry"),
          class_name: field(f, "class_name"),
          bio: field(f, "bio"),
          abilities: scores,
        },
        "Personagem registrado. Preencha a ficha e envie para revisão.",
      )
    )
      setShowForm(false);
  }
  if (editing && char)
    return (
      <CharacterEditor
        key={char.id}
        char={char}
        uid={uid}
        role={profile.role}
      />
    );
  return (
    <section className="ln-r2 ln-characters">
      <header className="ln-r2-pagehead">
        <div>
          {/* Com uma ficha aberta, o h1 é o nome do personagem. */}
          {char ? (
            <h2 className="ln-page-title">Personagens</h2>
          ) : (
            <h1>Personagens</h1>
          )}
          <p>Seus aventureiros e suas histórias.</p>
        </div>
      </header>
      {error && <Notice alert>{error}</Notice>}
      {queryError && (
        <RecordError error={queryError} retry={() => void refresh()} />
      )}
      {notice && <Notice>{notice}</Notice>}
      {loading && !char && (
        <p role="status" className="portal-loading">
          Consultando registros da Guilda…
        </p>
      )}
      <div className="ln-roster-mobile">
        <label>
          Personagem
          <select
            value={char?.id || ""}
            onChange={(e) =>
              navigate("/personagens/" + encodeURIComponent(e.target.value))
            }
          >
            {!chars.length && (
              <option value="">
                {queryError ? "Personagens indisponíveis" : "Nenhum personagem"}
              </option>
            )}
            {chars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · Nível {c.level}
              </option>
            ))}
          </select>
        </label>
        <Button onClick={() => setShowForm((v) => !v)}>{newLabel}</Button>
      </div>
      <div className="ln-character-layout">
        <aside className="ln-character-roster">
          <h3>Seus aventureiros</h3>
          {chars.map((c) => (
            <Link
              key={c.id}
              to={"/personagens/" + encodeURIComponent(c.id)}
              className={
                "ln-roster-card" +
                (char?.id === c.id ? " ln-roster-selected" : "")
              }
              aria-current={char?.id === c.id ? "page" : undefined}
            >
              <Monogram name={c.name} />
              <div>
                <strong>{c.name}</strong>
                <small>
                  {c.class_name} · Nível {c.level}
                </small>
                <StatusBadge state={c.sheet_review} />
              </div>
            </Link>
          ))}
          <Button onClick={() => setShowForm((v) => !v)}>{newLabel}</Button>
        </aside>
        <div className="ln-character-content">
          {showForm && (
            <CharacterCreation
              uid={uid}
              role={profile.role}
              onClose={() => setShowForm(false)}
              onCreated={(id, message) => {
                setShowForm(false);
                setError("");
                setNotice(message);
                if (id) navigate("/personagens/" + encodeURIComponent(id));
              }}
              manual={
                <Creation
                  onClose={() => setShowForm(false)}
                  create={create}
                  busy={busy}
                />
              }
            />
          )}
          {showForm ? null : char ? (
            <CharacterRead
              role={profile.role}
              key={char.id}
              char={char}
              data={data}
              busy={busy}
              levelUp={() => setConfirm(true)}
            />
          ) : (
            !loading &&
            !queryError && (
              <EmptyState
                title={
                  id
                    ? "Personagem não encontrado"
                    : "Crie seu primeiro personagem"
                }
              >
                <p>
                  {id
                    ? "O personagem não está na sua lista."
                    : "Registre um aventureiro para começar sua jornada."}
                </p>
                {id ? (
                  <Link to="/personagens">Ver seus aventureiros</Link>
                ) : (
                  <Button variant="primary" onClick={() => setShowForm(true)}>
                    Novo personagem
                  </Button>
                )}
              </EmptyState>
            )
          )}
        </div>
      </div>
      {confirm && char && (
        <ConfirmDialog
          title="Subir de nível"
          onClose={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            keepBasis(char);
            void act(
              "level_up",
              { character_id: char.id },
              "Seu personagem subiu de nível.",
            );
          }}
        >
          <p>
            Confirma a evolução de {char.name} para o nível {char.level + 1}?
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}
