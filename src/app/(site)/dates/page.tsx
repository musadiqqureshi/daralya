import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { JsonLd } from "@/components/site/json-ld";
import { PageHeader } from "@/components/site/page-header";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { GUIDES } from "@/lib/site/guides";
import { breadcrumbLd, localizedUrl, pageMeta, SITE_URL } from "@/lib/site/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const ar = locale === "ar";
  return pageMeta({
    path: "/dates",
    locale,
    title: ar ? "دليل تمور المدينة المنورة — العجوة وأفضل الأنواع وأين تشتري" : "Madinah Dates Guide — Ajwa, Best Varieties & Where to Buy",
    description: ar
      ? "أدلة عملية عن تمور المدينة المنورة: أفضل الأنواع، عجوة المدينة، أين تشتري التمور، الهدايا والجملة."
      : "Practical guides to Madinah dates: the best varieties, Ajwa from Madinah, where to buy dates in Madinah, gift boxes and wholesale.",
    absoluteTitle: true,
  });
}

export default async function GuidesPage() {
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const ar = locale === "ar";
  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd([{ name: dict.site.nav.home, path: "/" }, { name: dict.site.nav.guides, path: "/dates" }], locale),
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            itemListElement: GUIDES.map((g, i) => ({ "@type": "ListItem", position: i + 1, name: g.title[locale], url: `${SITE_URL}${localizedUrl(`/dates/${g.slug}`, locale)}` })),
          },
        ]}
      />
      <PageHeader
        eyebrow={dict.site.nav.guides}
        title={ar ? "كل ما تريد معرفته عن تمور المدينة المنورة" : "Everything to know about Madinah dates"}
        intro={ar ? "إجابات واضحة لأكثر ما يسأل عنه الزوار والمشترون: أفضل الأنواع، العجوة، الأسعار، الهدايا والجملة." : "Clear answers to what visitors and buyers ask most: the best varieties, Ajwa, prices, gifts and wholesale."}
      />
      <section className="container-site py-16">
        <ul className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {GUIDES.map((g) => (
            <li key={g.slug}>
              <Link href={`/dates/${g.slug}`} className="group flex h-full flex-col rounded-[1.5rem] border border-palm-900/10 bg-white/60 p-7 transition-colors hover:border-palm-800/40">
                <h2 className="font-display text-3xl font-semibold text-palm-900">{g.title[locale]}</h2>
                <p className="mt-3 flex-1 leading-relaxed text-foreground/75">{g.description[locale]}</p>
                <span className="mt-5 inline-flex items-center gap-2 font-semibold text-palm-800">
                  {ar ? "اقرأ الدليل" : "Read the guide"}
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
