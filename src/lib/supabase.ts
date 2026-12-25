import { createMockSupabase } from "../dev/mockSupabase";
import { createClient } from "@supabase/supabase-js";
import { createSessionStorage } from "../auth-utils.mjs";
import {
  createRefusals,
  withClockGuard,
  withLocalExpiry,
  withRefusalRenewal,
} from "./sessionClock";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
function browserStore(name: "localStorage" | "sessionStorage") {
  try {
    return window[name];
  } catch {
    return undefined;
  }
}
const storage = createSessionStorage(
  browserStore("localStorage"),
  browserStore("sessionStorage"),
);
export const chooseSessionPersistence = (remember: boolean) =>
  storage.choose(remember);
const refusals = createRefusals();
/** `getSession()` renova o login que o guarda do relógio dá como vencido. */
const renewedToken = async (): Promise<string | null> =>
  (await supabase?.auth.getSession())?.data.session?.access_token ?? null;
export const supabase =
  import.meta.env.DEV && import.meta.env.VITE_MOCK === "1"
    ? (createMockSupabase() as unknown as ReturnType<typeof createClient>)
    : url && key
      ? createClient(url, key, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            storage: withClockGuard(storage, Date.now, refusals.isRefused),
            // A sessão só nasce do login: as contas são criadas pela administração.
            detectSessionInUrl: false,
            flowType: "implicit",
          },
          global: {
            fetch: withRefusalRenewal(
              withLocalExpiry((...args) => fetch(...args)),
              refusals,
              renewedToken,
            ),
          },
        })
      : null;
