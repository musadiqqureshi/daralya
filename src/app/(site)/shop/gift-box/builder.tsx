"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Gift, Minus, Plus } from "lucide-react";
import { useCart } from "@/components/site/cart-context";
import { useI18n } from "@/lib/i18n/client";
import { fmtWeight, type GiftBoxOption, type ShopProduct } from "@/lib/site/shop-types";
import { cn } from "@/lib/utils";

const STEP = 0.25;

/** Choose a box, fill it with varieties by weight, add a greeting card and message. */
export function GiftBoxBuilder({ boxes, products, images, cardPrice }: { boxes: GiftBoxOption[]; products: ShopProduct[]; images: Record<string, string | null>; cardPrice: number }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const cart = useCart();
  const router = useRouter();
  const loose = products.filter((p) => p.unit === "kg" && p.available > 0);
  const [boxId, setBoxId] = useState(boxes[0]?.id ?? "");
  const [fill, setFill] = useState<Record<string, number>>({});
  const [card, setCard] = useState(true);
  const [message, setMessage] = useState("");
  const box = boxes.find((b) => b.id === boxId);
  const sar = (v: number) => `${v.toLocaleString(ar ? "ar-SA" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${ar ? "ر.س" : "SAR"}`;

  const kg = Object.values(fill).reduce((s, q) => s + q, 0);
  const varieties = Object.values(fill).filter((q) => q > 0).length;
  const contents = Object.entries(fill).reduce((s, [id, q]) => s + q * (products.find((p) => p.id === id)?.price ?? 0), 0);
  const total = Math.round((contents + (box?.price ?? 0) + (card ? cardPrice : 0)) * 100) / 100;
  const room = box ? Math.max(0, Math.round((box.capacity_kg - kg) * 1000) / 1000) : 0;

  const change = (p: ShopProduct, d: number) => {
    if (!box) return;
    setFill((f) => {
      const cur = f[p.id] ?? 0;
      const next = Math.round((cur + d) * 1000) / 1000;
      if (next < 0) return f;
      if (d > 0 && (next > p.available || kg + d > box.capacity_kg + 1e-9)) return f;
      if (d > 0 && cur === 0 && varieties >= box.max_varieties) return f;
      return { ...f, [p.id]: next };
    });
  };

  const addToCart = () => {
    if (!box || kg <= 0) return;
    cart.addBox({ option_id: box.id, card, message: card ? message.trim() : "" }, Object.entries(fill).filter(([, q]) => q > 0).map(([product_id, qty]) => ({ product_id, qty })));
    router.push("/cart");
  };

  if (!boxes.length) return <p className="text-muted-foreground">{ar ? "علب الهدايا غير متوفرة حالياً." : "Gift boxes are not available right now."}</p>;

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
      <div className="space-y-10 lg:col-span-8">
        <section>
          <h2 className="font-display text-3xl font-semibold text-palm-900">1 · {ar ? "اختر العلبة" : "Choose the box"}</h2>
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3" role="radiogroup">
            {boxes.map((b) => (
              <button
                key={b.id}
                type="button"
                role="radio"
                aria-checked={b.id === boxId}
                onClick={() => {
                  setBoxId(b.id);
                  setFill({});
                }}
                className={cn("rounded-2xl border p-5 text-start transition-colors", b.id === boxId ? "border-palm-800 bg-palm-50 ring-2 ring-palm-700/30" : "border-palm-900/12 bg-white/70 hover:border-palm-800/40")}
              >
                <Gift className="size-6 text-gold-700" />
                <p className="mt-3 font-semibold text-palm-900">{ar ? b.name_ar : b.name_en}</p>
                <p className="text-sm text-muted-foreground">{ar ? b.description_ar : b.description_en}</p>
                <p className="mt-2 font-semibold tabular-nums text-palm-800">{sar(b.price)}</p>
              </button>
            ))}
          </div>
        </section>

        <section>
          <h2 className="font-display text-3xl font-semibold text-palm-900">2 · {ar ? "املأها بالتمور" : "Fill it with dates"}</h2>
          {box && (
            <p className="mt-2 text-sm text-muted-foreground">
              {ar
                ? `حتى ${fmtWeight(box.capacity_kg, ar)} و${box.max_varieties} أصناف · المتبقي ${fmtWeight(room, ar)}`
                : `Up to ${fmtWeight(box.capacity_kg, ar)} and ${box.max_varieties} varieties · ${fmtWeight(room, ar)} left`}
            </p>
          )}
          <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {loose.map((p) => {
              const q = fill[p.id] ?? 0;
              return (
                <li key={p.id} className={cn("flex items-center gap-3 rounded-2xl border bg-white/70 p-3", q > 0 ? "border-palm-700" : "border-palm-900/10")}>
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-beige">{images[p.id] && <Image src={images[p.id]!} alt="" fill sizes="56px" className="object-cover" />}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-palm-900">{ar ? p.name_ar : p.name_en}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">{sar(p.price)} / {ar ? "كغ" : "kg"}</p>
                  </div>
                  <div className="flex items-center gap-1" dir="ltr">
                    <button type="button" aria-label="−" onClick={() => change(p, -STEP)} disabled={q <= 0} className="flex size-8 items-center justify-center rounded-full border border-palm-900/15 disabled:opacity-40"><Minus className="size-3.5" /></button>
                    <span className="w-14 text-center text-sm font-semibold tabular-nums">{q ? fmtWeight(q, ar) : "—"}</span>
                    <button type="button" aria-label="+" onClick={() => change(p, STEP)} className="flex size-8 items-center justify-center rounded-full border border-palm-900/15"><Plus className="size-3.5" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <h2 className="font-display text-3xl font-semibold text-palm-900">3 · {ar ? "بطاقة ورسالة" : "Card & message"}</h2>
          <label className="mt-4 flex items-center gap-2 text-palm-900">
            <input type="checkbox" checked={card} onChange={(e) => setCard(e.target.checked)} className="size-4 accent-[#173d32]" />
            {ar ? "أضف بطاقة إهداء" : "Add a greeting card"} {cardPrice > 0 && <span className="text-sm text-muted-foreground">(+{sar(cardPrice)})</span>}
          </label>
          {card && (
            <textarea
              maxLength={300}
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={ar ? "رسالتك… مثل: عيد مبارك وكل عام وأنتم بخير" : "Your message… e.g. Eid Mubarak from all of us"}
              className="mt-3 w-full rounded-xl border border-palm-900/15 bg-white p-3 text-palm-900"
            />
          )}
        </section>
      </div>

      <aside className="lg:col-span-4">
        <div className="sticky top-24 space-y-4 rounded-[1.5rem] border border-palm-900/10 bg-white/70 p-6">
          <h2 className="font-display text-2xl font-semibold text-palm-900">{ar ? "علبتك" : "Your box"}</h2>
          <ul className="space-y-1.5 text-sm">
            {Object.entries(fill).filter(([, q]) => q > 0).map(([id, q]) => {
              const p = products.find((x) => x.id === id)!;
              return (
                <li key={id} className="flex justify-between gap-3">
                  <span>{ar ? p.name_ar : p.name_en} · {fmtWeight(q, ar)}</span>
                  <span className="tabular-nums">{sar(q * p.price)}</span>
                </li>
              );
            })}
            {box && <li className="flex justify-between gap-3 text-muted-foreground"><span>{ar ? box.name_ar : box.name_en}</span><span className="tabular-nums">{sar(box.price)}</span></li>}
            {card && cardPrice > 0 && <li className="flex justify-between gap-3 text-muted-foreground"><span>{ar ? "بطاقة إهداء" : "Greeting card"}</span><span className="tabular-nums">{sar(cardPrice)}</span></li>}
          </ul>
          <div className="flex items-baseline justify-between border-t border-palm-900/15 pt-3 text-xl font-semibold text-palm-900">
            <span>{ar ? "الإجمالي" : "Total"}</span>
            <span className="tabular-nums">{sar(total)}</span>
          </div>
          <button type="button" disabled={kg <= 0} onClick={addToCart} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-palm-800 font-semibold text-cream hover:bg-palm-700 disabled:opacity-50">
            <Check className="size-4" />
            {ar ? "أضف العلبة إلى السلة" : "Add box to basket"}
          </button>
        </div>
      </aside>
    </div>
  );
}
