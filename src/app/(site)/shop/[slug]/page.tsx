import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin, MessageCircle, Truck } from "lucide-react";
import { GradePurchase } from "@/components/site/grade-purchase";
import { JsonLd } from "@/components/site/json-ld";
import { ProductGallery } from "@/components/site/product-gallery";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { getSiteContent } from "@/lib/site/data";
import { breadcrumbLd, pageMeta, varietyLd } from "@/lib/site/seo";
import { getDeliveryRules, getPackageRules, getShopSettings, getVariety } from "@/lib/site/shop";
import { publicStorageUrl } from "@/lib/supabase/urls";

export const revalidate = 60;

export async function generateMetadata(props: PageProps<"/shop/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const [v, locale] = await Promise.all([getVariety(slug), getLocale()]);
  if (!v) return {};
  const ar = locale === "ar";
  const name = ar ? v.name_ar : v.name_en;
  const prices = v.grades.map((g) => g.price);
  const from = prices.length ? Math.min(...prices) : null;
  const grades = v.grades.map((g) => (ar ? g.name_ar : g.name_en)).join(ar ? "، " : ", ");
  return pageMeta({
    path: `/shop/${v.slug}`,
    locale,
    title: ar ? `${name} — تمور المدينة المنورة بالكيلو` : `${name} Dates — Buy in Madinah by the Kilo`,
    description:
      (ar ? v.description_ar : v.description_en) ??
      (ar
        ? `اشترِ تمر ${name} من دار العالية للتمور في المدينة المنورة${grades ? ` بدرجات: ${grades}` : ""}${from ? ` من ${from} ر.س للكيلو` : ""}. علب 1 إلى 30 كغ مع التوصيل.`
        : `Buy ${name} dates from Dar Al-Aaliya Dates in Madinah${grades ? ` — grades: ${grades}` : ""}${from ? `, from SAR ${from}/kg` : ""}. Boxes from 1 to 30 kg with delivery.`),
    absoluteTitle: true,
  });
}

export default async function VarietyPage(props: PageProps<"/shop/[slug]">) {
  const { slug } = await props.params;
  const [locale, v, rules, settings, delivery, content] = await Promise.all([getLocale(), getVariety(slug), getPackageRules(), getShopSettings(), getDeliveryRules(), getSiteContent()]);
  if (!v) notFound();
  const dict = await getDictionary(locale);
  const ar = locale === "ar";
  const name = ar ? v.name_ar : v.name_en;
  const other = ar ? v.name_en : v.name_ar;
  const description = ar ? v.description_ar : v.description_en;
  const origin = ar ? v.origin_ar : v.origin_en;
  const images = Object.fromEntries(v.grades.map((g) => [g.id, publicStorageUrl("products", g.image)]));
  // lead with each grade's main photo, in grade order
  const lead = v.grades.map((g) => g.image);
  const rank = (src: string) => (lead.includes(src) ? lead.indexOf(src) : lead.length);
  const gallery = [...v.images].sort((a, b) => rank(a.src) - rank(b.src));
  const wa = content.contact.whatsapp.replace(/[^\d]/g, "");
  const policy = delivery.filter((r) => r.is_free && (ar ? r.label_ar : r.label_en));

  return (
    <>
      <JsonLd data={[varietyLd(v, locale), breadcrumbLd([{ name: dict.site.nav.home, path: "/" }, { name: dict.site.nav.shop, path: "/shop" }, { name, path: `/shop/${v.slug}` }], locale)]} />
      <section className="container-site pt-28 pb-20 sm:pt-32">
        <Link href="/shop" className="inline-flex items-center gap-2 text-sm font-medium text-palm-800 hover:text-palm-600">
          <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
          {dict.site.nav.shop}
        </Link>
        <div className="mt-8 grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-28">
              <ProductGallery name={name} images={gallery.map((i) => ({ src: i.src, alt: (ar ? i.alt_ar : i.alt_en) ?? name }))} />
            </div>
          </div>
          <div className="lg:col-span-7">
            <h1 className="font-display text-5xl leading-[1.05] font-semibold text-palm-900 sm:text-6xl">{name}</h1>
            <p className="mt-1 text-xl text-muted-foreground" lang={ar ? "en" : "ar"}>{other}</p>
            {description && <p className="mt-5 max-w-2xl text-lg leading-relaxed text-foreground/80">{description}</p>}
            {origin && <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="size-4 text-gold-700" />{origin}</p>}
            <div className="mt-8">
              <GradePurchase
                varietyName={name}
                grades={v.grades}
                defaultGradeId={v.default_grade_id}
                rules={rules}
                vat={{ enabled: Boolean(settings?.vat_enabled), rate: settings?.vat_rate ?? 15, included: Boolean(settings?.shop_prices_include_vat) }}
                images={images}
              />
            </div>
            {policy.length > 0 && (
              <ul className="mt-6 space-y-1.5 text-sm text-foreground/80">
                {policy.map((r, i) => <li key={i} className="flex items-center gap-2"><Truck className="size-4 text-gold-700" />{ar ? r.label_ar : r.label_en}</li>)}
              </ul>
            )}
            {wa && (
              <a href={`https://wa.me/${wa}?text=${encodeURIComponent(ar ? `مرحباً، أود الاستفسار عن ${name}` : `Hello, I'd like to ask about ${name}`)}`} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-palm-800 hover:text-palm-600">
                <MessageCircle className="size-4" />
                {dict.site.contact.chat}
              </a>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
