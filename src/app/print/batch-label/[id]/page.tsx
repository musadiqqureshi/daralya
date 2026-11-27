import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { qrSvg } from "@/lib/erp/qr";
import { SITE_URL } from "@/lib/site/seo";
import { createClient } from "@/lib/supabase/server";
import { PrintToolbar } from "../../print-toolbar";

/** Pack label: product, batch, dates and the QR to the public product information page. */
export default async function BatchLabel(props: PageProps<"/print/batch-label/[id]">) {
  const session = await getSession();
  if (!session) redirect("/erp/login");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const copies = Math.min(Math.max(Number(sp.copies) || 12, 1), 200);
  const sb = await createClient();
  const { data: b } = await sb.from("stock_batches").select("batch_no, public_code, packing_date, expiry_date, origin, products(name_en, name_ar, variety)").eq("id", id).maybeSingle();
  if (!b) notFound();
  const p = b.products as unknown as { name_en: string; name_ar: string; variety: string };
  const svg = await qrSvg(`${SITE_URL}/q/${b.public_code}`, 84);
  return (
    <>
      <PrintToolbar />
      <style>{"@page { size: A4; margin: 8mm; }"}</style>
      <div className="mx-auto grid w-[194mm] grid-cols-3 gap-[3mm] bg-white print:w-auto">
        {Array.from({ length: copies }, (_, i) => (
          <div key={i} className="flex items-center gap-2 rounded border border-[#e6dfd0] p-2 text-[9.5px] leading-tight text-[#1f2420]">
            <span className="shrink-0" dangerouslySetInnerHTML={{ __html: svg }} />
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#173d32]">{p.name_en}</p>
              <p className="font-bold text-[#173d32]" dir="rtl">{p.name_ar}</p>
              <p>Batch {b.batch_no}</p>
              {b.origin && <p>{b.origin}</p>}
              {b.packing_date && <p>Packed {b.packing_date}</p>}
              {b.expiry_date && <p>Best before {b.expiry_date}</p>}
              <p className="text-[#6b6a62]">Scan for details · امسح للتفاصيل</p>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
