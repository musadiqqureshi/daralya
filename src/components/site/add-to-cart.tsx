"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Minus, Plus, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { useCart } from "@/components/site/cart-context";
import { useI18n } from "@/lib/i18n/client";
import { fmtWeight, WEIGHT_PRESETS } from "@/lib/site/shop-types";
import { cn } from "@/lib/utils";

const money = (v: number, ar: boolean) => `${v.toLocaleString(ar ? "ar-SA" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${ar ? "ر.س" : "SAR"}`;

/** Weight presets (or units) + add to basket. Price is per kg for loose dates. */
export function AddToCart({ product, compact = false }: { product: { id: string; name: string; unit: string; price: number; available: number }; compact?: boolean }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const cart = useCart();
  const router = useRouter();
  const byKg = product.unit === "kg";
  const presets = WEIGHT_PRESETS.filter((w) => w <= Math.max(product.available, 0.25));
  const [qty, setQty] = useState(byKg ? (product.available >= 1 ? 1 : presets[0] ?? 0.5) : 1);
  const [custom, setCustom] = useState("");
  const [added, setAdded] = useState(false);
  const out = product.available <= 0;
  const amount = Number(custom) > 0 ? Number(custom) : qty;
  const tooMuch = amount > product.available + 1e-9;

  const add = () => {
    if (out || tooMuch || !(amount > 0)) return;
    cart.add(product.id, amount);
    setAdded(true);
    setTimeout(() => setAdded(false), 1600);
    toast.success(ar ? `أُضيف ${product.name} إلى السلة` : `${product.name} added to your basket`, {
      action: { label: ar ? "السلة" : "View basket", onClick: () => router.push("/cart") },
    });
  };

  if (out)
    return <p className="rounded-full bg-muted px-4 py-2 text-center text-sm font-medium text-muted-foreground">{ar ? "نفد المخزون — تواصل معنا" : "Out of stock — contact us"}</p>;

  return (
    <div className={cn("space-y-3", compact && "space-y-2")}>
      {byKg ? (
        <div>
          {!compact && <p className="mb-2 text-sm font-medium text-palm-900">{ar ? "اختر الوزن" : "Choose weight"}</p>}
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={ar ? "الوزن" : "Weight"}>
            {presets.map((w) => (
              <button
                key={w}
                type="button"
                role="radio"
                aria-checked={!custom && qty === w}
                onClick={() => {
                  setQty(w);
                  setCustom("");
                }}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm font-medium tabular-nums transition-colors",
                  compact && "px-2.5 py-1 text-xs",
                  !custom && qty === w ? "border-palm-800 bg-palm-800 text-cream" : "border-palm-900/15 bg-white hover:border-palm-800/50",
                )}
              >
                {fmtWeight(w, ar)}
              </button>
            ))}
          </div>
          {!compact && (
            <label className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
              {ar ? "وزن آخر (كغ)" : "Other weight (kg)"}
              <input
                type="number"
                min="0.1"
                step="0.05"
                inputMode="decimal"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                className="h-9 w-24 rounded-lg border border-palm-900/15 bg-white px-2 text-palm-900 tabular-nums"
              />
            </label>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2" dir="ltr">
          <button type="button" className="flex size-9 items-center justify-center rounded-full border border-palm-900/15 bg-white" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="−1"><Minus className="size-4" /></button>
          <span className="w-8 text-center font-semibold tabular-nums">{qty}</span>
          <button type="button" className="flex size-9 items-center justify-center rounded-full border border-palm-900/15 bg-white" onClick={() => setQty((q) => q + 1)} aria-label="+1"><Plus className="size-4" /></button>
        </div>
      )}
      <button
        type="button"
        onClick={add}
        disabled={tooMuch || !(amount > 0)}
        className={cn(
          "inline-flex w-full items-center justify-center gap-2 rounded-full bg-palm-800 font-semibold text-cream transition-colors hover:bg-palm-700 disabled:opacity-50",
          compact ? "h-10 text-sm" : "h-12",
        )}
      >
        {added ? <Check className="size-4" /> : <ShoppingBag className="size-4" />}
        {ar ? "أضف إلى السلة" : "Add to basket"} · <span className="tabular-nums" dir="ltr">{money(Math.round(amount * product.price * 100) / 100, ar)}</span>
      </button>
      {tooMuch && <p className="text-xs text-destructive">{ar ? `المتوفر ${fmtWeight(product.available, ar)} فقط` : `Only ${byKg ? fmtWeight(product.available, ar) : product.available} available`}</p>}
    </div>
  );
}
