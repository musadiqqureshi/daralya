import type { Metadata } from "next";
import { JsonLd } from "@/components/site/json-ld";
import { PageHeader } from "@/components/site/page-header";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { breadcrumbLd, pageMeta } from "@/lib/site/seo";
import { getGiftBoxes, getShopProducts, getShopSettings } from "@/lib/site/shop";
import { publicStorageUrl } from "@/lib/supabase/urls";
import { GiftBoxBuilder } from "./builder";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const ar = locale === "ar";
  return pageMeta({
    path: "/shop/gift-box",
    locale,
    title: ar ? "صمّم علبة هدايا تمور المدينة — عجوة وسكري ومبروم" : "Build a Madinah Dates Gift Box — Ajwa, Sukkari, Mabroom",
    description: ar
      ? "صمّم علبة هدايا من تمور المدينة المنورة: اختر العلبة والأصناف والأوزان وأضف بطاقة ورسالة. مثالية لهدايا العمرة والحج والأعياد."
      : "Build your own Madinah dates gift box: choose the box, varieties and weights, then add a greeting card and message. Perfect for Umrah, Hajj and Eid gifts.",
    absoluteTitle: true,
  });
}

export default async function GiftBoxPage() {
  const [locale, boxes, products, settings] = await Promise.all([getLocale(), getGiftBoxes(), getShopProducts(), getShopSettings()]);
  const dict = await getDictionary(locale);
  const ar = locale === "ar";
  const images = Object.fromEntries(products.map((p) => [p.id, publicStorageUrl("products", p.images[0]?.src)]));
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: dict.site.nav.home, path: "/" }, { name: dict.site.nav.shop, path: "/shop" }, { name: dict.erp.pos.giftBox, path: "/shop/gift-box" }], locale)} />
      <PageHeader
        eyebrow={dict.site.nav.shop}
        title={ar ? "صمّم علبة هدايا من تمور المدينة" : "Build a Madinah dates gift box"}
        intro={ar ? "اختر العلبة، واملأها بالأصناف التي تحبها، وأضف بطاقة برسالتك. نغلفها بعناية مع توضيح المحتويات." : "Pick a box, fill it with the varieties you love and add a card with your message. We pack it neatly with the contents labelled."}
      />
      <section className="container-site py-12">
        <GiftBoxBuilder boxes={boxes} products={products} images={images} cardPrice={settings?.card_price ?? 0} />
      </section>
    </>
  );
}
