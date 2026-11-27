"use client";
import { Field, nativeSelect } from "@/components/erp/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { SettingsForm, type S } from "./settings-ui";

const SHOP_KEYS = ["shop_enabled", "shop_storage_id", "shop_delivery_fee", "shop_free_delivery_over", "shop_cod_enabled", "shop_bank_enabled", "shop_bank_details_en", "shop_bank_details_ar", "shop_min_order", "shop_notify_emails"];
const LOYALTY_KEYS = ["loyalty_enabled", "loyalty_points_per_sar", "loyalty_point_value", "loyalty_min_redeem", "tier_silver_spend", "tier_gold_spend", "tier_vip_spend", "tier_silver_discount", "tier_gold_discount", "tier_vip_discount", "tier_silver_multiplier", "tier_gold_multiplier", "tier_vip_multiplier"];

export function ShopSettings({ initial, storages }: { initial: S; storages: { id: string; name: string }[] }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  return (
    <SettingsForm initial={initial} keys={SHOP_KEYS}>
      {({ v, setV, text, bool }) => (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-3 text-sm font-medium sm:col-span-2"><Switch {...bool("shop_enabled")} />{ar ? "المتجر الإلكتروني مفتوح" : "Online shop is open"}</label>
          <Field label={ar ? "مستودع المتجر" : "Shop sells from"} htmlFor="sh-st" hint={ar ? "فارغ = كل المستودعات النشطة" : "Empty = every active storage"}>
            <select id="sh-st" className={nativeSelect} value={String(v.shop_storage_id ?? "")} onChange={(e) => setV((x) => ({ ...x, shop_storage_id: e.target.value }))}>
              <option value="">{ar ? "كل المستودعات" : "All storages"}</option>
              {storages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label={ar ? "أقل قيمة للطلب (ر.س)" : "Minimum order (SAR)"} htmlFor="sh-min"><Input id="sh-min" type="number" min="0" step="1" {...text("shop_min_order")} /></Field>
          <Field label={ar ? "رسوم التوصيل (ر.س)" : "Delivery fee (SAR)"} htmlFor="sh-fee"><Input id="sh-fee" type="number" min="0" step="0.5" {...text("shop_delivery_fee")} /></Field>
          <Field label={ar ? "توصيل مجاني فوق (ر.س)" : "Free delivery over (SAR)"} htmlFor="sh-free" hint={ar ? "فارغ = بدون" : "Empty = never"}><Input id="sh-free" type="number" min="0" step="1" {...text("shop_free_delivery_over")} /></Field>
          <label className="flex items-center gap-3 text-sm"><Switch {...bool("shop_cod_enabled")} />{ar ? "الدفع عند الاستلام" : "Cash on delivery / pickup"}</label>
          <label className="flex items-center gap-3 text-sm"><Switch {...bool("shop_bank_enabled")} />{ar ? "التحويل البنكي" : "Bank transfer"}</label>
          <Field label={ar ? "بيانات الحساب البنكي (إنجليزي)" : "Bank details (English)"} htmlFor="sh-be"><Textarea id="sh-be" rows={3} {...text("shop_bank_details_en")} /></Field>
          <Field label={ar ? "بيانات الحساب البنكي (عربي)" : "Bank details (Arabic)"} htmlFor="sh-ba"><Textarea id="sh-ba" dir="rtl" rows={3} {...text("shop_bank_details_ar")} /></Field>
          <Field label={ar ? "بريد إشعارات الطلبات الجديدة" : "Email new orders to"} htmlFor="sh-ne" hint={ar ? "مفصولة بفواصل" : "Comma separated"} className="sm:col-span-2"><Input id="sh-ne" dir="ltr" {...text("shop_notify_emails")} /></Field>
        </div>
      )}
    </SettingsForm>
  );
}

export function LoyaltySettings({ initial }: { initial: S }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const tiers = [
    ["silver", ar ? "فضي" : "Silver"],
    ["gold", ar ? "ذهبي" : "Gold"],
    ["vip", "VIP"],
  ] as const;
  return (
    <SettingsForm initial={initial} keys={LOYALTY_KEYS}>
      {({ text, bool }) => (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="flex items-center gap-3 text-sm font-medium sm:col-span-3"><Switch {...bool("loyalty_enabled")} />{ar ? "نقاط الولاء مفعلة" : "Loyalty points are on"}</label>
            <Field label={ar ? "نقاط لكل 1 ر.س" : "Points per SAR 1"} htmlFor="ly-p"><Input id="ly-p" type="number" min="0" step="0.1" {...text("loyalty_points_per_sar")} /></Field>
            <Field label={ar ? "قيمة النقطة (ر.س)" : "Value of 1 point (SAR)"} htmlFor="ly-v"><Input id="ly-v" type="number" min="0" step="0.01" {...text("loyalty_point_value")} /></Field>
            <Field label={ar ? "أقل عدد للاستبدال" : "Minimum to redeem"} htmlFor="ly-m"><Input id="ly-m" type="number" min="0" step="1" {...text("loyalty_min_redeem")} /></Field>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 text-start font-medium">{ar ? "الفئة" : "Tier"}</th>
                  <th className="py-2 text-start font-medium">{ar ? "من إنفاق (ر.س)" : "From lifetime spend (SAR)"}</th>
                  <th className="py-2 text-start font-medium">{ar ? "خصم سعر العضوية %" : "Member price discount %"}</th>
                  <th className="py-2 text-start font-medium">{ar ? "مضاعف النقاط" : "Points multiplier"}</th>
                </tr>
              </thead>
              <tbody>
                {tiers.map(([k, label]) => (
                  <tr key={k}>
                    <td className="py-1.5 pe-3 font-medium">{label}</td>
                    <td className="py-1.5 pe-3"><Input type="number" min="0" step="100" aria-label={`${label} spend`} {...text(`tier_${k}_spend`)} /></td>
                    <td className="py-1.5 pe-3"><Input type="number" min="0" max="50" step="0.5" aria-label={`${label} discount`} {...text(`tier_${k}_discount`)} /></td>
                    <td className="py-1.5"><Input type="number" min="0" step="0.05" aria-label={`${label} multiplier`} {...text(`tier_${k}_multiplier`)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted-foreground">{ar ? "يمكن تعيين فئة العميل يدوياً من صفحة العميل. خصم العضوية لا يُجمع مع العروض غير القابلة للجمع." : "A customer's tier can be set by hand on their page. The member discount does not stack with non-stackable offers."}</p>
          </div>
        </div>
      )}
    </SettingsForm>
  );
}
