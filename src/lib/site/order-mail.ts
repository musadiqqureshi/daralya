import "server-only";
import { sendEmail } from "@/lib/email/send";
import { orderEmail } from "@/lib/email/templates";
import { SITE_URL } from "@/lib/site/seo";
import { createAdminClient } from "@/lib/supabase/admin";

/** Email the customer (if they gave an email) and the shop's notification list. Never throws. */
export async function notifyOrder(orderId: string, status: string, note?: string | null, sentBy?: string | null) {
  try {
    const admin = createAdminClient();
    const { data: o } = await admin.from("online_orders").select("id, order_no, token, customer_name, email, status, subtotal, discount, delivery_fee, vat_amount, total, payment_method").eq("id", orderId).single();
    const { data: items } = await admin.from("online_order_items").select("qty, line_total, name_en, grade_en, package_kg, boxes, products(name_en, unit)").eq("order_id", orderId).order("line_no");
    const { data: st } = await admin.from("settings").select("company_name_en, company_name_ar, phone, whatsapp, email, address_en, shop_bank_details_en, shop_bank_details_ar, shop_notify_emails").eq("id", 1).single();
    if (!o || !st) return;
    const mail = orderEmail(
      { name_en: st.company_name_en, name_ar: st.company_name_ar, phone: st.phone, whatsapp: st.whatsapp, email: st.email, address_en: st.address_en },
      {
        order_no: o.order_no, name: o.customer_name, status,
        items: ((items ?? []) as unknown as { qty: number; line_total: number; name_en: string | null; grade_en: string | null; package_kg: number | null; boxes: number | null; products: { name_en: string; unit: string } }[]).map((i) => ({
          name: [i.name_en ?? i.products.name_en, i.grade_en].filter(Boolean).join(" — ") + (i.package_kg ? ` (${Number(i.package_kg)} kg × ${i.boxes})` : ""),
          qty: Number(i.qty), unit: i.products.unit, total: Number(i.line_total),
        })),
        subtotal: Number(o.subtotal), discount: Number(o.discount), delivery_fee: Number(o.delivery_fee), vat: Number(o.vat_amount), total: Number(o.total),
        payment_method: o.payment_method, bank_details: [st.shop_bank_details_en, st.shop_bank_details_ar].filter(Boolean).join("\n"),
        track_url: `${SITE_URL}/track?no=${encodeURIComponent(o.order_no)}&t=${o.token}`, note,
      },
    );
    if (o.email) await sendEmail({ to: o.email, ...mail, kind: "other", relatedId: o.id, sentBy, replyTo: st.email ?? undefined });
    const staff = (st.shop_notify_emails ?? "").split(/[,;\s]+/).filter((x: string) => /.+@.+\..+/.test(x));
    if (status === "pending" && staff.length) await sendEmail({ to: staff, subject: `New online order ${o.order_no} — SAR ${Number(o.total).toFixed(2)}`, html: mail.html, kind: "other", relatedId: o.id });
  } catch {}
}

