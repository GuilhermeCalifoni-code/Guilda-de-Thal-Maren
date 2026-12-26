export type Role = "player" | "gm" | "admin" | "super_admin";
export type Profile = { display_name: string; role: Role; created_at?: string };
export const roleNames: Record<Role, string> = {
  player: "Jogador",
  gm: "Mestre",
  admin: "ADM",
  super_admin: "Super ADM",
};
export type Section = {
  id: string;
  label: string;
  icon: string;
  desc: string;
  min?: number;
};
export const rank: Record<Role, number> = {
  player: 0,
  gm: 1,
  admin: 2,
  super_admin: 3,
};
export const sections: Section[] = [
  {
    id: "home",
    label: "Salão",
    icon: "home",
    desc: "Visão geral da sua jornada.",
  },
  {
    id: "profile",
    label: "Perfil",
    icon: "character",
    desc: "Seu registro na Guilda.",
  },
  {
    id: "notifications",
    label: "Mensagens",
    icon: "rumors",
    desc: "Avisos da Guilda.",
  },
  {
    id: "missions",
    label: "Contratos",
    icon: "missions",
    desc: "Contratos, reservas e expedições.",
  },
  {
    id: "characters",
    label: "Personagens",
    icon: "character",
    desc: "Fichas, inventário e evolução por PEG.",
  },
  {
    id: "market",
    label: "Mercado",
    icon: "market",
    desc: "Equipamentos, comércio e negociação.",
  },
  {
    id: "library",
    label: "Biblioteca",
    icon: "library",
    desc: "Locais, NPCs e histórias de Thal’Maren.",
  },
  {
    id: "rumors",
    label: "Boatos",
    icon: "rumors",
    desc: "Notícias e acontecimentos do mundo.",
  },
  {
    id: "archive",
    label: "Crônicas",
    icon: "archive",
    desc: "Histórico de aventuras e registros.",
  },
  {
    id: "master",
    label: "Sala dos Mestres",
    icon: "shield",
    desc: "Criação e encerramento de missões.",
    min: 1,
  },
  {
    id: "admin",
    label: "Administração",
    icon: "shield",
    desc: "Operação e gestão da Guilda.",
    min: 2,
  },
  {
    id: "accounts",
    label: "Gestão de acessos",
    icon: "users",
    desc: "Contas, senhas e cargos.",
    min: 3,
  },
];
/** Páginas fora do menu principal; sem `min`, abertas a todos. */
export const openSections: Section[] = [
  {
    id: "credits",
    label: "Créditos",
    icon: "library",
    desc: "Origem das regras usadas nas fichas.",
  },
  {
    id: "guide",
    label: "Como funciona",
    icon: "library",
    desc: "Planos, reservas, presença e níveis.",
  },
  {
    id: "terms",
    label: "Regras da Guilda",
    icon: "library",
    desc: "Regulamento e política de privacidade.",
  },
  {
    id: "support",
    label: "Suporte",
    icon: "rumors",
    desc: "Chamados para a administração.",
  },
  {
    id: "promotions",
    label: "Promoções",
    icon: "shield",
    desc: "Descontos com prazo no mercado.",
  },
  {
    id: "new_player",
    label: "Criar conta de jogador",
    icon: "users",
    desc: "Conta nova, só de jogador.",
    min: 2,
  },
];
