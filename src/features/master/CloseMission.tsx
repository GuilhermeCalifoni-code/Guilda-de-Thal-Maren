import { useState } from "react";
import { ConfirmDialog } from "../../components/ui";
import { Empty, FormBox, Select } from "../../components/portal";
import { field, formatContractDate } from "../../lib/format";
import {
  attendanceCount,
  attendanceProblem,
  summaryText,
  toReward,
  type Attendance,
  type Reward,
} from "../../lib/attendance";
import type { ServerSupport } from "../../lib/monthlyCredits";
import type { Char, Mission, Reservation } from "../../lib/types";

type Report = {
  result: string;
  narrative: string;
  rewards: Record<string, Reward>;
};
export function CloseMission({
  mission,
  participants,
  characters,
  busy,
  support,
  onRecheck,
  onClose,
}: {
  mission: Mission;
  participants: Reservation[];
  characters: Char[];
  busy: boolean;
  support: ServerSupport | undefined;
  /** Consulta de novo se o servidor registra presença com 0 PEG. */
  onRecheck: () => void;
  onClose: (body: Report & { mission_id: string }) => void;
}) {
  const [marks, setMarks] = useState<Record<string, Attendance>>({}),
    [report, setReport] = useState<Report | null>(null),
    [problem, setProblem] = useState("");
  const markOf = (id: string): Attendance =>
    marks[id] ?? { peg: String(mission.difficulty), gold: "0" };
  const change = (id: string, part: Partial<Attendance>) => {
    setProblem("");
    setMarks((all) => ({ ...all, [id]: { ...markOf(id), ...part } }));
  };
  const nameOf = (r: Reservation) =>
    characters.find((c) => c.id === r.character_id)?.name || "Aventureiro";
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
        <p className="ln-staff-note">
          Marque quem esteve na sessão. Quem esteve presente pode ficar com 0
          PEG; quem faltou não recebe PEG nem ouro.
        </p>
        {participants.length ? (
          participants.map((r) => {
            const mark = markOf(r.id),
              present = mark.present === true;
            return (
              <fieldset className="ln-attendance" key={r.id}>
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
                    disabled={!present}
                    value={present ? mark.peg : "0"}
                    onChange={(e) => change(r.id, { peg: e.target.value })}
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
                    disabled={!present}
                    value={present ? mark.gold : "0"}
                    onChange={(e) => change(r.id, { gold: e.target.value })}
                  />
                </label>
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
          <textarea name="narrative" rows={6} required maxLength={10000} />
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
