"use client";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AddToCart } from "@/components/site/add-to-cart";
import { useI18n } from "@/lib/i18n/client";
import type { ShopProduct } from "@/lib/site/shop-types";
import { cn } from "@/lib/utils";

export function ShopGrid({ products, images }: { products: ShopProduct[]; images: Record<string, string | null> }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [variety, setVariety] = useState<string | null>(null);
  const varieties = useMemo(() => [...new Set(products.map((p) => p.variety))], [products]);
  const shown = variety ? products.filter((p) => p.variety === variety) : products;
  return (
    <>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2" role="tablist" aria-label={ar ? "الصنف" : "Variety"}>
        {[null, ...varieties].map((v) => (
          <button
            key={v ?? "all"}
            type="button"
            role="tab"
            aria-selected={variety === v}
            onClick={() => setVariety(v)}
            className={cn(
              "shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
              variety === v ? "border-palm-800 bg-palm-800 text-cream" : "border-palm-900/12 bg-white/70 text-palm-900 hover:border-palm-800/40",
            )}
          >
            {v ?? (ar ? "الكل" : "All")}
          </button>
        ))}
      </div>
      <ul className="mt-8 grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((p, i) => {
          const name = ar ? p.name_ar : p.name_en;
          const src = images[p.id];
          return (
            <li key={p.id} className="flex flex-col">
              <Link href={`/portfolio/${p.slug}`} className="relative block aspect-[4/5] overflow-hidden rounded-[1.25rem] bg-beige ring-1 ring-palm-900/5">
                {src && <Image src={src} alt={name} fill sizes="(min-width: 1280px) 22vw, (min-width: 640px) 45vw, 90vw" priority={i < 4} className="object-cover transition-transform duration-500 hover:scale-[1.03]" />}
                {p.available <= 0 && <span className="absolute start-3 top-3 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-palm-900">{ar ? "نفد" : "Sold out"}</span>}
              </Link>
              <div className="mt-4 flex flex-1 flex-col gap-3">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-gold-700 uppercase rtl:normal-case">{p.variety}{p.grade ? ` · ${p.grade}` : ""}</p>
                  <h2 className="font-display text-2xl font-semibold text-palm-900">
                    <Link href={`/portfolio/${p.slug}`} className="hover:text-palm-700">{name}</Link>
                  </h2>
                  <p className="text-sm text-muted-foreground tabular-nums" dir={ar ? "rtl" : "ltr"}>
                    {p.price.toFixed(2)} {ar ? "ر.س" : "SAR"} / {p.unit === "kg" ? (ar ? "كغ" : "kg") : ar ? "قطعة" : p.unit}
                  </p>
                </div>
                <div className="mt-auto">
                  <AddToCart compact product={{ id: p.id, name, unit: p.unit, price: p.price, available: p.available }} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
