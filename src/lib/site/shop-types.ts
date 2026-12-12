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
  shop_custom_weight: boolean;
  shop_custom_min_kg: number;
  shop_custom_max_kg: number;
  shop_custom_step_kg: number;
  shop_max_boxes: number;
  shop_prices_include_vat: boolean;
  shop_shipping_box_kg: number;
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

/**
 * One line in the browser bag. A package line is grade (product_id) × package_kg × boxes;
 * a gift-box line carries qty (kg) and the gift box number. price is the price per kg the
 * shopper saw, re-checked by the server so a stale price is never charged silently.
 */
export type CartItem = { product_id: string; qty: number; box?: number; package_kg?: number; boxes?: number; price?: number };

export type ShopGrade = {
  id: string; slug: string; sku: string; name_en: string; name_ar: string; description_en: string | null; description_ar: string | null;
  price: number; unit: string; image: string | null; sold_out: boolean; available: number | null;
};
export type ShopVariety = {
  id: string; slug: string; name_en: string; name_ar: string; name_ur: string | null; description_en: string | null; description_ar: string | null;
  origin_en: string | null; origin_ar: string | null; sort_order: number; default_grade_id: string | null;
  grades: ShopGrade[]; images: { src: string; alt_en: string | null; alt_ar: string | null }[];
};
export type PackageRules = { presets: number[]; custom: boolean; min: number; max: number; step: number; maxBoxes: number };
export type DeliveryRule = { zone: "madinah" | "saudi" | "international"; min_kg: number; max_kg: number | null; fee: number | null; is_free: boolean; is_quote: boolean; label_en: string | null; label_ar: string | null };

/** validate a package weight against the presets and the custom-weight limits */
export function packageError(kg: number, r: PackageRules, ar: boolean): string | null {
  if (r.presets.includes(kg)) return null;
  if (!r.custom) return ar ? "اختر وزناً من الأوزان المتاحة." : "Choose one of the package weights.";
  if (!(kg >= r.min && kg <= r.max)) return ar ? `الوزن المخصص بين ${r.min} و${r.max} كغ.` : `Custom weight must be between ${r.min} and ${r.max} kg.`;
  if (Math.abs(kg / r.step - Math.round(kg / r.step)) > 1e-6) return ar ? `الوزن بزيادات ${r.step} كغ.` : `Custom weight goes in steps of ${r.step} kg.`;
  return null;
}
export type CartBox = { box: number; option_id: string; card: boolean; message: string };

export const WEIGHT_PRESETS = [0.25, 0.5, 1, 2, 3, 4, 5];
export const fmtWeight = (kg: number, ar: boolean) => (kg < 1 ? `${Math.round(kg * 1000)} ${ar ? "غ" : "g"}` : `${+kg.toFixed(3)} ${ar ? "كغ" : "kg"}`);
