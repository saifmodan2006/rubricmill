import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key ? createClient(url, key, {
  auth: { flowType:"pkce", storageKey:"rubricmill-auth" },
}) : null;

export async function accountHeaders() {
  const { data } = await supabase!.auth.getSession();
  if (!data.session) throw new Error("Sign in again to access this workspace.");
  return { Authorization:"Bearer " + data.session.access_token };
}
