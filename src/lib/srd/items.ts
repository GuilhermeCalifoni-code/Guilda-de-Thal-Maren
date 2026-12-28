/**
 * Armas e armaduras do SRD 5.1 com nome em português (ciclo 20). Espelho de
 * private.guild_item_srd: um teste confere que as duas listas são iguais. Distâncias em pés.
 */
import type { Effects } from "../itemEffects.ts";

export const srdItems: {
  names: string[];
  category: string;
  effects: Effects;
}[] = [
  {
    names: ["adaga"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "dagger",
      weapon: {
        group: "simples",
        kind: "corpo",
        dice: "1d4",
        type: "perfurante",
        props: ["acuidade", "leve", "arremesso"],
        range: [20, 60],
      },
    },
  },
  {
    names: ["azagaia"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "javelin",
      weapon: {
        group: "simples",
        kind: "corpo",
        dice: "1d6",
        type: "perfurante",
        props: ["arremesso"],
        range: [30, 120],
      },
    },
  },
  {
    names: ["bordão", "cajado"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "quarterstaff",
      weapon: {
        group: "simples",
        kind: "corpo",
        dice: "1d6",
        type: "concussão",
        props: ["versatil"],
        versatile: "1d8",
      },
    },
  },
  {
    names: ["clava"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "club",
      weapon: {
        group: "simples",
        kind: "corpo",
        dice: "1d4",
        type: "concussão",
        props: ["leve"],
      },
    },
  },
  {
    names: ["clava grande"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "greatclub",
      weapon: {
        group: "simples",
        kind: "corpo",
        dice: "1d8",
        type: "concussão",
        props: ["duas_maos"],
      },
    },
  },
  {
    names: ["foice curta", "foice"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "sickle",
      weapon: {
        group: "simples",
        kind: "corpo",
        dice: "1d4",
        type: "cortante",
        props: ["leve"],
      },
    },
  },
  {
    names: ["lança"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "spear",
      weapon: {
        group: "simples",
        kind: "corpo",
        dice: "1d6",
        type: "perfurante",
        props: ["arremesso", "versatil"],
        versatile: "1d8",
        range: [20, 60],
      },
    },
  },
  {
    names: ["maça"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "mace",
      weapon: {
        group: "simples",
        kind: "corpo",
        dice: "1d6",
        type: "concussão",
      },
    },
  },
  {
    names: ["machadinha"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "handaxe",
      weapon: {
        group: "simples",
        kind: "corpo",
        dice: "1d6",
        type: "cortante",
        props: ["leve", "arremesso"],
        range: [20, 60],
      },
    },
  },
  {
    names: ["martelo leve"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "light-hammer",
      weapon: {
        group: "simples",
        kind: "corpo",
        dice: "1d4",
        type: "concussão",
        props: ["leve", "arremesso"],
        range: [20, 60],
      },
    },
  },
  {
    names: ["arco curto"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "shortbow",
      weapon: {
        group: "simples",
        kind: "distancia",
        dice: "1d6",
        type: "perfurante",
        props: ["municao", "duas_maos"],
        range: [80, 320],
      },
    },
  },
  {
    names: ["besta leve"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "light-crossbow",
      weapon: {
        group: "simples",
        kind: "distancia",
        dice: "1d8",
        type: "perfurante",
        props: ["municao", "recarga", "duas_maos"],
        range: [80, 320],
      },
    },
  },
  {
    names: ["dardo"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "dart",
      weapon: {
        group: "simples",
        kind: "distancia",
        dice: "1d4",
        type: "perfurante",
        props: ["acuidade", "arremesso"],
        range: [20, 60],
      },
    },
  },
  {
    names: ["funda"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "sling",
      weapon: {
        group: "simples",
        kind: "distancia",
        dice: "1d4",
        type: "concussão",
        props: ["municao"],
        range: [30, 120],
      },
    },
  },
  {
    names: ["alabarda"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "halberd",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d10",
        type: "cortante",
        props: ["pesada", "alcance", "duas_maos"],
      },
    },
  },
  {
    names: ["chicote"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "whip",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d4",
        type: "cortante",
        props: ["acuidade", "alcance"],
      },
    },
  },
  {
    names: ["cimitarra"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "scimitar",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d6",
        type: "cortante",
        props: ["acuidade", "leve"],
      },
    },
  },
  {
    names: ["espada curta"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "shortsword",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d6",
        type: "perfurante",
        props: ["acuidade", "leve"],
      },
    },
  },
  {
    names: ["espada grande", "montante"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "greatsword",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "2d6",
        type: "cortante",
        props: ["pesada", "duas_maos"],
      },
    },
  },
  {
    names: ["espada longa"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "longsword",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d8",
        type: "cortante",
        props: ["versatil"],
        versatile: "1d10",
      },
    },
  },
  {
    names: ["glaive"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "glaive",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d10",
        type: "cortante",
        props: ["pesada", "alcance", "duas_maos"],
      },
    },
  },
  {
    names: ["lança de montaria"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "lance",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d12",
        type: "perfurante",
        props: ["alcance"],
      },
    },
  },
  {
    names: ["maça estrela", "maça-estrela"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "morningstar",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d8",
        type: "perfurante",
      },
    },
  },
  {
    names: ["machado de batalha"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "battleaxe",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d8",
        type: "cortante",
        props: ["versatil"],
        versatile: "1d10",
      },
    },
  },
  {
    names: ["machado grande"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "greataxe",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d12",
        type: "cortante",
        props: ["pesada", "duas_maos"],
      },
    },
  },
  {
    names: ["malho"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "maul",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "2d6",
        type: "concussão",
        props: ["pesada", "duas_maos"],
      },
    },
  },
  {
    names: ["mangual"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "flail",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d8",
        type: "concussão",
      },
    },
  },
  {
    names: ["martelo de guerra"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "warhammer",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d8",
        type: "concussão",
        props: ["versatil"],
        versatile: "1d10",
      },
    },
  },
  {
    names: ["picareta de guerra"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "war-pick",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d8",
        type: "perfurante",
      },
    },
  },
  {
    names: ["pique"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "pike",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d10",
        type: "perfurante",
        props: ["pesada", "alcance", "duas_maos"],
      },
    },
  },
  {
    names: ["rapieira", "florete"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "rapier",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d8",
        type: "perfurante",
        props: ["acuidade"],
      },
    },
  },
  {
    names: ["tridente"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "trident",
      weapon: {
        group: "marciais",
        kind: "corpo",
        dice: "1d6",
        type: "perfurante",
        props: ["arremesso", "versatil"],
        versatile: "1d8",
        range: [20, 60],
      },
    },
  },
  {
    names: ["arco longo"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "longbow",
      weapon: {
        group: "marciais",
        kind: "distancia",
        dice: "1d8",
        type: "perfurante",
        props: ["municao", "pesada", "duas_maos"],
        range: [150, 600],
      },
    },
  },
  {
    names: ["besta de mão"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "hand-crossbow",
      weapon: {
        group: "marciais",
        kind: "distancia",
        dice: "1d6",
        type: "perfurante",
        props: ["municao", "leve", "recarga"],
        range: [30, 120],
      },
    },
  },
  {
    names: ["besta pesada"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "heavy-crossbow",
      weapon: {
        group: "marciais",
        kind: "distancia",
        dice: "1d10",
        type: "perfurante",
        props: ["municao", "pesada", "recarga", "duas_maos"],
        range: [100, 400],
      },
    },
  },
  {
    names: ["zarabatana"],
    category: "Armas",
    effects: {
      v: 1,
      srd_id: "blowgun",
      weapon: {
        group: "marciais",
        kind: "distancia",
        dice: "1",
        type: "perfurante",
        props: ["municao", "recarga"],
        range: [25, 100],
      },
    },
  },
  {
    names: ["acolchoada", "armadura acolchoada"],
    category: "Armaduras",
    effects: {
      v: 1,
      srd_id: "padded",
      armor: {
        type: "leve",
        base: 11,
        dex_cap: null,
        stealth_dis: true,
        str_req: null,
      },
    },
  },
  {
    names: ["couro", "armadura de couro"],
    category: "Armaduras",
    effects: {
      v: 1,
      srd_id: "leather",
      armor: {
        type: "leve",
        base: 11,
        dex_cap: null,
        stealth_dis: false,
        str_req: null,
      },
    },
  },
  {
    names: ["couro batido", "armadura de couro batido"],
    category: "Armaduras",
    effects: {
      v: 1,
      srd_id: "studded-leather",
      armor: {
        type: "leve",
        base: 12,
        dex_cap: null,
        stealth_dis: false,
        str_req: null,
      },
    },
  },
  {
    names: ["gibão de peles", "gibão de pele"],
    category: "Armaduras",
    effects: {
      v: 1,
      srd_id: "hide",
      armor: {
        type: "media",
        base: 12,
        dex_cap: 2,
        stealth_dis: false,
        str_req: null,
      },
    },
  },
  {
    names: ["camisão de malha", "camisa de malha"],
    category: "Armaduras",
    effects: {
      v: 1,
      srd_id: "chain-shirt",
      armor: {
        type: "media",
        base: 13,
        dex_cap: 2,
        stealth_dis: false,
        str_req: null,
      },
    },
  },
  {
    names: ["brunea", "brunéa", "cota de escamas"],
    category: "Armaduras",
    effects: {
      v: 1,
      srd_id: "scale-mail",
      armor: {
        type: "media",
        base: 14,
        dex_cap: 2,
        stealth_dis: true,
        str_req: null,
      },
    },
  },
  {
    names: ["peitoral"],
    category: "Armaduras",
    effects: {
      v: 1,
      srd_id: "breastplate",
      armor: {
        type: "media",
        base: 14,
        dex_cap: 2,
        stealth_dis: false,
        str_req: null,
      },
    },
  },
  {
    names: ["meia-armadura", "meia armadura"],
    category: "Armaduras",
    effects: {
      v: 1,
      srd_id: "half-plate",
      armor: {
        type: "media",
        base: 15,
        dex_cap: 2,
        stealth_dis: true,
        str_req: null,
      },
    },
  },
  {
    names: ["cota de anéis", "cota de aneis"],
    category: "Armaduras",
    effects: {
      v: 1,
      srd_id: "ring-mail",
      armor: {
        type: "pesada",
        base: 14,
        dex_cap: 0,
        stealth_dis: true,
        str_req: null,
      },
    },
  },
  {
    names: ["cota de malha"],
    category: "Armaduras",
    effects: {
      v: 1,
      srd_id: "chain-mail",
      armor: {
        type: "pesada",
        base: 16,
        dex_cap: 0,
        stealth_dis: true,
        str_req: 13,
      },
    },
  },
  {
    names: ["cota de talas"],
    category: "Armaduras",
    effects: {
      v: 1,
      srd_id: "splint",
      armor: {
        type: "pesada",
        base: 17,
        dex_cap: 0,
        stealth_dis: true,
        str_req: 15,
      },
    },
  },
  {
    names: ["placas", "armadura de placas", "armadura completa"],
    category: "Armaduras",
    effects: {
      v: 1,
      srd_id: "plate",
      armor: {
        type: "pesada",
        base: 18,
        dex_cap: 0,
        stealth_dis: true,
        str_req: 15,
      },
    },
  },
];

/** Efeitos do SRD para um item novo, pelo nome e pela categoria; nulo se não houver. */
export function srdEffects(name: string, category: string): Effects | null {
  const key = name.trim().toLowerCase();
  const hit = srdItems.find(
    (s) => s.category === category && s.names.includes(key),
  );
  if (hit) return structuredClone(hit.effects);
  if (category === "Armaduras" && key.startsWith("escudo"))
    return { v: 1, srd_id: "shield", shield: { ac: 2 } };
  return null;
}
