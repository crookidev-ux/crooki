import { createPublicClient } from "@/lib/supabase/public";
import { isMissingTable } from "@/lib/missing-table";
import { parseActiveSeason, type SeasonId } from "./seasons";

// The season the admin switched on, read when the home is regenerated. No
// Supabase env or no table means "no season". Any other failure throws, so the
// cached home keeps its last good copy.
export async function getActiveSeason(): Promise<SeasonId | null> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL.includes("your_")) {
    return null;
  }
  const { data, error } = await createPublicClient()
    .from("site_settings")
    .select("active_season")
    .eq("id", 1)
    .maybeSingle();
  if (isMissingTable(error)) return null;
  if (error) throw error;
  return parseActiveSeason(data?.active_season);
}
