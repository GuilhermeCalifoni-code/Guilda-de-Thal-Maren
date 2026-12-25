import { useState } from "react";
import { Button, ConfirmDialog, Notice } from "../../components/ui";
import { useLanternaAction } from "../../lib/lanternaActions";
import { draftMarks } from "../../lib/richText";
import {
  termsKinds,
  termsNames,
  type Terms,
  type TermsKind,
} from "../../lib/terms";
import { RichText } from "./RichText";
const LIMIT = 200000;
/** Publicação do texto: só Super ADM, sempre depois de ver a prévia. */
export function TermsPublish({
  uid,
  role,
  current,
}: {
  uid: string;
  role: string;
  current: Terms[];
}) {
  const { busy, run } = useLanternaAction(uid, role);
  const [kind, setKind] = useState<TermsKind>("regulamento"),
    [body, setBody] = useState(""),
    [preview, setPreview] = useState(false),
    [confirm, setConfirm] = useState(false);
  const inForce = current.find((t) => t.kind === kind),
    version = (inForce?.version ?? 0) + 1,
    marks = draftMarks(body),
    reason = busy
      ? "Publicando…"
      : !body.trim()
        ? "Cole o texto completo."
        : inForce?.body === body
          ? "Este texto já é a versão em vigor."
          : marks.length
            ? "Complete ou retire as marcas de rascunho listadas acima."
            : "";
  async function publish() {
    const done = await run(
      "terms_publish",
      { kind, body },
      { message: termsNames[kind] + ": versão " + version + " publicada." },
    );
    if (!done) return;
    setBody("");
    setPreview(false);
  }
  return (
    <section className="ln-terms-publish" aria-labelledby="terms-publish">
      <h2 id="terms-publish">Publicar nova versão</h2>
      <p>
        Texto publicado não pode ser alterado nem apagado. Uma correção vira
        outra versão, e todos precisam aceitar de novo.
      </p>
      <label>
        Documento
        <select
          value={kind}
          disabled={busy}
          onChange={(e) => {
            setKind(e.target.value as TermsKind);
            setPreview(false);
          }}
        >
          {termsKinds.map((k) => (
            <option key={k} value={k}>
              {termsNames[k]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Texto
        <textarea
          rows={12}
          maxLength={LIMIT}
          value={body}
          disabled={busy}
          aria-describedby="terms-format"
          onChange={(e) => {
            setBody(e.target.value);
            setPreview(false);
          }}
        />
      </label>
      <p id="terms-format">
        Títulos com #, listas com hífen, negrito com **dois asteriscos**,
        tabelas com barras. Bloco de destaque: linhas com &gt;, e a primeira
        começa por **DESTAQUE**.
      </p>
      {marks.length > 0 && (
        <Notice alert>
          <p>O texto ainda tem marcas de rascunho:</p>
          <ul>
            {marks.slice(0, 8).map((mark) => (
              <li key={mark}>{mark}</li>
            ))}
          </ul>
          {marks.length > 8 && <p>E outras {marks.length - 8}.</p>}
        </Notice>
      )}
      <Button
        disabled={!body.trim() || busy}
        reason="Cole o texto completo."
        onClick={() => setPreview(!preview)}
        aria-expanded={preview}
      >
        {preview ? "Fechar a prévia" : "Ver a prévia"}
      </Button>
      {preview && (
        <div className="ln-terms-preview">
          <p>
            Prévia · {termsNames[kind]}, versão {version}
          </p>
          <RichText source={body} />
          <Button
            variant="primary"
            disabled={!!reason}
            reason={reason}
            onClick={() => setConfirm(true)}
          >
            Publicar versão {version}
          </Button>
        </div>
      )}
      {confirm && (
        <ConfirmDialog
          title={"Publicar a versão " + version}
          confirm="Publicar"
          onClose={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            void publish();
          }}
        >
          <p>
            {termsNames[kind]}, versão {version}. A publicação vale na hora e
            não pode ser desfeita.
          </p>
          <p>
            Os jogadores só voltam a reservar e a entrar em lista de espera
            depois de aceitar.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}
