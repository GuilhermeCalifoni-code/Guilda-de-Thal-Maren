import { hasSessionLevel, sheetLink, sheetMissing } from "./sessionLevel.ts";
import type { Char, Mission, Reservation, Subscription } from "./types";
export type Step = { title: string; done: boolean; to: string; action: string };

/** Sem plano ativo não há reserva: diz a quem pedir. `support`: os chamados estão ligados. */
export const planStep = (
  status: Subscription["status"] | null,
  support: boolean,
): Step => ({
  title: status
    ? "Regularize seu plano com a administração"
    : "Peça seu plano à administração",
  done: status === "active",
  to: support ? "/suporte" : "/perfil#assinatura",
  action: support ? "Abrir um chamado" : "Ver assinatura",
});

/** Primeiro acesso: vazio quando tudo foi cumprido. */
export function firstSteps(
  characters: Char[],
  missions: Mission[],
  reservations: Reservation[],
  plan?: Step,
): Step[] {
  const char = characters[0],
    ready = characters.some((c) => !sheetMissing(c)),
    // O servidor antigo não exige a ficha pronta.
    needsSheet = missions.some(hasSessionLevel);
  const steps: Step[] = [
    {
      title: "Crie seu personagem",
      done: !!char,
      to: "/personagens",
      action: "Criar personagem",
    },
    ...(needsSheet
      ? [
          {
            title: "Preencha os PV na ficha",
            done: ready,
            to: char ? sheetLink(char) : "/personagens",
            action: "Preencher a ficha",
          },
        ]
      : []),
    ...(plan && !plan.done ? [plan] : []),
    {
      title: "Reserve seu primeiro contrato",
      done: reservations.length > 0,
      to: "/contratos",
      action: "Ver contratos",
    },
  ];
  // Quem já reservou passou pelo começo, mesmo que hoje falte algo na ficha.
  return reservations.length || steps.every((s) => s.done) ? [] : steps;
}
