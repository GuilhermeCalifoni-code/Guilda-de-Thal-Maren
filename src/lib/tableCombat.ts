/**
 * CA e iniciativa que a mesa mostra na ficha rápida (ciclo 23): as mesmas que as rolagens usam.
 * Com algo no corpo ou regra da ficha montada, vale a conta do servidor. Sem nada disso, vale a
 * CA digitada na ficha, mais os efeitos recebidos (Escudo da Fé). Sem a conta, só o digitado.
 */
type Typed = { armor_class: string | null; initiative: string | null };
type Play = {
  stats: {
    ac: { total: number; parts: { label: string; value: number }[] };
    initiative: number;
  };
  weapons: unknown[];
  shield: boolean;
  effects: { label: string; mods?: { ac?: number } | object }[];
};
const signed = (n: number) => (n >= 0 ? "+" + n : "−" + Math.abs(n));

export function tableCombat<T extends Typed>(c: T, play: Play | null): T {
  if (!play) return c;
  const { ac, initiative } = play.stats,
    fromEffects = play.effects.map((e) => e.label),
    typed = /^\d{1,2}$/.test(c.armor_class?.trim() ?? "")
      ? Number(c.armor_class)
      : null,
    computed =
      typed === null ||
      play.shield ||
      play.weapons.length > 0 ||
      ac.parts.some(
        (p) => !["Sem armadura", "Destreza", ...fromEffects].includes(p.label),
      ),
    bonus = play.effects.reduce(
      (sum, e) => sum + ((e.mods as { ac?: number } | undefined)?.ac ?? 0),
      0,
    );
  return {
    ...c,
    armor_class: String(computed ? ac.total : typed! + bonus),
    initiative: signed(initiative),
  };
}
