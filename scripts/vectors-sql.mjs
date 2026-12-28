// Gera supabase/tests/stats-vectors.sql a partir de tests/vectors/stats.json: o mesmo caso
// que confere computeStats (src/lib/stats.ts) confere private.guild_stats_compute.
// Rode `node scripts/vectors-sql.mjs` depois de mudar os vetores; um teste acusa o arquivo velho.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("..", import.meta.url);
export const vectorsPath = fileURLToPath(
  new URL("tests/vectors/stats.json", root),
);
export const sqlPath = fileURLToPath(
  new URL("supabase/tests/stats-vectors.sql", root),
);

const literal = (value) => {
  const text = JSON.stringify(value);
  if (text.includes("$v$")) throw new Error("O vetor não pode conter $v$");
  return "$v$" + text + "$v$::jsonb";
};

export function vectorsSql(cases) {
  const checks = cases
    .map(
      (c) =>
        ` got:=private.guild_stats_compute(${literal(c.input)});\n` +
        ` if got is distinct from ${literal(c.expected)} then raise exception 'Vetor "%" falhou: %',${"$v$" + c.name + "$v$"},got;end if;`,
    )
    .join("\n");
  return `-- Gerado por scripts/vectors-sql.mjs a partir de tests/vectors/stats.json. Não edite à mão.
-- Confere private.guild_stats_compute (ciclo 20, versão 2 do ciclo 22, versão 3 do ciclo 23) com os mesmos casos de computeStats.
-- Executar em banco local/de teste com a migração aplicada (psql -v ON_ERROR_STOP=1 -f ...).
-- Só calcula: não lê nem grava tabela. Mesmo assim, tudo é revertido no fim.
begin;
set local role authenticated;
do $$
declare got jsonb;
begin
${checks}
 raise notice 'Vetores do cálculo da ficha: PASS (% casos)',${cases.length};
end $$;
rollback;
`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cases = JSON.parse(readFileSync(vectorsPath, "utf8"));
  writeFileSync(sqlPath, vectorsSql(cases));
  console.log(`${sqlPath}: ${cases.length} casos`);
}
