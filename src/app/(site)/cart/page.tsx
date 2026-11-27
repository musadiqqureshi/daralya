import type { Metadata } from "next";
import { PageHeader } from "@/components/site/page-header";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { getGiftBoxes, getShopProducts, getShopSettings } from "@/lib/site/shop";
import { publicStorageUrl } from "@/lib/supabase/urls";
import { Checkout } from "./checkout";

export const metadata: Metadata = { title: "Basket", robots: { index: false, follow: true } };

export default async function CartPage() {
  const [locale, products, boxes, settings] = await Promise.all([getLocale(), getShopProducts(), getGiftBoxes(), getShopSettings()]);
  const dict = await getDictionary(locale);
  const images = Object.fromEntries(products.map((p) => [p.id, publicStorageUrl("products", p.images[0]?.src)]));
  return (
    <>
      <PageHeader eyebrow={dict.site.nav.shop} title={dict.site.nav.cart} />
      <section className="container-site py-12">
        <Checkout products={products} boxes={boxes} settings={settings} images={images} />
      </section>
    </>
  );
}
