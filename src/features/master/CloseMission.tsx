import { useState } from "react";
import { ConfirmDialog } from "../../components/ui";
import { Empty, FormBox, Select } from "../../components/portal";
import { field, formatContractDate } from "../../lib/format";
import {
  ABSENT_HINT,
  attendanceCount,
  attendanceProblem,
  rewardEdit,
  summaryText,
  toReward,
  type Attendance,
  type Reward,
} from "../../lib/attendance";
import type { ServerSupport } from "../../lib/monthlyCredits";
import {
  closeDraftKey,
  emptyCloseDraft,
  readCloseDraft,
  rosterChange,
  writeCloseDraft,
  type CloseDraft,
} from "../../lib/closeDraft";
import type { Char, Mission, Reservation } from "../../lib/types";

type Report = {
  result: string;
  narrative: string;
  rewards: Record<string, Reward>;
};
export function CloseMission({
  uid,
  listed,
  mission,
  participants,
  characters,
  busy,
  support,
  onRecheck,
  onClose,
}: {
  uid: string;
  /** A lista de inscritos já foi lida. */
  listed: boolean;
  mission: Mission;
  participants: Reservation[];
  characters: Char[];
  busy: boolean;
  support: ServerSupport | undefined;
  /** Consulta de novo se o servidor registra presença com 0 PEG. */
  onRecheck: () => void;
  onClose: (body: Report & { mission_id: string }) => void;
}) {
  const key = closeDraftKey(uid, mission.id),
    [saved] = useState(() => readCloseDraft(key)),
    [draft, setDraft] = useState<CloseDraft>(saved ?? emptyCloseDraft),
    [report, setReport] = useState<Report | null>(null),
    [problem, setProblem] = useState(""),
    // Quem está Ausente e teve o PEG ou o ouro mexido: a tela lembra que não recebe nada.
    [hinted, setHinted] = useState<Record<string, boolean>>({});
  const markOf = (id: string): Attendance =>
    draft.marks[id] ?? { peg: String(mission.difficulty), gold: "0" };
  const change = (id: string, part: Partial<Attendance>) => {
    setProblem("");
    if ("present" in part) setHinted({ ...hinted, [id]: false });
    save({ marks: { ...draft.marks, [id]: { ...markOf(id), ...part } } });
  };
  const reward = (
    id: string,
    part: Partial<Pick<Attendance, "peg" | "gold">>,
  ) => {
    const next = rewardEdit(markOf(id), part);
    setProblem("");
    setHinted({ ...hinted, [id]: next.absent });
    save({ marks: { ...draft.marks, [id]: next.mark } });
  };
  const nameOf = (r: Reservation) =>
    characters.find((c) => c.id === r.character_id)?.name || "Aventureiro";
  const roster = Object.fromEntries(participants.map((r) => [r.id, nameOf(r)])),
    changed = listed ? rosterChange(draft.roster, roster) : "";
  const save = (part: Partial<CloseDraft>) => {
    // A lista de partida só muda quando o mestre diz que conferiu.
    const next = {
      ...draft,
      roster: draft.roster ?? (listed ? roster : undefined),
      ...part,
    };
    setDraft(next);
    writeCloseDraft(key, next);
  };
  const notStarted = Date.parse(mission.starts_at) > Date.now();
  return (
    <>
      <FormBox
        title={"Encerrar — " + mission.title}
        busy={busy}
        blocked={
          notStarted
            ? "Bloqueado até a sessão começar: " +
              formatContractDate(mission.starts_at) +
              "."
            : undefined
        }
        submit="Confirmar encerramento e recompensas"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          const rewards = Object.fromEntries(
            participants.map((r) => [r.id, toReward(markOf(r.id))]),
          );
          const refusal = attendanceProblem(Object.values(rewards), support);
          setProblem(refusal);
          if (refusal) return onRecheck();
          setReport({
            result: field(d, "result"),
            narrative: field(d, "narrative"),
            rewards,
          });
        }}
      >
        {notStarted && (
          <div className="ln-draft-note">
            <p>
              <strong>
                Encerramento travado até a sessão começar:{" "}
                {formatContractDate(mission.starts_at)}.
              </strong>{" "}
              Você já pode marcar presença, PEG e ouro: fica guardado nesta aba
              e é enviado quando você encerrar, depois do início.
            </p>
          </div>
        )}
        <p className="ln-staff-note">
          <strong>Para dar ouro ou PEG,</strong> preencha os campos de cada
          personagem: quem ainda não foi marcado passa a contar como Presente.
          Quem esteve presente pode ficar com 0 PEG; quem faltou não recebe PEG
          nem ouro. O que você preencher fica guardado nesta aba até encerrar ou
          sair da conta. Nada é enviado sozinho.
        </p>
        {saved && !changed && (
          <p role="status" className="ln-staff-note">
            Rascunho recuperado. Confira antes de encerrar.
          </p>
        )}
        {changed && (
          <div className="ln-draft-note">
            <p role="alert">
              <strong>A lista de inscritos mudou desde o seu rascunho.</strong>{" "}
              {changed} O que você marcou para quem continua foi mantido.
            </p>
            <button
              type="button"
              className="small-action"
              onClick={(e) => {
                save({ roster });
                // O botão some: o foco segue para a presença.
                e.currentTarget.form?.querySelector("input")?.focus();
              }}
            >
              Conferi a lista
            </button>
          </div>
        )}
        {participants.length ? (
          participants.map((r) => {
            const mark = markOf(r.id),
              absent = mark.present === false,
              hintId = "absent-hint-" + r.id;
            return (
              <fieldset
                className={
                  "ln-attendance" + (absent ? " ln-attendance-absent" : "")
                }
                key={r.id}
              >
                <legend>{nameOf(r)}</legend>
                <div className="ln-attendance-choice">
                  {(
                    [
                      [true, "Presente"],
                      [false, "Ausente"],
                    ] as const
                  ).map(([value, label]) => (
                    <label key={label}>
                      <input
                        type="radio"
                        name={"present-" + r.id}
                        required
                        checked={mark.present === value}
                        onChange={() => change(r.id, { present: value })}
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <label>
                  PEG
                  <select
                    name={"peg-" + r.id}
                    value={mark.peg}
                    aria-describedby={absent ? hintId : undefined}
                    onChange={(e) => reward(r.id, { peg: e.target.value })}
                  >
                    {Array.from({ length: mission.difficulty + 1 }, (_, i) => (
                      <option key={i}>{i}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Ouro (PO)
                  <input
                    name={"gold-" + r.id}
                    type="number"
                    min={0}
                    max={1000000}
                    step=".01"
                    required
                    value={mark.gold}
                    aria-describedby={absent ? hintId : undefined}
                    onChange={(e) => reward(r.id, { gold: e.target.value })}
                  />
                </label>
                <small
                  id={hintId}
                  className="ln-attendance-hint"
                  aria-live="polite"
                >
                  {absent && hinted[r.id] ? ABSENT_HINT : ""}
                </small>
              </fieldset>
            );
          })
        ) : (
          <Empty>Nenhum participante reservado.</Empty>
        )}
        <label>
          Resultado
          <Select
            name="result"
            value={draft.result}
            onChange={(result) => save({ result })}
            options={[
              "Sucesso",
              "Sucesso parcial",
              "Fracasso",
              "Interrompida",
            ].map((x) => [x, x])}
          />
        </label>
        <label>
          Relatório narrativo
          <textarea
            name="narrative"
            rows={6}
            required
            maxLength={10000}
            value={draft.narrative}
            onChange={(e) => save({ narrative: e.target.value })}
          />
        </label>
        {problem && (
          <p role="alert" className="ln-staff-alert">
            {problem}
          </p>
        )}
      </FormBox>
      {report && (
        <ConfirmDialog
          title="Encerrar expedição"
          confirm="Confirmar encerramento"
          onClose={() => setReport(null)}
          onConfirm={() => {
            setReport(null);
            onClose({ mission_id: mission.id, ...report });
          }}
        >
          <p>
            {mission.title} · {report.result}
          </p>
          {participants.length ? (
            <>
              <p>{attendanceCount(Object.values(report.rewards))}:</p>
              <ul className="ln-staff-summary">
                {participants.map((r) => (
                  <li key={r.id}>
                    <strong>{nameOf(r)}</strong>{" "}
                    {summaryText(
                      report.rewards[r.id] ?? toReward(markOf(r.id)),
                    )}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>Nenhum participante.</p>
          )}
          <p>As recompensas são definitivas: não dá para encerrar de novo.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
