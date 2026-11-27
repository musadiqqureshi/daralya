"use client";
import { useState } from "react";
import { Loader2, Pencil, Plus, Save } from "lucide-react";
import { Field, nativeSelect } from "@/components/erp/field";
import { useServerAction } from "@/components/erp/use-server-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { savePromotion, type PromotionInput } from "./actions";

export type Promo = {
  id: string; name_en: string; name_ar: string; code: string | null; kind: PromotionInput["kind"]; value: number; buy_qty: number | null; get_qty: number | null;
  product_id: string | null; variety: string | null; tier: string | null; channel: "all" | "counter" | "online"; min_subtotal: number;
  starts_on: string | null; ends_on: string | null; usage_limit: number | null; stackable: boolean; is_active: boolean;
};
type Form = Record<keyof Omit<Promo, "id">, string | boolean> & { id?: string };

const blank: Form = { name_en: "", name_ar: "", code: "", kind: "percent", value: "10", buy_qty: "", get_qty: "", product_id: "", variety: "", tier: "", channel: "all", min_subtotal: "0", starts_on: "", ends_on: "", usage_limit: "", stackable: false, is_active: true };
const toForm = (p: Promo): Form => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "boolean" ? v : v === null ? "" : String(v)])) as Form;

export function PromotionsEditor({ rows, usage, products }: { rows: Promo[]; usage: Record<string, { n: number; amount: number }>; products: { id: string; name: string; variety: string }[] }) {
  const { locale, dict } = useI18n();
  const ar = locale === "ar";
  const [edit, setEdit] = useState<Form | null>(null);
  const { run, pending, error } = useServerAction();
  const varieties = [...new Set(products.map((p) => p.variety))];
  const kinds: Record<Promo["kind"], string> = ar
    ? { percent: "نسبة خصم %", fixed: "خصم مبلغ ثابت", buy_x_get_y: "اشترِ X واحصل على Y", free_delivery: "توصيل مجاني", bonus_points: "نقاط مضاعفة" }
    : { percent: "Percent off", fixed: "Fixed amount off", buy_x_get_y: "Buy X get Y free", free_delivery: "Free delivery", bonus_points: "Bonus points ×" };
  const describe = (p: Promo) =>
    p.kind === "percent" ? `${p.value}%` : p.kind === "fixed" ? `${p.value} SAR` : p.kind === "buy_x_get_y" ? `${p.buy_qty} + ${p.get_qty}` : p.kind === "bonus_points" ? `×${p.value}` : "";
  const set = (k: keyof Form, v: string | boolean) => setEdit((f) => (f ? { ...f, [k]: v } : f));
  const f = edit;

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setEdit({ ...blank })}><Plus />{ar ? "عرض جديد" : "New offer"}</Button>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>{[dict.common.name, ar ? "الكود" : "Code", ar ? "النوع" : "Type", ar ? "النطاق" : "Applies to", ar ? "الفترة" : "Dates", ar ? "الاستخدام" : "Used", dict.common.status, ""].map((h, i) => <th key={i} className="px-3 py-2 text-start font-medium">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((p) => (
              <tr key={p.id} className={cn(!p.is_active && "opacity-60")}>
                <td className="px-3 py-2 font-medium">{ar ? p.name_ar : p.name_en}{p.stackable && <span className="ms-2 rounded bg-muted px-1.5 text-xs">{ar ? "قابل للجمع" : "stacks"}</span>}</td>
                <td className="px-3 py-2 font-mono" dir="ltr">{p.code ?? (ar ? "تلقائي" : "automatic")}</td>
                <td className="px-3 py-2">{kinds[p.kind]} {describe(p)}</td>
                <td className="px-3 py-2">{[p.product_id ? products.find((x) => x.id === p.product_id)?.name : p.variety, p.tier ? p.tier.toUpperCase() : null, p.channel !== "all" ? p.channel : null, Number(p.min_subtotal) ? `≥ ${p.min_subtotal}` : null].filter(Boolean).join(" · ") || (ar ? "الكل" : "Everything")}</td>
                <td className="px-3 py-2 whitespace-nowrap" dir="ltr">{p.starts_on ?? "…"} → {p.ends_on ?? "…"}</td>
                <td className="px-3 py-2 tabular-nums">{usage[p.id]?.n ?? 0}{p.usage_limit ? ` / ${p.usage_limit}` : ""}{usage[p.id]?.amount ? ` · ${usage[p.id].amount.toFixed(2)} SAR` : ""}</td>
                <td className="px-3 py-2">{p.is_active ? (ar ? "نشط" : "Active") : ar ? "متوقف" : "Off"}</td>
                <td className="px-3 py-2"><Button size="icon" variant="ghost" aria-label={dict.common.edit} onClick={() => setEdit(toForm(p))}><Pencil /></Button></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="px-3 py-10 text-center text-muted-foreground">{dict.common.empty}</td></tr>}
          </tbody>
        </table>
      </div>

      <Dialog open={Boolean(f)} onOpenChange={(v) => !v && setEdit(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{f?.id ? dict.common.edit : ar ? "عرض جديد" : "New offer"}</DialogTitle></DialogHeader>
          {f && (
            <form
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => savePromotion(f as unknown as PromotionInput), { onSuccess: () => setEdit(null) });
              }}
            >
              <Field label={ar ? "الاسم (إنجليزي)" : "Name (English)"} htmlFor="pr-ne" required><Input id="pr-ne" value={String(f.name_en)} onChange={(e) => set("name_en", e.target.value)} placeholder="Ramadan offer" /></Field>
              <Field label={ar ? "الاسم (عربي)" : "Name (Arabic)"} htmlFor="pr-na" required><Input id="pr-na" dir="rtl" value={String(f.name_ar)} onChange={(e) => set("name_ar", e.target.value)} placeholder="عرض رمضان" /></Field>
              <Field label={ar ? "الكود" : "Coupon code"} htmlFor="pr-c" hint={ar ? "فارغ = يُطبق تلقائياً" : "Empty = applies automatically"}><Input id="pr-c" dir="ltr" value={String(f.code)} onChange={(e) => set("code", e.target.value.toUpperCase())} placeholder="EID10" /></Field>
              <Field label={ar ? "النوع" : "Type"} htmlFor="pr-k">
                <select id="pr-k" className={nativeSelect} value={String(f.kind)} onChange={(e) => set("kind", e.target.value)}>
                  {Object.entries(kinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </Field>
              {f.kind === "buy_x_get_y" ? (
                <div className="grid grid-cols-2 gap-2">
                  <Field label={ar ? "اشترِ" : "Buy"} htmlFor="pr-bx"><Input id="pr-bx" type="number" min="0.25" step="0.25" value={String(f.buy_qty)} onChange={(e) => set("buy_qty", e.target.value)} /></Field>
                  <Field label={ar ? "مجاناً" : "Get free"} htmlFor="pr-gy"><Input id="pr-gy" type="number" min="0.25" step="0.25" value={String(f.get_qty)} onChange={(e) => set("get_qty", e.target.value)} /></Field>
                </div>
              ) : f.kind !== "free_delivery" ? (
                <Field label={f.kind === "percent" ? "%" : f.kind === "bonus_points" ? (ar ? "المضاعف" : "Multiplier") : "SAR"} htmlFor="pr-v"><Input id="pr-v" type="number" min="0" step="0.01" value={String(f.value)} onChange={(e) => set("value", e.target.value)} /></Field>
              ) : <div />}
              <Field label={ar ? "منتج محدد" : "One product"} htmlFor="pr-p">
                <select id="pr-p" className={nativeSelect} value={String(f.product_id)} onChange={(e) => set("product_id", e.target.value)}>
                  <option value="">—</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
              <Field label={ar ? "أو صنف" : "Or a variety"} htmlFor="pr-va">
                <select id="pr-va" className={nativeSelect} value={String(f.variety)} onChange={(e) => set("variety", e.target.value)}>
                  <option value="">—</option>
                  {varieties.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </Field>
              <Field label={ar ? "فئة العملاء" : "Customer group"} htmlFor="pr-t">
                <select id="pr-t" className={nativeSelect} value={String(f.tier)} onChange={(e) => set("tier", e.target.value)}>
                  <option value="">{ar ? "الجميع" : "Everyone"}</option>
                  <option value="silver">Silver</option><option value="gold">Gold</option><option value="vip">VIP</option>
                </select>
              </Field>
              <Field label={ar ? "القناة" : "Channel"} htmlFor="pr-ch">
                <select id="pr-ch" className={nativeSelect} value={String(f.channel)} onChange={(e) => set("channel", e.target.value)}>
                  <option value="all">{ar ? "الكل" : "Counter + online"}</option><option value="counter">{ar ? "نقطة البيع" : "Counter only"}</option><option value="online">{ar ? "المتجر الإلكتروني" : "Online only"}</option>
                </select>
              </Field>
              <Field label={ar ? "من تاريخ" : "Starts"} htmlFor="pr-s"><Input id="pr-s" type="date" value={String(f.starts_on)} onChange={(e) => set("starts_on", e.target.value)} /></Field>
              <Field label={ar ? "إلى تاريخ" : "Ends"} htmlFor="pr-e"><Input id="pr-e" type="date" value={String(f.ends_on)} onChange={(e) => set("ends_on", e.target.value)} /></Field>
              <Field label={ar ? "أقل مبلغ للسلة (ر.س)" : "Minimum basket (SAR)"} htmlFor="pr-m"><Input id="pr-m" type="number" min="0" value={String(f.min_subtotal)} onChange={(e) => set("min_subtotal", e.target.value)} /></Field>
              <Field label={ar ? "حد الاستخدام" : "Usage limit"} htmlFor="pr-u" hint={ar ? "فارغ = بلا حد" : "Empty = unlimited"}><Input id="pr-u" type="number" min="1" value={String(f.usage_limit)} onChange={(e) => set("usage_limit", e.target.value)} /></Field>
              <label className="flex items-center gap-3 text-sm"><Switch checked={Boolean(f.stackable)} onCheckedChange={(v) => set("stackable", v)} />{ar ? "يُجمع مع العروض الأخرى" : "Stacks with other offers"}</label>
              <label className="flex items-center gap-3 text-sm"><Switch checked={Boolean(f.is_active)} onCheckedChange={(v) => set("is_active", v)} />{ar ? "نشط" : "Active"}</label>
              {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
              <div className="flex justify-end sm:col-span-2">
                <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <Save />}{dict.common.save}</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
