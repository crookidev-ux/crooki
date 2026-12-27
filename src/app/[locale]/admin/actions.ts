"use server";

import { revalidateTag } from "next/cache";
import { getAdminSession } from "@/lib/admin-auth";
import { STORE_TAG } from "@/lib/supabase/public";

/**
 * Marks the cached shop pages as old. "max" (not revalidatePath, which deletes
 * them): visitors keep getting the last good copy until the new one is ready,
 * so a database outage right after a save never leaves the shop with a 500.
 */
export async function revalidateStore(): Promise<boolean> {
  const { isAdmin } = await getAdminSession();
  if (isAdmin) revalidateTag(STORE_TAG, "max");
  return isAdmin;
}
