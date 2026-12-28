// Gera o trecho de private.guild_srd_spells da migração do ciclo 22 a partir de
// src/lib/srd/spells.ts: só as magias que rolam dano ou cura. Rode
// `node scripts/srd-spells-sql.mjs` depois de mudar as magias; um teste acusa a migração velha.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spells } from "../src/lib/srd/spells.ts";

export const migrationPath = fileURLToPath(
  new URL(
    "../supabase/migrations/20261228210000_guild_ciclo22_ficha.sql",
    import.meta.url,
  ),
);
const text = (v) =>
  v === null ? "null" : "'" + String(v).replace(/'/g, "''") + "'";
/** As linhas da tabela, na ordem do arquivo de magias. */
export const spellRows = (list = spells) =>
  list
    .filter((s) => s.roll)
    .map((s) => ({
      id: s.id,
      name: s.name,
      level: s.level,
      mode: s.roll.mode,
      save_ability: s.roll.save,
      dice: s.roll.dice,
      damage_type: s.roll.damage_type,
      add_mod: s.roll.add_mod,
      cantrip_scale: s.roll.cantrip_scale,
      upcast_dice: s.roll.upcast_dice,
    }));
export function spellsSql(rows = spellRows()) {
  const values = rows
    .map(
      (r) =>
        "(" +
        [
          text(r.id),
          text(r.name),
          r.level,
          text(r.mode),
          r.save_ability === null ? "null" : r.save_ability,
          text(r.dice),
          text(r.damage_type),
          r.add_mod,
          text(r.cantrip_scale),
          text(r.upcast_dice),
        ].join(",") +
        ")",
    )
    .join(",\n");
  return (
    "-- srd:begin (gerado por scripts/srd-spells-sql.mjs; não edite à mão)\n" +
    "insert into private.guild_srd_spells(id,name,level,mode,save_ability,dice,damage_type,add_mod,cantrip_scale,upcast_dice) values\n" +
    values +
    ";\n-- srd:end"
  );
}
const block = /-- srd:begin[\s\S]*?-- srd:end/;
export const migrationBlock = (sql) => sql.match(block)?.[0] ?? null;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const sql = readFileSync(migrationPath, "utf8");
  if (!block.test(sql))
    throw new Error("Marcadores srd:begin/srd:end não encontrados");
  writeFileSync(migrationPath, sql.replace(block, spellsSql()));
  console.log(migrationPath + ": " + spellRows().length + " magias");
}
