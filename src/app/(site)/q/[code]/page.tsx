import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, CalendarDays, MapPin, Package, Snowflake } from "lucide-react";
import { getLocale } from "@/lib/i18n/server";
import { createPublicClient } from "@/lib/supabase/public";

export const metadata: Metadata = { title: "Product information", robots: { index: false, follow: true } };
export const revalidate = 300;

type Batch = {
  public_code: string; batch_no: string; slug: string; name_en: string; name_ar: string; variety: string; grade: string | null; origin: string | null; farm: string | null;
  harvest_season: string | null; received_date: string; packing_date: string | null; expiry_date: string | null; quality_status: string; is_prepacked: boolean; storage_info: string; last_check: string | null;
};

/** What the QR on each pack opens: verified variety, origin, batch, packing and storage guidance. */
export default async function BatchInfo(props: PageProps<"/q/[code]">) {
  const { code } = await props.params;
  if (!/^[a-z0-9]{6,20}$/i.test(code)) notFound();
  const sb = createPublicClient();
  const { data } = sb ? await sb.from("v_public_batches").select("*").eq("public_code", code).maybeSingle() : { data: null };
  if (!data) notFound();
  const b = data as Batch;
  const ar = (await getLocale()) === "ar";
  const date = (d: string | null) => (d ? new Date(d).toLocaleDateString(ar ? "ar-SA" : "en-GB", { day: "numeric", month: "long", year: "numeric" }) : "—");
  const ok = b.quality_status === "passed";
  const rows: [React.ComponentType<{ className?: string }>, string, string | null][] = [
    [Package, ar ? "رقم الدفعة" : "Batch", b.batch_no],
    [MapPin, ar ? "المصدر" : "Origin", [b.origin, b.farm].filter(Boolean).join(" · ") || null],
    [CalendarDays, ar ? "الموسم" : "Season", b.harvest_season],
    [CalendarDays, ar ? "تاريخ الاستلام" : "Received", date(b.received_date)],
    [CalendarDays, ar ? "تاريخ التعبئة" : "Packed", b.packing_date ? date(b.packing_date) : null],
    [CalendarDays, ar ? "يفضل استهلاكه قبل" : "Best before", b.expiry_date ? date(b.expiry_date) : null],
  ];
  return (
    <section className="container-site max-w-2xl pt-32 pb-20">
      <div className="rounded-[1.75rem] border border-palm-900/10 bg-white/80 p-7 shadow-sm">
        <p className="text-sm font-semibold tracking-wide text-gold-700 uppercase rtl:normal-case">{b.variety}{b.grade ? ` · ${b.grade}` : ""}</p>
        <h1 className="font-display mt-1 text-5xl font-semibold text-palm-900">{ar ? b.name_ar : b.name_en}</h1>
        <p className={ok ? "mt-4 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-800" : "mt-4 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-900"}>
          <BadgeCheck className="size-4" />
          {ok ? (ar ? "دفعة موثقة من دار العالية للتمور" : "Verified batch from Dar Al-Aaliya Dates") : ar ? "هذه الدفعة قيد المراجعة" : "This batch is under review"}
        </p>
        <dl className="mt-6 divide-y divide-palm-900/10 border-y border-palm-900/10">
          {rows.filter(([, , v]) => v).map(([Icon, k, v]) => (
            <div key={k} className="flex items-center gap-3 py-3">
              <Icon className="size-4 shrink-0 text-gold-700" />
              <dt className="w-36 shrink-0 text-muted-foreground">{k}</dt>
              <dd className="font-medium text-palm-900" dir={k === "Batch" || k === "رقم الدفعة" ? "ltr" : undefined}>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex gap-3 rounded-2xl bg-palm-50 p-4">
          <Snowflake className="mt-0.5 size-5 shrink-0 text-palm-700" />
          <div>
            <p className="font-semibold text-palm-900">{ar ? "التخزين" : "Storage"}</p>
            <p className="text-sm text-foreground/80">{ar && b.storage_info.startsWith("Keep in") ? "احفظه في وعاء محكم في مكان بارد وجاف. يبقى طرياً لأشهر في الثلاجة، ويمكن تجميده حتى سنة." : b.storage_info}</p>
          </div>
        </div>
        <Link href={`/portfolio/${b.slug}`} className="mt-6 inline-flex h-11 items-center rounded-full bg-palm-800 px-6 font-semibold text-cream hover:bg-palm-700">{ar ? "اطلب المزيد" : "Order more"}</Link>
      </div>
    </section>
  );
}
