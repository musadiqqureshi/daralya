import type { Metadata } from "next";
import { PageHeader } from "@/components/site/page-header";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { getCatalog, getGiftBoxes, getPackageRules, getShopProducts, getShopSettings } from "@/lib/site/shop";
import { publicStorageUrl } from "@/lib/supabase/urls";
import { Checkout } from "./checkout";

export const metadata: Metadata = { title: "Bag", robots: { index: false, follow: true } };

export default async function CartPage() {
  const [locale, varieties, products, boxes, settings, rules] = await Promise.all([getLocale(), getCatalog(), getShopProducts(), getGiftBoxes(), getShopSettings(), getPackageRules()]);
  const dict = await getDictionary(locale);
  const images = Object.fromEntries(varieties.flatMap((v) => v.grades.map((g) => [g.id, publicStorageUrl("products", g.image ?? v.images[0]?.src)])));
  return (
    <>
      <PageHeader eyebrow={dict.site.nav.shop} title={locale === "ar" ? "السلة" : "Your bag"} />
      <section className="container-site py-12">
        <Checkout varieties={varieties} products={products} boxes={boxes} settings={settings} rules={rules} images={images} />
      </section>
    </>
  );
}
