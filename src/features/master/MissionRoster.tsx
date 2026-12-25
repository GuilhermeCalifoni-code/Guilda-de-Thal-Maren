import { useId, useLayoutEffect, useRef, useState } from "react";
import { Button, Card, Notice, StatusBadge } from "../../components/ui";
import { RecordError } from "../../components/ui/LanternaRecords";
import { plural } from "../../lib/format";
import { useCharacters, useReservations, useWaitlist } from "../../lib/queries";
import { returnFocus } from "../../lib/returnFocus";
import { combatLine, enrolledIn, waitingFor } from "../../lib/roster";
import { sheetMissing } from "../../lib/sessionLevel";
import type { Char, Mission } from "../../lib/types";
import {
  AbilityStats,
  CombatStats,
  Fields,
  SaveList,
  SkillList,
} from "../characters/SheetParts";
/** Raça, classe e nível em uma linha, sem lacunas do que não foi escrito. */
const summary = (c: Char) =>
  [
    c.ancestry,
    c.class_name + (c.subclass ? " (" + c.subclass + ")" : ""),
    "Nível " + c.level,
  ]
    .filter(Boolean)
    .join(" · ");
function Incomplete({ char }: { char: Char }) {
  const missing = sheetMissing(char);
  return missing ? (
    <p className="ln-enrolled-missing">Ficha incompleta. Falta: {missing}.</p>
  ) : null;
}
/** Ficha de um inscrito, só para ler. */
function RosterSheet({ char, onClose }: { char: Char; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useLayoutEffect(() => {
    const d = ref.current,
      opener = document.activeElement;
    d?.showModal();
    return () => {
      d?.close();
      queueMicrotask(() => returnFocus(opener));
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="ln-r2 ln-enrolled-dialog"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id={id}>{char.name}</h2>
        <Button onClick={onClose}>Fechar</Button>
      </header>
      <div className="ln-character-record">
        <div className="ln-enrolled-identity">
          <p>
            {summary(char)}
            {char.background && " · " + char.background}
          </p>
          <StatusBadge state={char.sheet_review} />
          <Incomplete char={char} />
        </div>
        <CombatStats char={char} />
        <AbilityStats char={char} />
        <div className="ln-overview-grid">
          <div>
            <Card>
              <h3>Perícias</h3>
              <SkillList char={char} />
            </Card>
          </div>
          <div>
            <Card>
              <h3>Testes de resistência</h3>
              <SaveList char={char} />
            </Card>
            <Card>
              <h3>Magias</h3>
              <Fields char={char} keys={["spells", "spell_slots"]} />
            </Card>
            <Card>
              <h3>Equipamento</h3>
              <Fields char={char} keys={["equipment"]} />
              <small>
                Os itens da mochila, comprados no Mercado, só o jogador vê.
              </small>
            </Card>
            <Card>
              <h3>Características</h3>
              <Fields
                char={char}
                keys={["features", "feats", "proficiencies", "languages"]}
              />
            </Card>
          </div>
        </div>
      </div>
    </dialog>
  );
}
/** Quem vai à mesa: o mestre consulta as fichas antes da sessão. */
export function MissionRoster({
  uid,
  role,
  mission,
  queue,
}: {
  uid: string;
  role: string;
  mission: Mission;
  /** Depois do início, a fila não anda mais. */
  queue: boolean;
}) {
  const scope = { uid, role },
    reservations = useReservations(scope),
    characters = useCharacters(scope),
    waitlist = useWaitlist(scope, queue),
    [open, setOpen] = useState(""),
    title = useId();
  const failed = [reservations, characters].find((q) => q.isError && !q.data),
    retry = () => {
      void reservations.refetch();
      void characters.refetch();
    },
    enrolled = enrolledIn(
      mission.id,
      (reservations.data ?? []) as Parameters<typeof enrolledIn>[1],
      (characters.data ?? []) as Char[],
    ),
    waiting = waitingFor(
      mission.id,
      (waitlist.data ?? []) as Parameters<typeof waitingFor>[1],
    ),
    reading = enrolled.find((e) => e.id === open)?.char;
  return (
    <section className="ln-r2 ln-enrolled" aria-labelledby={title}>
      <h3 id={title}>Inscritos em {mission.title}</h3>
      {failed ? (
        <RecordError error={failed.error?.message ?? ""} retry={retry} />
      ) : !reservations.data || !characters.data ? (
        <p role="status">Consultando os inscritos…</p>
      ) : enrolled.length ? (
        <>
          <p>
            {enrolled.length}{" "}
            {plural(enrolled.length, "aventureiro", "aventureiros")} com
            reserva. Abra a ficha para se preparar; aqui ela é só para ler.
          </p>
          <ul>
            {enrolled.map(({ id, char }) =>
              char ? (
                <li key={id}>
                  <div>
                    <strong>{char.name}</strong>
                    <p>{summary(char)}</p>
                    {combatLine(char) && <p>{combatLine(char)}</p>}
                    <Incomplete char={char} />
                  </div>
                  <StatusBadge state={char.sheet_review} />
                  <Button
                    aria-label={"Ver ficha de " + char.name}
                    aria-haspopup="dialog"
                    onClick={() => setOpen(id)}
                  >
                    Ver ficha
                  </Button>
                </li>
              ) : (
                <li key={id}>
                  <div>
                    <strong>Inscrito com ficha ainda não lida</strong>
                  </div>
                  <Button onClick={retry}>Consultar de novo</Button>
                </li>
              ),
            )}
          </ul>
        </>
      ) : (
        <p>Ninguém se inscreveu ainda.</p>
      )}
      {queue &&
        (waitlist.isError && !waitlist.data ? (
          <Notice alert>
            Não foi possível consultar a fila de espera.
            <Button onClick={() => void waitlist.refetch()}>
              Tentar novamente
            </Button>
          </Notice>
        ) : (
          waitlist.data && (
            <p className="ln-enrolled-queue">
              {waiting
                ? waiting +
                  " " +
                  plural(waiting, "aventureiro", "aventureiros") +
                  " aguardando vaga. A ficha aparece aqui quando a reserva é feita."
                : "Nenhum aventureiro aguardando vaga."}
            </p>
          )
        ))}
      {reading && <RosterSheet char={reading} onClose={() => setOpen("")} />}
    </section>
  );
}
