"use client";
import { Field, nativeSelect } from "@/components/erp/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { useState } from "react";
import { Loader2, Plus, Save, Trash2, X } from "lucide-react";
import { saveDeliveryRules, savePackagePresets } from "@/app/erp/(app)/_actions/settings";
import { Section } from "@/components/erp/section";
import { useServerAction } from "@/components/erp/use-server-action";
import { Button } from "@/components/ui/button";
import { SettingsForm, type S } from "./settings-ui";

export type RuleRow = { id?: string; zone: "madinah" | "saudi" | "international"; min_kg: string; max_kg: string; fee: string; is_free: boolean; is_quote: boolean; label_en: string; label_ar: string; sort_order: number; is_active: boolean };

/** Package weights (one box) offered on every variety page. */
export function PackageSettings({ initial }: { initial: number[] }) {
  const { locale, dict } = useI18n();
  const ar = locale === "ar";
  const [list, setList] = useState(initial);
  const [add, setAdd] = useState("");
  const { run, pending, error } = useServerAction();
  return (
    <Section title={ar ? "أوزان العلب" : "Package weights"} description={ar ? "وزن العلبة الواحدة. يختار العميل الوزن ثم عدد العلب." : "The weight of one box. Customers pick a weight, then how many boxes."}>
      <div className="flex flex-wrap items-center gap-2">
        {list.map((w) => (
          <span key={w} className="inline-flex items-center gap-1 rounded-full border bg-card px-3 py-1 text-sm tabular-nums">
            {w} kg
            <button type="button" aria-label={dict.common.remove} onClick={() => setList((l) => l.filter((x) => x !== w))}><X className="size-3.5" /></button>
          </span>
        ))}
        <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); const n = Number(add); if (n > 0) setList((l) => [...new Set([...l, n])].sort((a, b) => a - b)); setAdd(""); }}>
          <Input aria-label={ar ? "وزن جديد" : "New weight"} type="number" min="0.1" step="0.1" value={add} onChange={(e) => setAdd(e.target.value)} className="h-8 w-24" placeholder="kg" />
          <Button size="sm" type="submit" variant="outline"><Plus /></Button>
        </form>
      </div>
      <div className="mt-4 flex items-center justify-end gap-3 border-t pt-4">
        {error && <p className="me-auto text-sm text-destructive">{error}</p>}
        <Button disabled={pending} onClick={() => run(() => savePackagePresets(list), { success: dict.erp.settings.saved })}>{pending ? <Loader2 className="animate-spin" /> : <Save />}{dict.common.saveChanges}</Button>
      </div>
    </Section>
  );
}

/** Delivery bands: destination + weight range → free, a fee, or quoted after the order. First matching row wins. */
export function DeliveryRulesSettings({ initial }: { initial: RuleRow[] }) {
  const { locale, dict } = useI18n();
  const ar = locale === "ar";
  const [rows, setRows] = useState(initial);
  const { run, pending, error } = useServerAction();
  const set = (i: number, patch: Partial<RuleRow>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const zones = { madinah: ar ? "داخل المدينة" : "Inside Madinah", saudi: ar ? "بقية المملكة" : "Elsewhere in Saudi Arabia", international: ar ? "دولي" : "International" };
  return (
    <Section
      title={ar ? "نطاقات التوصيل" : "Delivery bands"}
      description={ar ? "يُطبق أول نطاق مطابق حسب الترتيب. «تسعير لاحق» يعني أن الرسوم تُحدد بعد الطلب. أكّد النطاقات غير المحددة (مثل 21–29 كغ) مع المالك." : "The first matching row (by order) applies. “Quoted” means the fee is set on the order afterwards. Confirm undefined bands (e.g. 21–29 kg) with the owner."}
      actions={<Button size="sm" variant="outline" onClick={() => setRows((r) => [...r, { zone: "saudi", min_kg: "0", max_kg: "", fee: "", is_free: false, is_quote: true, label_en: "", label_ar: "", sort_order: r.length + 1, is_active: true }])}><Plus />{dict.common.add}</Button>}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>{["#", ar ? "الوجهة" : "Destination", ar ? "من كغ" : "From kg", ar ? "إلى كغ" : "To kg", ar ? "الرسوم" : "Fee (SAR)", ar ? "مجاني" : "Free", ar ? "تسعير لاحق" : "Quoted", ar ? "النص (إنجليزي)" : "Label (English)", ar ? "النص (عربي)" : "Label (Arabic)", ""].map((h) => <th key={h} className="py-2 pe-2 text-start font-medium">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r, i) => (
              <tr key={r.id ?? `n${i}`} className={r.is_active ? "" : "opacity-50"}>
                <td className="py-1.5 pe-2"><Input type="number" className="h-8 w-14" value={r.sort_order} onChange={(e) => set(i, { sort_order: Number(e.target.value) || 0 })} /></td>
                <td className="py-1.5 pe-2">
                  <select className="h-8 rounded-md border bg-background px-2" value={r.zone} onChange={(e) => set(i, { zone: e.target.value as RuleRow["zone"] })}>
                    {Object.entries(zones).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </td>
                <td className="py-1.5 pe-2"><Input type="number" min="0" step="0.001" className="h-8 w-20" value={r.min_kg} onChange={(e) => set(i, { min_kg: e.target.value })} /></td>
                <td className="py-1.5 pe-2"><Input type="number" min="0" step="0.001" className="h-8 w-20" placeholder="∞" value={r.max_kg} onChange={(e) => set(i, { max_kg: e.target.value })} /></td>
                <td className="py-1.5 pe-2"><Input type="number" min="0" step="0.5" className="h-8 w-20" disabled={r.is_free || r.is_quote} value={r.fee} onChange={(e) => set(i, { fee: e.target.value })} /></td>
                <td className="py-1.5 pe-2"><Switch checked={r.is_free} onCheckedChange={(c) => set(i, { is_free: c, is_quote: c ? false : r.is_quote })} /></td>
                <td className="py-1.5 pe-2"><Switch checked={r.is_quote} onCheckedChange={(c) => set(i, { is_quote: c, is_free: c ? false : r.is_free })} /></td>
                <td className="py-1.5 pe-2"><Input className="h-8" value={r.label_en} onChange={(e) => set(i, { label_en: e.target.value })} /></td>
                <td className="py-1.5 pe-2"><Input className="h-8" dir="rtl" value={r.label_ar} onChange={(e) => set(i, { label_ar: e.target.value })} /></td>
                <td className="py-1.5 whitespace-nowrap">
                  <Switch checked={r.is_active} onCheckedChange={(c) => set(i, { is_active: c })} aria-label={dict.common.active} />
                  <Button size="icon" variant="ghost" aria-label={dict.common.remove} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}><Trash2 /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex items-center justify-end gap-3 border-t pt-4">
        {error && <p className="me-auto text-sm text-destructive">{error}</p>}
        <Button disabled={pending} onClick={() => run(() => saveDeliveryRules(rows.map((r) => ({ ...r, fee: r.is_free ? 0 : r.is_quote ? null : r.fee }))), { success: dict.erp.settings.saved })}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />}
          {dict.common.saveChanges}
        </Button>
      </div>
    </Section>
  );
}

const SHOP_KEYS = ["shop_enabled", "shop_storage_id", "shop_cod_enabled", "shop_bank_enabled", "shop_bank_details_en", "shop_bank_details_ar", "shop_min_order", "shop_notify_emails",
  "shop_custom_weight", "shop_custom_min_kg", "shop_custom_max_kg", "shop_custom_step_kg", "shop_max_boxes", "shop_prices_include_vat", "shop_enforce_stock", "shop_shipping_box_kg", "shop_madinah_names"];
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
          <label className="flex items-center gap-3 text-sm"><Switch {...bool("shop_prices_include_vat")} />{ar ? "الأسعار المعروضة شاملة الضريبة" : "Displayed prices include VAT"}</label>
          <label className="flex items-center gap-3 text-sm"><Switch {...bool("shop_enforce_stock")} />{ar ? "منع الطلب عند نفاد المخزون" : "Stop orders when stock runs out"}</label>
          <label className="flex items-center gap-3 text-sm sm:col-span-2"><Switch {...bool("shop_custom_weight")} />{ar ? "السماح بوزن علبة مخصص" : "Allow a custom package weight"}</label>
          <Field label={ar ? "أقل وزن مخصص (كغ)" : "Custom weight minimum (kg)"} htmlFor="sh-cmin"><Input id="sh-cmin" type="number" min="0.1" step="0.1" {...text("shop_custom_min_kg")} /></Field>
          <Field label={ar ? "أكبر وزن مخصص (كغ)" : "Custom weight maximum (kg)"} htmlFor="sh-cmax"><Input id="sh-cmax" type="number" min="1" step="1" {...text("shop_custom_max_kg")} /></Field>
          <Field label={ar ? "زيادات الوزن (كغ)" : "Custom weight steps (kg)"} htmlFor="sh-cstep"><Input id="sh-cstep" type="number" min="0.05" step="0.05" {...text("shop_custom_step_kg")} /></Field>
          <Field label={ar ? "أكبر عدد علب في السطر" : "Most boxes per line"} htmlFor="sh-mb"><Input id="sh-mb" type="number" min="1" step="1" {...text("shop_max_boxes")} /></Field>
          <Field label={ar ? "سعة كرتون الشحن (كغ)" : "Shipping carton size (kg)"} htmlFor="sh-sb" hint={ar ? "الطلبات الأكبر تُشحن في عدة كراتين" : "Larger orders ship in several cartons of this size"}><Input id="sh-sb" type="number" min="1" step="1" {...text("shop_shipping_box_kg")} /></Field>
          <Field label={ar ? "أسماء المدينة المنورة (للتوصيل المحلي)" : "City names counted as Madinah"} htmlFor="sh-mn" hint={ar ? "مفصولة بفواصل" : "Comma separated"}><Input id="sh-mn" {...text("shop_madinah_names")} /></Field>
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
