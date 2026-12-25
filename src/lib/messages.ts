import { formatPastDate, plural } from "./format.ts";
/** Conversa do contrato e chamados de suporte: tipos e regras sem tela nem rede. */
export type Message = {
  id: number;
  author: string | null;
  mine: boolean;
  /** Nulo quando a mensagem foi apagada, menos na leitura de uma denúncia. */
  body: string | null;
  created_at: string;
  deleted_at: string | null;
  from_gm?: boolean;
  from_staff?: boolean;
  /** Só na leitura de uma denúncia. */
  reported?: boolean;
  account?: string;
  account_email?: string | null;
};
/** Presente no chamado aberto por uma denúncia. */
export type Complaint = {
  mission_id: string;
  mission: string;
  /** Nulo: a denúncia é sobre a conversa inteira. */
  message_id: number | null;
  /** Falso: toda a administração participa do contrato, e ninguém pode atender. */
  staffed: boolean;
  can_read: boolean;
};
export type ComplaintPage = {
  messages: Message[];
  next: number | null;
  reported: Message | null;
};
export type ComplaintRead = {
  id: number;
  reader: string;
  reader_email: string | null;
  mine: boolean;
  read_at: string;
};
export type Ticket = {
  id: string;
  number: number;
  subject: string;
  status: "open" | "closed";
  mine: boolean;
  author: string | null;
  answered: boolean;
  created_at: string;
  updated_at: string;
  /** Ausentes no banco anterior ao ciclo 11. */
  author_email?: string | null;
  complaint?: Complaint | null;
};
/** O servidor manda da mais nova para a mais antiga; `next` é o `before` seguinte. */
export type Page<Info> = {
  info: Info;
  messages: Message[];
  next: number | null;
  /** Só na leitura mais nova: todas as apagadas da conversa. */
  deleted?: number[];
};
/** Na tela é o contrário: a mais antiga em cima. */
export type Conversation<Info> = Page<Info>;
export const limits = { chat: 1000, subject: 120, support: 4000 } as const;

const erased = (m: Message): Message => ({
  ...m,
  body: null,
  deleted_at: new Date().toISOString(),
});
const newest = (messages: Message[]) => messages.at(-1)?.id;
/**
 * Lê do fim para trás até encontrar o que já estava na tela, para não deixar buraco
 * depois de um tempo longe. Ausência muito longa recomeça da última página.
 */
export async function readLatest<Info>(
  read: (before: number | null) => Promise<Page<Info>>,
  known: Message[] | undefined,
  maxPages = 5,
): Promise<Page<Info>> {
  const page = await read(null),
    last = newest(known ?? []);
  let { messages, next } = page;
  for (let n = 1; last && next !== null && next > last && n < maxPages; n++) {
    const older = await read(next);
    messages = [...messages, ...older.messages];
    next = older.next;
  }
  return { info: page.info, messages, next, deleted: page.deleted };
}
/**
 * Junta a leitura nova ao histórico aberto, sem descartar as páginas antigas. O que
 * outra pessoa apagou nelas, a qualquer tempo, some também daqui.
 */
export function mergeLatest<Info>(
  old: Conversation<Info> | undefined,
  page: Page<Info>,
): Conversation<Info> {
  const fresh = [...page.messages].reverse(),
    first = fresh[0]?.id,
    gone = new Set(page.deleted),
    joined =
      page.next === null || (newest(old?.messages ?? []) ?? 0) >= page.next,
    kept =
      old && joined && first !== undefined
        ? old.messages
            .filter((m) => m.id < first)
            .map((m) => (gone.has(m.id) && !m.deleted_at ? erased(m) : m))
        : [];
  return {
    info: page.info,
    messages: [...kept, ...fresh],
    next: kept.length ? old!.next : page.next,
  };
}
/** Página antiga pedida com `before`. Se a conversa recomeçou no meio, ela é ignorada. */
export function mergeOlder<Info>(
  old: Conversation<Info>,
  page: Page<Info>,
  before: number,
): Conversation<Info> {
  if (old.next !== before) return old;
  return {
    ...old,
    messages: [...[...page.messages].reverse(), ...old.messages],
    next: page.next,
  };
}
export const markDeleted = <Info>(
  old: Conversation<Info>,
  id: number,
): Conversation<Info> => ({
  ...old,
  messages: old.messages.map((m) => (m.id === id ? erased(m) : m)),
});

/** Cada registro de leitura vale no máximo isto. */
const readingLimit = 15 * 60000;
/**
 * Quanto falta para a leitura registrada vencer. Com o relógio do aparelho errado, vale
 * o prazo cheio: quem decide é o servidor, que recusa depois dele.
 */
export function readingTime(until: string | undefined, now = Date.now()) {
  const left = Date.parse(until ?? "") - now;
  return left > 0 && left <= readingLimit ? left : readingLimit;
}
/** Conversa denunciada, da mais antiga à mais nova. O texto das apagadas continua. */
export const complaintMessages = (pages: ComplaintPage[]): Message[] =>
  pages.flatMap((p) => p.messages).reverse();
/**
 * Contratos cuja conversa a pessoa pode denunciar, do mais recente ao mais antigo: os que
 * mestrou e os que reservou, mesmo que tenha saído ou que o contrato tenha sido cancelado.
 */
export function reportableMissions<
  M extends { id: string; gm_id: string; starts_at: string },
>(
  missions: M[],
  reservations: { mission_id: string; owner_id: string }[],
  uid: string,
): M[] {
  const joined = new Set(
    reservations.filter((r) => r.owner_id === uid).map((r) => r.mission_id),
  );
  return missions
    .filter((m) => m.gm_id === uid || joined.has(m.id))
    .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
}

export const authorName = (m: Message) => m.author || "Membro da Guilda";
/** O que o leitor de tela ouve quando chega algo: só o que é novo. */
export function announcement(arrived: Message[]): string {
  const others = arrived.filter((m) => !m.mine && m.body !== null);
  if (others.length > 1) return others.length + " mensagens novas";
  if (others.length) {
    const body = others[0].body!;
    return (
      authorName(others[0]) +
      ": " +
      (body.length > 200 ? body.slice(0, 199).trimEnd() + "…" : body)
    );
  }
  return arrived.some((m) => m.mine) ? "Mensagem enviada." : "";
}
/** Mensagens separadas por dia, na ordem em que foram escritas. */
export function byDay(messages: Message[], now = Date.now()) {
  const days: { day: string; messages: (Message & { time: string })[] }[] = [];
  for (const m of messages) {
    const [day, time] = formatPastDate(m.created_at, now).split(" · ");
    if (days.at(-1)?.day !== day) days.push({ day, messages: [] });
    days.at(-1)!.messages.push({ ...m, time });
  }
  return days;
}
/**
 * Espaços e sinais que não aparecem. A lista é a mesma de private.guild_message_text;
 * o U+200D dos emojis compostos só conta quando não há mais nada no texto.
 */
const invisible =
  /[\0- \x7F-\xA0\xAD\u034F\u061C\u115F\u1160\u1680\u17B4\u17B5\u180B-\u180F\u2000-\u200F\u2028-\u202F\u205F-\u206F\u2800\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\u{1D173}-\u{1D17A}\u{E0000}-\u{E0FFF}]/gu;
/** Texto pronto para enviar: aparado, ou vazio se não há nada visível. */
export const messageText = (text: string) =>
  text.replace(invisible, "") ? text.trim() : "";
/** Conta como o servidor: caracteres, e não unidades do JavaScript. */
export function lengthHint(text: string, max: number) {
  const left = max - [...text.trim()].length;
  return {
    over: left < 0,
    text:
      left < 0
        ? `Passou ${-left} ${plural(-left, "caractere", "caracteres")} do limite de ${max}.`
        : left <= max / 5
          ? `${plural(left, "Resta", "Restam")} ${left} ${plural(left, "caractere", "caracteres")}.`
          : "",
  };
}

export const isAdminRole = (role: string) =>
  role === "admin" || role === "super_admin";
/** A administração atende todos os chamados num lugar só, inclusive os próprios. */
export const supportPath = (role: string, ticket = "") =>
  (isAdminRole(role) ? "/admin/suporte" : "/suporte") +
  (ticket && "/" + encodeURIComponent(ticket));
export const ticketState = (t: Ticket, staff: boolean) =>
  t.status === "closed"
    ? "Encerrado"
    : t.answered
      ? "Respondido"
      : staff && !t.mine
        ? "Espera resposta"
        : "Aguardando a administração";
type NoticeLike = { kind: string; message: string; target_id?: string | null };
/**
 * De que função trata um aviso. O servidor não manda o tipo nem o alvo do chamado,
 * então quem diz é o começo do texto, que não traz nada escrito por membros.
 */
export function noticeTopic(note: NoticeLike): "support" | "chat" | null {
  if (note.kind !== "notice") return null;
  if (note.target_id)
    return note.message.startsWith("Há mensagens novas na conversa de ")
      ? "chat"
      : null;
  return /^(O chamado|A administração respondeu ao seu chamado|Seu chamado) nº \d+/.test(
    note.message,
  )
    ? "support"
    : null;
}
