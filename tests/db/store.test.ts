import { beforeAll, describe, expect, it } from "vitest";
import { actAs, createDb, createUser, one, rpc, trialBalanceDiff, type Db } from "./harness";

let db: Db;
let owner: string, seller: string;
const ids: Record<string, string> = {};
const q = async (sql: string, params: unknown[] = []) => (await db.query<{ id: string }>(sql, params)).rows[0]?.id;
const fails = async (p: Promise<unknown>, msg: RegExp) => {
  await expect(p).rejects.toThrow(msg);
  await db.exec("rollback").catch(() => {});
};
const order = (extra: object = {}) => ({
  items: [{ product_id: ids.ajwa, qty: 2 }],
  fulfilment: "delivery", city: "Madinah", country: "SA", address: "Hotel Anwar, room 512", name: "Fatima", phone: "+966 55 123 4567",
  email: "fatima@example.com", payment_method: "cod", locale: "en", ...extra,
});

beforeAll(async () => {
  db = await createDb();
  owner = await createUser(db, "owner", "owner");
  seller = await createUser(db, "sales", "seller");
  await actAs(db, owner);
  ids.store = (await q("insert into public.storages (name_en, name_ar) values ('Shop', 'المحل') returning id"))!;
  ids.supplier = (await q("insert into public.suppliers (name) values ('Farm') returning id"))!;
  ids.ajwa = (await q("insert into public.products (slug, name_en, name_ar, variety, unit, weight_kg, selling_price, is_published) values ('ajwa', 'Ajwa', 'عجوة', 'Ajwa', 'kg', 1, 80, true) returning id"))!;
  ids.sukkari = (await q("insert into public.products (slug, name_en, name_ar, variety, unit, weight_kg, selling_price, is_published) values ('sukkari', 'Sukkari', 'سكري', 'Sukkari', 'kg', 1, 40, true) returning id"))!;
  await rpc(db, "purchase_create", [{ supplier_id: ids.supplier, storage_id: ids.store, lines: [{ product_id: ids.ajwa, qty: 10, unit_price: 40 }, { product_id: ids.sukkari, qty: 20, unit_price: 20 }] }]);
  // Madinah under 5 kg: a SAR 20 fee (the owner's band); 5 kg and more is free
  await db.query("update public.shop_delivery_rules set fee = 20, is_quote = false where zone = 'madinah' and min_kg = 0");
  ids.box = (await one<{ id: string }>(db, "select id from public.gift_box_options where capacity_kg = 1"))!.id;
  await actAs(db, null); // the shop runs as the service role / anonymous
});

describe("online shop", () => {
  it("lists published products with price and live availability (no costs)", async () => {
    const r = await one<{ price: string; available: string }>(db, "select price::text, available::text from public.v_shop_products where slug = 'ajwa'");
    expect(Number(r.price)).toBe(80);
    expect(Number(r.available)).toBe(10);
    const cols = (await db.query<{ column_name: string }>("select column_name from information_schema.columns where table_name = 'v_shop_products'")).rows.map((c) => c.column_name);
    expect(cols).not.toContain("purchase_price");
  });

  it("quotes a basket with delivery fee and a gift box with card", async () => {
    const r = await rpc<{ subtotal: number; delivery_fee: number; total: number }>(db, "shop_quote", [{
      items: [{ product_id: ids.ajwa, qty: 0.5, box_no: 1 }, { product_id: ids.sukkari, qty: 0.5, box_no: 1 }],
      boxes: [{ box_no: 1, option_id: ids.box, card: true, message: "Eid Mubarak" }], fulfilment: "delivery", city: "Madinah",
    }]);
    // 40 + 20 dates + 30 box + 5 card
    expect(Number(r.subtotal)).toBe(95);
    expect(Number(r.delivery_fee)).toBe(20);
    expect(Number(r.total)).toBe(115);
  });

  it("refuses an over-full gift box and more than is in stock", async () => {
    await fails(rpc(db, "shop_quote", [{ items: [{ product_id: ids.ajwa, qty: 1.5, box_no: 1 }], boxes: [{ box_no: 1, option_id: ids.box }], fulfilment: "pickup" }]), /holds up to/);
    await fails(rpc(db, "shop_quote", [{ items: [{ product_id: ids.ajwa, qty: 11 }], fulfilment: "pickup" }]), /Only 10/);
  });

  it("places an order that reserves stock, and tracks it by phone", async () => {
    const r = await rpc<{ order_no: string; id: string }>(db, "shop_place_order", [order()]);
    ids.order = r.id;
    ids.orderNo = r.order_no;
    const a = await one<{ available: string }>(db, "select available::text from public.v_shop_products where slug = 'ajwa'");
    expect(Number(a.available)).toBe(8);
    const t = await rpc<{ status: string; total: number }>(db, "shop_track", [r.order_no, "4567"]);
    expect(t.status).toBe("pending");
    expect(Number(t.total)).toBe(180);
    expect(await rpc(db, "shop_track", [r.order_no, "9999"])).toBeNull();
  });

  it("applies a coupon and free delivery over the threshold", async () => {
    await actAs(db, owner);
    await db.query("insert into public.promotions (name_en, name_ar, code, kind, value) values ('Eid 10%', 'عيد ١٠٪', 'EID10', 'percent', 10)");
    await actAs(db, null);
    const r = await rpc<{ discount: number; delivery_fee: number }>(db, "shop_quote", [{ items: [{ product_id: ids.sukkari, qty: 15 }], fulfilment: "delivery", city: "Madinah", coupon: "eid10" }]);
    expect(Number(r.discount)).toBe(60);
    expect(Number(r.delivery_fee)).toBe(0); // 15 kg in Madinah: free from 5 kg
    await fails(rpc(db, "shop_place_order", [order({ coupon: "NOPE" })]), /Coupon not valid/);
  });

  it("anonymous web users cannot call the shop functions directly", async () => {
    await db.exec("set role anon");
    await fails(db.query("select public.shop_place_order('{}'::jsonb)"), /permission denied/);
    await db.exec("reset role");
  });

  it("staff confirm the order into a sale from the same stock, creating the customer", async () => {
    await actAs(db, seller);
    const sale = await rpc<string>(db, "online_order_confirm", [ids.order, null]);
    const s = await one<{ total: string; channel: string; name: string }>(db, "select s.total::text, s.channel, c.name from public.sales s join public.customers c on c.id = s.customer_id where s.id = $1", [sale]);
    expect(Number(s.total)).toBe(180); // 160 + delivery 20
    expect(s.channel).toBe("online");
    expect(s.name).toBe("Fatima");
    const st = await one<{ q: string }>(db, "select sum(qty)::text q from public.stock_movements where product_id = $1", [ids.ajwa]);
    expect(Number(st.q)).toBe(8);
    const a = await one<{ available: string }>(db, "select available::text from public.v_shop_products where slug = 'ajwa'");
    expect(Number(a.available)).toBe(8);
    await rpc(db, "online_order_set_status", [ids.order, "dispatched", null, null]);
    await actAs(db, null);
    expect((await rpc<{ status: string }>(db, "shop_track", [ids.orderNo, "4567"])).status).toBe("dispatched");
  });
});

describe("loyalty & tiers", () => {
  it("earns points on a sale and redeems them as a discount", async () => {
    await actAs(db, owner);
    ids.cust = (await q("insert into public.customers (name, phone) values ('Omar', '0501112222') returning id"))!;
    await actAs(db, seller);
    await rpc(db, "sale_create", [{ customer_id: ids.cust, storage_id: ids.store, lines: [{ product_id: ids.sukkari, qty: 5, unit_price: 40 }] }]);
    expect(await rpc(db, "customer_points", [ids.cust])).toBe(200);
    const id = await rpc<string>(db, "sale_create", [{ customer_id: ids.cust, storage_id: ids.store, redeem_points: 100, lines: [{ product_id: ids.sukkari, qty: 1, unit_price: 40 }] }]);
    const s = await one<{ total: string; discount_amount: string }>(db, "select total::text, discount_amount::text from public.sales where id = $1", [id]);
    expect(Number(s.discount_amount)).toBe(5); // 100 × 0.05
    expect(Number(s.total)).toBe(35);
    expect(await rpc(db, "customer_points", [ids.cust])).toBe(200 - 100 + 35);
  });

  it("applies Gold member pricing automatically when enabled", async () => {
    await actAs(db, owner);
    await db.query("update public.settings set tier_gold_discount = 5");
    await db.query("update public.customers set tier_override = 'gold' where id = $1", [ids.cust]);
    await actAs(db, seller);
    const id = await rpc<string>(db, "sale_create", [{ customer_id: ids.cust, storage_id: ids.store, apply_promos: true, lines: [{ product_id: ids.sukkari, qty: 2, unit_price: 40 }] }]);
    const s = await one<{ discount_amount: string }>(db, "select discount_amount::text from public.sales where id = $1", [id]);
    expect(Number(s.discount_amount)).toBe(4);
  });

  it("buy 2 get 1 free on a variety", async () => {
    await actAs(db, owner);
    await db.query("update public.settings set tier_gold_discount = 0");
    await db.query("insert into public.promotions (name_en, name_ar, kind, buy_qty, get_qty, variety, stackable) values ('Sukkari 2+1', 'سكري ٢+١', 'buy_x_get_y', 2, 1, 'Sukkari', true)");
    await actAs(db, seller);
    const r = await rpc<{ discount: number }>(db, "promo_preview", [[{ product_id: ids.sukkari, qty: 3, unit_price: 40 }], null, null, "counter"]);
    expect(Number(r.discount)).toBe(40);
  });

  it("cancelling reverses points", async () => {
    await actAs(db, owner);
    const before = await rpc<number>(db, "customer_points", [ids.cust]);
    const id = await rpc<string>(db, "sale_create", [{ customer_id: ids.cust, storage_id: ids.store, lines: [{ product_id: ids.sukkari, qty: 1, unit_price: 40 }] }]);
    expect(await rpc<number>(db, "customer_points", [ids.cust])).toBeGreaterThan(before);
    await rpc(db, "sale_cancel", [id, "Entered twice"]);
    expect(await rpc<number>(db, "customer_points", [ids.cust])).toBe(before);
    expect(await trialBalanceDiff(db)).toBe(0);
  });
});
