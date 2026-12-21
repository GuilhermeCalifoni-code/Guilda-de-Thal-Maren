import type { Profile } from "../../app/roles";
import { usePortalFeature } from "../usePortalFeature";
import {
  Art,
  Banner,
  Empty,
  Select,
  FormBox,
  Stats,
  Dialog,
  Inscription,
  ItemGlyph,
  BoardSymbol,
  BoardTree,
  BoardNode,
  MissionCard,
  type BoardBranch,
} from "../../components/portal";
import {
  peg,
  difficulty,
  bands,
  bandNames,
  categories,
  loreCats,
  sheetFields,
  sheetSections,
  reviewLabel,
  price,
  cycle,
} from "../../lib/rules";
import { fmt, money, field, n, localDate } from "../../lib/format";
import type {
  Char,
  Mission,
  Reservation,
  Item,
  Lore,
  Rumor,
  Report,
  Credit,
  Inventory,
  Member,
  Wait,
  Notice,
  Purchase,
  Event,
  Data,
} from "../../lib/types";
export function CharactersScreen({
  uid,
  profile,
  navigate,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const page: string = "characters";
  const {
    data,
    loading,
    busy,
    error,
    filter,
    setSelectedChar,
    showForm,
    setShowForm,
    editing,
    setEditing,
    sheetTab,
    setSheetTab,
    sheetEditing,
    setSheetEditing,
    ask,
    act,
    submit,
    chars,
    char,
    mine,
    feedback,
    guide,
  } = usePortalFeature({ page, uid, profile, navigate });
  if (page === "characters")
    return (
      <>
        <Banner
          title="Meus personagens"
          sub="Crie seu personagem, preencha a ficha e acompanhe sua evolução. Cada aventureiro começa no nível 1."
          art={0}
        >
          <button
            className="dash-action"
            onClick={() => setShowForm(!showForm)}
          >
            {showForm ? "Fechar formulário" : "+ Novo personagem"}
          </button>
        </Banner>
        {feedback}
        {!loading && !error && !chars.length && !showForm && (
          <aside className="context-guide">
            <span className="guide-mark" aria-hidden="true">
              ◇
            </span>
            <div>
              <strong>Seu primeiro personagem</strong>
              <p>
                Comece pelo nome, raça, classe e atributos. Depois preencha a
                ficha de regras e envie para revisão do mestre.
              </p>
            </div>
            <button
              type="button"
              className="guide-link"
              onClick={() => setShowForm(true)}
            >
              Criar personagem →
            </button>
          </aside>
        )}
        {showForm && (
          <FormBox
            title="Registrar personagem — nível 1"
            submit="Criar ficha"
            busy={busy}
            onSubmit={(e) =>
              submit(
                e,
                "character_create",
                (d) => ({
                  name: field(d, "name"),
                  ancestry: field(d, "ancestry"),
                  class_name: field(d, "class_name"),
                  bio: field(d, "bio"),
                  abilities: ["FOR", "DES", "CON", "INT", "SAB", "CAR"].map(
                    (k) => n(d, k),
                  ),
                }),
                "Personagem registrado. Selecione sua ficha e preencha os campos de regras para revisão.",
              )
            }
          >
            <div className="portal-form-grid">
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
              Distribua a matriz padrão 15, 14, 13, 12, 10, 8, usando cada valor
              uma vez.
            </p>
            <div className="ability-grid">
              {["FOR", "DES", "CON", "INT", "SAB", "CAR"].map((k, i) => (
                <label key={k}>
                  {k}
                  <Select
                    name={k}
                    options={[15, 14, 13, 12, 10, 8].map((v) => [
                      String(v),
                      String(v),
                    ])}
                    defaultValue={String([15, 14, 13, 12, 10, 8][i])}
                  />
                </label>
              ))}
            </div>
          </FormBox>
        )}
        <div className="character-layout adventurer-desk game-character">
          <section className="dash-card roster">
            <h3>Meus aventureiros ({chars.length})</h3>
            {chars.length ? (
              chars.map((c) => (
                <button
                  className={
                    "character-row " + (char?.id === c.id ? "chosen" : "")
                  }
                  onClick={() => {
                    setSelectedChar(c.id);
                    setEditing("");
                    setSheetEditing(false);
                  }}
                  key={c.id}
                >
                  <div className="char-icon">
                    {c.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <strong>{c.name}</strong>
                    <small>
                      {c.ancestry} · {c.class_name}
                    </small>
                  </div>
                  <span>Nv. {c.level}</span>
                </button>
              ))
            ) : (
              <Empty>Crie seu primeiro aventureiro.</Empty>
            )}
          </section>
          {char && (
            <>
              <section className="dash-card char-sheet adventurer-record">
                <div className="record-heading">
                  <span>REGISTRO DE AVENTUREIRO</span>
                  <span aria-hidden="true">◆</span>
                </div>
                <div className="portal-tags">
                  <span>Nível {char.level}</span>
                  <span>{char.class_name}</span>
                </div>
                <div className="sheet-heading">
                  <span
                    className="character-insignia"
                    aria-label="Brasão de aventureiro"
                  >
                    <BoardSymbol name="shield" />
                  </span>
                  <div>
                    <h2>{char.name}</h2>
                    <p>
                      {char.ancestry} · {char.class_name}
                      {char.subclass ? " · " + char.subclass : ""}
                    </p>
                    <p>{char.background || "Antecedente não registrado"}</p>
                  </div>
                </div>
                <button
                  className="small-action"
                  onClick={() => setEditing(editing === char.id ? "" : char.id)}
                >
                  {" "}
                  {editing === char.id ? "Fechar edição" : "Editar registro"}
                </button>
                {editing === char.id && (
                  <FormBox
                    title="Registro do aventureiro"
                    submit="Salvar registro"
                    busy={busy}
                    onSubmit={(e) =>
                      submit(
                        e,
                        "character_edit",
                        (d) => ({
                          id: char.id,
                          name: field(d, "name"),
                          bio: field(d, "bio"),
                          background: field(d, "background"),
                          subclass: field(d, "subclass"),
                          sheet_notes: field(d, "sheet_notes"),
                        }),
                        "Registro atualizado.",
                      )
                    }
                  >
                    <label>
                      Nome
                      <input
                        name="name"
                        defaultValue={char.name}
                        required
                        maxLength={80}
                      />
                    </label>
                    <label>
                      Antecedente
                      <input
                        name="background"
                        defaultValue={char.background}
                        maxLength={120}
                      />
                    </label>
                    <label>
                      Subclasse
                      <input
                        name="subclass"
                        defaultValue={char.subclass}
                        maxLength={120}
                      />
                    </label>
                    <label>
                      História
                      <textarea
                        name="bio"
                        defaultValue={char.bio}
                        maxLength={5000}
                        rows={4}
                      />
                    </label>
                    <label>
                      Anotações de ficha (validação pelo mestre)
                      <textarea
                        name="sheet_notes"
                        defaultValue={char.sheet_notes}
                        maxLength={12000}
                        rows={7}
                        placeholder="PV, CA, perícias, magias, habilidades e proficiências"
                      />
                    </label>
                    <p>
                      Nível, ouro, atributos e PEG não são editáveis neste
                      registro.
                    </p>
                  </FormBox>
                )}
                <div className="peg-line">
                  <span>PEG acumulados</span>
                  <strong>
                    {char.peg}
                    {char.level < 20 ? " / " + peg[char.level] : ""}
                  </strong>
                </div>
                <progress
                  max={
                    char.level < 20 ? peg[char.level] : Math.max(1, char.peg)
                  }
                  value={Math.min(
                    char.peg,
                    char.level < 20 ? peg[char.level] : char.peg,
                  )}
                />
                <div className="ability-grid">
                  {["FOR", "DES", "CON", "INT", "SAB", "CAR"].map((k, i) => (
                    <div key={k}>
                      <small>{k}</small>
                      <strong>{char.abilities[i]}</strong>
                      <span>
                        {Math.floor((char.abilities[i] - 10) / 2) >= 0
                          ? "+"
                          : ""}
                        {Math.floor((char.abilities[i] - 10) / 2)}
                      </span>
                    </div>
                  ))}
                </div>
                <details className="game-disclosure">
                  <summary>História do aventureiro</summary>
                  <p className="preserve">
                    {char.bio || "Nenhuma história registrada."}
                  </p>
                </details>
                <div className="sheet-register">
                  <div className="sheet-register-head">
                    <h3>Ficha de regras</h3>
                    <span className="portal-tag">
                      {reviewLabel[char.sheet_review] || "Aguardando revisão"}
                    </span>
                  </div>
                  <p>
                    Campos registrados pelo jogador e revisados pelo mestre. A
                    Guilda controla nível, PEG, ouro e inventário adquirido.
                  </p>
                  <div className="portal-tabs sheet-tabs">
                    {sheetSections.map(([id, label]) => (
                      <button
                        type="button"
                        key={id}
                        className={sheetTab === id ? "active" : ""}
                        onClick={() => setSheetTab(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="sheet-field-grid">
                    {sheetFields
                      .filter((f) => f[2] === sheetTab)
                      .map(([id, label]) => (
                        <div className="sheet-field" key={id}>
                          <span>{label}</span>
                          <p className="preserve">
                            {char.sheet_details?.[id] || "Não registrado"}
                          </p>
                        </div>
                      ))}
                  </div>
                  <button
                    className="small-action"
                    onClick={() => setSheetEditing(!sheetEditing)}
                  >
                    {sheetEditing
                      ? "Fechar ficha"
                      : "Preencher ficha de regras"}
                  </button>
                  {sheetEditing && (
                    <FormBox
                      title="Editar ficha para revisão"
                      busy={busy}
                      submit="Enviar ficha para revisão"
                      onSubmit={(e) =>
                        submit(
                          e,
                          "sheet_save",
                          (d) => ({
                            id: char.id,
                            details: Object.fromEntries(
                              sheetFields.map(([k]) => [k, field(d, k)]),
                            ),
                          }),
                          "Ficha registrada. Aguarde a revisão do mestre.",
                        )
                      }
                    >
                      <p>
                        Informe os valores conforme D&D 5e 2014 e sua ficha
                        aprovada. Não substitui a validação das regras oficiais.
                      </p>
                      {sheetSections.map(([section, label]) => (
                        <fieldset className="sheet-fieldset" key={section}>
                          <legend>{label}</legend>
                          <div className="portal-form-grid">
                            {sheetFields
                              .filter((f) => f[2] === section)
                              .map(([k, l]) => (
                                <label key={k}>
                                  {l}
                                  {section === "combat" || k === "alignment" ? (
                                    <input
                                      name={k}
                                      defaultValue={
                                        char.sheet_details?.[k] || ""
                                      }
                                      maxLength={100}
                                    />
                                  ) : (
                                    <textarea
                                      name={k}
                                      defaultValue={
                                        char.sheet_details?.[k] || ""
                                      }
                                      rows={3}
                                      maxLength={4000}
                                    />
                                  )}
                                </label>
                              ))}
                          </div>
                        </fieldset>
                      ))}
                    </FormBox>
                  )}
                </div>
                <h3>Anotações da ficha</h3>
                <p className="preserve">
                  {char.sheet_notes ||
                    "Registre suas habilidades e características em Editar registro."}
                </p>
                <h3>Mochila</h3>
                <div className="bag-grid">
                  {data.inventory
                    .filter((x) => x.character_id === char.id)
                    .map((x) => {
                      const item = data.items.find((i) => i.id === x.item_id);
                      return (
                        <div className="bag-slot" key={x.item_id}>
                          {item ? (
                            <ItemGlyph item={item} />
                          ) : (
                            <BoardSymbol name="scroll" />
                          )}
                          <strong>{item?.name || "Item"}</strong>
                          <small>× {x.quantity}</small>
                        </div>
                      );
                    })}
                </div>
                {!data.inventory.some((x) => x.character_id === char.id) && (
                  <Empty>Sua mochila ainda está vazia.</Empty>
                )}
              </section>
              <section className="dash-card progression-ledger">
                <h3>Progressão</h3>
                <p>
                  Ouro: <strong>{money(char.gold_cp)}</strong>
                </p>
                <p>
                  Bônus de proficiência: +{2 + Math.floor((char.level - 1) / 4)}
                </p>
                <div
                  className="level-path"
                  aria-label="Progressão do personagem"
                >
                  {Array.from(
                    {
                      length:
                        Math.min(20, char.level + 3) -
                        Math.max(1, char.level - 1) +
                        1,
                    },
                    (_, i) => Math.max(1, char.level - 1) + i,
                  ).map((l) => (
                    <div
                      key={l}
                      className={
                        l === char.level
                          ? "current"
                          : l < char.level
                            ? "passed"
                            : "future"
                      }
                    >
                      <span>{l}</span>
                      <small>
                        {l === char.level ? "Atual" : peg[l - 1] + " PEG"}
                      </small>
                    </div>
                  ))}
                </div>
                {char.level < 20 ? (
                  <>
                    <p>
                      {Math.max(0, peg[char.level] - char.peg)} PEG para o nível{" "}
                      {char.level + 1}.
                    </p>
                    <button
                      className="dash-action"
                      disabled={busy || char.peg < peg[char.level]}
                      onClick={() =>
                        ask(
                          "Evolução disponível",
                          <p>
                            {char.name} poderá avançar para o nível{" "}
                            {char.level + 1}. Revise as escolhas de classe e
                            magias com seu mestre; os PEG permanecem acumulados.
                          </p>,
                          () =>
                            void act(
                              "level_up",
                              { character_id: char.id },
                              "Nível atualizado. Revise as características de classe com seu mestre.",
                            ),
                        )
                      }
                    >
                      Subir nível
                    </button>
                    <p>
                      Ajustes específicos de classe, PV e magias serão validados
                      pelo mestre nesta V0.
                    </p>
                  </>
                ) : (
                  <p>Nível máximo atingido.</p>
                )}
                <h3>Histórico de aventuras</h3>
                {mine
                  .filter(
                    (r) =>
                      r.character_id === char.id &&
                      ["attended", "absent"].includes(r.status),
                  )
                  .map((r) => (
                    <div className="portal-news" key={r.id}>
                      <strong>
                        {
                          data.missions.find((m) => m.id === r.mission_id)
                            ?.title
                        }
                      </strong>
                      <small>
                        +{r.peg_awarded} PEG · {money(r.gold_awarded_cp)}
                      </small>
                    </div>
                  ))}
              </section>
            </>
          )}
        </div>
      </>
    );
  return <Empty>Área restrita ou indisponível.</Empty>;
}
