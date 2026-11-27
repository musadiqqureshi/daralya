"use client";
import { useState } from "react";
import { Award, Loader2, Save } from "lucide-react";
import { nativeSelect } from "@/components/erp/field";
import { Section } from "@/components/erp/section";
import { useServerAction } from "@/components/erp/use-server-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/client";
import { adjustPoints, setTier } from "../loyalty-actions";

/** Points balance, membership tier (automatic by spend or set by hand) and manual point adjustments. */
export function LoyaltyCard({ id, points, tier, override, canManage, history }: { id: string; points: number; tier: string; override: string | null; canManage: boolean; history: { points: number; kind: string; note: string | null; created_at: string }[] }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [t, setT] = useState(override ?? "");
  const [pts, setPts] = useState("");
  const [note, setNote] = useState("");
  const a = useServerAction();
  const b = useServerAction();
  const label: Record<string, string> = { standard: ar ? "عادي" : "Standard", silver: ar ? "فضي" : "Silver", gold: ar ? "ذهبي" : "Gold", vip: "VIP" };
  return (
    <Section title={ar ? "الولاء والعضوية" : "Loyalty & membership"}>
      <div className="flex flex-wrap items-center gap-6">
        <p className="flex items-center gap-2 text-lg font-semibold"><Award className="size-5 text-gold-600" />{label[tier] ?? tier}</p>
        <p className="text-lg font-semibold tabular-nums">{points} <span className="text-sm font-normal text-muted-foreground">{ar ? "نقطة" : "points"}</span></p>
      </div>
      {canManage && (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex gap-2">
            <select aria-label={ar ? "الفئة" : "Tier"} className={nativeSelect} value={t} onChange={(e) => setT(e.target.value)}>
              <option value="">{ar ? "تلقائي حسب الإنفاق" : "Automatic (by spend)"}</option>
              {["standard", "silver", "gold", "vip"].map((k) => <option key={k} value={k}>{label[k]}</option>)}
            </select>
            <Button variant="outline" disabled={a.pending} onClick={() => a.run(() => setTier(id, t || null))}>{a.pending ? <Loader2 className="animate-spin" /> : <Save />}</Button>
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              b.run(() => adjustPoints(id, Math.trunc(Number(pts)), note), { onSuccess: () => { setPts(""); setNote(""); } });
            }}
          >
            <Input aria-label={ar ? "النقاط (+/−)" : "Points (+/−)"} placeholder="+100 / −50" inputMode="numeric" className="w-28" value={pts} onChange={(e) => setPts(e.target.value)} />
            <Input aria-label={ar ? "السبب" : "Reason"} placeholder={ar ? "السبب" : "Reason"} value={note} onChange={(e) => setNote(e.target.value)} />
            <Button type="submit" variant="outline" disabled={b.pending || !Number(pts) || note.trim().length < 3}>{b.pending ? <Loader2 className="animate-spin" /> : <Save />}</Button>
          </form>
          {(a.error || b.error) && <p className="text-sm text-destructive md:col-span-2">{a.error ?? b.error}</p>}
        </div>
      )}
      {history.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm">
          {history.map((h, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span className="text-muted-foreground">{new Date(h.created_at).toLocaleDateString(ar ? "ar-SA" : "en-GB")} · {h.note ?? h.kind}</span>
              <span className={h.points > 0 ? "font-semibold text-palm-700 tabular-nums" : "font-semibold text-destructive tabular-nums"}>{h.points > 0 ? "+" : ""}{h.points}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
