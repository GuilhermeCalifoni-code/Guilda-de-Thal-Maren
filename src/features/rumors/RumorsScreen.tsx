import { useState, type FormEvent } from "react";
import type { Profile } from "../../app/roles";
import {
  Button,
  PageHeader,
  FilterChips,
  Sheet,
  ConfirmDialog,
  guildEmptyStates,
} from "../../components/ui";
import {
  RecordLoading,
  RecordError,
  RecordEmpty,
} from "../../components/ui/LanternaRecords";
import { useRumorAuthors, useRumors } from "../../lib/queries";
import { rumorAuthor, rumorTone } from "../../lib/rumorBoard";
import "../../styles/lanterna/board.css";
import { useLanternaAction } from "../../lib/lanternaActions";
import { field, relativeTime } from "../../lib/format";
import { matchesText } from "../../lib/lanternaRecords";
import type { Rumor } from "../../lib/types";
const groups = [
  ["Todos", "Todos"],
  ["Rumor", "Rumores"],
  ["Confirmado", "Confirmados"],
  ["Contestado", "Contestados"],
];
export function RumorsScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
}) {
  const query = useRumors({ uid, role: profile.role }),
    all = (query.data || []) as Rumor[],
    authors = useRumorAuthors({ uid, role: profile.role }).data ?? [];
  const [filter, setFilter] = useState("Todos"),
    [search, setSearch] = useState(""),
    [editor, setEditor] = useState<"new" | Rumor | null>(null),
    [body, setBody] = useState(""),
    [contest, setContest] = useState<Rumor | null>(null),
    [newest, setNewest] = useState("");
  const { busy, run } = useLanternaAction(uid, profile.role);
  const superAdmin = profile.role === "super_admin";
  function open(r: "new" | Rumor) {
    setBody(r === "new" ? "" : r.body);
    setEditor(r);
  }
  const matching = all.filter((x) =>
    matchesText(x.title + " " + x.body, search),
  );
  const list = matching.filter(
    (x) => filter === "Todos" || x.status === filter,
  );
  const chips = groups.map(([id, label]) => ({
    id,
    label,
    count: matching.filter((r) => id === "Todos" || r.status === id).length,
  }));
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget),
      current = editor && editor !== "new" ? editor : null;
    const title = field(d, "title");
    if (
      await run(
        current ? "rumor_edit" : "rumor_create",
        {
          ...(current ? { id: current.id } : {}),
          title,
          body: field(d, "body"),
        },
        {
          message: current
            ? "Relato revisado."
            : "Seu boato foi espalhado pela Guilda.",
        },
      )
    ) {
      if (!current) {
        setFilter("Todos");
        setSearch("");
        setNewest(title);
        window.setTimeout(() => setNewest(""), 600);
      }
      setEditor(null);
    }
  }
  function review(r: Rumor, status: "Confirmado" | "Contestado") {
    void run(
      "rumor_review",
      { id: r.id, status },
      { message: "Boato " + status.toLowerCase() + "." },
    );
  }
  const invite = (
    <Button variant="primary" onClick={() => open("new")}>
      Espalhar um boato
    </Button>
  );
  return (
    <section className="ln-r2 ln-finish ln-r3 ln-rumors">
      <PageHeader
        title="Mural de Boatos"
        description="Bilhetes pregados na madeira da taverna: o que se ouve nas estradas e expedições. Só o Super ADM carimba o que se confirma ou se contesta."
        action={invite}
      />
      <div className="ln-r3-toolbar">
        <FilterChips
          items={chips}
          value={filter}
          onChange={setFilter}
          label="Situação dos boatos"
        />
        <input
          aria-label="Buscar relatos"
          placeholder="Buscar relatos…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {query.error ? (
        <RecordError
          error={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : query.isPending ? (
        <RecordLoading />
      ) : (
        <div
          className={"ln-r3-rumor-layout" + (editor ? " ln-r3-has-editor" : "")}
        >
          <div
            className="ln-board"
            role="region"
            aria-label="Mural de boatos da taverna"
          >
            {!list.length ? (
              <RecordEmpty {...guildEmptyStates.rumors} action={invite} />
            ) : (
              <ul className="ln-board-notes">
                {list.map((r) => {
                  const tone = rumorTone(r.status);
                  return (
                    <li key={r.id}>
                      <article
                        aria-labelledby={"rumor-" + r.id}
                        className={
                          "ln-r3-rumor ln-board-note ln-board-note-" +
                          tone +
                          (newest === r.title ? " ln-r3-new" : "")
                        }
                      >
                        <span className="ln-board-pin" aria-hidden="true" />
                        {tone !== "rumor" && (
                          <p
                            className={"ln-board-stamp ln-board-stamp-" + tone}
                          >
                            <span className="ln-sr-only">
                              Carimbo do Super ADM:{" "}
                            </span>
                            {r.status}
                          </p>
                        )}
                        <h3 id={"rumor-" + r.id}>{r.title}</h3>
                        <p className="ln-board-body">{r.body}</p>
                        <footer className="ln-board-sign">
                          <span>
                            — {rumorAuthor(r.author_id, uid, authors)}
                          </span>
                          <small>
                            {relativeTime(r.created_at)}
                            {tone === "rumor" ? " · ainda sem carimbo" : ""}
                          </small>
                        </footer>
                        <div className="ln-r3-rumor-actions ln-board-actions">
                          {r.status === "Rumor" &&
                            (r.author_id === uid || superAdmin) && (
                              <Button onClick={() => open(r)}>Editar</Button>
                            )}
                          {superAdmin && r.status !== "Contestado" && (
                            <>
                              {r.status !== "Confirmado" && (
                                <Button
                                  disabled={busy}
                                  reason="Aguarde a revisão."
                                  onClick={() => review(r, "Confirmado")}
                                >
                                  Confirmar
                                </Button>
                              )}
                              <Button
                                disabled={busy}
                                reason="Aguarde a revisão."
                                onClick={() => setContest(r)}
                              >
                                Contestar
                              </Button>
                            </>
                          )}
                        </div>
                      </article>
                    </li>
                  );
                })}
                <li>
                  <div className="ln-board-note ln-board-invite">
                    <span className="ln-board-pin" aria-hidden="true" />
                    <h3>Ouviu algo na estrada?</h3>
                    <p className="ln-board-body">
                      Pregue o seu bilhete no mural. Qualquer membro pode
                      contar.
                    </p>
                    {invite}
                  </div>
                </li>
              </ul>
            )}
          </div>
          {editor && (
            <Sheet
              title={editor === "new" ? "Espalhar um boato" : "Editar relato"}
              onClose={() => setEditor(null)}
              returnFocusTo=".ln-rumors .ln-finish-page-action button"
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
                  Relato
                  <textarea
                    rows={8}
                    name="body"
                    required
                    maxLength={5000}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                </label>
                <small>{body.length}/5000 caracteres</small>
                <Button
                  variant="primary"
                  type="submit"
                  disabled={busy}
                  reason="Publicando o relato…"
                >
                  {busy ? "Salvando…" : "Salvar relato"}
                </Button>
              </form>
            </Sheet>
          )}
        </div>
      )}
      {contest && (
        <ConfirmDialog
          title="Contestar boato"
          confirm="Contestar"
          onClose={() => setContest(null)}
          onConfirm={() => {
            review(contest, "Contestado");
            setContest(null);
          }}
        >
          O relato será contestado. Esta ação não pode ser revertida pela
          interface.
        </ConfirmDialog>
      )}
    </section>
  );
}
