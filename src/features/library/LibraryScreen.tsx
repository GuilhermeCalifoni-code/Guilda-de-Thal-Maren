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
export function LibraryScreen({
  uid,
  profile,
  navigate,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const page: string = "library";
  const {
    data,
    loading,
    busy,
    filter,
    selected,
    setSelected,
    editing,
    setEditing,
    admin,
    submit,
    match,
    feedback,
    searchbox,
  } = usePortalFeature({ page, uid, profile, navigate });
  if (page === "library") {
    const entries = data.lore.filter(
      (x) =>
        (filter === "Todos" || x.category === filter) &&
        match(x.title + " " + x.body),
    );
    const entry = entries.find((x) => x.id === selected) || entries[0];
    return (
      <>
        <Banner
          title="Biblioteca do Mundo"
          sub="Escolha uma categoria e um registro no índice para conhecer locais, NPCs, facções, criaturas e a história do mundo."
          art={3}
        />
        {feedback}
        {searchbox("Pesquisar na biblioteca…", loreCats)}
        <div className="portal-split library-book">
          <section className="dash-card library-index">
            <h3>Índice do acervo ({entries.length})</h3>
            {entries.map((x) => (
              <button
                className={"lore-row " + (entry?.id === x.id ? "chosen" : "")}
                onClick={() => setSelected(x.id)}
                key={x.id}
              >
                <Art index={x.art} />
                <div>
                  <span className="portal-tag">{x.category}</span>
                  <strong>{x.title}</strong>
                </div>
              </button>
            ))}
            {!entries.length && !loading && (
              <Empty>Nenhum registro nesta categoria.</Empty>
            )}
          </section>
          {entry && (
            <article className="dash-card lore-entry book-page">
              <span className="paper-kicker">ACERVO DE THAL’MAREN</span>
              <Art index={entry.art} />
              <span className="portal-tag">{entry.category}</span>
              <h2>{entry.title}</h2>
              <p className="preserve">{entry.body}</p>
              {admin && (
                <button
                  className="small-action"
                  onClick={() =>
                    setEditing(editing === entry.id ? "" : entry.id)
                  }
                >
                  Editar verbete
                </button>
              )}
              {admin && editing === entry.id && (
                <FormBox
                  title="Revisar registro"
                  submit="Salvar verbete"
                  busy={busy}
                  onSubmit={(e) =>
                    submit(e, "lore_edit", (d) => ({
                      id: entry.id,
                      title: field(d, "title"),
                      category: field(d, "category"),
                      body: field(d, "body"),
                      art: entry.art,
                    }))
                  }
                >
                  <label>
                    Título
                    <input
                      name="title"
                      required
                      defaultValue={entry.title}
                      maxLength={120}
                    />
                  </label>
                  <label>
                    Categoria
                    <Select
                      name="category"
                      options={loreCats.map((x) => [x, x])}
                      defaultValue={entry.category}
                    />
                  </label>
                  <label>
                    Conteúdo
                    <textarea
                      name="body"
                      required
                      rows={6}
                      maxLength={12000}
                      defaultValue={entry.body}
                    />
                  </label>
                </FormBox>
              )}
            </article>
          )}
        </div>
        {admin && (
          <FormBox
            title="Publicar verbete"
            busy={busy}
            submit="Publicar na biblioteca"
            onSubmit={(e) =>
              submit(e, "lore_create", (d) => ({
                title: field(d, "title"),
                category: field(d, "category"),
                body: field(d, "body"),
                art: n(d, "art"),
              }))
            }
          >
            <div className="portal-form-grid">
              <label>
                Título
                <input required name="title" maxLength={120} />
              </label>
              <label>
                Categoria
                <Select name="category" options={loreCats.map((x) => [x, x])} />
              </label>
              <label>
                Imagem temática
                <Select
                  name="art"
                  options={[
                    "Cidade",
                    "Fortaleza",
                    "Floresta",
                    "Biblioteca",
                    "Mercado",
                    "Aventureiro",
                    "Equipamento",
                    "Arquivo",
                  ].map((x, i) => [String(i), x])}
                  defaultValue="3"
                />
              </label>
            </div>
            <label>
              Conteúdo
              <textarea required name="body" rows={6} maxLength={12000} />
            </label>
          </FormBox>
        )}
      </>
    );
  }
  return <Empty>Área restrita ou indisponível.</Empty>;
}
