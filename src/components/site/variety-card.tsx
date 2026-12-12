import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { ShopVariety } from "@/lib/site/shop-types";
import { publicStorageUrl } from "@/lib/supabase/urls";

export function VarietyCard({ v, ar, priority = false }: { v: ShopVariety; ar: boolean; priority?: boolean }) {
  const name = ar ? v.name_ar : v.name_en;
  const img = publicStorageUrl("products", v.grades.find((g) => g.image)?.image ?? v.images[0]?.src);
  const prices = v.grades.filter((g) => !g.sold_out).map((g) => g.price);
  const from = prices.length ? Math.min(...prices) : null;
  return (
    <Link href={`/shop/${v.slug}`} className="group flex h-full flex-col">
      <span className="relative block aspect-[4/5] overflow-hidden rounded-[1.25rem] bg-beige ring-1 ring-palm-900/5">
        {img && <Image src={img} alt={name} fill priority={priority} sizes="(min-width: 1280px) 22vw, (min-width: 640px) 45vw, 90vw" className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" />}
        <span className="absolute end-3 top-3 flex size-9 items-center justify-center rounded-full bg-white/90 text-palm-900 opacity-0 transition-opacity group-hover:opacity-100"><ArrowUpRight className="size-4 rtl:-scale-x-100" /></span>
      </span>
      <span className="mt-4 block">
        <span className="font-display block text-2xl font-semibold text-palm-900">{name}</span>
        <span className="block text-sm text-muted-foreground" lang={ar ? "en" : "ar"}>{ar ? v.name_en : v.name_ar}</span>
        <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {from !== null ? (
            <span className="font-semibold tabular-nums text-palm-800">{ar ? `من ${from.toFixed(2)} ر.س / كغ` : `From SAR ${from.toFixed(2)} / kg`}</span>
          ) : (
            <span className="font-semibold text-muted-foreground">{ar ? "نفد" : "Sold out"}</span>
          )}
          {v.grades.length > 1 && <span className="rounded-full bg-gold-100 px-2 py-0.5 text-xs font-semibold text-palm-900">{ar ? `${v.grades.length} درجات` : `${v.grades.length} grades`}</span>}
        </span>
      </span>
    </Link>
  );
}
