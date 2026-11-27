import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import type { GiftBoxOption, ShopProduct, ShopSettings } from "./shop-types";

export * from "./shop-types";

/** Stock changes with every sale, so the shop catalogue is cached briefly. */
export const SHOP_TAG = "shop-data";

export const getShopProducts = cache(() => cachedProducts());
const cachedProducts = unstable_cache(async (): Promise<ShopProduct[]> => {
  const sb = createPublicClient();
  if (!sb) return [];
  const { data, error } = await sb.from("v_shop_products").select("*").order("sort_order").order("name_en");
  if (error || !data) return [];
  return (data as ShopProduct[]).map((p) => ({ ...p, price: Number(p.price), available: Number(p.available), weight_kg: Number(p.weight_kg) }));
}, ["shop-products"], { revalidate: 60, tags: [SHOP_TAG, "site-data"] });

export const getShopSettings = cache(() => cachedSettings());
const cachedSettings = unstable_cache(async (): Promise<ShopSettings | null> => {
  const sb = createPublicClient();
  if (!sb) return null;
  const { data } = await sb.from("v_shop_settings").select("*").maybeSingle();
  if (!data) return null;
  const s = data as ShopSettings;
  return { ...s, shop_delivery_fee: Number(s.shop_delivery_fee), shop_free_delivery_over: s.shop_free_delivery_over === null ? null : Number(s.shop_free_delivery_over), shop_min_order: Number(s.shop_min_order), vat_rate: Number(s.vat_rate), card_price: s.card_price === null ? null : Number(s.card_price) };
}, ["shop-settings"], { revalidate: 300, tags: [SHOP_TAG, "site-data"] });

export const getGiftBoxes = cache(() => cachedBoxes());
const cachedBoxes = unstable_cache(async (): Promise<GiftBoxOption[]> => {
  const sb = createPublicClient();
  if (!sb) return [];
  const { data } = await sb.from("v_gift_box_options").select("*").order("sort_order");
  return ((data ?? []) as GiftBoxOption[]).map((g) => ({ ...g, price: Number(g.price), capacity_kg: Number(g.capacity_kg) }));
}, ["gift-boxes"], { revalidate: 300, tags: [SHOP_TAG, "site-data"] });

export const getShopProduct = cache(async (slug: string) => (await getShopProducts()).find((p) => p.slug === slug) ?? null);
