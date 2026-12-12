import Link from "next/link";
import { notFound } from "next/navigation";
import { NoAccess } from "@/components/erp/no-access";
import { PageHeader } from "@/components/erp/page-header";
import { requireSession } from "@/lib/auth";
import { getStorages } from "@/lib/erp/lookups";
import { fmtDateTime, fmtMoney, fmtNumber } from "@/lib/i18n/format";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { SITE_URL } from "@/lib/site/seo";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { ORDER_STATUS, orderTone } from "../status";
import { OrderActions } from "./order-actions";

type Order = {
  id: string; order_no: string; token: string; status: string; created_at: string; customer_name: string; phone: string; email: string | null; whatsapp_opt_in: boolean;
  fulfilment: string; city: string | null; address: string | null; hotel: string | null; country: string; preferred_date: string | null; notes: string | null;
  payment_method: string; coupon: string | null; subtotal: number; discount: number; delivery_fee: number; vat_amount: number; total: number; sale_id: string | null; cancel_reason: string | null;
  promotions: { name_en: string; amount: number }[];
  delivery_zone: string | null; total_kg: number | null; shipping_quote: boolean; packing_note: string | null; vat_included: boolean;
};

export default async function OrderPage(props: PageProps<"/erp/orders/[id]">) {
  const session = await requireSession();
  if (!session.can("orders.view")) return <NoAccess />;
  const { id } = await props.params;
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const ar = locale === "ar";
  const sb = await createClient();
  const { data } = await sb.from("online_orders").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const o = data as Order;
  const [{ data: items }, { data: boxes }, { data: events }, storages, { data: sale }] = await Promise.all([
    sb.from("online_order_items").select("line_no, qty, unit_price, line_total, box_no, kind, name_en, name_ar, grade_en, grade_ar, package_kg, boxes, products(name_en, name_ar, unit)").eq("order_id", id).order("line_no"),
    sb.from("online_gift_boxes").select("box_no, card, message, gift_box_options(name_en, name_ar)").eq("order_id", id).order("box_no"),
    sb.from("online_order_events").select("status, note, notified, created_at").eq("order_id", id).order("created_at"),
    getStorages(),
    o.sale_id ? sb.from("sales").select("invoice_no, payment_status").eq("id", o.sale_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const L = ORDER_STATUS[locale];
  const money = (v: number) => fmtMoney(Number(v), locale);
  const track = `${SITE_URL}/track?no=${encodeURIComponent(o.order_no)}&t=${o.token}`;
  return (
    <>
      <PageHeader
        title={o.order_no}
        description={`${fmtDateTime(o.created_at, locale)} · ${o.customer_name}`}
        actions={<span className={cn("rounded-full px-3 py-1 text-sm font-semibold", orderTone[o.status])}>{L[o.status as keyof typeof L]}</span>}
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-2xl border bg-card">
            <table className="w-full text-sm">
              <tbody className="divide-y">
                {((items ?? []) as unknown as { line_no: number; qty: number; unit_price: number; line_total: number; box_no: number | null; kind: string; name_en: string | null; name_ar: string | null; grade_en: string | null; grade_ar: string | null; package_kg: number | null; boxes: number | null; products: { name_en: string; name_ar: string; unit: string } }[]).map((i) => (
                  <tr key={i.line_no}>
                    <td className="px-4 py-2">
                      {ar ? i.name_ar ?? i.products.name_ar : i.name_en ?? i.products.name_en}
                      {i.grade_en && <span className="font-medium"> — {ar ? i.grade_ar ?? i.grade_en : i.grade_en}</span>}
                      {i.package_kg && <span className="block text-xs text-muted-foreground">{fmtNumber(Number(i.package_kg), locale, 3)} kg × {i.boxes}</span>}
                      {i.box_no && <span className="ms-2 rounded bg-gold-100 px-1.5 text-xs text-palm-900">{ar ? `علبة ${i.box_no}` : `Box ${i.box_no}`}</span>}
                    </td>
                    <td className="px-4 py-2 text-end tabular-nums">{fmtNumber(Number(i.qty), locale, 3)} {dict.erp.units[i.products.unit as "kg"] ?? i.products.unit}</td>
                    <td className="px-4 py-2 text-end tabular-nums" dir="ltr">{money(i.unit_price)}</td>
                    <td className="px-4 py-2 text-end font-semibold tabular-nums" dir="ltr">{money(i.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="ms-auto max-w-xs space-y-1 border-t p-4 text-sm">
              <div className="flex justify-between"><dt>{dict.common.subtotal}</dt><dd dir="ltr">{money(o.subtotal)}</dd></div>
              {Number(o.discount) > 0 && <div className="flex justify-between text-palm-700"><dt>{dict.common.discount}{o.coupon ? ` (${o.coupon})` : ""}</dt><dd dir="ltr">− {money(o.discount)}</dd></div>}
              {o.promotions?.map((p, i) => <div key={i} className="flex justify-between text-xs text-muted-foreground"><dt>{p.name_en}</dt><dd dir="ltr">{Number(p.amount) ? money(p.amount) : "✓"}</dd></div>)}
              {o.total_kg && <div className="flex justify-between"><dt>{ar ? "الوزن" : "Total weight"}</dt><dd dir="ltr">{fmtNumber(Number(o.total_kg), locale, 3)} kg</dd></div>}
              {o.fulfilment === "delivery" && <div className="flex justify-between"><dt>{ar ? "التوصيل" : "Delivery"}{o.delivery_zone ? ` (${o.delivery_zone})` : ""}</dt><dd dir="ltr" className={o.shipping_quote ? "font-semibold text-amber-700" : ""}>{o.shipping_quote ? (ar ? "يحتاج تسعيراً" : "needs a quote") : money(o.delivery_fee)}</dd></div>}
              {o.packing_note && <div className="text-xs text-muted-foreground">{o.packing_note}</div>}
              {Number(o.vat_amount) > 0 && <div className="flex justify-between"><dt>{dict.common.vat}{o.vat_included ? (ar ? " (مشمولة)" : " (included)") : ""}</dt><dd dir="ltr">{money(o.vat_amount)}</dd></div>}
              <div className="flex justify-between border-t pt-1 text-base font-semibold"><dt>{dict.common.total}</dt><dd dir="ltr">{money(o.total)}</dd></div>
            </dl>
          </section>
          {(boxes ?? []).length > 0 && (
            <section className="rounded-2xl border bg-card p-4 text-sm">
              <h2 className="mb-2 font-semibold">{dict.erp.pos.giftBox}</h2>
              <ul className="space-y-1">
                {((boxes ?? []) as unknown as { box_no: number; card: boolean; message: string | null; gift_box_options: { name_en: string; name_ar: string } }[]).map((b) => (
                  <li key={b.box_no}>#{b.box_no} · {ar ? b.gift_box_options.name_ar : b.gift_box_options.name_en}{b.card ? ` · ${ar ? "بطاقة" : "card"}` : ""}{b.message ? `: “${b.message}”` : ""}</li>
                ))}
              </ul>
            </section>
          )}
          <section className="rounded-2xl border bg-card p-4 text-sm">
            <h2 className="mb-2 font-semibold">{ar ? "السجل" : "History"}</h2>
            <ol className="space-y-1.5">
              {((events ?? []) as { status: string; note: string | null; notified: string | null; created_at: string }[]).map((e, i) => (
                <li key={i} className="flex flex-wrap gap-2">
                  <span className="text-muted-foreground">{fmtDateTime(e.created_at, locale)}</span>
                  <span className="font-medium">{L[e.status as keyof typeof L] ?? e.status}</span>
                  {e.note && <span>· {e.note}</span>}
                  {e.notified && <span className="rounded bg-muted px-1.5 text-xs">{e.notified}</span>}
                </li>
              ))}
            </ol>
          </section>
        </div>
        <aside className="space-y-6">
          <section className="space-y-1.5 rounded-2xl border bg-card p-4 text-sm">
            <h2 className="mb-1 font-semibold">{dict.erp.fields.customer}</h2>
            <p>{o.customer_name}</p>
            <p dir="ltr" className="text-start">{o.phone}{o.whatsapp_opt_in && " · WhatsApp ✓"}</p>
            {o.email && <p dir="ltr" className="text-start">{o.email}</p>}
            <p className="pt-2 font-medium">{o.fulfilment === "delivery" ? (ar ? "توصيل" : "Delivery") : ar ? "استلام من المحل" : "Pickup from shop"}</p>
            {o.hotel && <p>{o.hotel}</p>}
            {(o.address || o.city) && <p>{[o.address, o.city, o.country !== "SA" ? o.country : null].filter(Boolean).join(", ")}</p>}
            {o.preferred_date && <p>{ar ? "التاريخ المفضل:" : "Preferred date:"} {o.preferred_date}</p>}
            {o.notes && <p className="rounded bg-muted/60 p-2">{o.notes}</p>}
            <p className="pt-2">{ar ? "الدفع:" : "Payment:"} <strong>{o.payment_method === "cod" ? (ar ? "عند الاستلام" : "Cash on delivery") : ar ? "تحويل بنكي" : "Bank transfer"}</strong></p>
            {sale && (
              <p>
                {dict.erp.fields.invoiceNo}: <Link className="font-semibold text-palm-800 underline" href={`/erp/sales/${o.sale_id}`} dir="ltr">{sale.invoice_no}</Link> · {dict.erp.status[sale.payment_status as "paid"]}
              </p>
            )}
            {o.cancel_reason && <p className="text-destructive">{o.cancel_reason}</p>}
          </section>
          {session.can("orders.manage") && (
            <OrderActions
              order={{ id: o.id, no: o.order_no, status: o.status, quote: o.shipping_quote && o.fulfilment === "delivery", phone: o.phone, name: o.customer_name, email: o.email, total: Number(o.total), saleId: o.sale_id, track }}
              storages={storages.map((s) => ({ id: s.id, name: ar ? s.name_ar : s.name_en }))}
            />
          )}
        </aside>
      </div>
    </>
  );
}
