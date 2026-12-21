import type { Profile } from "../../app/roles";
import { usePortalFeature } from "../usePortalFeature";
import {
  Art,
  Banner,
  Empty,
  Select,
  FormBox,
  Stats,
  Dialog,
  Inscription,
  ItemGlyph,
  BoardSymbol,
  BoardTree,
  BoardNode,
  MissionCard,
  type BoardBranch,
} from "../../components/portal";
import {
  peg,
  difficulty,
  bands,
  bandNames,
  categories,
  loreCats,
  sheetFields,
  sheetSections,
  reviewLabel,
  price,
  cycle,
} from "../../lib/rules";
import { fmt, money, field, n, localDate } from "../../lib/format";
import type {
  Char,
  Mission,
  Reservation,
  Item,
  Lore,
  Rumor,
  Report,
  Credit,
  Inventory,
  Member,
  Wait,
  Notice,
  Purchase,
  Event,
  Data,
} from "../../lib/types";
export function ArchiveScreen({
  uid,
  profile,
  navigate,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const page: string = "archive";
  const { data, loading, filter, match, feedback, searchbox } =
    usePortalFeature({ page, uid, profile, navigate });
  if (page === "archive")
    return (
      <>
        <Banner
          title="Arquivo da Guilda"
          sub="Pesquise uma expedição concluída para ler seu relatório e conhecer os acontecimentos da Guilda."
          art={7}
        />
        {feedback}
        {searchbox("Pesquisar registros…", [])}
        <section className="chronicle-shelf">
          <Inscription title="Crônicas da Guilda">
            Memórias das expedições concluídas
          </Inscription>
          <div className="portal-grid chronicle-grid">
            {data.reports
              .filter((r) =>
                match(
                  (data.missions.find((m) => m.id === r.mission_id)?.title ||
                    "") +
                    " " +
                    r.narrative,
                ),
              )
              .map((r) => (
                <article
                  className="portal-card chronicle-volume"
                  key={r.mission_id}
                >
                  <Art
                    index={
                      data.missions.find((m) => m.id === r.mission_id)?.art || 7
                    }
                  />
                  <div className="portal-card-body">
                    <span className="portal-tag">{r.result}</span>
                    <h3>
                      {data.missions.find((m) => m.id === r.mission_id)
                        ?.title || "Missão"}
                    </h3>
                    <p className="preserve">{r.narrative}</p>
                    <small>{fmt(r.created_at)}</small>
                  </div>
                </article>
              ))}
          </div>
          {!data.reports.length && !loading && (
            <Empty>
              Os registros surgirão após o encerramento das primeiras missões.
            </Empty>
          )}
        </section>
      </>
    );
  return <Empty>Área restrita ou indisponível.</Empty>;
}
