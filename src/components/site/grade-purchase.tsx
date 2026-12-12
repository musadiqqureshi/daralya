"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Minus, Plus, ShoppingBag, Zap } from "lucide-react";
import { toast } from "sonner";
import { useCart } from "@/components/site/cart-context";
import { useI18n } from "@/lib/i18n/client";
import { packageError, type PackageRules, type ShopGrade } from "@/lib/site/shop-types";
import { cn } from "@/lib/utils";

const fmt = (v: number, ar: boolean) => v.toLocaleString(ar ? "ar-SA" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kgs = (v: number, ar: boolean) => `${v.toLocaleString(ar ? "ar-SA" : "en-US", { maximumFractionDigits: 3 })} ${ar ? "كغ" : "kg"}`;

/**
 * Choose a grade → choose ONE box's package weight → choose how many boxes.
 * Line total = price per kg × package weight × boxes. The server re-prices everything.
 */
export function GradePurchase({
  varietyName,
  grades,
  defaultGradeId,
  rules,
  vat,
  images,
}: {
  varietyName: string;
  grades: ShopGrade[];
  defaultGradeId: string | null;
  rules: PackageRules;
  vat: { enabled: boolean; rate: number; included: boolean };
  images: Record<string, string | null>;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const cart = useCart();
  const router = useRouter();
  const sellable = grades.filter((g) => !g.sold_out);
  const [gradeId, setGradeId] = useState<string | null>(
    defaultGradeId && sellable.some((g) => g.id === defaultGradeId) ? defaultGradeId : sellable.length === 1 ? sellable[0].id : null,
  );
  const [pkg, setPkg] = useState<number>(rules.presets.includes(1) ? 1 : rules.presets[0] ?? rules.min);
  const [custom, setCustom] = useState("");
  const [useCustom, setUseCustom] = useState(false);
  const [boxes, setBoxes] = useState(1);
  const [added, setAdded] = useState(false);

  const grade = grades.find((g) => g.id === gradeId) ?? null;
  const weight = useCustom ? Number(custom) : pkg;
  const weightErr = useCustom ? (custom === "" ? null : packageError(weight, rules, ar)) : null;
  const totalKg = Math.round(weight * boxes * 1000) / 1000;
  const lineTotal = grade && weight > 0 ? Math.round(grade.price * weight * boxes * 100) / 100 : 0;
  const tooMuch = grade?.available !== null && grade?.available !== undefined && totalKg > grade.available + 1e-9;
  const ready = Boolean(grade) && weight > 0 && !weightErr && !(useCustom && custom === "") && boxes >= 1 && boxes <= rules.maxBoxes && !tooMuch;

  const add = (go: boolean) => {
    if (!grade || !ready) return;
    cart.addPackage({ product_id: grade.id, package_kg: weight, boxes, price: grade.price });
    if (go) return router.push("/cart#checkout");
    setAdded(true);
    setTimeout(() => setAdded(false), 1600);
    toast.success(ar ? `أُضيف إلى السلة: ${varietyName} — ${grade.name_ar}` : `Added to bag: ${varietyName} — ${grade.name_en}`, {
      action: { label: ar ? "السلة" : "View bag", onClick: () => router.push("/cart") },
    });
  };

  if (!grades.length)
    return <p className="rounded-2xl bg-white/70 p-5 text-muted-foreground">{ar ? "الأسعار قيد التحديث — تواصل معنا للطلب." : "Prices are being updated — contact us to order."}</p>;

  return (
    <div className="space-y-7 pb-24 lg:pb-0">
      {/* 1 · grade */}
      <section aria-labelledby="choose-grade">
        <h2 id="choose-grade" className="font-display text-2xl font-semibold text-palm-900">{ar ? "اختر الدرجة" : "Choose a grade"}</h2>
        {!grade && <p className="mt-1 text-sm text-gold-700">{ar ? "اختر درجة لمتابعة الطلب." : "Pick a grade to continue."}</p>}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup" aria-labelledby="choose-grade">
          {grades.map((g) => {
            const on = g.id === gradeId;
            const img = images[g.id];
            return (
              <button
                key={g.id}
                type="button"
                role="radio"
                aria-checked={on}
                aria-disabled={g.sold_out}
                disabled={g.sold_out}
                onClick={() => setGradeId(g.id)}
                className={cn(
                  "relative flex flex-col overflow-hidden rounded-2xl border bg-white text-start transition",
                  on ? "border-palm-800 ring-2 ring-palm-800" : "border-palm-900/12 hover:border-palm-800/50",
                  g.sold_out && "cursor-not-allowed opacity-55",
                )}
              >
                {img && (
                  <span className="relative block aspect-[4/3] w-full bg-beige">
                    <Image src={img} alt="" fill sizes="(min-width: 640px) 14rem, 45vw" className="object-cover" />
                  </span>
                )}
                <span className="flex flex-1 flex-col gap-0.5 p-3">
                  <span className="font-semibold text-palm-900">{ar ? g.name_ar : g.name_en}</span>
                  <span className="text-sm tabular-nums text-palm-800">
                    {fmt(g.price, ar)} {ar ? "ر.س / كغ" : "SAR / kg"}
                  </span>
                  {g.sold_out && <span className="mt-1 w-fit rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">{ar ? "نفد" : "Sold out"}</span>}
                </span>
                {on && <Check className="absolute end-2 top-2 size-5 rounded-full bg-palm-800 p-0.5 text-cream" aria-hidden />}
              </button>
            );
          })}
        </div>
        {grade && (
          <div className="mt-4 rounded-2xl border border-gold-500/35 bg-gold-100/50 p-4">
            <p className="text-sm text-muted-foreground">{ar ? "الدرجة المختارة" : "Selected grade"}</p>
            <p className="font-semibold text-palm-900">
              {ar ? grade.name_ar : grade.name_en} · <span className="tabular-nums">{fmt(grade.price, ar)} {ar ? "ر.س للكيلو" : "SAR per kg"}</span>
            </p>
            {(ar ? grade.description_ar : grade.description_en) && <p className="mt-1 text-sm text-foreground/75">{ar ? grade.description_ar : grade.description_en}</p>}
            {vat.enabled && <p className="mt-1 text-xs text-muted-foreground">{vat.included ? (ar ? `السعر شامل ضريبة القيمة المضافة ${vat.rate}%` : `Price includes ${vat.rate}% VAT`) : ar ? `تُضاف ضريبة القيمة المضافة ${vat.rate}%` : `${vat.rate}% VAT added at checkout`}</p>}
          </div>
        )}
      </section>

      {/* 2 · package + boxes */}
      <section aria-labelledby="choose-package" className="rounded-[1.5rem] border border-palm-900/10 bg-white/75 p-5">
        <h2 id="choose-package" className="font-display text-2xl font-semibold text-palm-900">{ar ? "وزن العلبة" : "Package weight"}</h2>
        <p className="text-sm text-muted-foreground">{ar ? "وزن العلبة الواحدة" : "The weight of ONE box"}</p>
        <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-labelledby="choose-package">
          {rules.presets.map((w) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={!useCustom && pkg === w}
              onClick={() => {
                setPkg(w);
                setUseCustom(false);
              }}
              className={cn(
                "min-w-16 rounded-full border px-4 py-2 text-sm font-semibold tabular-nums transition-colors",
                !useCustom && pkg === w ? "border-palm-800 bg-palm-800 text-cream" : "border-palm-900/15 bg-white text-palm-900 hover:border-palm-800/50",
              )}
            >
              {kgs(w, ar)}
            </button>
          ))}
          {rules.custom && (
            <button
              type="button"
              role="radio"
              aria-checked={useCustom}
              onClick={() => setUseCustom(true)}
              className={cn("rounded-full border px-4 py-2 text-sm font-semibold", useCustom ? "border-palm-800 bg-palm-800 text-cream" : "border-palm-900/15 bg-white text-palm-900 hover:border-palm-800/50")}
            >
              {ar ? "وزن مخصص" : "Custom"}
            </button>
          )}
        </div>
        {useCustom && (
          <label className="mt-3 block">
            <span className="text-sm font-medium text-palm-900">{ar ? `الوزن المخصص (${rules.min}–${rules.max} كغ، بزيادات ${rules.step})` : `Custom weight (${rules.min}–${rules.max} kg, steps of ${rules.step})`}</span>
            <input
              type="number"
              inputMode="decimal"
              min={rules.min}
              max={rules.max}
              step={rules.step}
              autoFocus
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              aria-invalid={Boolean(weightErr)}
              className="mt-1 h-11 w-40 rounded-xl border border-palm-900/15 bg-white px-3 tabular-nums"
            />
            {weightErr && <span role="alert" className="mt-1 block text-sm text-destructive">{weightErr}</span>}
          </label>
        )}

        <h3 className="mt-6 font-semibold text-palm-900">{ar ? "عدد العلب" : "Number of boxes"}</h3>
        <div className="mt-2 flex items-center gap-2" dir="ltr">
          <button type="button" aria-label="−" disabled={boxes <= 1} onClick={() => setBoxes((b) => Math.max(1, b - 1))} className="flex size-11 items-center justify-center rounded-full border border-palm-900/15 bg-white disabled:opacity-40"><Minus className="size-4" /></button>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={rules.maxBoxes}
            value={boxes}
            onChange={(e) => setBoxes(Math.max(1, Math.min(rules.maxBoxes, Math.floor(Number(e.target.value) || 1))))}
            aria-label={ar ? "عدد العلب" : "Number of boxes"}
            className="h-11 w-20 rounded-xl border border-palm-900/15 bg-white text-center text-lg font-semibold tabular-nums"
          />
          <button type="button" aria-label="+" disabled={boxes >= rules.maxBoxes} onClick={() => setBoxes((b) => Math.min(rules.maxBoxes, b + 1))} className="flex size-11 items-center justify-center rounded-full border border-palm-900/15 bg-white disabled:opacity-40"><Plus className="size-4" /></button>
        </div>

        <dl className="mt-5 space-y-1.5 border-t border-palm-900/10 pt-4 text-[0.95rem]">
          <div className="flex justify-between"><dt className="text-muted-foreground">{ar ? "الوزن الإجمالي" : "Total weight"}</dt><dd className="font-semibold tabular-nums">{weight > 0 && !weightErr ? `${kgs(weight, ar)} × ${boxes} = ${kgs(totalKg, ar)}` : "—"}</dd></div>
          <div className="flex items-baseline justify-between text-lg"><dt className="font-semibold text-palm-900">{ar ? "الإجمالي" : "Line total"}</dt><dd className="font-semibold tabular-nums text-palm-900">{grade && lineTotal ? `${fmt(lineTotal, ar)} ${ar ? "ر.س" : "SAR"}` : "—"}</dd></div>
        </dl>
        {tooMuch && <p role="alert" className="mt-2 text-sm text-destructive">{ar ? `المتوفر من هذه الدرجة ${kgs(grade!.available!, ar)} فقط.` : `Only ${kgs(grade!.available!, ar)} of this grade is available.`}</p>}

        <div className="mt-5 hidden grid-cols-2 gap-3 lg:grid">
          <BagButtons ar={ar} ready={ready} added={added} onAdd={() => add(false)} onBuy={() => add(true)} />
        </div>
      </section>

      {/* phones: purchase controls stay in reach without covering the page (page has bottom padding) */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-palm-900/10 bg-cream/95 p-3 shadow-[0_-6px_20px_rgba(0,0,0,0.08)] backdrop-blur lg:hidden">
        <p className="mb-2 flex justify-between px-1 text-sm">
          <span className="text-muted-foreground">{grade ? `${ar ? grade.name_ar : grade.name_en} · ${weight > 0 && !weightErr ? kgs(totalKg, ar) : "—"}` : ar ? "اختر درجة" : "Choose a grade"}</span>
          <span className="font-semibold tabular-nums">{lineTotal ? `${fmt(lineTotal, ar)} ${ar ? "ر.س" : "SAR"}` : ""}</span>
        </p>
        <div className="grid grid-cols-2 gap-2">
          <BagButtons ar={ar} ready={ready} added={added} onAdd={() => add(false)} onBuy={() => add(true)} />
        </div>
      </div>
    </div>
  );
}

function BagButtons({ ar, ready, added, onAdd, onBuy }: { ar: boolean; ready: boolean; added: boolean; onAdd: () => void; onBuy: () => void }) {
  return (
    <>
      <button type="button" disabled={!ready} onClick={onAdd} className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-palm-800 bg-white font-semibold text-palm-900 hover:bg-palm-50 disabled:opacity-50">
        {added ? <Check className="size-4" /> : <ShoppingBag className="size-4" />}
        {ar ? "أضف إلى السلة" : "Add to bag"}
      </button>
      <button type="button" disabled={!ready} onClick={onBuy} className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-palm-800 font-semibold text-cream hover:bg-palm-700 disabled:opacity-50">
        <Zap className="size-4" />
        {ar ? "اشترِ الآن" : "Buy now"}
      </button>
    </>
  );
}
