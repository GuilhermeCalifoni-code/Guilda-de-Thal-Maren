import { useState } from "react";
import { ConfirmDialog } from "../../components/ui";
import { Select } from "../../components/portal";
import { attendanceText } from "../../lib/attendance";
import {
  coinField,
  coins,
  rewardDiff,
  rewardProblem,
  type RewardDraft,
} from "../../lib/manage";
import type { Char, Mission, Reservation } from "../../lib/types";
import { useManageAction } from "../../lib/useManageAction";
import { ManageForm, ReasonField } from "./ManageForm";

/** Só para a administração: corrige o PEG e o ouro de quem esteve presente. */
export function RewardFix({
  uid,
  role,
  mission,
  attended,
  characters,
}: {
  uid: string;
  role: string;
  mission: Mission;
  /** Presenças deste contrato que quem está na tela pode corrigir. */
  attended: Reservation[];
  characters: Char[];
}) {
  const { busy, error, setError, run } = useManageAction(uid, role);
  const [chosen, setChosen] = useState(""),
    // Só o campo tocado: o outro segue o valor atual, mesmo que outra pessoa o mude.
    [typed, setTyped] = useState<Partial<Omit<RewardDraft, "reason">>>({}),
    [reason, setReason] = useState(""),
    // A reserva guardada é a que a tela mostrava ao abrir o resumo.
    [asking, setAsking] = useState<{
      from: Reservation;
      peg: number;
      gold: number;
    } | null>(null);
  const current = attended.find((r) => r.id === chosen) ?? attended[0],
    values = {
      peg: String(current.peg_awarded),
      gold: coinField(current.gold_awarded_cp),
      ...typed,
    };
  const name = (r: Reservation) =>
    characters.find((c) => c.id === r.character_id)?.name || "Aventureiro";
  const type = (change: typeof typed) => {
    setChosen(current.id);
    setTyped({ ...typed, ...change });
  };
  return (
    <>
      <ManageForm
        title={"Corrigir recompensa — " + mission.title}
        note="Use quando o PEG ou o ouro foi lançado errado. A diferença entra no extrato do personagem com o motivo."
        submit="Conferir correção"
        busy={busy}
        error={error}
        onEdit={() => setError("")}
        onSubmit={() => {
          const problem = rewardProblem(current, mission.difficulty, {
            ...values,
            reason,
          });
          setError(problem);
          if (!problem)
            setAsking({
              from: current,
              peg: Number(values.peg),
              gold: coins(values.gold)!,
            });
        }}
      >
        <label>
          Personagem
          <Select
            name="reservation_id"
            value={current.id}
            onChange={(id) => {
              if (busy) return;
              setChosen(id);
              setTyped({});
              // O motivo é lido pelo jogador: não passa de um para outro.
              setReason("");
              setError("");
            }}
            options={attended.map((r) => [r.id, name(r)])}
          />
        </label>
        <p className="ln-staff-note">
          Recompensa atual: <strong>{attendanceText(current)}</strong>.
        </p>
        <div className="portal-form-grid">
          <label>
            Novo PEG (0 a {mission.difficulty})
            <input
              type="number"
              min={0}
              max={mission.difficulty}
              required
              value={values.peg}
              onChange={(e) => type({ peg: e.target.value })}
            />
          </label>
          <label>
            Novo ouro (PO)
            <input
              inputMode="decimal"
              autoComplete="off"
              required
              value={values.gold}
              onChange={(e) => type({ gold: e.target.value })}
            />
          </label>
        </div>
        <ReasonField
          label="Motivo (o jogador lê)"
          value={reason}
          onChange={setReason}
        />
      </ManageForm>
      {asking && (
        <ConfirmDialog
          title="Corrigir recompensa"
          confirm="Corrigir recompensa"
          onClose={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            void run(
              "reward_fix",
              {
                reservation_id: asking.from.id,
                peg: asking.peg,
                gold_cp: asking.gold,
                reason: reason.trim(),
                expected_peg: asking.from.peg_awarded,
                expected_gold_cp: asking.from.gold_awarded_cp,
              },
              "Recompensa corrigida.",
            ).then((done) => {
              if (!done) return;
              setTyped({});
              setReason("");
            });
          }}
        >
          <p>
            {name(asking.from)}, em {mission.title}:
          </p>
          <ul className="ln-staff-summary">
            {rewardDiff(asking.from, asking.peg, asking.gold).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>O jogador recebe um aviso. O nível do personagem não muda.</p>
          <p>Motivo: {reason.trim()}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
