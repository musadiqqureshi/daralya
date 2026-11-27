"use server";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { callRpc } from "@/lib/erp/server";
import { getDictionary } from "@/lib/i18n/server";

const approvalSchema = z.object({
  approver_id: z.string().uuid(),
  pin: z.string().regex(/^\d{4,8}$/),
  action: z.enum(["price", "discount", "remove_item", "weight", "refund", "cancel", "total", "stock"]),
  reason: z.string().trim().min(3).max(300),
  old: z.unknown().optional(),
  new: z.unknown().optional(),
  reference: z.string().max(120).optional(),
});
export type ApprovalRequest = z.input<typeof approvalSchema>;

/** The approver types their own PIN; returns a single-use approval id for this cashier (10 minutes). */
export async function grantApproval(input: ApprovalRequest): Promise<ActionResult<string>> {
  const dict = await getDictionary();
  const parsed = approvalSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].path[0] === "pin" ? dict.erp.pos.wrongPin : dict.common.reasonRequired };
  const res = await callRpc<string | null>("approval_grant", { p: parsed.data }, false);
  if (!res.ok) return res;
  if (!res.data) return { ok: false, error: dict.erp.pos.wrongPin };
  return { ok: true, data: res.data };
}

export async function listApprovers(): Promise<{ id: string; full_name: string; role: string }[]> {
  const res = await callRpc<{ id: string; full_name: string; role: string }[]>("approvers_list", {}, false);
  return res.ok ? res.data ?? [] : [];
}

const cartSchema = z.object({
  slot: z.number().int().min(1).max(5),
  status: z.enum(["new", "working", "on_hold", "draft"]),
  customer_id: z.string().uuid().nullable().optional(),
  storage_id: z.string().uuid().nullable().optional(),
  label: z.string().max(80).nullable().optional(),
  data: z.record(z.string(), z.unknown()),
  approvals: z.array(z.string().uuid()).optional(),
});
export async function saveCart(input: z.input<typeof cartSchema>): Promise<ActionResult<string>> {
  const parsed = cartSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  return callRpc<string>("pos_cart_save", { p: parsed.data }, false);
}

export async function clearCart(slot: number, approvals?: string[]): Promise<ActionResult> {
  return callRpc("pos_cart_clear", { p_slot: slot, p_approvals: approvals?.length ? approvals : null }, false);
}

export async function setApprovalPin(pin: string): Promise<ActionResult> {
  const dict = await getDictionary();
  if (!/^\d{4,8}$/.test(pin)) return { ok: false, error: dict.erp.pos.pinNew };
  const res = await callRpc("approval_pin_set", { p_pin: pin });
  return res.ok ? { ok: true, message: dict.erp.pos.pinSet } : res;
}

/** Find an invoice by its number (for returns from the counter). RLS limits a salesman to his own. */
export async function findInvoice(no: string): Promise<string | null> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data } = await supabase.from("sales").select("id").ilike("invoice_no", no.trim()).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

export type PromoPreview = { discount: number; applied: { name_en: string; name_ar: string; code: string | null; amount: number }[]; tier: string; points: number; coupon_error: string | null };
/** Offers, member price and points for the current bill (the sale itself recomputes them). */
export async function previewPromos(lines: { product_id: string; qty: number; unit_price: number }[], coupon: string, customerId: string | null): Promise<PromoPreview | null> {
  if (!lines.length) return null;
  const res = await callRpc<PromoPreview>("promo_preview", { p_lines: lines, p_coupon: coupon || null, p_customer: customerId, p_channel: "counter" }, false);
  return res.ok ? res.data ?? null : null;
}
