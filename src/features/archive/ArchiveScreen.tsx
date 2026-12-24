import { useState } from "react";
import { Link, useLocation } from "react-router";
import type { Profile } from "../../app/roles";
import { selectedRouteId } from "../../app/routes";
import { PageHeader, guildEmptyStates } from "../../components/ui";
import {
  ReadingRecord,
  RecordLoading,
  RecordError,
  RecordEmpty,
} from "../../components/ui/LanternaRecords";
import {
  useReports,
  useMissions,
  useReservations,
  useCharacters,
} from "../../lib/queries";
import { attendanceText } from "../../lib/attendance";
import { bandNames, bands } from "../../lib/rules";
import { formatContractDate, plural } from "../../lib/format";
import {
  groupReports,
  matchesText,
  narrativeExcerpt,
  resultTone,
  chronicleResults,
  resultLabel,
} from "../../lib/lanternaRecords";
import type { Char, Mission, Report, Reservation } from "../../lib/types";
// The 640×720 sprite contains eight 320×180 frames (2 columns, 4 rows).
// Scale to 120px per row and center the 180px window within each 213.33px frame.
// A fixed background avoids global image rules stretching the sprite.
function ChronicleArt({ index }: { index: number }) {
  const frame = Math.max(0, Math.min(7, Math.trunc(index) || 0));
  const scale = 120 / 180;
  const frameWidth = 320 * scale;
  const crop = (frameWidth - 180) / 2;
  return (
    <div
      className="ln-r3-chronicle-art"
      aria-hidden="true"
      data-art-index={frame}
      style={{
        backgroundSize: `${640 * scale}px 480px`,
        backgroundPosition: `${-(frame % 2) * frameWidth - crop}px ${-Math.floor(frame / 2) * 120}px`,
      }}
    />
  );
}
export function ArchiveScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
}) {
  const scope = { uid, role: profile.role },
    rq = useReports(scope),
    mq = useMissions(scope),
    // Complemento da crônica: sem eles, a leitura continua.
    reservations = useReservations(scope),
    characters = useCharacters(scope);
  const all = (rq.data || []) as Report[],
    missions = (mq.data || []) as Mission[];
  const [search, setSearch] = useState(""),
    id = selectedRouteId(useLocation().pathname);
  const mission = (r: Report) => missions.find((m) => m.id === r.mission_id);
  const band = (m?: Mission) =>
    m ? bandNames[bands.indexOf(m.band)] || "Faixa " + m.band : "";
  const title = (r: Report) => mission(r)?.title || "Expedição";
  const matching = all.filter((r) =>
    matchesText(title(r) + " " + r.narrative, search),
  );
  const report = all.find((r) => r.mission_id === id);
  const own = ((reservations.data || []) as Reservation[]).filter(
    (r) =>
      r.mission_id === id &&
      r.owner_id === uid &&
      ["attended", "absent"].includes(r.status),
  );
  const heroName = (r: Reservation) =>
    ((characters.data || []) as Char[]).find((c) => c.id === r.character_id)
      ?.name || "Seu personagem";
  const to = (r: Report) => "/cronicas/" + encodeURIComponent(r.mission_id);
  const error = rq.error || mq.error,
    loading = rq.isPending || mq.isPending;
  return (
    <section className="ln-r2 ln-finish ln-r3 ln-archive">
      <PageHeader
        title="Crônicas"
        description="Memórias das expedições e dos aventureiros que escreveram a história da Guilda."
      />
      {id && (
        <Link className="ln-r3-link" to="/cronicas">
          ← Crônicas
        </Link>
      )}
      {error ? (
        <RecordError
          error={error.message}
          retry={() => {
            void rq.refetch();
            void mq.refetch();
          }}
        />
      ) : loading ? (
        <RecordLoading variant="paragraph" />
      ) : id ? (
        report ? (
          <ReadingRecord
            title={title(report)}
            meta={
              resultLabel(report.result) +
              " · " +
              formatContractDate(report.created_at)
            }
            art={mission(report)?.art ?? 7}
            body={report.narrative}
          >
            {own.length > 0 && (
              <section className="ln-chronicle-own">
                <h3>Sua participação</h3>
                {own.map((r) => (
                  <p key={r.id}>
                    <strong>{heroName(r)}</strong> · {attendanceText(r)}
                  </p>
                ))}
              </section>
            )}
          </ReadingRecord>
        ) : (
          <RecordEmpty
            title="Crônica não encontrada."
            action={
              <Link className="ln-r3-link" to="/cronicas">
                Voltar às crônicas
              </Link>
            }
          />
        )
      ) : (
        <>
          <input
            className="ln-r3-archive-search"
            aria-label="Pesquisar registros"
            placeholder="Pesquisar registros…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="ln-r3-archive-grid">
            <div className="ln-r3-timeline">
              {!matching.length ? (
                <RecordEmpty
                  {...(all.length
                    ? {
                        title: "Nenhum registro corresponde à busca.",
                        description: "Experimente outro título ou trecho.",
                      }
                    : guildEmptyStates.chronicles)}
                />
              ) : (
                groupReports(matching).map(([month, records]) => (
                  <section key={month}>
                    <h2>{month}</h2>
                    {records.map((r) => (
                      <div className="ln-r3-timeline-row" key={r.mission_id}>
                        <div
                          className={
                            "ln-r3-timeline-date ln-r3-result-" +
                            resultTone(r.result)
                          }
                        >
                          <span aria-hidden="true">●</span>
                          <small>{formatContractDate(r.created_at)}</small>
                        </div>
                        <article className="ln-r3-chronicle-card">
                          <ChronicleArt index={mission(r)?.art ?? 7} />
                          <div>
                            <small
                              className={"ln-r3-result-" + resultTone(r.result)}
                            >
                              {resultLabel(r.result)}
                              {band(mission(r)) ? " · " + band(mission(r)) : ""}
                            </small>
                            <h3>{title(r)}</h3>
                            <p className="ln-r3-preserve">
                              {narrativeExcerpt(r.narrative)}
                            </p>
                            <Link className="ln-r3-link" to={to(r)}>
                              Ler a crônica inteira →
                            </Link>
                          </div>
                        </article>
                      </div>
                    ))}
                  </section>
                ))
              )}
            </div>
            <aside className="ln-r3-archive-stats">
              <h3>A Guilda até aqui</h3>
              <p className="ln-r3-archive-total">
                <strong>{all.length}</strong>{" "}
                {plural(all.length, "expedição", "expedições")}
              </p>
              <div>
                {chronicleResults.map((r) => (
                  <div key={r} className={"ln-r3-result-" + resultTone(r)}>
                    <small>{resultLabel(r)}</small>
                    <strong>{all.filter((x) => x.result === r).length}</strong>
                  </div>
                ))}
              </div>
            </aside>
          </div>
        </>
      )}
    </section>
  );
}
