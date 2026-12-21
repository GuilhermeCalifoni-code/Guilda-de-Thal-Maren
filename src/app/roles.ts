export type Role = "player" | "gm" | "admin" | "super_admin";
export type Profile = { display_name: string; role: Role };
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
    label: "Salão da Guilda",
    icon: "home",
    desc: "Visão geral da sua jornada.",
  },
  {
    id: "notifications",
    label: "Mensageiros",
    icon: "rumors",
    desc: "Avisos da Guilda.",
  },
  {
    id: "missions",
    label: "Mural de missões",
    icon: "missions",
    desc: "Contratos, reservas e expedições.",
  },
  {
    id: "characters",
    label: "Meus personagens",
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
    label: "Biblioteca do mundo",
    icon: "library",
    desc: "Locais, NPCs e histórias de Thal’Maren.",
  },
  {
    id: "rumors",
    label: "Quadro de boatos",
    icon: "rumors",
    desc: "Notícias e acontecimentos do mundo.",
  },
  {
    id: "archive",
    label: "Arquivo da Guilda",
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
