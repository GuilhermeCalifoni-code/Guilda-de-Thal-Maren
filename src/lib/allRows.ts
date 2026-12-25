/** Limite padrão de linhas por resposta do Supabase: acima dele, o resto some sem erro. */
export const PAGE_SIZE = 1000;
type Page<T> = { data: T[] | null; error: { message: string } | null };
/**
 * Lê a tabela inteira, uma página por vez. Cada página continua do último id lido, e não
 * de uma posição: linha criada ou remarcada no meio da leitura não repete nem esconde outra.
 * Se uma página falha, a leitura toda falha: lista pela metade pareceria completa.
 */
export async function allRows<T extends { id: string }>(
  read: (after: string | null) => PromiseLike<Page<T>>,
  size = PAGE_SIZE,
): Promise<Page<T>> {
  const rows: T[] = [];
  let after: string | null = null;
  for (;;) {
    const { data, error }: Page<T> = await read(after);
    if (error) return { data: null, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < size) return { data: rows, error: null };
    after = page[page.length - 1].id;
  }
}
/** Do mais antigo ao mais novo; no empate, pelo id, para a ordem não variar. */
export const byDate =
  <K extends string>(key: K) =>
  <T extends { id: string } & Partial<Record<K, string>>>(a: T, b: T) =>
    Date.parse(a[key] ?? "") - Date.parse(b[key] ?? "") ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
