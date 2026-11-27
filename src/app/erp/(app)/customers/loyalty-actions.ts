"use server";
import type { ActionResult } from "@/lib/action-result";
import { callRpc, guarded, must } from "@/lib/erp/server";

export async function adjustPoints(customerId: string, points: number, note: string): Promise<ActionResult> {
  if (!Number.isInteger(points) || points === 0) return { ok: false, error: "Enter a whole number of points." };
  return callRpc<undefined>("loyalty_adjust", { p_customer: customerId, p_points: points, p_note: note });
}

export async function setTier(customerId: string, tier: string | null): Promise<ActionResult> {
  if (tier && !["standard", "silver", "gold", "vip"].includes(tier)) return { ok: false, error: "Invalid tier" };
  return guarded(["sales.discount", "customers.manage"], async ({ supabase }) => {
    must(await supabase.from("customers").update({ tier_override: tier }).eq("id", customerId));
    return undefined;
  });
}
