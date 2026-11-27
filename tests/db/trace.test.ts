import { beforeAll, describe, expect, it } from "vitest";
import { actAs, createDb, createUser, one, rpc, type Db } from "./harness";

let db: Db;
let owner: string;
const ids: Record<string, string> = {};
const q = async (sql: string, params: unknown[] = []) => (await db.query<{ id: string }>(sql, params)).rows[0]?.id;

beforeAll(async () => {
  db = await createDb();
  owner = await createUser(db, "owner", "owner");
  await actAs(db, owner);
  ids.store = (await q("insert into public.storages (name_en, name_ar) values ('Shop', 'المحل') returning id"))!;
  ids.supplier = (await q("insert into public.suppliers (name) values ('Awali Farm') returning id"))!;
  ids.cust = (await q("insert into public.customers (name) values ('Hotel') returning id"))!;
  ids.ajwa = (await q("insert into public.products (slug, name_en, name_ar, variety, unit, weight_kg, selling_price, min_stock) values ('ajwa', 'Ajwa', 'عجوة', 'Ajwa', 'kg', 1, 80, 5) returning id"))!;
  await rpc(db, "purchase_create", [{ supplier_id: ids.supplier, storage_id: ids.store, date: "2026-11-01", lines: [{ product_id: ids.ajwa, qty: 10, unit_price: 40 }] }]);
  await rpc(db, "purchase_create", [{ supplier_id: ids.supplier, storage_id: ids.store, date: "2026-11-10", lines: [{ product_id: ids.ajwa, qty: 10, unit_price: 45 }] }]);
  const b = (await db.query<{ id: string }>("select id from public.stock_batches order by received_date")).rows;
  ids.old = b[0].id;
  ids.new = b[1].id;
});

describe("traceability & FEFO", () => {
  it("records origin, packing and best-before, shown on the public QR view", async () => {
    await rpc(db, "batch_update_trace", [{ batch_id: ids.new, origin: "Madinah — Al-Awali", farm: "Al-Awali farm", packing_date: "2026-11-11", expiry_date: "2026-12-05" }]);
    const code = (await one<{ public_code: string }>(db, "select public_code from public.stock_batches where id = $1", [ids.new])).public_code;
    await db.exec("set role anon");
    const v = await one<{ origin: string; name_en: string }>(db, "select origin, name_en from public.v_public_batches where public_code = $1", [code]);
    await db.exec("reset role");
    expect(v).toEqual({ origin: "Madinah — Al-Awali", name_en: "Ajwa" });
  });

  it("sells the earliest best-before first (FEFO) and skips batches on hold", async () => {
    await rpc(db, "sale_create", [{ customer_id: ids.cust, storage_id: ids.store, lines: [{ product_id: ids.ajwa, qty: 2, unit_price: 80 }] }]);
    const m = await one<{ batch_id: string }>(db, "select batch_id from public.stock_movements where movement_type = 'sale' order by id desc limit 1");
    expect(m.batch_id).toBe(ids.new);
    await rpc(db, "quality_check_add", [{ batch_id: ids.new, result: "hold", notes: "Moisture high" }]);
    await rpc(db, "sale_create", [{ customer_id: ids.cust, storage_id: ids.store, lines: [{ product_id: ids.ajwa, qty: 1, unit_price: 80 }] }]);
    const m2 = await one<{ batch_id: string }>(db, "select batch_id from public.stock_movements where movement_type = 'sale' order by id desc limit 1");
    expect(m2.batch_id).toBe(ids.old);
  });

  it("flags short shelf life", async () => {
    await db.query("update public.stock_batches set expiry_date = current_date + 5 where id = $1", [ids.old]);
    const r = (await db.query<{ batch_id: string }>("select batch_id from public.shelf_life_alerts()")).rows.map((x) => x.batch_id);
    expect(r).toContain(ids.old);
  });

  it("suggests a reorder quantity from sales and min stock", async () => {
    const r = await one<{ suggested_qty: string; daily_rate: string }>(db, "select suggested_qty::text, daily_rate::text from public.reorder_forecast() where product_id = $1", [ids.ajwa]);
    expect(Number(r.daily_rate)).toBeCloseTo(0.1, 3); // 3 kg in 30 days
    // 0.1 × (7 + 30) + 5 − 17 → 0
    expect(Number(r.suggested_qty)).toBe(0);
  });

  it("reports staff performance and channels", async () => {
    const r = await one<{ invoices: string }>(db, "select invoices::text from public.report_staff(current_date - 1, current_date + 1)");
    expect(Number(r.invoices)).toBe(2);
    const c = await one<{ channel: string }>(db, "select channel from public.report_channels(current_date - 1, current_date + 1)");
    expect(c.channel).toBe("erp");
  });
});
