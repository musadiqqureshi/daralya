import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Circle, MessageCircle, PackageCheck } from "lucide-react";
import { PageHeader } from "@/components/site/page-header";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { getSiteContent } from "@/lib/site/data";
import { fmtWeight } from "@/lib/site/shop-types";
import { getShopSettings } from "@/lib/site/shop";
import { trackOrder } from "../shop/actions";

export const metadata: Metadata = { title: "Track your order", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const STEPS = ["pending", "confirmed", "packing", "dispatched", "delivered"] as const;
const LABEL = {
  en: { pending: "Received", confirmed: "Processing", packing: "Packed", dispatched: "Shipped / out for delivery", delivered: "Delivered", cancelled: "Cancelled" },
  ar: { pending: "تم الاستلام", confirmed: "قيد التجهيز", packing: "تم التغليف", dispatched: "تم الشحن / في الطريق", delivered: "تم التوصيل", cancelled: "ملغى" },
};

export default async function TrackPage(props: PageProps<"/track">) {
  const sp = await props.searchParams;
  const no = typeof sp.no === "string" ? sp.no : "";
  const key = typeof sp.t === "string" ? sp.t : typeof sp.phone === "string" ? sp.phone : "";
  const [locale, content, settings] = await Promise.all([getLocale(), getSiteContent(), getShopSettings()]);
  const dict = await getDictionary(locale);
  const ar = locale === "ar";
  const L = LABEL[locale];
  const o = no && key ? await trackOrder(no, key) : null;
  const sar = (v: number) => `${Number(v).toLocaleString(ar ? "ar-SA" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${ar ? "ر.س" : "SAR"}`;
  const wa = content.contact.whatsapp.replace(/[^\d]/g, "");
  const reached = o ? STEPS.indexOf(o.status as (typeof STEPS)[number]) : -1;

  return (
    <>
      <PageHeader eyebrow={dict.site.nav.shop} title={dict.site.nav.track} />
      <section className="container-site max-w-3xl py-12">
        {sp.new === "1" && o && (
          <div className="mb-8 flex items-start gap-3 rounded-2xl border border-palm-700/30 bg-palm-50 p-5">
            <PackageCheck className="mt-0.5 size-6 shrink-0 text-palm-700" />
            <div>
              <p className="font-semibold text-palm-900">{ar ? `شكراً ${o.name}! تم استلام طلبك ${o.order_no}.` : `Thank you, ${o.name}! We received order ${o.order_no}.`}</p>
              <p className="mt-1 text-sm text-foreground/75">{ar ? "سنتواصل معك لتأكيد الطلب. احفظ هذه الصفحة لتتبعه." : "We'll contact you to confirm. Bookmark this page to follow your order."}</p>
            </div>
          </div>
        )}

        {o ? (
          <article className="space-y-8">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-display text-4xl font-semibold text-palm-900" dir="ltr">{o.order_no}</h2>
              <span className="rounded-full bg-gold-100 px-3 py-1 text-sm font-semibold text-palm-900">{L[o.status as keyof typeof L] ?? o.status}</span>
            </div>
            {o.status !== "cancelled" && (
              <ol className="grid grid-cols-5 gap-2">
                {STEPS.map((s, i) => (
                  <li key={s} className="flex flex-col items-center gap-1 text-center text-xs">
                    {i <= reached ? <CheckCircle2 className="size-6 text-palm-700" /> : <Circle className="size-6 text-palm-900/20" />}
                    <span className={i <= reached ? "font-semibold text-palm-900" : "text-muted-foreground"}>{L[s]}</span>
                  </li>
                ))}
              </ol>
            )}
            <ul className="divide-y divide-palm-900/10 rounded-2xl border border-palm-900/10 bg-white/70 px-5">
              {o.items.map((i, k) => (
                <li key={k} className="flex justify-between gap-4 py-3 text-[0.95rem]">
                  <span>
                    {ar ? i.name_ar : i.name_en}
                    {i.grade_en && <span className="font-medium"> — {ar ? i.grade_ar ?? i.grade_en : i.grade_en}</span>}
                    {i.kind === "item" && i.package_kg ? (
                      <span className="block text-sm text-muted-foreground">
                        {fmtWeight(Number(i.package_kg), ar)} × {i.boxes} {ar ? "علب" : "boxes"} = {fmtWeight(Number(i.qty), ar)} · {Number(i.unit_price).toFixed(2)} {ar ? "ر.س/كغ" : "SAR/kg"}
                      </span>
                    ) : (
                      i.kind === "item" && <span className="text-muted-foreground"> · {i.unit === "kg" ? fmtWeight(Number(i.qty), ar) : Number(i.qty)}</span>
                    )}
                    {i.box_no && <span className="text-xs text-gold-700"> · {ar ? `علبة ${i.box_no}` : `Box ${i.box_no}`}</span>}
                  </span>
                  <span className="tabular-nums">{sar(i.line_total)}</span>
                </li>
              ))}
            </ul>
            <dl className="ms-auto max-w-sm space-y-1.5">
              <div className="flex justify-between"><dt className="text-muted-foreground">{ar ? "المجموع" : "Subtotal"}</dt><dd className="tabular-nums">{sar(o.subtotal)}</dd></div>
              {Number(o.discount) > 0 && <div className="flex justify-between text-palm-700"><dt>{ar ? "الخصم" : "Discount"}</dt><dd className="tabular-nums">− {sar(o.discount)}</dd></div>}
              {o.total_kg ? <div className="flex justify-between"><dt className="text-muted-foreground">{ar ? "الوزن الإجمالي" : "Total weight"}</dt><dd className="tabular-nums">{fmtWeight(Number(o.total_kg), ar)}</dd></div> : null}
              {o.fulfilment === "delivery" && <div className="flex justify-between"><dt className="text-muted-foreground">{ar ? "التوصيل" : "Delivery"}</dt><dd className="tabular-nums">{o.shipping_quote ? (ar ? "يُحدد قريباً" : "To be confirmed") : Number(o.delivery_fee) > 0 ? sar(o.delivery_fee) : ar ? "مجاني" : "Free"}</dd></div>}
              {Number(o.vat) > 0 && !o.vat_included && <div className="flex justify-between"><dt className="text-muted-foreground">{ar ? "الضريبة" : "VAT"}</dt><dd className="tabular-nums">{sar(o.vat)}</dd></div>}
              <div className="flex justify-between border-t border-palm-900/15 pt-2 text-lg font-semibold text-palm-900"><dt>{ar ? "الإجمالي" : "Total"}</dt><dd className="tabular-nums">{sar(o.total)}</dd></div>
              {Number(o.vat) > 0 && o.vat_included && <p className="text-end text-xs text-muted-foreground">{ar ? `شامل الضريبة ${sar(o.vat)}` : `Includes VAT ${sar(o.vat)}`}</p>}
              {o.packing_note && <p className="text-end text-xs text-muted-foreground">{o.packing_note}</p>}
            </dl>
            {o.payment_method === "bank_transfer" && o.payment_status !== "paid" && o.status !== "cancelled" && (
              <div className="rounded-2xl border border-gold-500/40 bg-gold-100/50 p-5">
                <p className="font-semibold text-palm-900">{ar ? "التحويل البنكي" : "Bank transfer"}</p>
                <p className="mt-1 whitespace-pre-line text-sm text-foreground/80">{ar ? settings?.shop_bank_details_ar : settings?.shop_bank_details_en}</p>
                <p className="mt-2 text-sm">{ar ? "المرجع:" : "Reference:"} <strong dir="ltr">{o.order_no}</strong></p>
              </div>
            )}
            {wa && (
              <a
                href={`https://wa.me/${wa}?text=${encodeURIComponent(ar ? `مرحباً، بخصوص طلبي ${o.order_no}` : `Hello, about my order ${o.order_no}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-palm-800/30 px-6 font-semibold text-palm-900 hover:border-palm-800"
              >
                <MessageCircle className="size-4" />
                {ar ? "تواصل معنا على واتساب" : "WhatsApp us about this order"}
              </a>
            )}
          </article>
        ) : (
          <form method="get" className="space-y-4 rounded-[1.5rem] border border-palm-900/10 bg-white/70 p-6">
            {no && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{ar ? "لم نجد طلباً بهذه البيانات." : "We couldn't find an order with those details."}</p>}
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-palm-900">{ar ? "رقم الطلب" : "Order number"}</span>
              <input name="no" required defaultValue={no} placeholder="WEB-2026-00001" dir="ltr" className="h-11 w-full rounded-xl border border-palm-900/15 bg-white px-3" />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-palm-900">{ar ? "آخر 4 أرقام من الجوال" : "Last 4 digits of your mobile"}</span>
              <input name="phone" required inputMode="numeric" pattern="[0-9 +]{4,20}" dir="ltr" className="h-11 w-full rounded-xl border border-palm-900/15 bg-white px-3" />
            </label>
            <button type="submit" className="inline-flex h-12 items-center rounded-full bg-palm-800 px-7 font-semibold text-cream hover:bg-palm-700">{ar ? "تتبع" : "Track"}</button>
            <p className="text-sm text-muted-foreground">
              <Link href="/account" className="font-semibold text-palm-800 underline">{ar ? "اعرض كل طلباتي" : "See all my orders"}</Link>
            </p>
          </form>
        )}
      </section>
    </>
  );
}
