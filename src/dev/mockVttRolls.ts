/**
 * Modo de teste das rolagens pela ficha e dos efeitos da mesa (ciclo 23). Espelha
 * private.guild_vtt_play (migração 20261228220000) com as mesmas mensagens e a mesma conta.
 * Os dados seguem uma sequência fixa (para os testes repetirem); `window.__guildMockDice`
 * (lista de números) passa na frente, para forçar um 20 ou um 1.
 */
import {
  agileWeapon,
  computeStats,
  type StatsItem,
  type StatsSpell,
} from "../lib/stats.ts";
import { skills as skillRows } from "../lib/sheet.ts";
import { PRESETS, gmEffectProblem, effectsOn } from "../lib/effects.ts";
import {
  autoFail,
  autoMode,
  combineMode,
  type Choice,
} from "../lib/rollMode.ts";
import { tableMaxSlot } from "../lib/srd/spellRules.ts";
import type { RollPart } from "../lib/rollFormat.ts";
import type { SheetBuild, SheetPlay } from "../lib/sheetBuild.ts";

type Row = Record<string, any>;
export type TableChar = {
  id: string;
  name: string;
  mine: boolean;
  class_name: string;
  subclass: string;
  level: number;
  abilities: number[];
  review: string;
  build: SheetBuild;
  play: SheetPlay;
  items: (StatsItem & { id: string })[];
};
type Room = {
  open: boolean;
  rolls: Row[];
  effects?: Row[];
  tokens: { id: string; conditions: string[] }[];
};
const abbr = ["FOR", "DES", "CON", "INT", "SAB", "CAR"];
const names = [
  "Força",
  "Destreza",
  "Constituição",
  "Inteligência",
  "Sabedoria",
  "Carisma",
];
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const preparers = [
  "clerigo",
  "cleric",
  "druida",
  "druid",
  "paladino",
  "paladin",
  "mago",
  "wizard",
];
function alwaysPrepared(c: TableChar): string[] {
  const cls = fold(c.class_name),
    sub = fold(c.subclass);
  const life: [number, string[]][] = [
      [1, ["bless", "cure-wounds"]],
      [3, ["lesser-restoration", "spiritual-weapon"]],
      [5, ["beacon-of-hope", "revivify"]],
      [7, ["death-ward", "guardian-of-faith"]],
      [9, ["mass-cure-wounds", "raise-dead"]],
    ],
    devotion: [number, string[]][] = [
      [3, ["protection-from-evil-and-good", "sanctuary"]],
      [5, ["lesser-restoration", "zone-of-truth"]],
      [9, ["beacon-of-hope", "dispel-magic"]],
      [13, ["freedom-of-movement", "guardian-of-faith"]],
      [17, ["commune", "flame-strike"]],
    ];
  const t =
    ["clerigo", "cleric"].includes(cls) && /vida|life/.test(sub)
      ? life
      : ["paladino", "paladin"].includes(cls) && /devocao|devotion/.test(sub)
        ? devotion
        : [];
  return t.filter(([l]) => l <= c.level).flatMap(([, ids]) => ids);
}

/** Ficha antiga, sem a lista de magias: só a classe que tem a magia no SRD. */
function legacyCaster(spell: string, c: TableChar): boolean {
  const cls = fold(c.class_name);
  if (["clerigo", "cleric"].includes(cls)) return true;
  if (["druida", "druid"].includes(cls))
    return spell === "guidance" || spell === "resistance";
  return (
    ["paladino", "paladin"].includes(cls) &&
    c.level >= 2 &&
    (spell === "bless" || spell === "shield-of-faith")
  );
}

type DiceTerm = { n: number; sides: number; sign: number } | { flat: number };
/** "3d4+3" → termos; fora do padrão ("1 raio") → []. */
export function diceTerms(expr: string | null | undefined): DiceTerm[] {
  const text = (expr ?? "").replace(/ /g, "");
  if (!/^-?\d{1,2}(d\d{1,3})?(\+\d{1,2}(d\d{1,3})?)*$/.test(text)) return [];
  return text.split("+").map((t) => {
    const m = /^(-?)(\d+)d(\d+)$/.exec(t);
    return m
      ? { n: Number(m[2]), sides: Number(m[3]), sign: m[1] ? -1 : 1 }
      : { flat: Number(t) };
  });
}

export function createTableRolls(table: TableChar[]) {
  let seed = 23;
  const roll = (sides: number) => {
    const queue = (globalThis as { __guildMockDice?: number[] })
      .__guildMockDice;
    if (Array.isArray(queue) && queue.length)
      return Math.max(1, Math.min(sides, Math.trunc(queue.shift()!)));
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return 1 + (seed % sides);
  };
  const dice = (n: number, sides: number) =>
    Array.from({ length: Math.max(0, Math.min(n, 100)) }, () => roll(sides));
  const part = (label: string, value: number): RollPart[] =>
    value ? [{ label, value }] : [];
  const rollTerms = (
    terms: DiceTerm[],
    mult: number,
    crit: boolean,
    suffix: string,
  ): RollPart[] =>
    terms.flatMap((t) => {
      if ("flat" in t)
        return t.flat * mult
          ? [{ label: suffix.trim(), value: t.flat * mult }]
          : [];
      const n = t.n * mult * (crit ? 2 : 1);
      if (n <= 0) return [];
      const d = dice(n, t.sides);
      return [
        {
          label: n + "d" + t.sides + suffix,
          value: d.reduce((s, x) => s + x, 0) * t.sign,
          dice: d,
          sides: t.sides,
        },
      ];
    });
  let spellRows: Row[] | null = null;
  const spellData = async () => {
    if (!spellRows) {
      const { spells } = await import("../lib/srd/spells.ts");
      spellRows = spells
        .filter((s) => s.roll)
        .map((s) => ({ id: s.id, name: s.name, level: s.level, ...s.roll! }));
    }
    return spellRows;
  };
  const find = (id: string) => table.find((c) => c.id === id);
  const reserved = (id: unknown) => typeof id === "string" && !!find(id);
  const live = (room: Room) =>
    (room.effects ?? []).filter(
      (e) =>
        reserved(e.target_character) &&
        (e.source_character == null || reserved(e.source_character)),
    );

  /** O mesmo que private.guild_vtt_char. */
  async function character(c: TableChar, room: Room) {
    const prepares = preparers.includes(fold(c.class_name)),
      always = alwaysPrepared(c),
      prepared = c.play.prepared ?? [],
      known = c.build.spells_known ?? [],
      rows = await spellData();
    const spells: Row[] = known.flatMap((id): Row[] => {
      const s = rows.find((x) => x.id === id);
      return s
        ? [
            {
              ...s,
              ready:
                s.level === 0 ||
                !prepares ||
                prepared.includes(id) ||
                always.includes(id),
            },
          ]
        : [];
    });
    const fx = effectsOn(live(room) as any[], c.id) as Row[];
    const items = c.items.filter((i) => (i.equipped ?? 0) > 0);
    const stats = computeStats({
      abilities: c.abilities,
      level: c.level,
      items,
      build: c.build,
      spells: spells.filter((s) => s.ready) as StatsSpell[],
      effects: fx,
    });
    const built = Object.keys(c.build).length > 0;
    const presets_ready = Object.entries(PRESETS)
      .filter(
        ([, p]) =>
          !p.gm &&
          !stats.disadvantage &&
          ((!built && legacyCaster(p.spell!, c)) ||
            (known.includes(p.spell!) &&
              (p.level === 0 ||
                !prepares ||
                prepared.includes(p.spell!) ||
                always.includes(p.spell!)))),
      )
      .map(([k]) => k)
      .sort();
    return {
      c,
      items,
      spells,
      fx,
      stats,
      prepares,
      max_slot: tableMaxSlot(fold(c.class_name), c.level),
      weapons: items
        .filter((i) => i.effects?.weapon)
        .map((i) => ({
          item_id: i.id,
          name: i.name,
          versatile: i.effects!.weapon!.versatile || null,
        })),
      stealth_dis: !!items.find((i) => i.effects?.armor)?.effects?.armor
        ?.stealth_dis,
      shield: items.some((i) => i.effects?.shield),
      presets_ready,
      unarmored: !items.some((i) => i.effects?.armor || i.effects?.shield),
    };
  }
  type Char = Awaited<ReturnType<typeof character>>;

  /** A ficha da mesa ("sheet" → play), como private.guild_vtt_play_sheet. */
  async function sheetPlay(id: string, room: Room) {
    const c = find(id);
    if (!c) return null;
    const ch = await character(c, room);
    return {
      stats: ch.stats,
      spells: ch.spells.map((s) => ({
        id: s.id,
        name: s.name,
        level: s.level,
        mode: s.mode,
        save: s.save,
        dice: s.dice,
        damage_type: s.damage_type,
        upcast_dice: s.upcast_dice,
        ready: s.ready,
      })),
      weapons: ch.weapons,
      effects: ch.fx.map(({ source_owner, at: _at, ...e }) => ({
        ...e,
        mine: source_owner === "me",
      })),
      prepares: ch.prepares,
      max_slot: ch.max_slot,
      presets_ready: ch.presets_ready,
      stealth_dis: ch.stealth_dis,
      shield: ch.shield,
      review: c.review,
      half_prof: c.build.half_prof === true,
      saves: c.build.saves ?? [],
      skills: c.build.skills ?? {},
    };
  }

  /** O que todos recebem: registro sem a conta de quem rolou, efeitos com `mine`. */
  function view(room: Room) {
    return {
      rolls: room.rolls.map((e) => {
        if (!("by" in e)) return e;
        const { by, ref: _ref, character_id: _c, ...rest } = e;
        return { ...rest, mine: by === "me" };
      }),
      ...(room.effects && room.open
        ? {
            effects: live(room).map(({ source_owner, at: _at, ...e }) => ({
              ...e,
              mine: source_owner === "me",
            })),
          }
        : {}),
    };
  }

  const spellCheck = (ch: Char, sp: Row | undefined, attack: boolean) => {
    if (!sp) return "Magia fora da ficha";
    if (!sp.ready) return sp.name + " não está preparada hoje";
    const isAttack =
      sp.mode === "ataque_corpo" || sp.mode === "ataque_distancia";
    if (attack && !isAttack) return "Esta magia não rola ataque";
    if (!attack && isAttack) return "Role o ataque antes do dano";
    if (!ch.stats.spell) return "Escolha o atributo de conjuração na ficha";
    if (ch.stats.disadvantage)
      return (
        "Com armadura ou escudo sem proficiência, " + ch.c.name + " não conjura"
      );
    return null;
  };
  const slotOf = (ch: Char, sp: Row, wanted: unknown): number | string => {
    const level = sp.level as number;
    if (level === 0) return 0;
    const slot = wanted == null ? level : Number(wanted);
    const arcanum =
      ["bruxo", "warlock"].includes(fold(ch.c.class_name)) &&
      slot === level &&
      level >= 6 &&
      level <= Math.min(9, Math.floor((ch.c.level + 1) / 2));
    if (
      !arcanum &&
      !(Number.isInteger(slot) && slot >= level && slot <= ch.max_slot)
    )
      return `Espaço de magia do ${level}º ao ${Math.max(level, ch.max_slot)}º círculo`;
    return slot;
  };
  const weaponMod = (ch: Char, e: NonNullable<StatsItem["effects"]>) => {
    const m = ch.stats.mods,
      w = e.weapon;
    if (agileWeapon(e, ch.c.build, ch.unarmored))
      return m[1] > m[0] ? (["DES", m[1]] as const) : (["FOR", m[0]] as const);
    return w?.kind === "distancia"
      ? (["DES", m[1]] as const)
      : (["FOR", m[0]] as const);
  };

  /** Uma ação nova da mesa. Devolve a mensagem da recusa ou o id da rolagem. */
  async function act(
    a: string,
    b: Row,
    gm: boolean,
    room: Room,
  ): Promise<{ error: string } | { rollId?: string }> {
    if (!room.effects) return { error: "Operação inválida" };
    if (!room.open) return { error: "A mesa está fechada" };
    const effects = live(room);
    const mineOk = (id: unknown) => {
      const c = typeof id === "string" ? find(id) : undefined;
      return c && (gm || c.mine) ? c : undefined;
    };
    if (a === "effect_clear") {
      if (!gm) return { error: "Só o mestre limpa os efeitos da mesa" };
      room.effects = [];
      return {};
    }
    if (a === "effect_remove") {
      const e = effects.find((x) => x.id === b.effect_id);
      if (!e) return { error: "Efeito não encontrado" };
      if (!gm && e.source_owner !== "me")
        return { error: "Só quem aplicou ou o mestre retira o efeito" };
      room.effects = effects.filter(
        (x) => x.id !== e.id && !(b.all_targets && x.cast_id === e.cast_id),
      );
      return {};
    }
    if (a === "effect_add") {
      const p = PRESETS[b.preset as keyof typeof PRESETS];
      if (!p) return { error: "Efeito desconhecido" };
      const targets = b.targets;
      if (
        !Array.isArray(targets) ||
        targets.length < 1 ||
        targets.length > p.targets
      )
        return {
          error:
            p.targets === 1
              ? "Escolha 1 alvo"
              : `Escolha de 1 a ${p.targets} alvos`,
        };
      if (
        targets.some((t) => typeof t !== "string") ||
        new Set(targets).size !== targets.length
      )
        return { error: "Alvo repetido ou inválido" };
      if (targets.some((t) => !reserved(t)))
        return { error: "Alvo fora da mesa" };
      let label = p.label,
        mods: Row = p.mods,
        uses: number | null = p.uses,
        source: string | null = null;
      if (p.gm) {
        if (!gm) return { error: "Só o mestre cria um efeito próprio" };
        const problem = gmEffectProblem(b.label, b.mods, b.uses);
        if (problem) return { error: problem };
        label = String(b.label).trim();
        mods = b.mods;
        uses = b.uses ?? null;
      } else {
        const c = mineOk(b.source_character);
        if (!c) return { error: "Ficha não autorizada" };
        const ch = await character(c, room);
        if (ch.stats.disadvantage)
          return {
            error:
              "Com armadura ou escudo sem proficiência, " +
              c.name +
              " não conjura",
          };
        if (!ch.presets_ready.includes(b.preset))
          return {
            error: `${p.label} não está entre as magias prontas de ${c.name}`,
          };
        source = c.id;
      }
      let kept = effects;
      if (p.concentration)
        kept = kept.filter(
          (x) => !(x.source_character === source && x.concentration),
        );
      if (kept.length + targets.length > 40)
        return { error: "A mesa já tem efeitos demais: retire alguns antes" };
      const cast = "cast-" + Math.random().toString(36).slice(2);
      room.effects = [
        ...kept,
        ...targets.map((t: string) => ({
          id: "fx-" + Math.random().toString(36).slice(2),
          cast_id: cast,
          preset: b.preset,
          source_character: source,
          source_owner: "me",
          target_character: t,
          label,
          mods,
          uses,
          concentration: p.concentration,
          at: new Date().toISOString(),
        })),
      ];
      return {};
    }
    // Rolagens.
    if (
      room.rolls.some(
        (e) => e.by === "me" && Date.parse(e.at) > Date.now() - 1000,
      )
    )
      return { error: "Aguarde um instante antes de rolar de novo" };
    let atk: Row | undefined,
      c: TableChar | undefined,
      crit = false;
    if (a === "roll_damage" && "attack_roll_id" in b) {
      atk = room.rolls.find((e) => e.id === b.attack_roll_id);
      if (!atk || atk.kind !== "attack")
        return { error: "Ataque não encontrado no registro da mesa" };
      if (atk.by !== "me")
        return { error: "Só quem rolou o ataque rola o dano" };
      if (atk.damage_done)
        return { error: "O dano deste ataque já foi rolado" };
      c = mineOk(atk.character_id);
      crit = !!atk.crit;
    } else c = mineOk(b.character_id);
    if (!c) return { error: "Ficha não autorizada" };
    const ch = await character(c, room),
      st = ch.stats,
      pb = st.pb,
      half = c.build.half_prof === true ? Math.floor(pb / 2) : 0,
      conds = room.tokens.find((t) => t.id === c!.id)?.conditions ?? [];
    let bd: RollPart[] = [],
      kind = "",
      label = "",
      final: Choice = "normal",
      reasons: string[] = [],
      extra: Row = {},
      ref: Row | null = atk?.ref ?? null;
    const choice = (b.choice ?? "normal") as Choice;
    if (
      a !== "roll_damage" &&
      !["normal", "vantagem", "desvantagem"].includes(choice)
    )
      return { error: "Escolha normal, vantagem ou desvantagem" };
    if (a === "roll_check") {
      const k = b.kind,
        key = b.key;
      if (!["ability", "skill", "save", "initiative"].includes(k))
        return { error: "Teste desconhecido" };
      let ability = 1;
      if (k === "ability" || k === "save") {
        if (typeof key !== "string" || !/^[0-5]$/.test(key))
          return { error: "Atributo desconhecido" };
        ability = Number(key);
        bd.push(...part(abbr[ability], st.mods[ability]));
        if (k === "ability") {
          label = "Teste de " + names[ability];
          bd.push(...part("Faz-Tudo", half));
        } else {
          label = "Resistência de " + names[ability];
          if ((c.build.saves ?? []).includes(ability))
            bd.push(...part("Proficiência", pb));
          bd.push(...part("Itens mágicos", st.saves));
          if (autoFail(ability, conds)) label += " (falha automática)";
        }
      } else if (k === "skill") {
        const row = skillRows.find(([n]) => n === key);
        if (!row) return { error: "Perícia desconhecida" };
        ability = row[1];
        label = "Teste de " + key;
        const t = (c.build.skills as Record<string, string> | undefined)?.[key];
        bd.push(...part(abbr[ability], st.mods[ability]));
        bd.push(
          ...(t === "expert"
            ? part("Especialização", 2 * pb)
            : t === "proficient"
              ? part("Proficiência", pb)
              : part("Faz-Tudo", half)),
        );
        bd.push(...part("Itens", st.skills[key] ?? 0));
      } else {
        label = "Iniciativa";
        bd.push(
          ...part("DES", st.mods[1]),
          ...part("Faz-Tudo", half),
          ...part("Outros bônus", st.initiative - st.mods[1] - half),
        );
      }
      ({ mode: final, reasons } = combineMode(
        choice,
        autoMode({
          kind: k,
          ability,
          skill: key,
          conditions: conds,
          armorDis: st.disadvantage,
          stealthDis: ch.stealth_dis,
        }),
      ));
      kind = k === "ability" || k === "skill" ? "check" : k;
    } else if (a === "roll_attack") {
      kind = "attack";
      if ("item_id" in b) {
        const item = ch.items.find(
          (i) => i.id === b.item_id && i.effects?.weapon,
        );
        if (!item) return { error: "Arma não equipada" };
        const idx = ch.weapons.findIndex((w) => w.item_id === item.id),
          w = item.effects!.weapon!,
          two = b.two_handed === true;
        if (two && !w.versatile) return { error: "Esta arma não é versátil" };
        if (two && ch.shield)
          return { error: "Com escudo, não dá para usar as duas mãos" };
        const act = !item.attunement || (item.attuned ?? 0) > 0,
          [ml, md] = weaponMod(ch, item.effects!);
        bd.push(...part(ml, md));
        if (st.attacks[idx]?.proficient) bd.push(...part("Proficiência", pb));
        if (act) bd.push(...part(item.name!, item.effects?.magic?.attack ?? 0));
        if (c.build.fighting_style === "arquearia" && w.kind === "distancia")
          bd.push(...part("Arquearia", 2));
        label = "Ataque — " + item.name + (two ? " (duas mãos)" : "");
        ref = { item_id: item.id, two_handed: two };
      } else if ("spell_id" in b) {
        const sp = ch.spells.find((s) => s.id === b.spell_id);
        const problem = spellCheck(ch, sp, true);
        if (problem) return { error: problem };
        const slot = slotOf(ch, sp!, b.slot);
        if (typeof slot === "string") return { error: slot };
        const sa = st.spell!.ability;
        bd.push(...part(abbr[sa], st.mods[sa]), ...part("Proficiência", pb));
        label =
          "Ataque — " +
          sp!.name +
          (slot > sp!.level ? ` (${slot}º círculo)` : "");
        ref = { spell_id: sp!.id, slot };
      } else return { error: "Escolha a arma ou a magia" };
      ({ mode: final, reasons } = combineMode(
        choice,
        autoMode({
          kind: "attack",
          conditions: conds,
          armorDis: "item_id" in b && st.disadvantage,
        }),
      ));
    }
    let crit20 = false,
      fumble = false;
    if (a !== "roll_damage") {
      const d20 = dice(final === "normal" ? 1 : 2, 20),
        top =
          final === "vantagem"
            ? Math.max(...d20)
            : final === "desvantagem"
              ? Math.min(...d20)
              : d20[0];
      crit20 = top === 20;
      fumble = top === 1;
      bd = [
        { label: "d20", value: top, dice: d20, kept: top, sides: 20 },
        ...bd,
      ];
      const key =
        kind === "attack"
          ? "attack_dice"
          : kind === "save"
            ? "save_dice"
            : "check_dice";
      const used: string[] = [];
      for (const e of ch.fx) {
        const dk = e.mods?.[key];
        if (typeof dk === "string") {
          const sides = Number(dk.split("d")[1]),
            die = roll(sides);
          bd.push({
            label: e.label,
            value: dk.startsWith("-") ? -die : die,
            dice: [die],
            sides,
          });
          if (typeof e.uses === "number") used.push(e.id);
        }
        if (kind === "attack" && typeof e.mods?.attack === "number")
          bd.push(...part(e.label, e.mods.attack));
      }
      room.effects = effects.flatMap((e) =>
        used.includes(e.id)
          ? e.uses <= 1
            ? []
            : [{ ...e, uses: e.uses - 1 }]
          : [e],
      );
      if (kind === "attack") extra = { ref, damage_done: false };
      crit = crit20;
    } else {
      let sp: Row | undefined,
        slot = 0,
        level = 0,
        heal = false,
        type: string | null = null;
      if (!ref) {
        sp = ch.spells.find((s) => s.id === b.spell_id);
        const problem = spellCheck(ch, sp, false);
        if (problem) return { error: problem };
        const s = slotOf(ch, sp!, b.slot);
        if (typeof s === "string") return { error: s };
        slot = s;
        level = sp!.level;
        ref = { spell_id: sp!.id, slot };
      } else if (ref.spell_id) {
        sp = ch.spells.find((s) => s.id === ref!.spell_id);
        if (!sp) return { error: "Magia fora da ficha" };
        level = sp.level;
        slot = ref.slot ?? level;
      }
      if (ref.item_id) {
        const item = ch.items.find(
          (i) => i.id === ref!.item_id && i.effects?.weapon,
        );
        if (!item) return { error: "A arma não está mais equipada" };
        const w = item.effects!.weapon!,
          props = w.props ?? [],
          two = !!ref.two_handed,
          act = !item.attunement || (item.attuned ?? 0) > 0,
          [ml, md] = weaponMod(ch, item.effects!),
          expr = two && w.versatile ? w.versatile : w.dice;
        bd =
          expr === "1"
            ? part("Golpe", 1)
            : rollTerms(diceTerms(expr), 1, crit, "");
        bd.push(...part(ml, md));
        if (act) bd.push(...part(item.name!, item.effects?.magic?.damage ?? 0));
        const units = ch.items
          .filter((i) => i.effects?.weapon)
          .reduce((s, i) => s + (i.equipped ?? 0), 0);
        if (
          c.build.fighting_style === "duelismo" &&
          w.kind === "corpo" &&
          !props.includes("duas_maos") &&
          units === 1 &&
          !two
        )
          bd.push(...part("Duelismo", 2));
        type = w.type ?? null;
        label = item.name!;
      } else {
        const sa = st.spell!.ability,
          steps = 1 + [5, 11, 17].filter((l) => c!.level >= l).length;
        const terms = diceTerms(sp!.dice);
        const first = terms[0];
        if (
          level === 0 &&
          sp!.cantrip_scale === "dados" &&
          first &&
          "n" in first
        )
          terms[0] = { ...first, n: first.n * steps };
        bd = rollTerms(terms, 1, crit, "");
        if (level > 0 && slot > level)
          bd.push(
            ...rollTerms(
              diceTerms(sp!.upcast_dice),
              slot - level,
              crit,
              " do círculo",
            ),
          );
        if (sp!.add_mod) bd.push(...part(abbr[sa], st.mods[sa]));
        heal = sp!.mode === "cura";
        type = sp!.damage_type ?? null;
        label = sp!.name + (slot > level ? ` (${slot}º círculo)` : "");
        if (sp!.mode === "resistencia") {
          extra = { dc: st.spell!.dc, save: abbr[sp!.save] };
          label += ` · CD ${st.spell!.dc} ${abbr[sp!.save]}`;
        }
      }
      if (atk)
        for (const e of ch.fx)
          if (typeof e.mods?.damage === "number")
            bd.push(...part(e.label, e.mods.damage));
      kind = heal ? "heal" : "damage";
      label = (heal ? "Cura — " : crit ? "Dano crítico — " : "Dano — ") + label;
      extra = {
        ...extra,
        damage_type: type,
        ...(atk ? { attack_id: atk.id } : {}),
      };
      if (atk) atk.damage_done = true;
    }
    let total = bd.reduce((s, p) => s + p.value, 0);
    if (kind === "damage" || kind === "heal") total = Math.max(0, total);
    const main = bd.find((p) => p.dice?.length);
    const entry = {
      id: "roll-" + Math.random().toString(36).slice(2),
      name: c.name + (gm ? " (pelo Mestre)" : ""),
      sides: main?.sides ?? 1,
      count:
        kind === "damage" || kind === "heal" ? (main?.dice?.length ?? 0) : 1,
      modifier: total - (main?.value ?? 0),
      roll_mode:
        final === "vantagem"
          ? "advantage"
          : final === "desvantagem"
            ? "disadvantage"
            : "normal",
      dice: main?.dice ?? [],
      result: total,
      at: new Date().toISOString(),
      kind,
      label,
      breakdown: bd,
      total,
      crit,
      fumble: fumble && kind !== "damage" && kind !== "heal",
      review: c.review,
      mode: final,
      mode_reasons: reasons,
      by: "me",
      character_id: c.id,
      ...extra,
    };
    room.rolls.unshift(entry);
    room.rolls.splice(20);
    return { rollId: entry.id };
  }
  return { act, sheetPlay, view };
}
