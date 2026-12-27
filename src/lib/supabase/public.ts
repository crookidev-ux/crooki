// Server-only reads for the public shop pages, as an anonymous visitor. It never
// touches cookies(), so the pages that use it can be cached (ISR). Do not use
// lib/supabase/server.ts there: one cookies() call renders the page per visit.
import "server-only";
import { createClient } from "@supabase/supabase-js";

/** Marks everything the shop pages read; revalidateStore() refreshes it. */
export const STORE_TAG = "store";

export function createPublicClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (url, init) => fetch(url, { ...init, next: { tags: [STORE_TAG], revalidate: 300 } }) },
  });
}
