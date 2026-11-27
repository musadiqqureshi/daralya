import Link from "next/link";
import { AlertTriangle, ShoppingCart } from "lucide-react";
import { NoAccess } from "@/components/erp/no-access";
import { PageHeader } from "@/components/erp/page-header";
import { Button } from "@/components/ui/button";
import { requireSession } from "@/lib/auth";
import { fmtMoney, fmtNumber } from "@/lib/i18n/format";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

type F = { product_id: string; sku: string; name_en: string; name_ar: string; unit: string; on_hand: number; min_stock: number; sold_30: number; sold_90: number; sold_ly_next_30: number; daily_rate: number; days_cover: number | null; suggested_qty: number; below_min: boolean; last_supplier_id: string | null; last_supplier: string | null; last_cost: number | null };
type A = { batch_id: string; batch_no: string; name_en: string; name_ar: string; expiry_date: string; days_left: number; qty: number; quality_status: string };

export default async function ReorderPage() {
  const session = await requireSession();
  if (!session.canAny("inventory.view", "purchases.view")) return <NoAccess />;
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const ar = locale === "ar";
  const sb = await createClient();
  const [{ data: rows }, { data: alerts }, { data: st }] = await Promise.all([
    sb.rpc("reorder_forecast"),
    sb.rpc("shelf_life_alerts"),
    sb.from("settings").select("reorder_lead_days, reorder_cover_days, expiry_alert_days, stock_picking").eq("id", 1).single(),
  ]);
  const list = (rows ?? []) as F[];
  const exp = (alerts ?? []) as A[];
  const n = (v: number, d = 3) => fmtNumber(Number(v), locale, d);
  return (
    <>
      <PageHeader
        title={dict.erp.nav.reorder}
        description={
          ar
            ? `المعدل اليومي = آخر 30 يوماً ممزوجة بنفس الفترة من العام الماضي (المواسم ورمضان). الكمية المقترحة تغطي ${st?.reorder_lead_days} يوم توريد + ${st?.reorder_cover_days} يوماً + الحد الأدنى. يعتمد المدير الشراء.`
            : `Daily rate = last 30 days blended with the same 30 days last year (seasons, Ramadan). Suggested quantity covers ${st?.reorder_lead_days} lead days + ${st?.reorder_cover_days} days + minimum stock. A manager approves every purchase.`
        }
        actions={session.can("purchases.create") && <Button asChild><Link href="/erp/purchases/new"><ShoppingCart />{ar ? "شراء جديد" : "New purchase"}</Link></Button>}
      />
      {exp.length > 0 && (
        <section className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4">
          <h2 className="mb-2 flex items-center gap-2 font-semibold text-amber-900"><AlertTriangle className="size-4" />{ar ? `صلاحية تنتهي خلال ${st?.expiry_alert_days} يوماً` : `Best-before within ${st?.expiry_alert_days} days`} · {st?.stock_picking?.toUpperCase()}</h2>
          <ul className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
            {exp.map((a) => (
              <li key={a.batch_id}>
                <Link href={`/erp/batches/${a.batch_id}`} className="font-mono text-xs underline">{a.batch_no}</Link> · {ar ? a.name_ar : a.name_en} · {n(a.qty)} · <strong className={a.days_left < 0 ? "text-destructive" : ""}>{a.days_left < 0 ? (ar ? "منتهي" : "expired") : `${a.days_left} ${ar ? "يوم" : "days"}`}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              {[dict.erp.fields.product, ar ? "المتوفر" : "On hand", ar ? "الحد الأدنى" : "Min", ar ? "مبيعات 30 يوم" : "Sold 30d", ar ? "مبيعات 90 يوم" : "Sold 90d", ar ? "العام الماضي (30 يوم القادمة)" : "Last year, next 30d", ar ? "يومياً" : "Per day", ar ? "يكفي (أيام)" : "Days cover", ar ? "المقترح" : "Suggested", ar ? "آخر مورد" : "Last supplier"].map((h) => (
                <th key={h} className="px-3 py-2 text-start font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.map((r) => (
              <tr key={r.product_id} className={cn(r.below_min && "bg-red-50/60")}>
                <td className="px-3 py-2"><Link href={`/erp/products/${r.product_id}`} className="font-medium hover:underline">{ar ? r.name_ar : r.name_en}</Link> <span className="font-mono text-xs text-muted-foreground">{r.sku}</span></td>
                <td className={cn("px-3 py-2 tabular-nums", r.below_min && "font-semibold text-destructive")}>{n(r.on_hand)}</td>
                <td className="px-3 py-2 tabular-nums">{n(r.min_stock)}</td>
                <td className="px-3 py-2 tabular-nums">{n(r.sold_30)}</td>
                <td className="px-3 py-2 tabular-nums">{n(r.sold_90)}</td>
                <td className="px-3 py-2 tabular-nums">{n(r.sold_ly_next_30)}</td>
                <td className="px-3 py-2 tabular-nums">{n(r.daily_rate, 2)}</td>
                <td className="px-3 py-2 tabular-nums">{r.days_cover === null ? "—" : n(r.days_cover, 0)}</td>
                <td className="px-3 py-2 font-semibold tabular-nums text-palm-800">{Number(r.suggested_qty) > 0 ? n(r.suggested_qty, 0) : "—"}</td>
                <td className="px-3 py-2">{r.last_supplier ?? "—"}{r.last_cost !== null && <span className="text-xs text-muted-foreground"> · {fmtMoney(Number(r.last_cost), locale)}</span>}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={10} className="px-3 py-10 text-center text-muted-foreground">{dict.common.empty}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
