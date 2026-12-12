"use server";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { cookies, headers } from "next/headers";
import { updateTag } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { friendlyError } from "@/lib/action-result";
import { sendEmail } from "@/lib/email/send";
import { orderHistoryLinkEmail } from "@/lib/email/templates";
import { notifyOrder } from "@/lib/site/order-mail";
import { orderLinkSignature, signedInEmail } from "@/lib/site/order-session";
import { getLocale } from "@/lib/i18n/server";
import { SITE_URL } from "@/lib/site/seo";
import { SHOP_TAG } from "@/lib/site/shop";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";

const basket = z.object({
  items: z
    .array(
      z.object({
        product_id: z.string().uuid(),
        qty: z.number().positive().max(100000),
        box: z.number().int().min(1).max(50).optional(),
        package_kg: z.number().positive().max(1000).optional(),
        boxes: z.number().int().min(1).max(10000).optional(),
        price: z.number().nonnegative().optional(),
      }),
    )
    .min(1)
    .max(60),
  boxes: z.array(z.object({ box: z.number().int().min(1).max(50), option_id: z.string().uuid(), card: z.boolean(), message: z.string().max(300) })).max(20).default([]),
  fulfilment: z.enum(["delivery", "pickup"]),
  coupon: z.string().trim().max(30).optional(),
  phone: z.string().trim().max(30).optional(),
  country: z.string().trim().length(2).default("SA"),
  city: z.string().trim().max(80).optional(),
});
const toRpc = (b: z.infer<typeof basket>) => ({
  items: b.items.map((i) =>
    i.package_kg !== undefined
      ? { product_id: i.product_id, package_kg: i.package_kg, boxes: i.boxes ?? 1, expected_price: i.price ?? null }
      : { product_id: i.product_id, qty: i.qty, box_no: i.box ?? null },
  ),
  boxes: b.boxes.map((x) => ({ box_no: x.box, option_id: x.option_id, card: x.card, message: x.message })),
  fulfilment: b.fulfilment,
  coupon: b.coupon || null,
  phone: b.phone || null,
  country: b.country,
  city: b.city || null,
});

export type Quote = {
  lines: { product_id: string; qty: number; unit_price: number; line_total: number; box_no: number | null; kind: string; name_en: string; name_ar: string; grade_en?: string; grade_ar?: string; package_kg?: number | null; boxes?: number | null }[];
  subtotal: number;
  discount: number;
  delivery_fee: number;
  vat: number;
  total: number;
  promotions: { name_en: string; name_ar: string; code: string | null; amount: number }[];
  coupon_error: string | null;
  total_kg: number;
  zone: "pickup" | "madinah" | "saudi" | "international";
  delivery: { fee: number | null; free: boolean; quote: boolean; label_en?: string; label_ar?: string };
  shipping_quote: boolean;
  packing: { boxes: number; box_kg: number };
  vat_included: boolean;
};

const ar = async () => (await getLocale()) === "ar";
const msg = async (en: string, arabic: string) => ((await ar()) ? arabic : en);

export async function quoteBasket(input: z.input<typeof basket>): Promise<ActionResult<Quote>> {
  const parsed = basket.safeParse(input);
  if (!parsed.success) return { ok: false, error: await msg("Check your basket.", "تحقق من سلتك.") };
  if (!hasAdminKey()) return { ok: false, error: await msg("The shop is not configured yet.", "المتجر غير مهيأ بعد.") };
  const { data, error } = await createAdminClient().rpc("shop_quote", { p: toRpc(parsed.data) });
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true, data: data as Quote };
}

const checkout = basket.extend({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/),
  email: z.string().trim().toLowerCase().email().max(200).optional().or(z.literal("")),
  whatsapp_opt_in: z.boolean().default(false),
  city: z.string().trim().max(80).optional(),
  address: z.string().trim().max(300).optional(),
  hotel: z.string().trim().max(160).optional(),
  country: z.string().trim().length(2).default("SA"),
  preferred_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  notes: z.string().trim().max(1000).optional(),
  payment_method: z.enum(["cod", "bank_transfer"]),
  website: z.string().max(0).optional(), // honeypot
});

export async function placeOrder(input: z.input<typeof checkout>): Promise<ActionResult<{ order_no: string; token: string }>> {
  const parsed = checkout.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] = await msg("Required", "مطلوب");
    return { ok: false, error: await msg("Please check the highlighted fields.", "يرجى مراجعة الحقول المحددة."), fieldErrors };
  }
  const v = parsed.data;
  if (v.website) return { ok: false, error: "Rejected" };
  if (!hasAdminKey()) return { ok: false, error: await msg("The shop is not configured yet.", "المتجر غير مهيأ بعد.") };
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
  const ipHash = createHash("sha256").update(`${ip}:${process.env.CRON_SECRET ?? "dar-al-aaliya"}`).digest("hex").slice(0, 32);
  const locale = await getLocale();
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("shop_place_order", {
    p: {
      ...toRpc(v), name: v.name, phone: v.phone, email: v.email || null, whatsapp_opt_in: v.whatsapp_opt_in, city: v.city, address: v.address,
      hotel: v.hotel, country: v.country, preferred_date: v.preferred_date || null, notes: v.notes, payment_method: v.payment_method, locale, ip_hash: ipHash,
    },
  });
  if (error) return { ok: false, error: friendlyError(error) };
  const res = data as { id: string; order_no: string; token: string };
  updateTag(SHOP_TAG);
  after(() => notifyOrder(res.id, "pending"));
  return { ok: true, data: { order_no: res.order_no, token: res.token } };
}

export type Tracked = {
  order_no: string; status: string; created_at: string; fulfilment: string; payment_method: string; payment_status: string; name: string;
  subtotal: number; discount: number; delivery_fee: number; vat: number; total: number;
  vat_included: boolean; shipping_quote: boolean; total_kg: number | null; packing_note: string | null;
  items: { name_en: string; name_ar: string; grade_en: string | null; grade_ar: string | null; qty: number; unit: string; unit_price: number; line_total: number; kind: string; box_no: number | null; package_kg: number | null; boxes: number | null }[];
  events: { status: string; at: string }[];
};
export async function trackOrder(no: string, key: string): Promise<Tracked | null> {
  if (!hasAdminKey() || !no.trim() || !key.trim()) return null;
  const { data } = await createAdminClient().rpc("shop_track", { p_order_no: no.slice(0, 40), p_key: key.slice(0, 64) });
  return (data as Tracked | null) ?? null;
}

export async function requestOrderHistory(email: string): Promise<ActionResult> {
  const e = z.string().trim().toLowerCase().email().max(200).safeParse(email);
  const done = await msg("If we have orders for that email, a link is on its way.", "إن كانت لدينا طلبات بهذا البريد فسيصلك رابط قريباً.");
  if (!e.success) return { ok: false, error: await msg("Enter a valid email.", "أدخل بريداً صحيحاً.") };
  if (!hasAdminKey()) return { ok: true, message: done };
  const admin = createAdminClient();
  const { count } = await admin.from("online_orders").select("id", { count: "exact", head: true }).ilike("email", e.data);
  if (count) {
    const exp = Date.now() + 30 * 60 * 1000;
    const link = `${SITE_URL}/account/verify?e=${encodeURIComponent(e.data)}&x=${exp}&s=${orderLinkSignature(e.data, exp)}`;
    const { data: st } = await admin.from("settings").select("company_name_en, company_name_ar, phone, whatsapp, email, address_en").eq("id", 1).single();
    if (st) {
      const m = orderHistoryLinkEmail({ name_en: st.company_name_en, name_ar: st.company_name_ar, phone: st.phone, whatsapp: st.whatsapp, email: st.email, address_en: st.address_en }, link);
      after(() => sendEmail({ to: e.data, ...m, kind: "other" }).then(() => undefined));
    }
  }
  // same answer either way, so the form cannot be used to discover customers
  return { ok: true, message: done };
}

export async function signOutOrders() {
  (await cookies()).delete("dad_orders");
}

export async function myOrders() {
  const email = await signedInEmail();
  if (!email || !hasAdminKey()) return null;
  const { data } = await createAdminClient().from("online_orders").select("order_no, token, status, total, created_at, fulfilment").ilike("email", email).order("created_at", { ascending: false }).limit(100);
  return { email, orders: (data ?? []) as { order_no: string; token: string; status: string; total: number; created_at: string; fulfilment: string }[] };
}
