"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Copy, ExternalLink, ImageIcon, Loader2, Pencil, Plus, Save, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/erp/field";
import { Section } from "@/components/erp/section";
import { useServerAction } from "@/components/erp/use-server-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { removeGrade, reorderGrades, saveGrade, saveVariety } from "./actions";

export type VarietyRow = {
  id: string; slug: string; name_en: string; name_ar: string; name_ur: string | null; description_en: string | null; description_ar: string | null;
  origin_en: string | null; origin_ar: string | null; is_published: boolean; sort_order: number; default_grade_id: string | null;
};
export type GradeRow = {
  id: string; catalog_id: string; sku: string; slug: string; grade_name_en: string | null; grade_name_ar: string | null; grade_description_en: string | null;
  grade_description_ar: string | null; grade_image: string | null; grade_sort: number; selling_price: number; is_online: boolean; is_sold_out: boolean; images: number;
};
type GForm = { id?: string; name_en: string; name_ar: string; description_en: string; description_ar: string; price: string; active: boolean; sold_out: boolean };
const blankV = { name_en: "", name_ar: "", name_ur: "", slug: "", description_en: "", description_ar: "", origin_en: "", origin_ar: "", is_published: false, sort_order: 0 };

export function CatalogEditor({ varieties, grades, canEdit }: { varieties: VarietyRow[]; grades: GradeRow[]; canEdit: boolean }) {
  const { locale, dict } = useI18n();
  const ar = locale === "ar";
  const [sel, setSel] = useState<string | null>(varieties[0]?.id ?? null);
  const [vForm, setVForm] = useState<(typeof blankV & { id?: string }) | null>(null);
  const [gForm, setGForm] = useState<GForm | null>(null);
  const act = useServerAction();
  const v = varieties.find((x) => x.id === sel) ?? null;
  const vGrades = useMemo(() => grades.filter((g) => g.catalog_id === sel).sort((a, b) => a.grade_sort - b.grade_sort), [grades, sel]);
  const L = ar
    ? { varieties: "الأصناف", newVariety: "صنف جديد", grades: "الدرجات", addGrade: "إضافة درجة", price: "السعر / كغ", live: "معروض", hidden: "مخفي", soldOut: "نفد", def: "افتراضي", published: "منشور في المتجر", draft: "غير منشور", view: "عرض في المتجر", images: "الصور", none: "لم تُضف درجات بعد.", template: "يُنشأ الصنف الجديد بأربع درجات افتراضية (عادي، كلاسيك، ممتاز، ملكي) مخفية حتى تحدد أسعارها." }
    : { varieties: "Varieties", newVariety: "New variety", grades: "Grades", addGrade: "Add grade", price: "Price / kg", live: "Live", hidden: "Hidden", soldOut: "Sold out", def: "Default", published: "Published in shop", draft: "Not published", view: "View in shop", images: "Photos", none: "No grades yet.", template: "A new variety starts with four grades (Standard, Classic, Premium, Royal), hidden until you price them." };

  const editVariety = (x: VarietyRow | null) =>
    setVForm(x ? { id: x.id, name_en: x.name_en, name_ar: x.name_ar, name_ur: x.name_ur ?? "", slug: x.slug, description_en: x.description_en ?? "", description_ar: x.description_ar ?? "", origin_en: x.origin_en ?? "", origin_ar: x.origin_ar ?? "", is_published: x.is_published, sort_order: x.sort_order } : { ...blankV });
  const editGrade = (g: GradeRow | null, copy = false) =>
    setGForm(
      g
        ? { id: copy ? undefined : g.id, name_en: copy ? `${g.grade_name_en ?? ""} (copy)` : g.grade_name_en ?? "", name_ar: g.grade_name_ar ?? "", description_en: g.grade_description_en ?? "", description_ar: g.grade_description_ar ?? "", price: String(g.selling_price), active: copy ? false : g.is_online, sold_out: g.is_sold_out }
        : { name_en: "", name_ar: "", description_en: "", description_ar: "", price: "", active: false, sold_out: false },
    );
  const quick = (g: GradeRow, patch: Partial<GForm>) =>
    act.run(() =>
      saveGrade({ id: g.id, catalog_id: g.catalog_id, name_en: g.grade_name_en ?? "Standard", name_ar: g.grade_name_ar ?? "", description_en: g.grade_description_en, description_ar: g.grade_description_ar, price: g.selling_price, active: g.is_online, sold_out: g.is_sold_out, ...(patch.active !== undefined ? { active: patch.active } : {}), ...(patch.sold_out !== undefined ? { sold_out: patch.sold_out } : {}) }),
    );
  const move = (i: number, d: -1 | 1) => {
    const ids = vGrades.map((g) => g.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    act.run(() => reorderGrades(sel!, ids));
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[18rem_1fr]">
      <Section title={L.varieties} actions={canEdit && <Button size="sm" onClick={() => editVariety(null)}><Plus />{L.newVariety}</Button>}>
        <ul className="-mx-2 space-y-0.5">
          {varieties.map((x) => {
            const n = grades.filter((g) => g.catalog_id === x.id);
            return (
              <li key={x.id}>
                <button type="button" onClick={() => setSel(x.id)} className={cn("flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-start text-sm", sel === x.id ? "bg-palm-50 font-semibold text-palm-900" : "hover:bg-muted")}>
                  <span className="truncate">{ar ? x.name_ar : x.name_en}</span>
                  <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                    {n.filter((g) => g.is_online).length}/{n.length}
                    <span className={cn("size-2 rounded-full", x.is_published ? "bg-emerald-500" : "bg-muted-foreground/40")} aria-label={x.is_published ? L.published : L.draft} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Section>

      {v ? (
        <div className="space-y-6">
          <Section
            title={`${ar ? v.name_ar : v.name_en} · ${ar ? v.name_en : v.name_ar}`}
            description={`${v.is_published ? L.published : L.draft} · /shop/${v.slug}`}
            actions={
              <div className="flex gap-2">
                <Button asChild size="sm" variant="outline"><Link href={`/shop/${v.slug}`} target="_blank"><ExternalLink />{L.view}</Link></Button>
                {canEdit && <Button size="sm" variant="outline" onClick={() => editVariety(v)}><Pencil />{dict.common.edit}</Button>}
              </div>
            }
          >
            {(ar ? v.description_ar : v.description_en) && <p className="text-sm text-muted-foreground">{ar ? v.description_ar : v.description_en}</p>}
          </Section>

          <Section title={L.grades} description={L.template} actions={canEdit && <Button size="sm" onClick={() => editGrade(null)}><Plus />{L.addGrade}</Button>}>
            {vGrades.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr>
                      <th className="py-2 text-start font-medium">#</th>
                      <th className="py-2 text-start font-medium">{dict.common.name}</th>
                      <th className="py-2 text-end font-medium">{L.price}</th>
                      <th className="py-2 text-center font-medium">{L.live}</th>
                      <th className="py-2 text-center font-medium">{L.soldOut}</th>
                      <th className="py-2 text-center font-medium">{L.def}</th>
                      <th className="py-2 text-center font-medium">{L.images}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {vGrades.map((g, i) => (
                      <tr key={g.id} className={cn(!g.is_online && "text-muted-foreground")}>
                        <td className="py-2 pe-2">
                          {canEdit && (
                            <span className="flex flex-col">
                              <button type="button" aria-label="Up" disabled={i === 0 || act.pending} onClick={() => move(i, -1)} className="disabled:opacity-30"><ArrowUp className="size-3.5" /></button>
                              <button type="button" aria-label="Down" disabled={i === vGrades.length - 1 || act.pending} onClick={() => move(i, 1)} className="disabled:opacity-30"><ArrowDown className="size-3.5" /></button>
                            </span>
                          )}
                        </td>
                        <td className="py-2 pe-3">
                          <p className="font-medium text-foreground">{ar ? g.grade_name_ar || g.grade_name_en : g.grade_name_en} <span className="text-muted-foreground">· {ar ? g.grade_name_en : g.grade_name_ar}</span></p>
                          <p className="font-mono text-xs text-muted-foreground">{g.sku}</p>
                        </td>
                        <td className="py-2 pe-3 text-end font-semibold tabular-nums">{g.selling_price ? g.selling_price.toFixed(2) : "—"}</td>
                        <td className="py-2 text-center"><Switch disabled={!canEdit || act.pending || (!g.is_online && !g.selling_price)} checked={g.is_online} onCheckedChange={(c) => quick(g, { active: c })} aria-label={L.live} /></td>
                        <td className="py-2 text-center"><Switch disabled={!canEdit || act.pending} checked={g.is_sold_out} onCheckedChange={(c) => quick(g, { sold_out: c })} aria-label={L.soldOut} /></td>
                        <td className="py-2 text-center">
                          <button type="button" disabled={!canEdit || act.pending} aria-label={L.def} aria-pressed={v.default_grade_id === g.id} onClick={() => act.run(() => saveVariety({ ...varietyPayload(v), default_grade_id: v.default_grade_id === g.id ? "" : g.id }))}>
                            <Star className={cn("size-4", v.default_grade_id === g.id ? "fill-gold-500 text-gold-500" : "text-muted-foreground/50")} />
                          </button>
                        </td>
                        <td className="py-2 text-center">
                          <Link href={`/erp/products/${g.id}`} className="inline-flex items-center gap-1 text-xs hover:underline"><ImageIcon className="size-3.5" />{g.images}</Link>
                        </td>
                        <td className="py-2 text-end whitespace-nowrap">
                          {canEdit && (
                            <>
                              <Button size="icon" variant="ghost" aria-label={dict.common.edit} onClick={() => editGrade(g)}><Pencil /></Button>
                              <Button size="icon" variant="ghost" aria-label="Duplicate" onClick={() => editGrade(g, true)}><Copy /></Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label={dict.common.delete}
                                onClick={() => {
                                  if (!confirm(ar ? "حذف هذه الدرجة؟ إن كانت مستخدمة في طلبات سابقة ستُخفى فقط." : "Remove this grade? If it was ever sold it is hidden instead, and past orders keep it.")) return;
                                  act.run(() => removeGrade(g.id), { onSuccess: (r) => toast.success(r === "deleted" ? (ar ? "حُذفت الدرجة" : "Grade deleted") : ar ? "أُخفيت الدرجة (لها سجل مبيعات)" : "Grade hidden (it has sales history)") });
                                }}
                              >
                                <Trash2 />
                              </Button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{L.none}</p>
            )}
            {act.error && <p role="alert" className="mt-3 text-sm text-destructive">{act.error}</p>}
          </Section>
        </div>
      ) : (
        <Section><p className="text-sm text-muted-foreground">{L.none}</p></Section>
      )}

      {/* variety editor */}
      <Dialog open={Boolean(vForm)} onOpenChange={(o) => !o && setVForm(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{vForm?.id ? dict.common.edit : L.newVariety}</DialogTitle></DialogHeader>
          {vForm && (
            <form
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                act.run(() => saveVariety({ ...vForm, default_grade_id: undefined }), { onSuccess: (id) => { setVForm(null); if (id) setSel(id); } });
              }}
            >
              <Field label={ar ? "الاسم (إنجليزي)" : "Name (English)"} htmlFor="v-ne" required><Input id="v-ne" required value={vForm.name_en} onChange={(e) => setVForm({ ...vForm, name_en: e.target.value })} placeholder="Ajwa" /></Field>
              <Field label={ar ? "الاسم (عربي)" : "Name (Arabic)"} htmlFor="v-na" required><Input id="v-na" required dir="rtl" value={vForm.name_ar} onChange={(e) => setVForm({ ...vForm, name_ar: e.target.value })} placeholder="عجوة" /></Field>
              <Field label={ar ? "الاسم (أردو، اختياري)" : "Name (Urdu, optional)"} htmlFor="v-nu"><Input id="v-nu" dir="rtl" value={vForm.name_ur} onChange={(e) => setVForm({ ...vForm, name_ur: e.target.value })} /></Field>
              <Field label={ar ? "الرابط" : "URL slug"} htmlFor="v-sl" hint={`/shop/${vForm.slug || "…"}`}><Input id="v-sl" dir="ltr" value={vForm.slug} onChange={(e) => setVForm({ ...vForm, slug: e.target.value.toLowerCase() })} placeholder="ajwa" /></Field>
              <Field label={ar ? "الوصف (إنجليزي)" : "Description (English)"} htmlFor="v-de" className="sm:col-span-2"><Textarea id="v-de" rows={3} value={vForm.description_en} onChange={(e) => setVForm({ ...vForm, description_en: e.target.value })} /></Field>
              <Field label={ar ? "الوصف (عربي)" : "Description (Arabic)"} htmlFor="v-da" className="sm:col-span-2"><Textarea id="v-da" rows={3} dir="rtl" value={vForm.description_ar} onChange={(e) => setVForm({ ...vForm, description_ar: e.target.value })} /></Field>
              <Field label={ar ? "المنشأ / منطقة الزراعة (إنجليزي)" : "Origin / growing area (English)"} htmlFor="v-oe"><Input id="v-oe" value={vForm.origin_en} onChange={(e) => setVForm({ ...vForm, origin_en: e.target.value })} placeholder="Madinah — Al-Awali" /></Field>
              <Field label={ar ? "المنشأ (عربي)" : "Origin (Arabic)"} htmlFor="v-oa"><Input id="v-oa" dir="rtl" value={vForm.origin_ar} onChange={(e) => setVForm({ ...vForm, origin_ar: e.target.value })} /></Field>
              <Field label={ar ? "الترتيب" : "Display order"} htmlFor="v-so"><Input id="v-so" type="number" min="0" value={vForm.sort_order} onChange={(e) => setVForm({ ...vForm, sort_order: Number(e.target.value) || 0 })} /></Field>
              <label className="flex items-center gap-3 self-end pb-2 text-sm"><Switch checked={vForm.is_published} onCheckedChange={(c) => setVForm({ ...vForm, is_published: c })} />{L.published}</label>
              <div className="flex justify-end sm:col-span-2">
                <Button type="submit" disabled={act.pending}>{act.pending ? <Loader2 className="animate-spin" /> : <Save />}{dict.common.save}</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* grade editor */}
      <Dialog open={Boolean(gForm)} onOpenChange={(o) => !o && setGForm(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader><DialogTitle>{gForm?.id ? dict.common.edit : L.addGrade}</DialogTitle></DialogHeader>
          {gForm && sel && (
            <form
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                act.run(() => saveGrade({ ...gForm, catalog_id: sel, price: Number(gForm.price) || 0 }), { onSuccess: () => setGForm(null) });
              }}
            >
              <Field label={ar ? "اسم الدرجة (إنجليزي)" : "Grade name (English)"} htmlFor="g-ne" required><Input id="g-ne" required value={gForm.name_en} onChange={(e) => setGForm({ ...gForm, name_en: e.target.value })} placeholder="Premium" /></Field>
              <Field label={ar ? "اسم الدرجة (عربي)" : "Grade name (Arabic)"} htmlFor="g-na"><Input id="g-na" dir="rtl" value={gForm.name_ar} onChange={(e) => setGForm({ ...gForm, name_ar: e.target.value })} placeholder="ممتاز" /></Field>
              <Field label={ar ? "وصف قصير (إنجليزي)" : "Short description (English)"} htmlFor="g-de"><Input id="g-de" value={gForm.description_en} onChange={(e) => setGForm({ ...gForm, description_en: e.target.value })} /></Field>
              <Field label={ar ? "وصف قصير (عربي)" : "Short description (Arabic)"} htmlFor="g-da"><Input id="g-da" dir="rtl" value={gForm.description_ar} onChange={(e) => setGForm({ ...gForm, description_ar: e.target.value })} /></Field>
              <Field label={`${L.price} (SAR)`} htmlFor="g-pr" required><Input id="g-pr" type="number" min="0" step="0.01" inputMode="decimal" value={gForm.price} onChange={(e) => setGForm({ ...gForm, price: e.target.value })} /></Field>
              <div className="flex flex-col justify-end gap-2 pb-1">
                <label className="flex items-center gap-3 text-sm"><Switch checked={gForm.active} onCheckedChange={(c) => setGForm({ ...gForm, active: c })} />{L.live}</label>
                <label className="flex items-center gap-3 text-sm"><Switch checked={gForm.sold_out} onCheckedChange={(c) => setGForm({ ...gForm, sold_out: c })} />{L.soldOut}</label>
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">{ar ? "صورة الدرجة: من «الصور» في صفحة المنتج بعد الحفظ." : "Grade photo: add it under Photos on the product page after saving."}</p>
              {act.error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{act.error}</p>}
              <div className="flex justify-end sm:col-span-2">
                <Button type="submit" disabled={act.pending}>{act.pending ? <Loader2 className="animate-spin" /> : <Save />}{dict.common.save}</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function varietyPayload(v: VarietyRow) {
  return { id: v.id, slug: v.slug, name_en: v.name_en, name_ar: v.name_ar, name_ur: v.name_ur, description_en: v.description_en, description_ar: v.description_ar, origin_en: v.origin_en, origin_ar: v.origin_ar, is_published: v.is_published, sort_order: v.sort_order };
}
