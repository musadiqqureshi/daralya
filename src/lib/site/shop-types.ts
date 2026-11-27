export type ShopProduct = {
  id: string;
  slug: string;
  sku: string;
  name_en: string;
  name_ar: string;
  variety: string;
  grade: string | null;
  unit: string;
  weight_kg: number;
  price: number;
  packaging_en: string | null;
  packaging_ar: string | null;
  description_en: string | null;
  description_ar: string | null;
  is_featured: boolean;
  sort_order: number;
  available: number;
  images: { src: string; alt_en: string | null; alt_ar: string | null }[];
};

export type ShopSettings = {
  shop_enabled: boolean;
  shop_delivery_fee: number;
  shop_free_delivery_over: number | null;
  shop_cod_enabled: boolean;
  shop_bank_enabled: boolean;
  shop_bank_details_en: string | null;
  shop_bank_details_ar: string | null;
  shop_min_order: number;
  vat_enabled: boolean;
  vat_rate: number;
  card_price: number | null;
};

export type GiftBoxOption = {
  id: string;
  name_en: string;
  name_ar: string;
  description_en: string | null;
  description_ar: string | null;
  capacity_kg: number;
  max_varieties: number;
  image: string | null;
  price: number;
};

/** One line in the browser cart. box: gift box number (items inside a box) */
export type CartItem = { product_id: string; qty: number; box?: number };
export type CartBox = { box: number; option_id: string; card: boolean; message: string };

export const WEIGHT_PRESETS = [0.25, 0.5, 1, 2, 3, 4, 5];
export const fmtWeight = (kg: number, ar: boolean) => (kg < 1 ? `${Math.round(kg * 1000)} ${ar ? "غ" : "g"}` : `${+kg.toFixed(3)} ${ar ? "كغ" : "kg"}`);
