import { civilDay } from "./format.ts";
import type { Mission } from "./types";

export type Chapter = { title: string; missions: Mission[] };

/** Semana de segunda a domingo, no fuso da Guilda. O dia 0 da contagem foi uma quinta. */
const week = (time: number | string) =>
  Math.floor((civilDay(new Date(time)) + 3) / 7);
const start = (m: Mission) => Date.parse(m.starts_at);

export function muralChapters(missions: Mission[], now: number): Chapter[] {
  const current = week(now);
  const titles = [
    "Antes desta semana",
    "Nesta semana",
    "Na próxima semana",
    "Mais adiante",
  ];
  const chapters = titles.map((title): Chapter => ({ title, missions: [] }));
  for (const m of [...missions].sort((a, b) => start(a) - start(b)))
    chapters[
      Math.min(3, Math.max(0, week(m.starts_at) - current + 1))
    ].missions.push(m);
  return chapters.filter((c) => c.missions.length);
}
/** Encerrados não têm agenda: uma lista só, do mais recente ao mais antigo. */
export const closedChapter = (
  missions: Mission[],
  title = "Encerrados",
): Chapter[] =>
  missions.length
    ? [
        {
          title,
          missions: [...missions].sort((a, b) => start(b) - start(a)),
        },
      ]
    : [];
