"use client";
import Link from "next/link";
import { useState } from "react";
import { ClipboardCheck, Loader2, QrCode, Save } from "lucide-react";
import { Field, nativeSelect } from "@/components/erp/field";
import { Section } from "@/components/erp/section";
import { useServerAction } from "@/components/erp/use-server-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/lib/i18n/client";
import { fmtDateTime } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";
import { addQualityCheck, saveTrace } from "../actions";

export type QualityRow = { id: string; checked_at: string; result: string; moisture_pct: number | null; size_grade: string | null; notes: string | null };
type B = { id: string; origin: string | null; farm: string | null; harvest_season: string | null; packing_date: string | null; expiry_date: string | null; storage_info: string | null; quality_status: string; is_prepacked: boolean; public_code: string };

const tone: Record<string, string> = { passed: "bg-emerald-100 text-emerald-900", pending: "bg-amber-100 text-amber-900", hold: "bg-orange-100 text-orange-900", rejected: "bg-red-100 text-red-900" };

/** Origin, farm, packing & best-before, storage guidance and quality checks — what the pack QR shows. */
export function TraceForm({ batch, checks, canEdit }: { batch: B; checks: QualityRow[]; canEdit: boolean }) {
  const { locale, dict } = useI18n();
  const ar = locale === "ar";
  const [v, setV] = useState({ origin: batch.origin ?? "", farm: batch.farm ?? "", harvest_season: batch.harvest_season ?? "", packing_date: batch.packing_date ?? "", expiry_date: batch.expiry_date ?? "", storage_info: batch.storage_info ?? "", is_prepacked: batch.is_prepacked });
  const [qc, setQc] = useState({ result: "passed" as "passed" | "hold" | "rejected", moisture_pct: "", size_grade: "", notes: "" });
  const save = useServerAction();
  const add = useServerAction();
  const L = ar ? { passed: "مقبول", pending: "بانتظار الفحص", hold: "موقوف", rejected: "مرفوض" } : { passed: "Passed", pending: "Pending", hold: "On hold", rejected: "Rejected" };
  const t = (k: keyof typeof v, label: string, type = "text") => (
    <Field label={label} htmlFor={`tr-${k}`}>
      <Input id={`tr-${k}`} type={type} disabled={!canEdit} value={String(v[k])} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} />
    </Field>
  );
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <Section
        title={ar ? "المصدر والجودة" : "Origin & quality"}
        actions={
          <Button asChild size="sm" variant="outline">
            <Link href={`/print/batch-label/${batch.id}`} target="_blank"><QrCode />{ar ? "ملصق QR" : "QR label"}</Link>
          </Button>
        }
      >
        <p className="mb-4 flex items-center gap-2 text-sm">
          <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", tone[batch.quality_status])}>{L[batch.quality_status as keyof typeof L]}</span>
          <Link href={`/q/${batch.public_code}`} target="_blank" className="text-muted-foreground underline" dir="ltr">/q/{batch.public_code}</Link>
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {t("origin", ar ? "المصدر / المنطقة" : "Origin / region")}
          {t("farm", ar ? "المزرعة أو المورد" : "Farm or grower")}
          {t("harvest_season", ar ? "الموسم" : "Harvest season")}
          {t("packing_date", ar ? "تاريخ التعبئة" : "Packing date", "date")}
          {t("expiry_date", ar ? "يفضل استهلاكه قبل" : "Best before", "date")}
          <label className="flex items-center gap-3 self-end pb-2 text-sm"><Switch disabled={!canEdit} checked={v.is_prepacked} onCheckedChange={(c) => setV((x) => ({ ...x, is_prepacked: c }))} />{ar ? "معبأ مسبقاً (ليس سائباً)" : "Pre-packed (not loose)"}</label>
          <div className="sm:col-span-2">{t("storage_info", ar ? "إرشادات التخزين" : "Storage guidance")}</div>
        </div>
        {canEdit && (
          <div className="mt-4 flex items-center justify-end gap-3">
            {save.error && <p className="me-auto text-sm text-destructive">{save.error}</p>}
            <Button disabled={save.pending} onClick={() => save.run(() => saveTrace({ batch_id: batch.id, ...v }), { success: dict.erp.settings.saved })}>
              {save.pending ? <Loader2 className="animate-spin" /> : <Save />}
              {dict.common.save}
            </Button>
          </div>
        )}
      </Section>
      <Section title={ar ? "فحوص الجودة" : "Quality checks"}>
        {canEdit && (
          <form
            className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              add.run(() => addQualityCheck({ batch_id: batch.id, ...qc }), { onSuccess: () => setQc({ result: "passed", moisture_pct: "", size_grade: "", notes: "" }) });
            }}
          >
            <select aria-label={dict.common.status} className={nativeSelect} value={qc.result} onChange={(e) => setQc((x) => ({ ...x, result: e.target.value as "passed" }))}>
              <option value="passed">{L.passed}</option><option value="hold">{L.hold}</option><option value="rejected">{L.rejected}</option>
            </select>
            <Input aria-label="Moisture %" placeholder={ar ? "الرطوبة %" : "Moisture %"} inputMode="decimal" value={qc.moisture_pct} onChange={(e) => setQc((x) => ({ ...x, moisture_pct: e.target.value }))} />
            <Input aria-label="Size" placeholder={ar ? "الحجم / الدرجة" : "Size / grade"} value={qc.size_grade} onChange={(e) => setQc((x) => ({ ...x, size_grade: e.target.value }))} />
            <Input aria-label={dict.common.notes} placeholder={dict.common.notes} value={qc.notes} onChange={(e) => setQc((x) => ({ ...x, notes: e.target.value }))} />
            <Button type="submit" disabled={add.pending} className="sm:col-span-4 sm:justify-self-end">{add.pending ? <Loader2 className="animate-spin" /> : <ClipboardCheck />}{ar ? "تسجيل الفحص" : "Record check"}</Button>
            <p className="text-xs text-muted-foreground sm:col-span-4">{ar ? "الدفعات الموقوفة أو المرفوضة لا تُباع." : "Batches on hold or rejected are not picked for sale."}</p>
          </form>
        )}
        <ul className="divide-y text-sm">
          {checks.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", tone[c.result])}>{L[c.result as keyof typeof L]}</span>
              <span className="text-muted-foreground">{fmtDateTime(c.checked_at, locale)}</span>
              {c.moisture_pct !== null && <span>· {c.moisture_pct}%</span>}
              {c.size_grade && <span>· {c.size_grade}</span>}
              {c.notes && <span>· {c.notes}</span>}
            </li>
          ))}
          {!checks.length && <li className="py-4 text-muted-foreground">{dict.common.empty}</li>}
        </ul>
      </Section>
    </div>
  );
}
