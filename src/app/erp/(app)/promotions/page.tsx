import { NoAccess } from "@/components/erp/no-access";
import { PageHeader } from "@/components/erp/page-header";
import { requireSession } from "@/lib/auth";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { PromotionsEditor, type Promo } from "./promotions-editor";

export default async function PromotionsPage() {
  const session = await requireSession();
  if (!session.can("sales.discount")) return <NoAccess />;
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const sb = await createClient();
  const [{ data: promos }, { data: products }, { data: used }] = await Promise.all([
    sb.from("promotions").select("*").order("created_at", { ascending: false }),
    sb.from("products").select("id, name_en, name_ar, variety").eq("is_active", true).eq("is_service", false).order("name_en"),
    sb.from("promotion_redemptions").select("promotion_id, amount"),
  ]);
  const usage: Record<string, { n: number; amount: number }> = {};
  for (const u of (used ?? []) as { promotion_id: string; amount: number }[]) {
    usage[u.promotion_id] = { n: (usage[u.promotion_id]?.n ?? 0) + 1, amount: (usage[u.promotion_id]?.amount ?? 0) + Number(u.amount) };
  }
  const ar = locale === "ar";
  return (
    <>
      <PageHeader
        title={dict.erp.nav.promotions}
        description={ar ? "كوبونات وعروض تلقائية (رمضان، العيد، اشترِ X واحصل على Y، توصيل مجاني، نقاط مضاعفة) لنقطة البيع والمتجر الإلكتروني." : "Coupons and automatic offers (Ramadan, Eid, buy X get Y, free delivery, bonus points) for the counter and the online shop."}
      />
      <PromotionsEditor
        rows={(promos ?? []) as Promo[]}
        usage={usage}
        products={(products ?? []).map((p) => ({ id: p.id, name: ar ? p.name_ar : p.name_en, variety: p.variety }))}
      />
    </>
  );
}
