import { beforeAll, describe, expect, it } from "vitest";
import { actAs, createDb, createUser, one, rpc, type Db } from "./harness";

let db: Db;
let owner: string, seller: string;
const ids: Record<string, string> = {};
const q = async (sql: string, params: unknown[] = []) => (await db.query<{ id: string }>(sql, params)).rows[0]?.id;
const fails = async (p: Promise<unknown>, msg: RegExp) => {
  await expect(p).rejects.toThrow(msg);
  await db.exec("rollback").catch(() => {});
};
type Grade = { id: string; name_en: string; price: number; sold_out: boolean };

beforeAll(async () => {
  db = await createDb();
  owner = await createUser(db, "owner", "owner");
  seller = await createUser(db, "sales", "seller");
  await actAs(db, owner);
  ids.store = (await q("insert into public.storages (name_en, name_ar) values ('Shop', 'المحل') returning id"))!;
  ids.supplier = (await q("insert into public.suppliers (name) values ('Farm') returning id"))!;
});

describe("varieties & grades", () => {
  it("a new variety gets the four-grade template, hidden until priced", async () => {
    ids.ajwa = await rpc<string>(db, "catalog_variety_save", [{ name_en: "Ajwa", name_ar: "عجوة", is_published: true }]);
    const g = await db.query<{ grade_name_en: string; is_online: boolean; selling_price: string }>("select grade_name_en, is_online, selling_price::text from public.products where catalog_id = $1 order by grade_sort", [ids.ajwa]);
    expect(g.rows.map((r) => r.grade_name_en)).toEqual(["Standard", "Classic", "Premium", "Royal"]);
    expect(g.rows.every((r) => !r.is_online)).toBe(true);
    await fails(rpc(db, "catalog_grade_save", [{ catalog_id: ids.ajwa, name_en: "Galaxy", price: 0, active: true }]), /price per kg/);
  });

  it("any number of grades per variety; rename, reorder, price, sold out", async () => {
    const rows = (await db.query<{ id: string }>("select id from public.products where catalog_id = $1 order by grade_sort", [ids.ajwa])).rows;
    await rpc(db, "catalog_grade_save", [{ id: rows[0].id, name_en: "A Grade", name_ar: "درجة أ", price: 60, active: true }]);
    await rpc(db, "catalog_grade_save", [{ id: rows[2].id, name_en: "Premium", price: 85, active: true }]);
    await rpc(db, "catalog_grade_save", [{ id: rows[3].id, name_en: "Malaki", price: 120, active: true, sold_out: true }]);
    ids.fifth = await rpc<string>(db, "catalog_grade_save", [{ catalog_id: ids.ajwa, name_en: "Extra Soft", price: 95, active: true }]);
    expect(await rpc(db, "catalog_grade_remove", [rows[1].id])).toBe("deleted");
    await rpc(db, "catalog_grades_reorder", [ids.ajwa, `{${[ids.fifth, rows[0].id, rows[2].id, rows[3].id].join(",")}}`]);
    ids.a = rows[0].id;
    ids.premium = rows[2].id;
    ids.malaki = rows[3].id;
    await rpc(db, "purchase_create", [{ supplier_id: ids.supplier, storage_id: ids.store, lines: [{ product_id: ids.a, qty: 100, unit_price: 30 }, { product_id: ids.premium, qty: 100, unit_price: 40 }, { product_id: ids.fifth, qty: 10, unit_price: 40 }] }]);
    ids.mabroom = await rpc<string>(db, "catalog_variety_save", [{ name_en: "Mabroom", name_ar: "مبروم", is_published: true }]);
    await actAs(db, null);
    const v = await one<{ grades: Grade[] }>(db, "select grades from public.v_shop_catalog where slug = 'ajwa'");
    expect(v.grades.map((g) => g.name_en)).toEqual(["Extra Soft", "A Grade", "Premium", "Malaki"]);
    expect(v.grades.find((g) => g.name_en === "Malaki")!.sold_out).toBe(true);
    const m = await one<{ grades: Grade[] }>(db, "select grades from public.v_shop_catalog where slug = 'mabroom'");
    expect(m.grades).toEqual([]); // nothing priced yet
  });

  it("prices package weight × boxes, rejects bad packages, sold-out grades and stale prices", async () => {
    const r = await rpc<{ subtotal: number; total_kg: number; lines: { package_kg: number; boxes: number; line_total: number }[] }>(db, "shop_quote", [{
      items: [{ product_id: ids.premium, package_kg: 25, boxes: 2 }, { product_id: ids.a, package_kg: 10, boxes: 1 }], fulfilment: "pickup",
    }]);
    expect(Number(r.subtotal)).toBe(85 * 50 + 60 * 10);
    expect(Number(r.total_kg)).toBe(60);
    await fails(rpc(db, "shop_quote", [{ items: [{ product_id: ids.a, package_kg: 7.3, boxes: 1 }], fulfilment: "pickup" }]), /not allowed/);
    await fails(rpc(db, "shop_quote", [{ items: [{ product_id: ids.a, package_kg: 1, boxes: 0 }], fulfilment: "pickup" }]), /boxes/);
    await fails(rpc(db, "shop_quote", [{ items: [{ product_id: ids.malaki, package_kg: 1, boxes: 1 }], fulfilment: "pickup" }]), /sold out/);
    await fails(rpc(db, "shop_quote", [{ items: [{ product_id: ids.a, package_kg: 1, boxes: 1, expected_price: 55 }], fulfilment: "pickup" }]), /price .* changed/);
    // custom weight within limits (1–100 kg, steps of 0.5)
    const c = await rpc<{ total_kg: number }>(db, "shop_quote", [{ items: [{ product_id: ids.a, package_kg: 7.5, boxes: 2 }], fulfilment: "pickup" }]);
    expect(Number(c.total_kg)).toBe(15);
  });

  it("delivery bands by destination and weight", async () => {
    const quote = (city: string, country: string, kg: number) =>
      rpc<{ delivery_fee: number; shipping_quote: boolean; zone: string; packing: { boxes: number } }>(db, "shop_quote", [{ items: [{ product_id: ids.a, package_kg: kg, boxes: 1 }], fulfilment: "delivery", city, country }]);
    expect(await quote("Al Madinah", "SA", 5)).toMatchObject({ zone: "madinah", shipping_quote: false, delivery_fee: 0 });
    expect((await quote("المدينة المنورة", "SA", 3)).shipping_quote).toBe(true);
    expect(await quote("Riyadh", "SA", 20)).toMatchObject({ zone: "saudi", shipping_quote: false });
    expect((await quote("Riyadh", "SA", 25)).shipping_quote).toBe(true); // 21–29 kg: not defined → quoted
    expect((await quote("Riyadh", "SA", 30)).shipping_quote).toBe(false);
    const intl = await quote("London", "GB", 30);
    expect(intl).toMatchObject({ zone: "international", shipping_quote: true });
    expect(intl.packing.boxes).toBe(2); // 30 kg in boxes of up to 20 kg
  });

  it("a public visitor can read the package weights and active delivery bands, not change them", async () => {
    await actAs(db, null, "anon" as never);
    const w = await db.query<{ w: number }>("select weight_kg::float8 w from public.shop_package_options order by sort_order");
    const r = await db.query("select id from public.shop_delivery_rules");
    // row-level security: a visitor's write touches nothing
    const u = await db.query("update public.shop_delivery_rules set fee = 1 returning id").catch(() => ({ rows: [] }));
    await actAs(db, null);
    expect(u.rows.length).toBe(0);
    expect(w.rows.map((x) => x.w)).toEqual([1, 3, 5, 10, 20, 25, 30]);
    expect(r.rows.length).toBe(6);
  });

  it("order lines keep the names and prices at purchase time", async () => {
    const r = await rpc<{ id: string }>(db, "shop_place_order", [{
      items: [{ product_id: ids.premium, package_kg: 10, boxes: 2 }], fulfilment: "delivery", city: "Riyadh", country: "SA",
      address: "King Fahd Rd 1", name: "Sara", phone: "+966501234567", payment_method: "cod",
    }]);
    await actAs(db, owner);
    await rpc(db, "catalog_grade_save", [{ id: ids.premium, name_en: "Galaxy", price: 99, active: true }]);
    const i = await one<{ grade_en: string; unit_price: string; package_kg: string; boxes: number }>(db, "select grade_en, unit_price::text, package_kg::text, boxes from public.online_order_items where order_id = $1", [r.id]);
    expect(i).toEqual({ grade_en: "Premium", unit_price: "85.00", package_kg: "10.000", boxes: 2 });
    await actAs(db, seller);
    const sale = await rpc<string>(db, "online_order_confirm", [r.id, null]);
    await actAs(db, owner);
    await rpc(db, "catalog_grade_save", [{ id: ids.premium, name_en: "Royal Gold", price: 99, active: true }]);
    const si = await one<{ name_en_snapshot: string; qty: string }>(db, "select name_en_snapshot, qty::text from public.sale_items where sale_id = $1", [sale]);
    expect(si).toEqual({ name_en_snapshot: "Ajwa — Galaxy", qty: "20.000" });
  });

  it("quoted shipping must be set before confirming", async () => {
    await actAs(db, null);
    const r = await rpc<{ id: string }>(db, "shop_place_order", [{
      items: [{ product_id: ids.a, package_kg: 25, boxes: 1 }], fulfilment: "delivery", city: "Jeddah", country: "SA",
      address: "Tahlia St 5", name: "Ali", phone: "+966507654321", payment_method: "cod",
    }]);
    await actAs(db, seller);
    await fails(rpc(db, "online_order_confirm", [r.id, null]), /shipping charge/);
    await rpc(db, "online_order_set_shipping", [r.id, 45]);
    const o = await one<{ total: string }>(db, "select total::text from public.online_orders where id = $1", [r.id]);
    expect(Number(o.total)).toBe(60 * 25 + 45);
    const sale = await rpc<string>(db, "online_order_confirm", [r.id, null]);
    const s = await one<{ total: string }>(db, "select total::text from public.sales where id = $1", [sale]);
    expect(Number(s.total)).toBe(1545);
  });
});
