import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/** Signed, time-limited email link → signed cookie that lets a shopper see their own orders. */
const SECRET = () => `${process.env.SUPABASE_SECRET_KEY ?? ""}:${process.env.CRON_SECRET ?? ""}:shop-orders`;
const sign = (s: string) => createHmac("sha256", SECRET()).update(s).digest("base64url");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const ORDERS_COOKIE = "dad_orders";

export const orderLinkSignature = (email: string, exp: number) => sign(`${email.toLowerCase()}|${exp}`);

/** Called by the /account/verify route handler. */
export async function verifyOrderLink(email: string, exp: string, sig: string) {
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now() || !same(orderLinkSignature(email, Number(exp)), sig)) return false;
  const session = `${email.toLowerCase()}|${Date.now() + 30 * 24 * 3600 * 1000}`;
  (await cookies()).set(ORDERS_COOKIE, `${session}|${sign(session)}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 30 * 24 * 3600 });
  return true;
}

export async function signedInEmail(): Promise<string | null> {
  const raw = (await cookies()).get(ORDERS_COOKIE)?.value;
  if (!raw) return null;
  const i = raw.lastIndexOf("|");
  const session = raw.slice(0, i);
  const [email, exp] = session.split("|");
  if (!email || Number(exp) < Date.now() || !same(sign(session), raw.slice(i + 1))) return null;
  return email;
}
