import type {
  Mission,
  Char,
  Credit,
  Reservation,
  Wait,
  Subscription,
} from "./types";
import { plural } from "./format.ts";
import {
  DEFAULT_CANCEL_HOURS,
  reservationLimit,
  cancelNotes,
} from "./reservationRules.ts";
import { termsPath } from "./terms.ts";
import {
  hasSessionLevel,
  levelRange,
  sheetLink,
  sheetMissing,
} from "./sessionLevel.ts";
export type ContractStatus =
  | "open"
  | "reserved"
  | "full"
  | "waiting"
  | "awaiting"
  | "closed"
  | "canceled"
  | "own"
  | "inactive";
export type ContractAction = {
  status: ContractStatus;
  kind:
    | "link"
    | "reserve"
    | "cancel"
    | "withdraw"
    | "wait_join"
    | "wait_leave"
    | "disabled"
    | "none";
  label?: string;
  legend?: string;
  to?: string;
  roomLink?: string;
  variant?: "primary" | "secondary";
  /** Abriu vaga para quem espera: além de reservar, ainda pode sair da fila. */
  canLeaveWait?: boolean;
  /** Prazo encerrado e mesa aberta: além de entrar, ainda pode desistir. */
  canWithdraw?: boolean;
  /** A saída é falar com a administração. */
  askAdmin?: boolean;
};
export function compatible(m: Mission, c?: Char) {
  const [min, max] = levelRange(m);
  return !!c && c.level >= min && c.level <= max;
}
export function contractStatus(
  m: Mission,
  reservation?: Reservation,
  wait?: Wait,
  now = Date.now(),
): ContractStatus {
  if (m.status === "closed") return "closed";
  if (m.status === "canceled") return "canceled";
  if (Date.parse(m.starts_at) <= now) return "awaiting";
  if (reservation?.status === "reserved") return "reserved";
  if (wait?.status === "waiting") return "waiting";
  return m.booked >= m.capacity ? "full" : "open";
}
type ContractInput = {
  mission: Mission;
  uid?: string;
  staff?: boolean;
  subscription?: Subscription["status"] | null;
  subscriptionReady?: boolean;
  character?: Char;
  wallet?: Credit;
  reservation?: Reservation;
  wait?: Wait;
  roomOpen?: boolean;
  /** Horas do prazo de cancelamento em vigor no servidor. */
  cancelHours?: number;
  lateWithdraw?: boolean;
  /** Falta o aceite das regras, e isso impede reservar e entrar na fila. */
  termsBlock?: boolean;
  /** Sem plano em vigor, o saldo não se renova. */
  planless?: boolean;
  /** Outra sessão da pessoa no mesmo horário, já escrita; só com `no_overlap` ligado. */
  clash?: string;
  /** Sem resposta do banco, a tela não afirma que falta personagem ou crédito. */
  characterUnknown?: "loading" | "failed";
  walletUnknown?: "loading" | "failed";
  now: number;
};
const unknown = (
  base: { status: ContractStatus },
  what: string,
  why: "loading" | "failed",
): ContractAction => ({
  ...base,
  kind: "disabled",
  label:
    why === "loading"
      ? "Consultando " + what
      : "Não foi possível consultar " + what,
  legend:
    why === "loading"
      ? "Aguarde a resposta da Guilda."
      : "Confira a sua internet e tente de novo.",
});
export function getContractAction(input: ContractInput): ContractAction {
  const {
    mission: m,
    character: c,
    wallet,
    reservation,
    wait,
    roomOpen = false,
    now,
    uid,
    staff = false,
    subscription = "active",
    subscriptionReady = true,
    cancelHours = DEFAULT_CANCEL_HOURS,
    lateWithdraw = false,
    termsBlock = false,
    planless = false,
    clash,
    characterUnknown,
    walletUnknown,
  } = input;
  const status = contractStatus(m, reservation, wait, now),
    base = { status },
    // Remarcado depois da reserva: o prazo é o início, e por isso não existe desistência.
    limit = reservationLimit(m, reservation, cancelHours),
    canWithdraw =
      (lateWithdraw && now >= limit && now < Date.parse(m.starts_at)) ||
      undefined;
  // Existing VTT access persists while the GM keeps the room open, including after start.
  if (
    m.status === "open" &&
    reservation?.status === "reserved" &&
    roomOpen &&
    now >= limit
  )
    return {
      ...base,
      status: "reserved",
      kind: "link",
      label: "Entrar na mesa",
      to: "/mesa/" + encodeURIComponent(m.id),
      variant: "primary",
      legend: "Prazo de cancelamento encerrado",
      canWithdraw,
    };
  if (status === "closed") return { ...base, kind: "none" };
  if (status === "canceled")
    return {
      ...base,
      kind: "none",
      legend: m.cancel_reason || "Sem motivo informado.",
    };
  if (status === "awaiting")
    return {
      ...base,
      kind: "none",
      legend:
        reservation?.status === "reserved" || reservation?.status === "attended"
          ? "Sessão realizada · aguardando o mestre encerrar e entregar as recompensas"
          : "Sessão realizada · aguardando encerramento",
    };
  if (status === "reserved") {
    if (now < limit) {
      const { until, credit } = cancelNotes(
        m,
        reservation!,
        cancelHours,
        now,
        staff || !!wallet?.unlimited,
      );
      return {
        ...base,
        kind: "cancel",
        label: "Cancelar reserva",
        roomLink: roomOpen ? "/mesa/" + encodeURIComponent(m.id) : undefined,
        variant: "secondary",
        legend: until + " " + credit,
      };
    }
    if (roomOpen)
      return {
        ...base,
        kind: "link",
        label: "Entrar na mesa",
        to: "/mesa/" + encodeURIComponent(m.id),
        variant: "primary",
        legend: "Prazo de cancelamento encerrado",
        canWithdraw,
      };
    if (canWithdraw)
      return {
        ...base,
        kind: "withdraw",
        label: "Desistir da vaga",
        variant: "secondary",
        legend:
          "Prazo de cancelamento encerrado: a vaga é liberada, sem o crédito de volta.",
      };
    return { ...base, kind: "none", legend: "Prazo de cancelamento encerrado" };
  }
  if (status === "waiting") {
    const leave: ContractAction = {
      ...base,
      kind: "wait_leave",
      label: "Sair da lista de espera",
      variant: "secondary",
    };
    if (m.booked >= m.capacity) return leave;
    // O servidor aceita a reserva de quem espera e encerra a fila sozinho.
    const direct = getContractAction({ ...input, wait: undefined });
    // Ficha incompleta não prende na fila: o link leva a preencher os PV e voltar.
    // O mesmo vale para o aceite das regras.
    if (
      direct.kind === "reserve" ||
      direct.to?.endsWith("#pv") ||
      direct.to?.startsWith(termsPath())
    )
      return {
        ...direct,
        status,
        canLeaveWait: true,
        legend: "Abriu uma vaga! " + direct.legend,
      };
    return {
      ...leave,
      legend:
        "Abriu uma vaga, mas a reserva está bloqueada: " +
        [direct.label, direct.legend].filter(Boolean).join(". "),
    };
  }
  if (uid && m.gm_id === uid)
    return {
      status: "own",
      kind: "disabled",
      label: "Você mestra este contrato",
      legend:
        "Mestres não reservam vagas nas próprias mesas. Para editar o contrato ou ver quem reservou, use o modo mestre.",
      to: "/mestres",
    };
  if (!staff && !subscriptionReady)
    return {
      ...base,
      kind: "disabled",
      label: "Consultando assinatura",
      legend: "Aguarde a confirmação da situação da conta.",
    };
  if (!staff && subscription !== "active")
    return {
      status: "inactive",
      kind: "disabled",
      label:
        subscription === "past_due"
          ? "Assinatura em atraso"
          : subscription === "canceled"
            ? "Assinatura cancelada"
            : "Assinatura inativa",
      legend:
        "Você não pode fazer reservas novas até regularizar. Suas reservas atuais continuam valendo.",
      askAdmin: true,
    };
  if (!c && characterUnknown)
    return unknown(base, "seus personagens", characterUnknown);
  if (!c)
    return {
      ...base,
      kind: "link",
      label: "Crie um personagem",
      to: "/personagens",
      variant: "primary",
    };
  if (!compatible(m, c)) {
    const [min, max] = levelRange(m);
    return {
      ...base,
      kind: "disabled",
      ...(m.session_level == null
        ? {
            label: "Nível fora da faixa",
            legend: "Este contrato aceita níveis " + min + " a " + max,
          }
        : {
            label: "Nível incompatível",
            legend: `${c.name} está no nível ${c.level}. Este contrato aceita personagens do nível ${min} ao ${max}.`,
          }),
    };
  }
  // O servidor anterior ao ciclo 5 aceita a reserva: a tela não a bloqueia.
  const missing = hasSessionLevel(m) ? sheetMissing(c) : "";
  if (missing)
    return {
      ...base,
      kind: "link",
      label: "Preencher os PV de " + c.name,
      to: sheetLink(c),
      variant: "primary",
      legend:
        "Falta preencher: " + missing + ". Não é preciso esperar a aprovação.",
    };
  if (termsBlock && !staff)
    return {
      ...base,
      kind: "link",
      label: "Ler e aceitar as regras",
      to: termsPath(m.id),
      variant: "primary",
      legend: "Falta o seu aceite das regras da Guilda para reservar.",
    };
  // Existing waitlist does not use credits, even when the wallet has no balance.
  if (status === "full")
    return {
      ...base,
      kind: "wait_join",
      label: "Entrar na lista de espera",
      variant: "secondary",
      legend:
        "Não usa crédito. Avisamos se abrir uma vaga." +
        (clash ? " Atenção: " + clash : ""),
    };
  // O servidor recusaria: melhor saber antes de confirmar.
  if (clash)
    return {
      ...base,
      kind: "disabled",
      label: "Choque de horário",
      legend: clash,
    };
  if (!staff && !wallet && walletUnknown)
    return unknown(base, "seus créditos", walletUnknown);
  const broke = !staff && !wallet?.unlimited && (wallet?.balance ?? 0) <= 0;
  if (broke && planless)
    return {
      ...base,
      kind: "disabled",
      label: "Sem plano ativo",
      askAdmin: true,
      legend:
        "Sua conta está sem plano ativo e, por isso, não recebe créditos. Peça o seu plano à administração.",
    };
  if (broke)
    return {
      ...base,
      kind: "disabled",
      label: "Sem créditos neste mês",
      askAdmin: true,
      legend:
        "Seu saldo se renova sozinho no dia 1º, conforme o seu plano. Para mudar de plano, fale com a administração.",
    };
  const balance = wallet?.balance ?? 0;
  return {
    ...base,
    kind: "reserve",
    label: "Reservar com " + c.name,
    variant: "primary",
    legend:
      staff || wallet?.unlimited
        ? "Créditos ilimitados"
        : "Usa 1 crédito · " +
          plural(balance, "resta", "restam") +
          " " +
          balance +
          " neste mês",
  };
}
