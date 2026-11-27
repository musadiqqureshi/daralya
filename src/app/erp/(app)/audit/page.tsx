import { DateRangeFilter } from "@/components/erp/date-range-filter";
import { NoAccess } from "@/components/erp/no-access";
import { PageHeader } from "@/components/erp/page-header";
import { requireSession } from "@/lib/auth";
import { getStaffNames } from "@/lib/erp/lookups";
import { readRange } from "@/lib/erp/range";
import { addDays } from "@/lib/i18n/format";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { fmtDateTime } from "@/lib/i18n/format";
import { AuditTable, type AuditRow } from "./audit-table";

type ApprovalRow = { id: string; created_at: string; action: string; requested_by: string; approved_by: string; reason: string; old_value: unknown; new_value: unknown; invoice_no: string | null; reference: string | null; used_at: string | null };
const show = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

export default async function AuditPage(props: PageProps<"/erp/audit">) {
  const session = await requireSession();
  if (!session.canAny("audit.view", "sales.approve")) return <NoAccess />;
  const full = session.can("audit.view");
  const { from, to } = readRange(await props.searchParams, "today");
  const dict = await getDictionary();
  const locale = await getLocale();
  const supabase = await createClient();
  const [{ data: approvals }, { data }, names] = await Promise.all([
    supabase.from("approvals").select("id, created_at, action, requested_by, approved_by, reason, old_value, new_value, invoice_no, reference, used_at").gte("created_at", `${from}T00:00:00+03:00`).lt("created_at", `${addDays(to, 1)}T00:00:00+03:00`).order("created_at", { ascending: false }).limit(500),
    full ? supabase.from("audit_logs").select("id, at, user_id, action, table_name, record_id, reason, old_data, new_data").gte("at", `${from}T00:00:00+03:00`).lt("at", `${addDays(to, 1)}T00:00:00+03:00`).order("at", { ascending: false }).limit(2000) : Promise.resolve({ data: [] }),
    getStaffNames(),
  ]);
  const ar = dict.erp.pos;
  const nm = (id: string) => names[id] ?? id.slice(0, 8);
  const rows: AuditRow[] = ((data ?? []) as (Omit<AuditRow, "user"> & { user_id: string | null })[]).map((r) => ({ ...r, user: r.user_id ? names[r.user_id] ?? r.user_id.slice(0, 8) : "system" }));
  return (
    <>
      <PageHeader title={dict.erp.audit.title} description={dict.erp.audit.subtitle} actions={<DateRangeFilter from={from} to={to} />} />
      <section className="mb-8 rounded-2xl border bg-card">
        <h2 className="border-b px-4 py-3 font-semibold">{ar.approvalsLog}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-start text-xs text-muted-foreground">
              <tr>
                {[dict.common.date, dict.common.status, dict.erp.fields.invoiceNo, ar.approver, dict.common.name, dict.common.reason, "Old", "New"].map((h) => (
                  <th key={h} className="px-3 py-2 text-start font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {((approvals ?? []) as ApprovalRow[]).map((a) => (
                <tr key={a.id} className="align-top">
                  <td className="px-3 py-2 whitespace-nowrap">{fmtDateTime(a.created_at, locale)}</td>
                  <td className="px-3 py-2">{a.action}{a.used_at ? "" : " (unused)"}</td>
                  <td className="px-3 py-2" dir="ltr">{a.invoice_no ?? a.reference ?? "—"}</td>
                  <td className="px-3 py-2">{nm(a.approved_by)}</td>
                  <td className="px-3 py-2">{nm(a.requested_by)}</td>
                  <td className="px-3 py-2">{a.reason}</td>
                  <td className="max-w-64 truncate px-3 py-2 font-mono text-xs" title={show(a.old_value)}>{show(a.old_value)}</td>
                  <td className="max-w-64 truncate px-3 py-2 font-mono text-xs" title={show(a.new_value)}>{show(a.new_value)}</td>
                </tr>
              ))}
              {!approvals?.length && (
                <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">{dict.common.empty}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      {full && <AuditTable rows={rows} />}
    </>
  );
}
