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
import { useRumors } from "../../lib/queries";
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
    all = (query.data || []) as Rumor[];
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
        title="Boatos"
        description="Relatos das estradas, tavernas e expedições da Guilda."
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
          <div className="ln-r3-rumor-grid">
            {!list.length && (
              <RecordEmpty {...guildEmptyStates.rumors} action={invite} />
            )}
            {list.map((r) => (
              <article
                key={r.id}
                className={
                  "ln-r3-rumor ln-r3-rumor-" +
                  (r.status === "Confirmado"
                    ? "confirmed"
                    : r.status === "Contestado"
                      ? "contested"
                      : "rumor") +
                  (newest === r.title ? " ln-r3-new" : "")
                }
              >
                <div className="ln-r3-rumor-meta">
                  <strong>
                    {r.status === "Confirmado" ? "✓ " : ""}
                    {r.status}
                  </strong>
                  <small>{relativeTime(r.created_at)}</small>
                </div>
                <h3>{r.title}</h3>
                <p className="ln-r3-rumor-body">{r.body}</p>
                {r.author_id === uid && <small>Seu relato</small>}
                <div className="ln-r3-rumor-actions">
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
            ))}
            {list.length > 0 && (
              <div className="ln-r3-rumor-invite">
                <h3>Ouviu algo na estrada?</h3>
                {invite}
              </div>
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
