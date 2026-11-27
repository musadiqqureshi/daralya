import { NextResponse, type NextRequest } from "next/server";
import { verifyOrderLink } from "@/lib/site/order-session";

/** One-time email link → signed cookie → order history. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const ok = await verifyOrderLink(sp.get("e") ?? "", sp.get("x") ?? "", sp.get("s") ?? "");
  return NextResponse.redirect(new URL(ok ? "/account" : "/account?expired=1", req.url));
}
