"use server";
import { updateTag } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { callRpc } from "@/lib/erp/server";

const t = (max: number) => z.string().trim().max(max).nullable().optional();
const variety = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().trim().max(80).optional(),
  name_en: z.string().trim().min(1).max(120),
  name_ar: z.string().trim().min(1).max(120),
  name_ur: t(120),
  description_en: t(2000),
  description_ar: t(2000),
  origin_en: t(200),
  origin_ar: t(200),
  is_published: z.boolean(),
  sort_order: z.coerce.number().int().min(0).max(9999).optional(),
  default_grade_id: z.string().uuid().nullable().or(z.literal("")).optional(),
});
const refresh = <T,>(r: ActionResult<T>) => {
  if (r.ok) {
    updateTag("shop-data");
    updateTag("site-data");
  }
  return r;
};

export async function saveVariety(input: z.input<typeof variety>): Promise<ActionResult<string>> {
  const p = variety.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  return refresh(await callRpc<string>("catalog_variety_save", { p: p.data }, ["/erp/catalog"]));
}

const grade = z.object({
  id: z.string().uuid().optional(),
  catalog_id: z.string().uuid(),
  name_en: z.string().trim().min(1).max(60),
  name_ar: z.string().trim().max(60).optional(),
  description_en: t(500),
  description_ar: t(500),
  price: z.coerce.number().min(0).max(100000),
  image: t(500),
  sort: z.coerce.number().int().min(0).max(9999).optional(),
  active: z.boolean(),
  sold_out: z.boolean(),
});
export async function saveGrade(input: z.input<typeof grade>): Promise<ActionResult<string>> {
  const p = grade.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  return refresh(await callRpc<string>("catalog_grade_save", { p: p.data }, ["/erp/catalog"]));
}

export async function removeGrade(id: string): Promise<ActionResult<string>> {
  return refresh(await callRpc<string>("catalog_grade_remove", { p_id: id }, ["/erp/catalog"]));
}

export async function reorderGrades(catalogId: string, ids: string[]): Promise<ActionResult> {
  return refresh(await callRpc<undefined>("catalog_grades_reorder", { p_catalog: catalogId, p_ids: ids }, ["/erp/catalog"]));
}
