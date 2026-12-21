export const abilities = [
  "Força",
  "Destreza",
  "Constituição",
  "Inteligência",
  "Sabedoria",
  "Carisma",
] as const;
export const abilityShort = ["FOR", "DES", "CON", "INT", "SAB", "CAR"] as const;
export const skills = [
  ["Acrobacia", 1],
  ["Adestrar Animais", 4],
  ["Arcanismo", 3],
  ["Atletismo", 0],
  ["Atuação", 5],
  ["Enganação", 5],
  ["Furtividade", 1],
  ["História", 3],
  ["Intimidação", 5],
  ["Intuição", 4],
  ["Investigação", 3],
  ["Medicina", 4],
  ["Natureza", 3],
  ["Percepção", 4],
  ["Persuasão", 5],
  ["Prestidigitação", 1],
  ["Religião", 3],
  ["Sobrevivência", 4],
] as const;
export const modifier = (score: number) => Math.floor((score - 10) / 2);
export const proficiencyBonus = (level: number) =>
  2 + Math.floor((level - 1) / 4);
export const skillBonus = (
  score: number,
  level: number,
  proficient: boolean,
  expert = false,
) =>
  modifier(score) + proficiencyBonus(level) * (expert ? 2 : proficient ? 1 : 0);
export const signed = (n: number) => (n >= 0 ? "+" : "") + n;
export type Training = {
  trained: Record<string, "proficient" | "expert">;
  other: string;
};
/** Toggle training without allowing expertise on an untrained skill. */
export function toggleTraining(
  value: Training,
  name: string,
  kind: "proficient" | "expert",
): Training {
  if (kind === "expert" && !value.trained[name]) return value;
  const trained = { ...value.trained };
  if (kind === "expert") {
    trained[name] = trained[name] === "expert" ? "proficient" : "expert";
  } else if (trained[name]) delete trained[name];
  else trained[name] = "proficient";
  return { ...value, trained };
}
const normalized = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
function parse(text: string, kind: "skills" | "saves"): Training {
  const names: readonly string[] =
    kind === "skills" ? skills.map((s) => s[0]) : abilities;
  const trained: Training["trained"] = {},
    unknown: string[] = [];
  const chunks = text.split(/([,;\n])/);
  let matched = 0;
  let previousUnknown = -4;
  for (let i = 0; i < chunks.length; i += 2) {
    const chunk = chunks[i];
    const token = normalized(chunk);
    if (!token) {
      if (chunk.trim()) unknown.push(chunk);
      continue;
    }
    const expert = kind === "skills" && /\s*\(especialista\)$/.test(token);
    const name = expert ? token.replace(/\s*\(especialista\)$/, "") : token;
    const index = names.findIndex(
      (v, i) =>
        normalized(v) === name ||
        (kind === "saves" && normalized(abilityShort[i]) === name),
    );
    if (index === -1) {
      if (previousUnknown === i - 2)
        unknown[unknown.length - 1] += chunks[i - 1] + chunk;
      else unknown.push(chunk.trimStart());
      previousUnknown = i;
      continue;
    }
    matched++;
    const canonical = names[index];
    if (expert || trained[canonical] !== "expert")
      trained[canonical] = expert ? "expert" : "proficient";
  }
  // Keep completely free-form notes byte-for-byte; for mixed lists, retain every unrecognized fragment.
  return {
    trained,
    other: matched ? unknown.map((value) => value.trimEnd()).join(", ") : text,
  };
}
export const parseSkills = (text: string) => parse(text, "skills");
export const parseSavingThrows = (text: string) => parse(text, "saves");
function serialize(value: Training, kind: "skills" | "saves") {
  const names: readonly string[] =
    kind === "skills" ? skills.map((s) => s[0]) : abilities;
  const known = names
    .filter((n) => value.trained[n])
    .map(
      (n) =>
        n +
        (kind === "skills" && value.trained[n] === "expert"
          ? " (especialista)"
          : ""),
    );
  return known.length
    ? known.join(", ") + (value.other ? ", " + value.other : "")
    : value.other;
}
export const serializeSkills = (value: Training) => serialize(value, "skills");
export const serializeSavingThrows = (value: Training) =>
  serialize(value, "saves");
