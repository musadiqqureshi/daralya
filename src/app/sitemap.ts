import type { MetadataRoute } from "next";
import { getPublicProducts } from "@/lib/site/data";
import { GUIDES } from "@/lib/site/guides";
import { getCatalog } from "@/lib/site/shop";
import { localizedUrl, SITE_URL } from "@/lib/site/seo";
import { publicStorageUrl } from "@/lib/supabase/urls";

export const revalidate = 3600;

// Next.js writes <image:loc> values verbatim, so "&" in photo URLs must be escaped or the XML is invalid
const xmlEscape = (u: string) => u.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Every public page in English and Arabic, linked as hreflang alternates. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, varieties] = await Promise.all([getPublicProducts(), getCatalog()]);
  const inShop = new Set(varieties.flatMap((v) => v.grades.map((g) => g.slug)));
  const now = new Date();
  const entry = (path: string, priority: number, changeFrequency: "daily" | "weekly" | "monthly" | "yearly", images?: string[]) => {
    const languages = { en: `${SITE_URL}${path}`, ar: `${SITE_URL}${localizedUrl(path, "ar")}` };
    return (["en", "ar"] as const).map((l) => ({
      url: languages[l],
      lastModified: now,
      changeFrequency,
      priority: l === "en" ? priority : Math.round(priority * 90) / 100,
      alternates: { languages: { ...languages, "x-default": languages.en } },
      ...(images?.length ? { images } : {}),
    }));
  };
  return [
    ...entry("/", 1, "weekly"),
    ...entry("/shop", 0.95, "daily"),
    ...entry("/shop/gift-box", 0.8, "weekly"),
    ...entry("/dates", 0.85, "weekly"),
    ...GUIDES.flatMap((g) => entry(`/dates/${g.slug}`, 0.85, "monthly")),
    ...varieties.filter((v) => v.grades.length).flatMap((v) => entry(`/shop/${v.slug}`, 0.9, "daily", v.images.map((i) => publicStorageUrl("products", i.src)).filter((s): s is string => Boolean(s)).slice(0, 3).map(xmlEscape))),
    // products not sold in the shop keep their own page
    ...products.filter((p) => !inShop.has(p.slug)).flatMap((p) => entry(`/portfolio/${p.slug}`, 0.6, "weekly", p.images.map((i) => publicStorageUrl("products", i.src)).filter((s): s is string => Boolean(s)).slice(0, 3).map(xmlEscape))),
    ...entry("/about", 0.7, "monthly"),
    ...entry("/quality", 0.6, "monthly"),
    ...entry("/contact", 0.7, "monthly"),
    ...entry("/privacy", 0.2, "yearly"),
    ...entry("/terms", 0.2, "yearly"),
  ];
}
