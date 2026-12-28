/**
 * Efeitos que um personagem põe em outro na mesa (ciclo 23). A lista é fechada e igual à de
 * private.guild_effect_presets() na migração 20261228220000: um teste lê o trecho entre
 * "presets:begin" e "presets:end" e compara com PRESETS. Mudou aqui? Mude lá.
 */
export type EffectMods = {
  attack_dice?: string;
  save_dice?: string;
  check_dice?: string;
  ac?: number;
  attack?: number;
  damage?: number;
};
export type Preset = {
  label: string;
  /** Magia do SRD que dá o efeito (a ficha montada precisa tê-la pronta). */
  spell: string | null;
  level: number | null;
  /** Quantos alvos por vez. */
  targets: number;
  concentration: boolean;
  /** Some depois de N rolagens; null dura até a concentração acabar. */
  uses: number | null;
  /** Só o mestre, com nome e bônus dele. */
  gm: boolean;
  mods: EffectMods;
};
export type PresetId =
  "bencao" | "orientacao" | "escudo_da_fe" | "resistencia" | "gm";

// presets:begin
export const PRESETS: Record<PresetId, Preset> = {
  bencao: {
    label: "Bênção",
    spell: "bless",
    level: 1,
    targets: 3,
    concentration: true,
    uses: null,
    gm: false,
    mods: { attack_dice: "1d4", save_dice: "1d4" },
  },
  orientacao: {
    label: "Orientação",
    spell: "guidance",
    level: 0,
    targets: 1,
    concentration: true,
    uses: 1,
    gm: false,
    mods: { check_dice: "1d4" },
  },
  escudo_da_fe: {
    label: "Escudo da Fé",
    spell: "shield-of-faith",
    level: 1,
    targets: 1,
    concentration: true,
    uses: null,
    gm: false,
    mods: { ac: 2 },
  },
  resistencia: {
    label: "Resistência",
    spell: "resistance",
    level: 0,
    targets: 1,
    concentration: true,
    uses: 1,
    gm: false,
    mods: { save_dice: "1d4" },
  },
  gm: {
    label: "Efeito do mestre",
    spell: null,
    level: null,
    targets: 6,
    concentration: false,
    uses: null,
    gm: true,
    mods: {},
  },
};
// presets:end

export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];
/** Dados que o mestre pode dar num efeito livre. */
export const GM_DICE = ["1d4", "1d6", "-1d4", "-1d6"] as const;
export const MOD_KEYS = [
  "attack_dice",
  "save_dice",
  "check_dice",
  "ac",
  "attack",
  "damage",
] as const;

/** Efeito como a mesa devolve (sem a conta de quem aplicou; `mine` no lugar). */
export type TableEffect = {
  id: string;
  cast_id: string;
  preset: PresetId;
  source_character: string | null;
  target_character: string;
  label: string;
  mods: EffectMods;
  uses: number | null;
  concentration: boolean;
  mine: boolean;
};

/** Mesmas mensagens de private.guild_effect_check. */
export function gmEffectProblem(
  label: string,
  mods: Record<string, unknown>,
  uses: unknown,
): string | null {
  const name = (label ?? "").trim();
  if (name.length < 1 || name.length > 40)
    return "Dê ao efeito um nome de 1 a 40 letras";
  const keys = Object.keys(mods ?? {});
  if (!keys.length) return "Escolha ao menos um bônus para o efeito";
  for (const k of keys) {
    if (!(MOD_KEYS as readonly string[]).includes(k))
      return "Bônus desconhecido no efeito: " + k;
    const v = mods[k];
    if (k.endsWith("_dice")) {
      if (typeof v !== "string" || !(GM_DICE as readonly string[]).includes(v))
        return "Dados do efeito: 1d4, 1d6, -1d4 ou -1d6";
    } else if (
      typeof v !== "number" ||
      !Number.isInteger(v) ||
      v < -5 ||
      v > 5 ||
      v === 0
    )
      return "Bônus fixo do efeito: de -5 a +5, sem zero";
  }
  if (
    uses != null &&
    !(
      typeof uses === "number" &&
      Number.isInteger(uses) &&
      uses >= 1 &&
      uses <= 3
    )
  )
    return "Usos do efeito: de 1 a 3, ou sem limite";
  return null;
}

const signed = (n: number) => (n > 0 ? "+" + n : "−" + Math.abs(n));
const dice = (d: string) => (d.startsWith("-") ? "−" + d.slice(1) : "+" + d);

/** "+1d4 em ataques e resistências", "+2 na CA". */
export function effectSummary(mods: EffectMods): string {
  const parts: string[] = [];
  const where: [keyof EffectMods, string][] = [
    ["attack_dice", "ataques"],
    ["save_dice", "resistências"],
    ["check_dice", "testes de atributo"],
  ];
  const byDie = new Map<string, string[]>();
  for (const [k, label] of where) {
    const d = mods[k];
    if (typeof d === "string") byDie.set(d, [...(byDie.get(d) ?? []), label]);
  }
  for (const [d, labels] of byDie)
    parts.push(
      dice(d) +
        " em " +
        (labels.length > 1
          ? labels.slice(0, -1).join(", ") + " e " + labels.at(-1)
          : labels[0]),
    );
  if (typeof mods.ac === "number") parts.push(signed(mods.ac) + " na CA");
  if (typeof mods.attack === "number")
    parts.push(signed(mods.attack) + " para acertar");
  if (typeof mods.damage === "number")
    parts.push(signed(mods.damage) + " no dano");
  return parts.join(" · ");
}

/**
 * Efeitos que valem para um alvo: um por magia (duas Bênçãos não somam), todos os do mestre.
 * Mesma regra de private.guild_vtt_char (fica o mais antigo).
 */
export function effectsOn<
  T extends Pick<TableEffect, "id" | "preset" | "target_character">,
>(list: T[], target: string): T[] {
  const seen = new Set<string>();
  return list.filter((e) => {
    if (e.target_character !== target) return false;
    const key = e.preset === "gm" ? "gm:" + e.id : e.preset;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
