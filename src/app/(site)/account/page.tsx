import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/site/page-header";
import { getLocale } from "@/lib/i18n/server";
import { myOrders } from "../shop/actions";
import { HistoryForm, SignOut } from "./history-form";

export const metadata: Metadata = { title: "My orders", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AccountPage(props: PageProps<"/account">) {
  const sp = await props.searchParams;
  const [locale, mine] = await Promise.all([getLocale(), myOrders()]);
  const ar = locale === "ar";
  const status: Record<string, string> = ar
    ? { pending: "تم الاستلام", confirmed: "تم التأكيد", packing: "جارٍ التجهيز", dispatched: "في الطريق", delivered: "تم التوصيل", cancelled: "ملغى" }
    : { pending: "Received", confirmed: "Confirmed", packing: "Packing", dispatched: "On the way", delivered: "Delivered", cancelled: "Cancelled" };
  return (
    <>
      <PageHeader eyebrow={ar ? "حسابي" : "My account"} title={ar ? "طلباتي" : "My orders"} />
      <section className="container-site max-w-3xl py-12">
        {sp.expired === "1" && <p className="mb-6 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{ar ? "انتهت صلاحية الرابط. اطلب رابطاً جديداً." : "That link has expired. Ask for a new one."}</p>}
        {mine ? (
          <>
            <div className="mb-6 flex items-center justify-between gap-3 text-sm text-muted-foreground">
              <span dir="ltr">{mine.email}</span>
              <SignOut />
            </div>
            {mine.orders.length ? (
              <ul className="divide-y divide-palm-900/10 rounded-2xl border border-palm-900/10 bg-white/70">
                {mine.orders.map((o) => (
                  <li key={o.order_no}>
                    <Link href={`/track?no=${encodeURIComponent(o.order_no)}&t=${o.token}`} className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-palm-50">
                      <span>
                        <span className="font-semibold text-palm-900" dir="ltr">{o.order_no}</span>
                        <span className="block text-sm text-muted-foreground">{new Date(o.created_at).toLocaleDateString(ar ? "ar-SA" : "en-GB")}</span>
                      </span>
                      <span className="text-end">
                        <span className="block font-semibold tabular-nums">{Number(o.total).toFixed(2)} {ar ? "ر.س" : "SAR"}</span>
                        <span className="text-sm text-gold-700">{status[o.status] ?? o.status}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">{ar ? "لا توجد طلبات بعد." : "No orders yet."}</p>
            )}
          </>
        ) : (
          <HistoryForm />
        )}
      </section>
    </>
  );
}
