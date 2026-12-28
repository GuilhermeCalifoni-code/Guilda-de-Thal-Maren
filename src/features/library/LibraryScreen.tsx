import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import type { Profile } from "../../app/roles";
import { selectedRouteId } from "../../app/routes";
import {
  Button,
  PageHeader,
  FilterChips,
  SideNav,
  Sheet,
  guildEmptyStates,
} from "../../components/ui";
import {
  ReadingRecord,
  RecordLoading,
  RecordError,
  RecordEmpty,
  useDesktop,
} from "../../components/ui/LanternaRecords";
import { useLore } from "../../lib/queries";
import { loreCats } from "../../lib/rules";
import { field, n } from "../../lib/format";
import { matchesText, loreLinks } from "../../lib/lanternaRecords";
import { useLanternaAction } from "../../lib/lanternaActions";
import type { Lore } from "../../lib/types";
import { SrdCredits } from "../credits/SrdCredits";
const arts = [
  "Cidade",
  "Fortaleza",
  "Floresta",
  "Biblioteca",
  "Mercado",
  "Aventureiro",
  "Equipamento",
  "Crônicas",
];
export function LibraryScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
}) {
  const query = useLore({ uid, role: profile.role }),
    all = (query.data || []) as Lore[];
  const desktop = useDesktop(),
    loc = useLocation(),
    router = useNavigate(),
    id = selectedRouteId(loc.pathname);
  const deep = all.find((x) => x.id === id);
  const [category, setCategory] = useState("Todos"),
    [search, setSearch] = useState(""),
    [editor, setEditor] = useState<"new" | Lore | null>(null);
  // Ciclo 19: só o Super ADM escreve na Biblioteca. A ADM continua lendo.
  const writer = profile.role === "super_admin";
  const { busy, run } = useLanternaAction(uid, profile.role);
  const matching = all.filter((x) =>
    matchesText(x.title + " " + x.body, search),
  );
  const currentCategory = deep?.category ?? category;
  const entries = matching.filter(
    (x) => currentCategory === "Todos" || x.category === currentCategory,
  );
  const entry = deep ?? (!id && desktop ? entries[0] : undefined);
  const links = entry ? loreLinks(entry, all) : [];
  const siblings = entry
    ? all.filter((x) => x.category === entry.category)
    : [];
  const index = siblings.findIndex((x) => x.id === entry?.id);
  const options = ["Todos", ...loreCats].map((x) => ({
    id: x,
    label: x,
    count: matching.filter((e) => x === "Todos" || e.category === x).length,
  }));
  const to = (x: Lore) => "/biblioteca/" + encodeURIComponent(x.id);
  function chooseCategory(value: string) {
    setCategory(value);
    if (id) router("/biblioteca");
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget),
      edit = editor && editor !== "new" ? editor : null;
    if (
      await run(
        edit ? "lore_edit" : "lore_create",
        {
          ...(edit ? { id: edit.id } : {}),
          title: field(d, "title"),
          category: field(d, "category"),
          body: field(d, "body"),
          art: edit ? edit.art : n(d, "art"),
        },
        {
          message: edit
            ? "Verbete atualizado."
            : "Verbete publicado na Biblioteca.",
        },
      )
    )
      setEditor(null);
  }
  return (
    <section className="ln-r2 ln-finish ln-r3 ln-library">
      {(!id || desktop) && (
        <PageHeader
          title="Biblioteca"
          description="O acervo de locais, personagens, facções, criaturas e história da Guilda."
        />
      )}
      {!desktop && id && <h1 className="ln-sr-only">Biblioteca</h1>}
      {!desktop && id && (
        <Link
          className="ln-r3-link"
          to="/biblioteca"
          onClick={() => setCategory(deep?.category ?? "Todos")}
        >
          ← Biblioteca
        </Link>
      )}
      <div
        className={
          "ln-r3-library-grid" +
          (links.length || editor ? " ln-r3-library-three" : "")
        }
      >
        {(desktop || !id) && (
          <aside className="ln-r3-library-nav">
            <input
              aria-label="Pesquisar na biblioteca"
              placeholder="Pesquisar na biblioteca…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                if (id) router("/biblioteca");
              }}
            />
            {desktop ? (
              <SideNav
                items={options}
                label="Seções da biblioteca"
                value={currentCategory}
                onChange={chooseCategory}
              />
            ) : (
              <FilterChips
                items={options}
                label="Seções da biblioteca"
                value={currentCategory}
                onChange={chooseCategory}
              />
            )}
            <div className="ln-r3-lore-list">
              {entries.map((x) => (
                <Link
                  key={x.id}
                  to={to(x)}
                  aria-current={entry?.id === x.id ? "page" : undefined}
                >
                  <span>{x.title}</span>
                  <small>{x.category}</small>
                </Link>
              ))}
            </div>
            {!query.isPending &&
              !query.error &&
              !entries.length &&
              !desktop && <RecordEmpty {...guildEmptyStates.library} />}
            {writer && (
              <Button variant="primary" onClick={() => setEditor("new")}>
                Novo verbete
              </Button>
            )}
          </aside>
        )}
        <div className="ln-r3-library-main">
          {query.error ? (
            <RecordError
              error={query.error.message}
              retry={() => void query.refetch()}
            />
          ) : query.isPending ? (
            <RecordLoading variant="paragraph" />
          ) : entry ? (
            <ReadingRecord
              title={entry.title}
              meta={entry.category + " · Registro " + (all.indexOf(entry) + 1)}
              art={entry.art}
              body={entry.body}
            >
              <div className="ln-r3-reading-nav">
                {index > 0 && (
                  <Link className="ln-r3-link" to={to(siblings[index - 1])}>
                    ← anterior
                  </Link>
                )}
                {index < siblings.length - 1 && (
                  <Link className="ln-r3-link" to={to(siblings[index + 1])}>
                    próximo →
                  </Link>
                )}
              </div>
              {writer && (
                <Button onClick={() => setEditor(entry)}>Editar verbete</Button>
              )}
            </ReadingRecord>
          ) : id ? (
            <RecordEmpty
              title="Verbete não encontrado."
              action={
                <Link className="ln-r3-link" to="/biblioteca">
                  ← Biblioteca
                </Link>
              }
            />
          ) : desktop ? (
            <RecordEmpty {...guildEmptyStates.library} />
          ) : null}
        </div>
        {editor ? (
          <Sheet
            title={editor === "new" ? "Novo verbete" : "Editar verbete"}
            onClose={() => setEditor(null)}
            returnFocusTo=".ln-library input"
          >
            <form className="ln-r3-form" onSubmit={save}>
              <label>
                Título
                <input
                  name="title"
                  required
                  maxLength={120}
                  defaultValue={editor === "new" ? "" : editor.title}
                />
              </label>
              <label>
                Seção
                <select
                  name="category"
                  defaultValue={
                    editor === "new"
                      ? loreCats.includes(currentCategory)
                        ? currentCategory
                        : loreCats[0]
                      : editor.category
                  }
                >
                  {loreCats.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              {editor === "new" && (
                <label>
                  Imagem temática
                  <select name="art" defaultValue="3">
                    {arts.map((x, i) => (
                      <option key={i} value={i}>
                        {x}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Conteúdo
                <textarea
                  name="body"
                  rows={12}
                  required
                  maxLength={12000}
                  defaultValue={editor === "new" ? "" : editor.body}
                />
              </label>
              <small>
                Separe parágrafos por uma linha em branco. Comece uma linha com
                &gt; para criar uma citação.
              </small>
              <Button
                type="submit"
                variant="primary"
                disabled={busy}
                reason="Salvando o verbete…"
              >
                {busy ? "Salvando…" : "Salvar verbete"}
              </Button>
            </form>
          </Sheet>
        ) : (
          links.length > 0 && (
            <aside className="ln-r3-links">
              <h3>Ligações</h3>
              {links.map((x) => (
                <Link key={x.id} to={to(x)}>
                  <strong>{x.title}</strong>
                  <small>{x.category}</small>
                </Link>
              ))}
            </aside>
          )
        )}
      </div>
      {/* Ciclo 21: o mercado traz itens do SRD 5.1; a atribuição da licença fica aqui, uma vez. */}
      <footer className="ln-library-credits">
        <SrdCredits />
      </footer>
    </section>
  );
}
