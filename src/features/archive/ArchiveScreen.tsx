import { useState } from "react";
import { Link, useLocation } from "react-router";
import type { Profile } from "../../app/roles";
import { selectedRouteId } from "../../app/routes";
import { Art } from "../../components/portal";
import { PageHeader, guildEmptyStates } from "../../components/ui";
import {
  ReadingRecord,
  RecordLoading,
  RecordError,
  RecordEmpty,
} from "../../components/ui/LanternaRecords";
import { useReports, useMissions } from "../../lib/queries";
import { bandNames, bands } from "../../lib/rules";
import { formatContractDate, plural } from "../../lib/format";
import {
  groupReports,
  matchesText,
  narrativeExcerpt,
  resultTone,
} from "../../lib/lanternaRecords";
import type { Mission, Report } from "../../lib/types";
export function ArchiveScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
}) {
  const scope = { uid, role: profile.role },
    rq = useReports(scope),
    mq = useMissions(scope);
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
            meta={report.result + " · " + formatContractDate(report.created_at)}
            art={mission(report)?.art ?? 7}
            body={report.narrative}
          />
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
                          <Art index={mission(r)?.art ?? 7} />
                          <div>
                            <small
                              className={"ln-r3-result-" + resultTone(r.result)}
                            >
                              {r.result}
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
              <p>
                <strong>{all.length}</strong>{" "}
                {plural(all.length, "expedição", "expedições")}
              </p>
              <div>
                {["Sucesso", "Sucesso parcial", "Fracasso"].map((r) => (
                  <div key={r} className={"ln-r3-result-" + resultTone(r)}>
                    <strong>{all.filter((x) => x.result === r).length}</strong>
                    <small>{r}</small>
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
