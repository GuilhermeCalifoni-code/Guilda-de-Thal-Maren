import { matchRoutes } from "react-router";
import { lazyScreen } from "./LazyScreen";
import type { Profile } from "./roles";
import { NotificationsScreen } from "../features/notifications/NotificationsScreen";
import { HomeScreen } from "../features/home/HomeScreen";
import { CharactersScreen } from "../features/characters/CharactersScreen";
import { MissionsScreen } from "../features/missions/MissionsScreen";
import { MarketScreen } from "../features/market/MarketScreen";
import { LibraryScreen } from "../features/library/LibraryScreen";
import { RumorsScreen } from "../features/rumors/RumorsScreen";
import { ArchiveScreen } from "../features/archive/ArchiveScreen";
import { MasterScreen } from "../features/master/MasterScreen";
import { AdminScreen } from "../features/admin/AdminScreen";
import { CreditsScreen } from "../features/credits/CreditsScreen";
export const paths: Record<string, string> = {
  home: "/",
  profile: "/perfil",
  notifications: "/mensagens",
  missions: "/contratos",
  characters: "/personagens",
  market: "/mercado",
  library: "/biblioteca",
  rumors: "/boatos",
  archive: "/cronicas",
  master: "/mestres",
  admin: "/admin",
  accounts: "/acessos",
};
const routeDefinitions = [
  ...Object.entries(paths).map(([id, path]) => ({ id, path })),
  { id: "missions", path: "/contratos/:id" },
  { id: "characters", path: "/personagens/:id" },
  { id: "characters", path: "/personagens/:id/editar" },
  { id: "library", path: "/biblioteca/:id" },
  { id: "archive", path: "/cronicas/:missionId" },
  { id: "missions", path: "/mesa/:missionId" },
  { id: "credits", path: "/creditos" },
  { id: "guide", path: "/como-funciona" },
  { id: "terms", path: "/regras" },
  { id: "support", path: "/suporte" },
  { id: "support", path: "/suporte/:id" },
  { id: "support", path: "/admin/suporte" },
  { id: "support", path: "/admin/suporte/:id" },
  { id: "promotions", path: "/admin/promocoes" },
  { id: "new_player", path: "/admin/novo-jogador" },
];
export function screenForPath(path: string) {
  return matchRoutes(routeDefinitions, path)?.at(-1)?.route.id;
}
export function selectedRouteId(path: string) {
  const params = matchRoutes(routeDefinitions, path)?.at(-1)?.params;
  return params?.id || params?.missionId || "";
}
const screens = {
  notifications: NotificationsScreen,
  home: HomeScreen,
  characters: CharactersScreen,
  missions: MissionsScreen,
  market: MarketScreen,
  library: LibraryScreen,
  rumors: RumorsScreen,
  archive: ArchiveScreen,
  master: MasterScreen,
  admin: AdminScreen,
  credits: CreditsScreen,
  guide: lazyScreen(
    () => import("../features/help/HowItWorksScreen"),
    "esta página",
  ),
  terms: lazyScreen(
    () => import("../features/terms/TermsScreen"),
    "as regras da Guilda",
  ),
  support: lazyScreen(
    () => import("../features/messages/SupportScreen"),
    "o suporte",
  ),
  promotions: lazyScreen(
    () => import("../features/admin/PromotionsScreen"),
    "as promoções",
  ),
  new_player: lazyScreen(
    () => import("../features/admin/NewPlayerScreen"),
    "a criação de conta",
  ),
};
export function FeatureScreen({
  page,
  ...props
}: {
  page: string;
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const Screen = screens[page as keyof typeof screens];
  return Screen ? <Screen {...props} /> : null;
}
