import { createPublicClient } from "@/lib/supabase/public";
import { isMissingTable } from "@/lib/missing-table";
import { latestPosts, SOCIAL_BUCKET, SOCIAL_LIMITS, type SocialPost } from "./social";

// Latest posts for the home, read when the home is regenerated. No Supabase
// env or no table means "no posts". Any other failure throws, so the cached
// home keeps its last good copy.
export async function getLatestSocialPosts(): Promise<SocialPost[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL.includes("your_")) {
    return [];
  }
  const supabase = createPublicClient();
  const columns = "id, network, post_url, video_path, poster_path, caption, created_at";
  const [ig, tt] = await Promise.all(
    (["instagram", "tiktok"] as const).map((network) =>
      supabase
        .from("social_posts")
        .select(columns)
        .eq("network", network)
        .order("created_at", { ascending: false })
        .limit(SOCIAL_LIMITS[network]),
    ),
  );
  const error = ig.error ?? tt.error;
  if (isMissingTable(error)) return [];
  if (error) throw error;
  return latestPosts([...(ig.data ?? []), ...(tt.data ?? [])] as SocialPost[]);
}

/** Public URL of a file in the social bucket. */
export function socialFileUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${SOCIAL_BUCKET}/${path}`;
}
