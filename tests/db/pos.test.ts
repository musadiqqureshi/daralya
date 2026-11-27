import { beforeAll, describe, expect, it } from "vitest";
import { actAs, createDb, createUser, one, rpc, trialBalanceDiff, type Db } from "./harness";

let db: Db;
let owner: string, manager: string, cashier: string;
const ids: Record<string, string> = {};
const q = async (sql: string, params: unknown[] = []) => (await db.query<{ id: string }>(sql, params)).rows[0]?.id;
const fails = async (p: Promise<unknown>, msg: RegExp) => {
  await expect(p).rejects.toThrow(msg);
  await db.exec("rollback").catch(() => {});
};

beforeAll(async () => {
  db = await createDb();
  owner = await createUser(db, "owner", "owner");
  manager = await createUser(db, "manager", "manager");
  cashier = await createUser(db, "sales", "cashier");
  await actAs(db, owner);
  ids.store = (await q("insert into public.storages (name_en, name_ar) values ('Shop', 'المحل') returning id"))!;
  ids.cash = (await q("insert into public.money_accounts (name_en, name_ar, kind) values ('Till', 'الصندوق', 'cash') returning id"))!;
  ids.supplier = (await q("insert into public.suppliers (name) values ('Farm') returning id"))!;
  ids.walkin = (await q("insert into public.customers (name) values ('Walk-in customer') returning id"))!;
  ids.ajwa = (await q("insert into public.products (slug, name_en, name_ar, variety, unit, weight_kg, selling_price) values ('ajwa', 'Ajwa', 'عجوة', 'Ajwa', 'kg', 1, 80) returning id"))!;
  ids.cashMethod = (await one<{ id: string }>(db, "select id from public.payment_methods where code = 'cash'"))!.id;
  await rpc(db, "purchase_create", [{ supplier_id: ids.supplier, storage_id: ids.store, lines: [{ product_id: ids.ajwa, qty: 100, unit_price: 40 }] }]);
  await actAs(db, manager);
  await rpc(db, "approval_pin_set", ["4821"]);
});

const sale = (extra: object = {}) => ({
  customer_id: ids.walkin, storage_id: ids.store,
  lines: [{ product_id: ids.ajwa, qty: 1.75, unit_price: 80 }], ...extra,
});

describe("POS approvals", () => {
  it("adds card and STC Pay methods", async () => {
    const r = await one<{ n: number }>(db, "select count(*)::int n from public.payment_methods where code in ('card','stc_pay')");
    expect(r.n).toBe(2);
  });

  it("sells decimal weights and takes a partial payment", async () => {
    await actAs(db, cashier);
    const id = await rpc<string>(db, "sale_create", [sale({ payment: { amount: 50, method_id: ids.cashMethod, money_account_id: ids.cash } })]);
    const s = await one<{ total: string; payment_status: string; total_kg: string }>(db, "select total::text, payment_status::text, total_kg::text from public.sales where id = $1", [id]);
    expect(Number(s.total)).toBe(140);
    expect(Number(s.total_kg)).toBe(1.75);
    expect(s.payment_status).toBe("partial");
    ids.sale1 = id;
  });

  it("blocks a cashier's discount and below-list price without approval", async () => {
    await actAs(db, cashier);
    await fails(rpc(db, "sale_create", [sale({ discount_amount: 10 })]), /discounts need/i);
    await fails(rpc(db, "sale_create", [sale({ lines: [{ product_id: ids.ajwa, qty: 1, unit_price: 70 }] })]), /price-override/i);
  });

  it("rejects a wrong PIN and self-approval, then accepts the manager's PIN once", async () => {
    await actAs(db, cashier);
    const bad = await rpc(db, "approval_grant", [{ approver_id: manager, pin: "0000", action: "discount", reason: "Regular customer" }]);
    expect(bad).toBeNull();
    const ok = await rpc<string>(db, "approval_grant", [{ approver_id: manager, pin: "4821", action: "discount", reason: "Regular customer", old: { discount: 0 }, new: { discount: 10 } }]);
    expect(ok).toBeTruthy();
    const id = await rpc<string>(db, "sale_create", [sale({ discount_amount: 10, approvals: [ok] })]);
    const a = await one<{ invoice_no: string; approved_by: string; used: boolean }>(db, "select invoice_no, approved_by, used_at is not null as used from public.approvals where id = $1", [ok]);
    expect(a.approved_by).toBe(manager);
    expect(a.used).toBe(true);
    expect(a.invoice_no).toBe((await one<{ invoice_no: string }>(db, "select invoice_no from public.sales where id = $1", [id])).invoice_no);
    // single use
    await fails(rpc(db, "sale_create", [sale({ discount_amount: 10, approvals: [ok] })]), /already used/i);
    await actAs(db, manager);
    await fails(rpc(db, "approval_grant", [{ approver_id: manager, pin: "4821", action: "discount", reason: "Self" }]), /own request/i);
  });

  it("an approval is bound to the cashier who asked", async () => {
    const other = await createUser(db, "sales", "cashier2");
    await actAs(db, cashier);
    const ok = await rpc<string>(db, "approval_grant", [{ approver_id: manager, pin: "4821", action: "price", reason: "Old stock" }]);
    await actAs(db, other);
    await fails(rpc(db, "sale_create", [sale({ lines: [{ product_id: ids.ajwa, qty: 1, unit_price: 70 }], approvals: [ok] })]), /not found/i);
    await actAs(db, cashier);
    const id = await rpc<string>(db, "sale_create", [sale({ lines: [{ product_id: ids.ajwa, qty: 1, unit_price: 70 }], approvals: [ok] })]);
    expect(id).toBeTruthy();
  });

  it("returns need approval for a cashier", async () => {
    await actAs(db, cashier);
    const item = await one<{ id: string }>(db, "select id from public.sale_items where sale_id = $1", [ids.sale1]);
    await fails(rpc(db, "sale_return_create", [{ sale_id: ids.sale1, reason: "Damaged box", lines: [{ sale_item_id: item.id, qty: 0.5 }] }]), /sales.return/);
    const ok = await rpc<string>(db, "approval_grant", [{ approver_id: manager, pin: "4821", action: "refund", reason: "Damaged box" }]);
    const r = await rpc<string>(db, "sale_return_create", [{ sale_id: ids.sale1, reason: "Damaged box", lines: [{ sale_item_id: item.id, qty: 0.5 }], approvals: [ok] }]);
    expect(r).toBeTruthy();
  });

  it("five carts per cashier; held bills cannot lose items without approval", async () => {
    await actAs(db, cashier);
    for (let s = 1; s <= 5; s++) await rpc(db, "pos_cart_save", [{ slot: s, status: "working", data: { lines: [] } }]);
    await fails(rpc(db, "pos_cart_save", [{ slot: 6, data: {} }]), /check/i);
    await rpc(db, "pos_cart_save", [{ slot: 2, status: "on_hold", data: { lines: [{ id: ids.ajwa, qty: "2" }] } }]);
    await rpc(db, "pos_cart_save", [{ slot: 2, status: "on_hold", data: { lines: [{ id: ids.ajwa, qty: "3" }] } }]);
    await fails(rpc(db, "pos_cart_save", [{ slot: 2, status: "on_hold", data: { lines: [{ id: ids.ajwa, qty: "1" }] } }]), /approval/i);
    await fails(rpc(db, "pos_cart_clear", [2, null]), /approval/i);
    const ok = await rpc<string>(db, "approval_grant", [{ approver_id: manager, pin: "4821", action: "remove_item", reason: "Customer changed mind" }]);
    await rpc(db, "pos_cart_save", [{ slot: 2, status: "on_hold", data: { lines: [{ id: ids.ajwa, qty: "1" }] }, approvals: [ok] }]);
    // resuming a held bill does not unlock it
    await rpc(db, "pos_cart_save", [{ slot: 2, status: "working", data: { lines: [{ id: ids.ajwa, qty: "1" }] } }]);
    await fails(rpc(db, "pos_cart_save", [{ slot: 2, status: "working", data: { lines: [] } }]), /approval/i);
    await fails(rpc(db, "sale_create", [sale({ cart_slot: 2, lines: [{ product_id: ids.ajwa, qty: 0.5, unit_price: 80 }] })]), /approval/i);
    // completing the sale from a cart clears that cart
    await rpc(db, "sale_create", [sale({ cart_slot: 2 })]);
    const n = await one<{ n: number }>(db, "select count(*)::int n from public.pos_carts where user_id = $1", [cashier]);
    expect(n.n).toBe(4);
  });

  it("locks approvals after five wrong PINs", async () => {
    await actAs(db, cashier);
    for (let i = 0; i < 5; i++) await rpc(db, "approval_grant", [{ approver_id: manager, pin: "1111", action: "discount", reason: "Try" }]);
    await fails(rpc(db, "approval_grant", [{ approver_id: manager, pin: "4821", action: "discount", reason: "Try" }]), /locked/i);
  });

  it("keeps the books balanced", async () => {
    await actAs(db, owner);
    expect(await trialBalanceDiff(db)).toBe(0);
  });
});
