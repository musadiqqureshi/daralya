"use server";
import { after } from "next/server";
import { updateTag } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import { getSession } from "@/lib/auth";
import { callRpc } from "@/lib/erp/server";
import { notifyOrder } from "@/lib/site/order-mail";
import { SHOP_TAG } from "@/lib/site/shop";

export async function confirmOrder(id: string, storageId: string | null): Promise<ActionResult<string>> {
  const res = await callRpc<string>("online_order_confirm", { p_id: id, p_storage: storageId }, ["/erp/orders"]);
  if (res.ok) {
    updateTag(SHOP_TAG);
    const s = await getSession();
    after(() => notifyOrder(id, "confirmed", null, s?.userId));
  }
  return res;
}

export async function setOrderStatus(id: string, status: "packing" | "dispatched" | "delivered", note: string | null, email: boolean): Promise<ActionResult> {
  const res = await callRpc<undefined>("online_order_set_status", { p_id: id, p_status: status, p_note: note, p_notified: email ? "email" : null }, ["/erp/orders"]);
  if (res.ok && email) {
    const s = await getSession();
    after(() => notifyOrder(id, status, note, s?.userId));
  }
  return res;
}

export async function cancelOrder(id: string, reason: string): Promise<ActionResult> {
  const res = await callRpc<undefined>("online_order_cancel", { p_id: id, p_reason: reason }, ["/erp/orders"]);
  if (res.ok) {
    updateTag(SHOP_TAG);
    const s = await getSession();
    after(() => notifyOrder(id, "cancelled", reason, s?.userId));
  }
  return res;
}

/** Record that staff messaged the customer on WhatsApp (the message itself opens in WhatsApp). */
export async function logWhatsApp(id: string, note: string): Promise<ActionResult> {
  return callRpc<undefined>("online_order_log", { p_id: id, p_note: note, p_notified: "whatsapp" }, false);
}

/** Shipping charge for an order whose delivery band is "quoted". */
export async function setOrderShipping(id: string, fee: number): Promise<ActionResult> {
  if (!(fee >= 0)) return { ok: false, error: "Enter a valid shipping charge." };
  return callRpc<undefined>("online_order_set_shipping", { p_id: id, p_fee: fee }, ["/erp/orders"]);
}
