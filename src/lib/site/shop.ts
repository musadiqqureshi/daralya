import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import type { DeliveryRule, GiftBoxOption, PackageRules, ShopProduct, ShopSettings, ShopVariety } from "./shop-types";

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
  return { ...s, shop_custom_min_kg: Number(s.shop_custom_min_kg), shop_custom_max_kg: Number(s.shop_custom_max_kg), shop_custom_step_kg: Number(s.shop_custom_step_kg), shop_shipping_box_kg: Number(s.shop_shipping_box_kg), shop_delivery_fee: Number(s.shop_delivery_fee), shop_free_delivery_over: s.shop_free_delivery_over === null ? null : Number(s.shop_free_delivery_over), shop_min_order: Number(s.shop_min_order), vat_rate: Number(s.vat_rate), card_price: s.card_price === null ? null : Number(s.card_price) };
}, ["shop-settings"], { revalidate: 300, tags: [SHOP_TAG, "site-data"] });

export const getGiftBoxes = cache(() => cachedBoxes());
const cachedBoxes = unstable_cache(async (): Promise<GiftBoxOption[]> => {
  const sb = createPublicClient();
  if (!sb) return [];
  const { data } = await sb.from("v_gift_box_options").select("*").order("sort_order");
  return ((data ?? []) as GiftBoxOption[]).map((g) => ({ ...g, price: Number(g.price), capacity_kg: Number(g.capacity_kg) }));
}, ["gift-boxes"], { revalidate: 300, tags: [SHOP_TAG, "site-data"] });

export const getShopProduct = cache(async (slug: string) => (await getShopProducts()).find((p) => p.slug === slug) ?? null);

/** Date varieties with their own grades (any number), cheapest grade first unless ordered otherwise. */
export const getCatalog = cache(() => cachedCatalog());
const cachedCatalog = unstable_cache(async (): Promise<ShopVariety[]> => {
  const sb = createPublicClient();
  if (!sb) return [];
  const { data, error } = await sb.from("v_shop_catalog").select("*").order("sort_order").order("name_en");
  if (error || !data) return [];
  return (data as ShopVariety[]).map((v) => ({
    ...v,
    grades: v.grades.map((g) => ({ ...g, price: Number(g.price), available: g.available === null ? null : Number(g.available) })),
  }));
}, ["shop-catalog"], { revalidate: 60, tags: [SHOP_TAG, "site-data"] });

export const getVariety = cache(async (slug: string) => (await getCatalog()).find((v) => v.slug === slug) ?? null);
/** variety that sells a given product (grade) slug — old /portfolio URLs redirect there */
export const getVarietyByGradeSlug = cache(async (slug: string) => (await getCatalog()).find((v) => v.grades.some((g) => g.slug === slug)) ?? null);

export const getPackageRules = cache(async (): Promise<PackageRules> => {
  const [st, presets] = await Promise.all([getShopSettings(), cachedPresets()]);
  return {
    presets,
    custom: st?.shop_custom_weight ?? true,
    min: st?.shop_custom_min_kg ?? 1,
    max: st?.shop_custom_max_kg ?? 100,
    step: st?.shop_custom_step_kg ?? 0.5,
    maxBoxes: st?.shop_max_boxes ?? 100,
  };
});
const cachedPresets = unstable_cache(async (): Promise<number[]> => {
  const sb = createPublicClient();
  if (!sb) return [1, 3, 5, 10, 20, 25, 30];
  const { data } = await sb.from("shop_package_options").select("weight_kg").eq("is_active", true).order("sort_order").order("weight_kg");
  return (data ?? []).map((r) => Number(r.weight_kg));
}, ["shop-packages"], { revalidate: 300, tags: [SHOP_TAG, "site-data"] });

export const getDeliveryRules = cache(() => cachedRules());
const cachedRules = unstable_cache(async (): Promise<DeliveryRule[]> => {
  const sb = createPublicClient();
  if (!sb) return [];
  const { data } = await sb.from("shop_delivery_rules").select("zone, min_kg, max_kg, fee, is_free, is_quote, label_en, label_ar").eq("is_active", true).order("sort_order");
  return ((data ?? []) as DeliveryRule[]).map((r) => ({ ...r, min_kg: Number(r.min_kg), max_kg: r.max_kg === null ? null : Number(r.max_kg), fee: r.fee === null ? null : Number(r.fee) }));
}, ["shop-delivery"], { revalidate: 300, tags: [SHOP_TAG, "site-data"] });
