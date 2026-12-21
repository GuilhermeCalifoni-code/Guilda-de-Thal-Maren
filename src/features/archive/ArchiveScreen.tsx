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
// Every frame in the existing artwork sprite is 1/2 of its width and 1/4 of its height.
function ChronicleArt({ index }: { index: number }) {
  const [natural, setNatural] = useState({ width: 640, height: 720 });
  const frameWidth = natural.width / 2,
    frameHeight = natural.height / 4;
  const frame = Math.max(0, Math.min(7, index));
  const scale = Math.min(1, Math.max(180 / frameWidth, 120 / frameHeight));
  const width = Math.min(180, frameWidth * scale),
    height = Math.min(120, frameHeight * scale);
  return (
    <div className="ln-r3-chronicle-art" aria-hidden="true">
      <div className="ln-r3-chronicle-art-frame" style={{ width, height }}>
        <img
          src="/assets/guild-world.webp"
          alt=""
          onLoad={(e) => {
            const { naturalWidth, naturalHeight } = e.currentTarget;
            if (naturalWidth && naturalHeight)
              setNatural({ width: naturalWidth, height: naturalHeight });
          }}
          style={{
            width: natural.width * scale,
            height: natural.height * scale,
            left:
              (width - frameWidth * scale) / 2 -
              (frame % 2) * frameWidth * scale,
            top:
              (height - frameHeight * scale) / 2 -
              Math.floor(frame / 2) * frameHeight * scale,
          }}
        />
      </div>
    </div>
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
                          <ChronicleArt index={mission(r)?.art ?? 7} />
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
              <p className="ln-r3-archive-total">
                <strong>{all.length}</strong>{" "}
                {plural(all.length, "expedição", "expedições")}
              </p>
              <div>
                {["Sucesso", "Sucesso parcial", "Fracasso"].map((r) => (
                  <div key={r} className={"ln-r3-result-" + resultTone(r)}>
                    <small>{r}</small>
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
