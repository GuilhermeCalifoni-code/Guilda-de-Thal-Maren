import type { Char } from "../../lib/types";
import { sheetFields } from "../../lib/rules";
import {
  abilities,
  abilityShort,
  skills,
  modifier,
  proficiencyBonus,
  skillBonus,
  signed,
  parseSkills,
  parseSavingThrows,
} from "../../lib/sheet";
import { StatTile } from "../../components/ui";
import { acText, type Stats } from "../../lib/stats";
/* Partes da ficha só para ler, comuns ao jogador e ao mestre. */
export function Fields({ char, keys }: { char: Char; keys: string[] }) {
  return (
    <div className="ln-sheet-fields">
      {keys.map((key) => (
        <div key={key}>
          <h4>{sheetFields.find(([k]) => k === key)?.[1]}</h4>
          <p className="ln-preserve">
            {char.sheet_details?.[key] || "Não registrado"}
          </p>
        </div>
      ))}
    </div>
  );
}
/** `stats`: a conta do que está equipado (ciclo 20). Sem ela, vale o que a ficha diz. */
export function CombatStats({
  char,
  stats = null,
}: {
  char: Char;
  stats?: Stats | null;
}) {
  const d = char.sheet_details || {},
    hp = Number(d.hp_current),
    hpMax = Number(d.hp_max);
  return (
    <div className="ln-combat-grid">
      <StatTile
        label="Pontos de vida"
        value={(d.hp_current || "—") + " / " + (d.hp_max || "—")}
      >
        {hpMax > 0 && Number.isFinite(hp) && (
          <progress
            aria-label="Pontos de vida"
            value={Math.max(0, Math.min(hp, hpMax))}
            max={hpMax}
          />
        )}
      </StatTile>
      {stats ? (
        <StatTile
          label="Classe de armadura"
          value={stats.ac.total}
          detail={acText(stats).replace(/^CA \d+ = /, "")}
        />
      ) : (
        <StatTile label="Classe de armadura" value={d.armor_class || "—"} />
      )}
      <StatTile
        label="Iniciativa"
        value={d.initiative || signed(modifier(char.abilities[1] ?? 10))}
      />
      <StatTile label="Deslocamento" value={d.speed || "—"} />
      <StatTile
        label="Proficiência"
        value={signed(proficiencyBonus(char.level))}
      />
    </div>
  );
}
export function AbilityStats({ char }: { char: Char }) {
  const saves = parseSavingThrows(char.sheet_details?.saving_throws || "");
  return (
    <div className="ln-ability-grid">
      {abilities.map((ability, i) => (
        <StatTile
          key={ability}
          label={ability}
          value={signed(modifier(char.abilities[i] ?? 10))}
          detail={char.abilities[i] ?? 10}
          highlight={!!saves.trained[ability]}
        />
      ))}
    </div>
  );
}
export function SkillList({ char }: { char: Char }) {
  const training = parseSkills(char.sheet_details?.skills || "");
  return (
    <>
      <div className="ln-training-list">
        {skills.map(([name, i]) => (
          <div className="ln-training-row" key={name}>
            <span className={training.trained[name] ? "ln-skill-trained" : ""}>
              {training.trained[name] === "expert"
                ? "★"
                : training.trained[name]
                  ? "●"
                  : "○"}{" "}
              {name}
              <small>{abilityShort[i]}</small>
            </span>
            <strong>
              {signed(
                skillBonus(
                  char.abilities[i] ?? 10,
                  char.level,
                  !!training.trained[name],
                  training.trained[name] === "expert",
                ),
              )}
            </strong>
          </div>
        ))}
      </div>
      {training.other && (
        <>
          <h4>Outras anotações de perícias</h4>
          <p className="ln-preserve">{training.other}</p>
        </>
      )}
    </>
  );
}
export function SaveList({ char }: { char: Char }) {
  const saves = parseSavingThrows(char.sheet_details?.saving_throws || "");
  return (
    <>
      <div className="ln-training-list">
        {abilities.map((ability, i) => (
          <div className="ln-training-row" key={ability}>
            <span className={saves.trained[ability] ? "ln-skill-trained" : ""}>
              {saves.trained[ability] ? "●" : "○"} {ability}
            </span>
            <strong>
              {signed(
                skillBonus(
                  char.abilities[i] ?? 10,
                  char.level,
                  !!saves.trained[ability],
                ),
              )}
            </strong>
          </div>
        ))}
      </div>
      {saves.other && <p className="ln-preserve">{saves.other}</p>}
    </>
  );
}
