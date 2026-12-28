import { useState } from "react";
import { ConfirmDialog } from "../../components/ui";
import { Select } from "../../components/portal";
import { money, plural } from "../../lib/format";
import {
  ADJUST_REASON_MAX,
  adjustPreview,
  adjustProblem,
  matchCharacter,
  signedCoins,
  signedPeg,
  type AdjustDraft,
} from "../../lib/adjust";
import { useCharacters } from "../../lib/queries";
import type { Char, Member } from "../../lib/types";
import { useManageAction } from "../../lib/useManageAction";
import { ManageForm, ReasonField } from "../master/ManageForm";

const empty: AdjustDraft = { gold: "", peg: "", reason: "" };

/**
 * Lançamento manual de ouro e PEG, fora de sessão. Só ADM e Super ADM: a tela da
 * administração já é restrita, e o servidor confere de novo.
 */
export function LedgerAdjust({
  uid,
  role,
  members,
}: {
  uid: string;
  role: string;
  members: Member[];
}) {
  const { busy, error, setError, run } = useManageAction(uid, role);
  const query = useCharacters({ uid, role }),
    all = ((query.data ?? []) as Char[])
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const [search, setSearch] = useState(""),
    [chosen, setChosen] = useState(""),
    [draft, setDraft] = useState<AdjustDraft>(empty),
    // O personagem guardado é o que a tela mostrava ao abrir o resumo.
    [asking, setAsking] = useState<{
      from: Char;
      gold: number;
      peg: number;
      reason: string;
    } | null>(null);
  const found = all.filter((c) => matchCharacter(c.name, search)),
    character = found.find((c) => c.id === chosen) ?? found[0];
  const ownerName = (c: Char) =>
    c.owner_id === uid
      ? "você"
      : members.find((m) => m.id === c.owner_id)?.display_name || "membro";
  const edit = (part: Partial<AdjustDraft>) => {
    setError("");
    setDraft({ ...draft, ...part });
  };
  return (
    <>
      <ManageForm
        title="Lançamento manual de ouro e PEG"
        note="Para prêmios, correções e acertos fora de uma sessão. Use o sinal de menos para tirar. O dono do personagem recebe uma mensagem com o motivo, e o lançamento entra no extrato."
        submit="Conferir lançamento"
        busy={busy}
        error={error}
        onEdit={() => setError("")}
        onSubmit={() => {
          if (!character) return setError("Escolha um personagem.");
          const problem = adjustProblem(
            character,
            draft,
            character.owner_id === uid,
          );
          setError(problem);
          if (!problem)
            setAsking({
              from: character,
              gold: signedCoins(draft.gold)!,
              peg: signedPeg(draft.peg)!,
              reason: draft.reason.trim(),
            });
        }}
      >
        <label>
          Buscar personagem pelo nome
          <input
            type="search"
            autoComplete="off"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setChosen("");
            }}
          />
        </label>
        {query.isPending ? (
          <p className="ln-staff-note" role="status">
            Consultando os personagens…
          </p>
        ) : query.isError ? (
          <p className="ln-staff-alert" role="alert">
            Não foi possível consultar os personagens. Recarregue a página.
          </p>
        ) : character ? (
          <>
            <label>
              Personagem
              <Select
                name="adjust_character_id"
                value={character.id}
                onChange={(id) => {
                  if (busy) return;
                  setChosen(id);
                  setError("");
                }}
                options={found.map((c) => [
                  c.id,
                  `${c.name} · de ${ownerName(c)} · nível ${c.level}`,
                ])}
              />
            </label>
            {search.trim() && (
              <p className="ln-staff-note" role="status">
                {found.length}{" "}
                {plural(
                  found.length,
                  "personagem encontrado",
                  "personagens encontrados",
                )}
                .
              </p>
            )}
            <p className="ln-staff-note">
              Hoje: <strong>{character.name}</strong> tem{" "}
              {money(character.gold_cp)} e {character.peg} PEG, no nível{" "}
              {character.level}.
            </p>
          </>
        ) : (
          <p className="ln-staff-note" role="status">
            {all.length
              ? "Nenhum personagem com esse nome."
              : "Nenhum personagem cadastrado."}
          </p>
        )}
        <div className="portal-form-grid">
          <label>
            Ouro (PO)
            <input
              inputMode="decimal"
              autoComplete="off"
              placeholder="Ex.: 50 ou -12,5"
              value={draft.gold}
              onChange={(e) => edit({ gold: e.target.value })}
            />
          </label>
          <label>
            PEG
            <input
              inputMode="numeric"
              autoComplete="off"
              placeholder="Ex.: 2 ou -1"
              value={draft.peg}
              onChange={(e) => edit({ peg: e.target.value })}
            />
          </label>
        </div>
        <ReasonField
          label="Motivo (o jogador vai ler)"
          value={draft.reason}
          max={ADJUST_REASON_MAX}
          onChange={(reason) => edit({ reason })}
        />
      </ManageForm>
      {asking && (
        <ConfirmDialog
          title="Confirmar lançamento manual"
          confirm="Lançar"
          onClose={() => setAsking(null)}
          onConfirm={() => {
            const { from, gold, peg, reason } = asking;
            setAsking(null);
            setChosen(from.id);
            void run(
              "ledger_adjust",
              {
                character_id: from.id,
                gold_cp: gold,
                peg,
                reason,
                expected_gold_cp: from.gold_cp,
                expected_peg: from.peg,
              },
              "Lançamento feito em " + from.name + ".",
            ).then((done) => done && setDraft(empty));
          }}
        >
          <p>
            <strong>{asking.from.name}</strong>, de {ownerName(asking.from)}:
          </p>
          <ul className="ln-staff-summary">
            {adjustPreview(asking.from, asking.gold, asking.peg).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>Motivo: {asking.reason}</p>
          <p>
            O dono recebe uma mensagem com o motivo. Para desfazer, faça outro
            lançamento ao contrário.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
