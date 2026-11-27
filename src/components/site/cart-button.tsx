"use client";
import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { useCart } from "@/components/site/cart-context";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

export function CartButton({ className }: { className?: string }) {
  const { count, ready } = useCart();
  const { dict } = useI18n();
  return (
    <Link href="/cart" aria-label={`${dict.site.nav.cart}${count ? ` (${count})` : ""}`} className={cn("relative inline-flex size-10 items-center justify-center rounded-full", className)}>
      <ShoppingBag className="size-5" />
      {ready && count > 0 && (
        <span className="absolute -end-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-gold-500 px-1 text-[0.7rem] font-bold text-palm-950">{count}</span>
      )}
    </Link>
  );
}
