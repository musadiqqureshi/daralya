import { NoAccess } from "@/components/erp/no-access";
import { requireSession } from "@/lib/auth";
import { getRates } from "@/lib/erp/fx";
import { getCustomers, getDrivers, getMoneyAccounts, getPaymentMethods, getSettings, getStorages } from "@/lib/erp/lookups";
import { monthStart, todayRiyadh } from "@/lib/i18n/format";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { publicStorageUrl } from "@/lib/supabase/urls";
import { createClient } from "@/lib/supabase/server";
import { PosScreen, type PosProduct, type SavedCart } from "./pos-screen";

type OverviewRow = {
  product_id: string; sku: string; barcode: string | null; name_en: string; name_ar: string; variety: string; grade: string | null;
  unit: string; weight_kg: number; selling_price: number; wholesale_price: number | null; by_storage: Record<string, number> | null; image: string | null;
};

/** The salesman's counter: tap or scan products, check out, slip prints itself. */
export default async function PosPage() {
  const session = await requireSession();
  if (!session.can("sales.create")) return <NoAccess />;
  const locale = await getLocale();
  const ar = locale === "ar";
  const supabase = await createClient();
  const today = todayRiyadh();
  // "my" figures: RLS limits a salesman to his own invoices
  const mine = supabase.from("sales").select("total, returned_total, sale_date").eq("status", "posted").gte("sale_date", monthStart(today));
  const [{ data: overview }, customers, drivers, storages, accounts, methods, settings, fx, { data: month }, dict, { data: carts }] = await Promise.all([
    supabase.rpc("stock_overview"),
    getCustomers(),
    getDrivers(),
    getStorages(),
    getMoneyAccounts(),
    getPaymentMethods(),
    getSettings(),
    getRates(),
    session.can("sales.view_all") ? mine.eq("created_by", session.userId) : mine,
    getDictionary(locale),
    supabase.from("pos_carts").select("slot, status, customer_id, storage_id, data, saved_lines").eq("user_id", session.userId).order("slot"),
  ]);
  const { data: services } = await supabase.from("products").select("id").eq("is_service", true);
  const serviceIds = new Set((services ?? []).map((x) => x.id as string));
  const rows = (month ?? []) as { total: number; returned_total: number; sale_date: string }[];
  const net = (r: (typeof rows)[number]) => Number(r.total) - Number(r.returned_total);
  const todays = rows.filter((r) => r.sale_date === today);

  const products: PosProduct[] = ((overview ?? []) as OverviewRow[]).map((p) => ({
    id: p.product_id,
    sku: p.sku,
    barcode: p.barcode,
    name: ar ? p.name_ar : p.name_en,
    other: ar ? p.name_en : p.name_ar,
    variety: p.variety,
    grade: p.grade,
    unit: p.unit,
    weight_kg: Number(p.weight_kg) || 1,
    retail: Number(p.selling_price),
    wholesale: p.wholesale_price === null ? null : Number(p.wholesale_price),
    stock: p.by_storage ?? {},
    image: publicStorageUrl("products", p.image),
    service: serviceIds.has(p.product_id),
  }));
  const walkIn = customers.find((c) => /walk-in/i.test(c.name));

  return (
    <PosScreen
      products={products}
      customers={customers.map((c) => ({
        value: c.id,
        label: (ar ? c.name_ar || c.name : c.name) ?? "",
        sub: c.phone ?? c.code,
        keywords: [c.code, c.phone ?? "", c.name, c.name_ar ?? ""],
        email: c.email,
        driver_id: c.driver_id,
      }))}
      drivers={drivers.map((d) => ({
        value: d.id,
        label: (ar ? d.name_ar || d.name : d.name) ?? "",
        sub: `${dict.erp.driverKinds[d.kind as "driver"] ?? d.kind} · ${d.code}`,
        keywords: [d.code, d.name, d.name_ar ?? "", d.vehicle_no ?? ""],
        commission: d.commission_type,
      }))}
      defaultCustomer={walkIn?.id ?? null}
      storages={storages}
      accounts={accounts}
      methods={methods}
      vat={{ enabled: Boolean(settings?.vat_enabled), rate: Number(settings?.vat_rate ?? 15) }}
      loyalty={{ enabled: Boolean(settings?.loyalty_enabled), pointValue: Number(settings?.loyalty_point_value ?? 0), minRedeem: Number(settings?.loyalty_min_redeem ?? 0) }}
      rates={fx.rates}
      totals={{ today: todays.reduce((s, r) => s + net(r), 0), todayCount: todays.length, month: rows.reduce((s, r) => s + net(r), 0), monthCount: rows.length }}
      canCollect={session.canAny("payments.create", "sales.collect") && accounts.length > 0}
      savedCarts={(carts ?? []) as SavedCart[]}
      canOverridePrice={session.can("sales.price_override")}
      canDiscount={session.can("sales.discount")}
      canRemove={session.can("pos.remove_item")}
      canAddCustomer={session.can("customers.manage")}
    />
  );
}
