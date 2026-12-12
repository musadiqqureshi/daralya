import type { Metadata } from "next";
import Link from "next/link";
import { Gift, MessageCircle, Truck } from "lucide-react";
import { JsonLd } from "@/components/site/json-ld";
import { PageHeader } from "@/components/site/page-header";
import { VarietyCard } from "@/components/site/variety-card";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { getSiteContent } from "@/lib/site/data";
import { breadcrumbLd, pageMeta, varietyLd } from "@/lib/site/seo";
import { getCatalog, getDeliveryRules } from "@/lib/site/shop";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const ar = locale === "ar";
  return pageMeta({
    path: "/shop",
    locale,
    title: ar ? "اشترِ تمور المدينة أونلاين — عجوة وسكري بالكيلو | دار العالية" : "Buy Madinah Dates Online — Ajwa & Sukkari by the Kilo | Dar Al-Aaliya",
    description: ar
      ? "اطلب تمور المدينة المنورة أونلاين: عجوة، سكري، صفاوي، مبروم وغيرها بالوزن الذي تريده، وعلب هدايا. توصيل داخل المدينة أو استلام من العوالي. الدفع عند الاستلام أو تحويل بنكي."
      : "Order Madinah dates online: Ajwa, Sukkari, Safawi, Mabroom and more in the weight you want, plus gift boxes. Delivery in Madinah or pickup in Al-Awali. Cash on delivery or bank transfer.",
    absoluteTitle: true,
  });
}

export default async function ShopPage() {
  const [locale, varieties, delivery, content] = await Promise.all([getLocale(), getCatalog(), getDeliveryRules(), getSiteContent()]);
  const products = varieties.filter((v) => v.grades.length);
  const dict = await getDictionary(locale);
  const ar = locale === "ar";
  const freeLine = delivery.find((r) => r.is_free && r.zone === "madinah") ?? delivery.find((r) => r.is_free);
  const wa = content.contact.whatsapp.replace(/[^\d]/g, "");
  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd([{ name: dict.site.nav.home, path: "/" }, { name: dict.site.nav.shop, path: "/shop" }], locale),
          { "@context": "https://schema.org", "@type": "ItemList", itemListElement: products.map((p, i) => ({ "@type": "ListItem", position: i + 1, item: varietyLd(p, locale) })) },
        ]}
      />
      <PageHeader
        eyebrow={dict.site.nav.shop}
        title={ar ? "تمور المدينة المنورة، بالدرجة والوزن الذي تريده" : "Madinah dates, in the grade and box size you want"}
        intro={ar ? "اختر الصنف، ثم الدرجة، ثم وزن العلبة وعددها — من 1 إلى 30 كغ. توصيل داخل المملكة أو استلام من العوالي." : "Choose a variety, then a grade, then the box weight and how many boxes — 1 to 30 kg. Delivery across Saudi Arabia or pickup in Al-Awali."}
      />
      <section className="container-site py-12">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <li className="flex items-center gap-3 rounded-2xl border border-palm-900/10 bg-white/60 p-4 text-sm">
            <Truck className="size-5 shrink-0 text-gold-700" />
            {freeLine ? (ar ? freeLine.label_ar : freeLine.label_en) : ar ? "توصيل داخل المملكة أو استلام من المحل" : "Delivery across Saudi Arabia or pickup from our shop"}
          </li>
          <li>
            <Link href="/shop/gift-box" className="flex h-full items-center gap-3 rounded-2xl border border-gold-500/40 bg-gold-100/60 p-4 text-sm font-semibold text-palm-900 hover:border-gold-600">
              <Gift className="size-5 shrink-0 text-gold-700" />
              {ar ? "صمّم علبة هدايا ببطاقة ورسالة" : "Build a gift box with a card & message"}
            </Link>
          </li>
          <li>
            <Link href="/contact?category=wholesale" className="flex h-full items-center gap-3 rounded-2xl border border-palm-900/10 bg-white/60 p-4 text-sm hover:border-palm-800/40">
              <MessageCircle className="size-5 shrink-0 text-gold-700" />
              {ar ? "جملة أو شحن دولي؟ اطلب عرض سعر" : "Wholesale or international shipping? Ask for a quote"}
            </Link>
          </li>
        </ul>
        <div className="mt-10">
          {products.length ? (
            <ul className="grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {products.map((v, i) => (
                <li key={v.id}><VarietyCard v={v} ar={ar} priority={i < 4} /></li>
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl border border-dashed border-palm-900/20 p-6 text-muted-foreground">
              {ar ? "المتجر قيد التجهيز. تواصل معنا على واتساب للطلب." : "The shop is being set up. Message us on WhatsApp to order."}
              {wa && <a className="ms-2 font-semibold text-palm-800 underline" href={`https://wa.me/${wa}`}>WhatsApp</a>}
            </p>
          )}
        </div>
      </section>
    </>
  );
}
