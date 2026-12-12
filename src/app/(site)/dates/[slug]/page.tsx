import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, MessageCircle, ShoppingBag } from "lucide-react";
import { JsonLd } from "@/components/site/json-ld";
import { VarietyCard } from "@/components/site/variety-card";
import { getCatalog } from "@/lib/site/shop";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { getSiteContent } from "@/lib/site/data";
import { GUIDES, getGuide } from "@/lib/site/guides";
import { articleLd, breadcrumbLd, faqLd, pageMeta } from "@/lib/site/seo";

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata(props: PageProps<"/dates/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const [g, locale] = await Promise.all([getGuide(slug), getLocale()]);
  if (!g) return {};
  return {
    ...pageMeta({ path: `/dates/${g.slug}`, locale, title: g.seoTitle[locale], description: g.description[locale], type: "article", absoluteTitle: true }),
    keywords: g.keywords[locale],
  };
}

export default async function GuidePage(props: PageProps<"/dates/[slug]">) {
  const { slug } = await props.params;
  const guide = getGuide(slug);
  if (!guide) notFound();
  const [locale, all, content] = await Promise.all([getLocale(), getCatalog(), getSiteContent()]);
  const products = all.filter((v) => v.grades.length);
  const dict = await getDictionary(locale);
  const ar = locale === "ar";
  const wanted = (guide.varieties ?? []).map((v) => v.toLowerCase());
  const matches = wanted.length
    ? products.filter((p) => wanted.some((w) => `${p.slug} ${p.name_en}`.toLowerCase().includes(w)))
    : products;
  const featured = (matches.length ? matches : products).slice(0, 4);
  const others = GUIDES.filter((g) => g.slug !== guide.slug);
  const faq = guide.faq.map((f) => ({ q: f.q[locale], a: f.a[locale] }));
  const wa = content.contact.whatsapp.replace(/[^\d]/g, "");
  const t = ar
    ? { eyebrow: "دليل التمور", short: "الإجابة المختصرة", faq: "أسئلة شائعة", shop: "تسوّق الآن", chat: "اسألنا على واتساب", products: "من متجرنا", more: "أدلة أخرى", updated: "آخر تحديث" }
    : { eyebrow: "Dates guide", short: "The short answer", faq: "Frequently asked questions", shop: "Shop dates online", chat: "Ask us on WhatsApp", products: "From our shop", more: "More guides", updated: "Last updated" };

  return (
    <>
      <JsonLd
        data={[
          articleLd({ slug: guide.slug, title: guide.title[locale], description: guide.description[locale], updated: guide.updated, keywords: guide.keywords[locale] }, locale),
          faqLd(faq),
          breadcrumbLd([{ name: dict.site.nav.home, path: "/" }, { name: dict.site.nav.guides, path: "/dates" }, { name: guide.title[locale], path: `/dates/${guide.slug}` }], locale),
        ]}
      />
      <article>
        <header className="relative overflow-hidden border-b border-palm-900/8 bg-[#f3eddf] pt-36 pb-14 sm:pt-40">
          <div className="pattern-fronds absolute inset-0 opacity-70" aria-hidden />
          <div className="container-site relative max-w-4xl">
            <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
              <Link href="/" className="hover:text-palm-800">{dict.site.nav.home}</Link>
              <span className="mx-2" aria-hidden>/</span>
              <Link href="/dates" className="hover:text-palm-800">{dict.site.nav.guides}</Link>
            </nav>
            <p className="eyebrow mt-6 flex items-center gap-3 text-gold-700">
              <span className="h-px w-8 bg-current opacity-60" aria-hidden />
              {t.eyebrow}
            </p>
            <h1 className="font-display mt-4 text-5xl leading-[1.05] font-semibold text-balance text-palm-900 sm:text-6xl rtl:leading-[1.3]">{guide.title[locale]}</h1>
            <p className="mt-4 text-sm text-muted-foreground">
              {t.updated}: <time dateTime={guide.updated}>{guide.updated}</time>
            </p>
          </div>
        </header>

        <div className="container-site max-w-4xl py-14">
          <section aria-labelledby="short-answer" className="rounded-[1.5rem] border border-gold-500/30 bg-gold-100/60 p-6 sm:p-8">
            <h2 id="short-answer" className="text-sm font-semibold tracking-wide text-gold-700 uppercase rtl:normal-case">{t.short}</h2>
            <p className="mt-3 text-lg leading-relaxed text-palm-900">{guide.answer[locale]}</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link href="/shop" className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-palm-800 px-6 font-semibold text-cream hover:bg-palm-700">
                <ShoppingBag className="size-4" aria-hidden />
                {t.shop}
              </Link>
              {wa && (
                <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-palm-800/30 px-6 font-semibold text-palm-900 hover:border-palm-800">
                  <MessageCircle className="size-4" aria-hidden />
                  {t.chat}
                </a>
              )}
            </div>
          </section>

          {guide.sections.map((s, i) => (
            <section key={i} className="mt-12">
              <h2 className="font-display text-3xl font-semibold text-palm-900 sm:text-4xl">{s.heading[locale]}</h2>
              {s.body.map((b, j) => (
                <p key={j} className="mt-4 text-lg leading-relaxed text-foreground/80">{b[locale]}</p>
              ))}
              {s.bullets && (
                <ul className="mt-4 space-y-2.5 ps-5 text-lg leading-relaxed text-foreground/80 marker:text-gold-600 [list-style:disc]">
                  {s.bullets.map((b, j) => (
                    <li key={j}>{b[locale]}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <section className="mt-14" aria-labelledby="guide-faq">
            <h2 id="guide-faq" className="font-display text-3xl font-semibold text-palm-900 sm:text-4xl">{t.faq}</h2>
            <div className="mt-6 divide-y divide-palm-900/10 border-y border-palm-900/10">
              {faq.map((f) => (
                <div key={f.q} className="py-5">
                  <h3 className="text-lg font-semibold text-palm-900">{f.q}</h3>
                  <p className="mt-2 leading-relaxed text-foreground/75">{f.a}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </article>

      {featured.length > 0 && (
        <section className="border-t border-palm-900/8 bg-[#f3eddf] py-16">
          <div className="container-site">
            <h2 className="font-display text-4xl font-semibold text-palm-900">{t.products}</h2>
            <ul className="mt-10 grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
              {featured.map((p) => (
                <li key={p.id}>
                  <VarietyCard v={p} ar={ar} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <nav aria-label={t.more} className="container-site py-16">
        <h2 className="font-display text-3xl font-semibold text-palm-900">{t.more}</h2>
        <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {others.map((g) => (
            <li key={g.slug}>
              <Link href={`/dates/${g.slug}`} className="group flex h-full items-center justify-between gap-4 rounded-2xl border border-palm-900/10 bg-white/60 p-5 font-semibold text-palm-900 hover:border-palm-800/40">
                {g.title[locale]}
                <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
