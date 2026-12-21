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
export function RumorsScreen({
  uid,
  profile,
  navigate,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const page: string = "rumors";
  const {
    data,
    loading,
    busy,
    search,
    setSearch,
    filter,
    setFilter,
    selected,
    setSelected,
    editing,
    setEditing,
    submit,
    open,
    match,
    feedback,
  } = usePortalFeature({ page, uid, profile, navigate });
  if (page === "rumors") {
    const matching = data.rumors.filter((x) => match(x.title + " " + x.body));
    const list = matching.filter((r) => r.status === filter);
    const groups: BoardBranch[] = [
      {
        id: "Rumor",
        label: "Rumores",
        caption: "Relatos ainda não verificados",
        tone: "rumor",
        symbol: "rumor",
        count: matching.filter((r) => r.status === "Rumor").length,
      },
      {
        id: "Confirmado",
        label: "Confirmados",
        caption: "Reconhecidos pela Guilda",
        tone: "confirmed",
        symbol: "check",
        count: matching.filter((r) => r.status === "Confirmado").length,
      },
      {
        id: "Contestado",
        label: "Contestados",
        caption: "Relatos em disputa",
        tone: "contested",
        symbol: "alert",
        count: matching.filter((r) => r.status === "Contestado").length,
      },
    ];
    return (
      <>
        <Banner
          title="Quadro de Boatos"
          sub="Publique uma descoberta ou abra um selo para ler relatos. Rumores só se tornam oficiais após validação do Super ADM."
          art={7}
        />
        {feedback}
        <FormBox
          title="Registrar um boato"
          busy={busy}
          submit="Publicar rumor"
          onSubmit={(e) =>
            submit(e, "rumor_create", (d) => ({
              title: field(d, "title"),
              body: field(d, "body"),
            }))
          }
        >
          <label>
            Título
            <input name="title" required maxLength={120} />
          </label>
          <label>
            Relato
            <textarea name="body" rows={4} required maxLength={5000} />
          </label>
        </FormBox>
        <div className="portal-toolbar">
          <input
            aria-label="Buscar relatos"
            placeholder="Buscar relatos…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <section className="physical-board tavern-board branch-board">
          <BoardTree
            title="Ouvimos dizer…"
            subtitle="Relatos dos viajantes"
            groups={groups}
            active={filter === "Todos" ? "" : filter}
            onChange={(id) => {
              setFilter(id || "Todos");
              setSelected("");
              setEditing("");
            }}
          >
            {list.length ? (
              <div className="tree-node-grid">
                {list.map((r) => (
                  <BoardNode
                    key={r.id}
                    title={r.title}
                    meta={fmt(r.created_at)}
                    open={selected === r.id}
                    onClick={() => {
                      setSelected(selected === r.id ? "" : r.id);
                      setEditing("");
                    }}
                  />
                ))}
              </div>
            ) : (
              !loading && (
                <div className="tree-empty">
                  Nenhum relato neste caminho. Os viajantes ainda não deixaram
                  notícias nesta seleção.
                </div>
              )
            )}
            {list.some((r) => r.id === selected) && (
              <div className="tree-selected">
                <div className="tree-selected-close">
                  <button
                    type="button"
                    className="small-action"
                    onClick={() => {
                      setSelected("");
                      setEditing("");
                    }}
                  >
                    Fechar relato ↑
                  </button>
                </div>
                {list
                  .filter((r) => r.id === selected)
                  .map((r) => (
                    <article className="dash-card rumor-scroll" key={r.id}>
                      <span className="contract-pin" aria-hidden="true" />
                      <span className="portal-tag">{r.status}</span>
                      <h3>{r.title}</h3>
                      <p className="preserve">{r.body}</p>
                      <small>
                        {fmt(r.created_at)}
                        {r.author_id === uid ? " · Seu relato" : ""}
                      </small>
                      {r.status === "Rumor" &&
                        (r.author_id === uid ||
                          profile.role === "super_admin") && (
                          <button
                            className="small-action"
                            onClick={() =>
                              setEditing(editing === r.id ? "" : r.id)
                            }
                          >
                            Editar relato
                          </button>
                        )}
                      {editing === r.id && (
                        <FormBox
                          title="Revisar rumor"
                          submit="Salvar relato"
                          busy={busy}
                          onSubmit={(e) =>
                            submit(e, "rumor_edit", (d) => ({
                              id: r.id,
                              title: field(d, "title"),
                              body: field(d, "body"),
                            }))
                          }
                        >
                          <label>
                            Título
                            <input
                              required
                              name="title"
                              maxLength={120}
                              defaultValue={r.title}
                            />
                          </label>
                          <label>
                            Relato
                            <textarea
                              name="body"
                              required
                              maxLength={5000}
                              rows={4}
                              defaultValue={r.body}
                            />
                          </label>
                        </FormBox>
                      )}
                      {profile.role === "super_admin" && (
                        <form
                          className="review-form"
                          onSubmit={(e) =>
                            submit(e, "rumor_review", (d) => ({
                              id: r.id,
                              status: field(d, "status"),
                            }))
                          }
                        >
                          <Select
                            name="status"
                            options={["Rumor", "Confirmado", "Contestado"].map(
                              (x) => [x, x],
                            )}
                            defaultValue={r.status}
                          />
                          <button className="small-action" disabled={busy}>
                            Validar
                          </button>
                        </form>
                      )}
                    </article>
                  ))}
              </div>
            )}
          </BoardTree>
        </section>
      </>
    );
  }
  return <Empty>Área restrita ou indisponível.</Empty>;
}
