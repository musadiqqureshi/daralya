"use server";
import { updateTag } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { guarded, must } from "@/lib/erp/server";

const schema = z.object({
  id: z.string().uuid().optional(),
  name_en: z.string().trim().min(2).max(120),
  name_ar: z.string().trim().min(2).max(120),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/).nullable().or(z.literal("")).transform((v) => v || null),
  kind: z.enum(["percent", "fixed", "buy_x_get_y", "free_delivery", "bonus_points"]),
  value: z.coerce.number().min(0).max(100000),
  buy_qty: z.union([z.literal(""), z.null(), z.coerce.number().positive()]).transform((v) => (v === "" ? null : v)),
  get_qty: z.union([z.literal(""), z.null(), z.coerce.number().positive()]).transform((v) => (v === "" ? null : v)),
  product_id: z.string().uuid().nullable().or(z.literal("")).transform((v) => v || null),
  variety: z.string().trim().max(60).nullable().or(z.literal("")).transform((v) => v || null),
  tier: z.enum(["standard", "silver", "gold", "vip"]).nullable().or(z.literal("")).transform((v) => v || null),
  channel: z.enum(["all", "counter", "online"]),
  min_subtotal: z.coerce.number().min(0),
  starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().or(z.literal("")).transform((v) => v || null),
  ends_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().or(z.literal("")).transform((v) => v || null),
  usage_limit: z.union([z.literal(""), z.null(), z.coerce.number().int().positive()]).transform((v) => (v === "" ? null : v)),
  stackable: z.boolean(),
  is_active: z.boolean(),
});
export type PromotionInput = z.input<typeof schema>;

export async function savePromotion(input: PromotionInput): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  const { id, ...row } = parsed.data;
  if (row.kind === "buy_x_get_y" && !(row.buy_qty && row.get_qty)) return { ok: false, error: "Buy X Get Y needs both quantities." };
  const res = await guarded("sales.discount", async ({ supabase }) => {
    must(id ? await supabase.from("promotions").update(row).eq("id", id) : await supabase.from("promotions").insert(row));
    return undefined;
  });
  if (res.ok) updateTag("shop-data");
  return res;
}
