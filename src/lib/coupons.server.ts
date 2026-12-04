// Server-only coupon lookup through the service-role RPC (coupon_lookup).
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CouponBenefit } from "./coupons";

type CouponRow = { id: string; code: string; percent: number; free_shipping: boolean };

/** The coupon if it can be used right now; null when unknown or used up. Throws on a database error. */
export async function findUsableCoupon(supabase: SupabaseClient, code: string): Promise<CouponBenefit | null> {
  const { data, error } = await supabase.rpc("coupon_lookup", { p_code: code });
  if (error) throw error;
  const row = (data as CouponRow[] | null)?.[0];
  if (!row) return null;
  return { id: row.id, code: row.code, percent: row.percent, freeShipping: row.free_shipping };
}
