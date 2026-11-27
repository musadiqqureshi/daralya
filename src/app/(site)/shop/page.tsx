import type { Metadata } from "next";
import Link from "next/link";
import { Gift, MessageCircle, Truck } from "lucide-react";
import { JsonLd } from "@/components/site/json-ld";
import { PageHeader } from "@/components/site/page-header";
import { ShopGrid } from "@/components/site/shop-grid";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { getSiteContent } from "@/lib/site/data";
import { breadcrumbLd, pageMeta, shopProductLd } from "@/lib/site/seo";
import { getShopProducts, getShopSettings } from "@/lib/site/shop";
import { publicStorageUrl } from "@/lib/supabase/urls";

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
  const [locale, products, settings, content] = await Promise.all([getLocale(), getShopProducts(), getShopSettings(), getSiteContent()]);
  const dict = await getDictionary(locale);
  const ar = locale === "ar";
  const images = Object.fromEntries(products.map((p) => [p.id, publicStorageUrl("products", p.images[0]?.src)]));
  const wa = content.contact.whatsapp.replace(/[^\d]/g, "");
  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd([{ name: dict.site.nav.home, path: "/" }, { name: dict.site.nav.shop, path: "/shop" }], locale),
          { "@context": "https://schema.org", "@type": "ItemList", itemListElement: products.map((p, i) => ({ "@type": "ListItem", position: i + 1, item: shopProductLd(p, locale) })) },
        ]}
      />
      <PageHeader
        eyebrow={dict.site.nav.shop}
        title={ar ? "تمور المدينة المنورة، بالوزن الذي تريده" : "Madinah dates, in the weight you want"}
        intro={ar ? "اختر الصنف والوزن، أو صمّم علبة هدايا. نوصل داخل المدينة المنورة، أو استلم طلبك من العوالي." : "Pick a variety and weight, or build a gift box. We deliver in Madinah, or collect from Al-Awali."}
      />
      <section className="container-site py-12">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <li className="flex items-center gap-3 rounded-2xl border border-palm-900/10 bg-white/60 p-4 text-sm">
            <Truck className="size-5 shrink-0 text-gold-700" />
            {settings?.shop_free_delivery_over
              ? ar ? `توصيل مجاني للطلبات فوق ${settings.shop_free_delivery_over} ر.س` : `Free delivery over SAR ${settings.shop_free_delivery_over}`
              : ar ? "توصيل داخل المدينة أو استلام من المحل" : "Delivery in Madinah or pickup from our shop"}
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
            <ShopGrid products={products} images={images} />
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
