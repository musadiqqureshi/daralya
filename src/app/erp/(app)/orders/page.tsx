import Link from "next/link";
import { NoAccess } from "@/components/erp/no-access";
import { PageHeader } from "@/components/erp/page-header";
import { requireSession } from "@/lib/auth";
import { fmtDateTime, fmtMoney } from "@/lib/i18n/format";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { ORDER_STATUS, orderTone } from "./status";

const FILTERS = ["open", "pending", "confirmed", "packing", "dispatched", "delivered", "cancelled", "all"] as const;

export default async function OrdersPage(props: PageProps<"/erp/orders">) {
  const session = await requireSession();
  if (!session.can("orders.view")) return <NoAccess />;
  const sp = await props.searchParams;
  const filter = (FILTERS as readonly string[]).includes(String(sp.status)) ? String(sp.status) : "open";
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const ar = locale === "ar";
  const L = ORDER_STATUS[locale];
  let q = (await createClient()).from("online_orders").select("id, order_no, created_at, status, customer_name, phone, fulfilment, payment_method, total, sale_id").order("created_at", { ascending: false }).limit(300);
  if (filter === "open") q = q.in("status", ["pending", "confirmed", "packing", "dispatched"]);
  else if (filter !== "all") q = q.eq("status", filter);
  const { data } = await q;
  const rows = (data ?? []) as { id: string; order_no: string; created_at: string; status: string; customer_name: string; phone: string; fulfilment: string; payment_method: string; total: number; sale_id: string | null }[];
  return (
    <>
      <PageHeader title={dict.erp.nav.orders} description={ar ? "طلبات المتجر الإلكتروني. التأكيد يحوّل الطلب إلى فاتورة ويخصم من نفس المخزون." : "Orders from the online shop. Confirming turns an order into an invoice from the same stock."} />
      <nav className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link key={f} href={`/erp/orders?status=${f}`} className={cn("rounded-full border px-3 py-1 text-sm", filter === f ? "border-palm-800 bg-palm-800 text-cream" : "bg-card hover:border-palm-700/50")}>
            {f === "open" ? (ar ? "المفتوحة" : "Open") : f === "all" ? (ar ? "الكل" : "All") : L[f as keyof typeof L]}
          </Link>
        ))}
      </nav>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              {[ar ? "الطلب" : "Order", dict.common.date, dict.erp.fields.customer, dict.common.phone, ar ? "التسليم" : "Fulfilment", ar ? "الدفع" : "Payment", dict.common.total, dict.common.status].map((h) => (
                <th key={h} className="px-3 py-2 text-start font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((o) => (
              <tr key={o.id} className="hover:bg-muted/30">
                <td className="px-3 py-2 font-semibold" dir="ltr"><Link href={`/erp/orders/${o.id}`} className="text-palm-800 hover:underline">{o.order_no}</Link></td>
                <td className="px-3 py-2 whitespace-nowrap">{fmtDateTime(o.created_at, locale)}</td>
                <td className="px-3 py-2">{o.customer_name}</td>
                <td className="px-3 py-2" dir="ltr">{o.phone}</td>
                <td className="px-3 py-2">{o.fulfilment === "delivery" ? (ar ? "توصيل" : "Delivery") : ar ? "استلام" : "Pickup"}</td>
                <td className="px-3 py-2">{o.payment_method === "cod" ? (ar ? "عند الاستلام" : "COD") : ar ? "تحويل" : "Bank transfer"}</td>
                <td className="px-3 py-2 tabular-nums" dir="ltr">{fmtMoney(Number(o.total), locale)}</td>
                <td className="px-3 py-2"><span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", orderTone[o.status])}>{L[o.status as keyof typeof L]}</span></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="px-3 py-10 text-center text-muted-foreground">{dict.common.empty}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
