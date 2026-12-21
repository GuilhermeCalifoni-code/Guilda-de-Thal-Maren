import { createMockSupabase } from "../dev/mockSupabase";
import { createClient } from "@supabase/supabase-js";
import { createSessionStorage } from "../auth-utils.mjs";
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
export const supabase =
  import.meta.env.DEV && import.meta.env.VITE_MOCK === "1"
    ? (createMockSupabase() as unknown as ReturnType<typeof createClient>)
    : url && key
      ? createClient(url, key, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            storage,
            detectSessionInUrl: true,
            flowType: "implicit",
          },
        })
      : null;
