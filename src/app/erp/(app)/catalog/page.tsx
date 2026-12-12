import { NoAccess } from "@/components/erp/no-access";
import { PageHeader } from "@/components/erp/page-header";
import { requireSession } from "@/lib/auth";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { CatalogEditor, type GradeRow, type VarietyRow } from "./catalog-editor";

export default async function CatalogPage() {
  const session = await requireSession();
  if (!session.canAny("products.manage", "products.view")) return <NoAccess />;
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const sb = await createClient();
  const [{ data: varieties }, { data: grades }] = await Promise.all([
    sb.from("catalog_varieties").select("*").order("sort_order").order("name_en"),
    sb.from("products").select("id, catalog_id, sku, slug, grade_name_en, grade_name_ar, grade_description_en, grade_description_ar, grade_image, grade_sort, selling_price, is_online, is_sold_out, product_images(src)").not("catalog_id", "is", null).eq("is_active", true).order("grade_sort"),
  ]);
  const ar = locale === "ar";
  return (
    <>
      <PageHeader
        title={dict.erp.nav.catalog}
        description={
          ar
            ? "أصناف التمور ودرجات كل صنف وأسعار الكيلو. لكل صنف عدد الدرجات الذي تريده. كل درجة منتج له مخزونه وتظهر في نقطة البيع."
            : "Date varieties, each with its own grades and price per kg. A variety can have any number of grades. Each grade is a product with its own stock, also sold at the counter."
        }
      />
      <CatalogEditor
        canEdit={session.can("products.manage")}
        varieties={(varieties ?? []) as VarietyRow[]}
        grades={((grades ?? []) as unknown as (GradeRow & { product_images: { src: string }[] })[]).map(({ product_images, ...g }) => ({ ...g, selling_price: Number(g.selling_price), images: product_images.length }))}
      />
    </>
  );
}
