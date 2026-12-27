import { beforeAll, describe, expect, it } from "vitest";
import { actAs, createDb, createUser, type Db } from "./harness";

let db: Db;
beforeAll(async () => {
  db = await createDb();
});

describe("API role access", () => {
  it("staff can read their own profile at sign-in", async () => {
    const id = await createUser(db, "sales", "cashier");
    await actAs(db, id, "authenticated");
    const r = await db.query("select is_active from public.profiles where id = $1", [id]);
    await actAs(db, null);
    expect(r.rows).toEqual([{ is_active: true }]);
  });

  it("purchase costs stay unreadable and views cannot be written through", async () => {
    const id = await createUser(db, "sales", "cashier2");
    for (const [role, user] of [["authenticated", id], ["anon", null]] as const) {
      await actAs(db, user, role as "authenticated");
      await expect(db.query("select purchase_price from public.products")).rejects.toThrow(/permission denied/);
      await expect(db.query("update public.v_shop_products set price = 1")).rejects.toThrow(/permission denied|cannot/);
    }
    await actAs(db, null);
  });
});
