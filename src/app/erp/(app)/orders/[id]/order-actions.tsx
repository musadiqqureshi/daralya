"use client";
import { useState } from "react";
import { Ban, CheckCircle2, Loader2, MessageCircle, PackageCheck, PackageOpen, Truck } from "lucide-react";
import { Field, nativeSelect } from "@/components/erp/field";
import { ReasonDialog } from "@/components/erp/reason-dialog";
import { useServerAction } from "@/components/erp/use-server-action";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/client";
import { cancelOrder, confirmOrder, logWhatsApp, setOrderShipping, setOrderStatus } from "../actions";

type O = { id: string; no: string; status: string; quote?: boolean; phone: string; name: string; email: string | null; total: number; saleId: string | null; track: string };

const WA_TEXT = {
  en: {
    confirmed: (o: O) => `Hello ${o.name}, your Dar Al-Aaliya Dates order ${o.no} (SAR ${o.total.toFixed(2)}) is confirmed. Track it here: ${o.track}`,
    packing: (o: O) => `Hello ${o.name}, we are packing your order ${o.no} now. ${o.track}`,
    dispatched: (o: O) => `Hello ${o.name}, your order ${o.no} is on its way. ${o.track}`,
    delivered: (o: O) => `Hello ${o.name}, your order ${o.no} has been delivered. Thank you for choosing Dar Al-Aaliya Dates!`,
  },
  ar: {
    confirmed: (o: O) => `مرحباً ${o.name}، تم تأكيد طلبك ${o.no} من دار العالية للتمور (${o.total.toFixed(2)} ر.س). تتبع الطلب: ${o.track}`,
    packing: (o: O) => `مرحباً ${o.name}، نقوم الآن بتجهيز طلبك ${o.no}. ${o.track}`,
    dispatched: (o: O) => `مرحباً ${o.name}، طلبك ${o.no} في الطريق إليك. ${o.track}`,
    delivered: (o: O) => `مرحباً ${o.name}، تم توصيل طلبك ${o.no}. شكراً لاختيارك دار العالية للتمور!`,
  },
};

export function OrderActions({ order, storages }: { order: O; storages: { id: string; name: string }[] }) {
  const { dict, locale } = useI18n();
  const ar = locale === "ar";
  const { run, pending, error } = useServerAction();
  const [storage, setStorage] = useState("");
  const [note, setNote] = useState("");
  const [email, setEmail] = useState(Boolean(order.email));
  const [ship, setShip] = useState("");
  const phone = order.phone.replace(/\D/g, "").replace(/^0/, "966");
  const waLink = (key: keyof (typeof WA_TEXT)["en"]) => `https://wa.me/${phone}?text=${encodeURIComponent(WA_TEXT[locale][key](order))}`;
  const nextStatus = order.status === "confirmed" ? "packing" : order.status === "packing" ? "dispatched" : order.status === "dispatched" ? "delivered" : null;
  const icon = { packing: PackageOpen, dispatched: Truck, delivered: PackageCheck } as const;
  const label = { packing: ar ? "قيد التجهيز" : "Mark packing", dispatched: ar ? "تم الشحن" : "Mark dispatched", delivered: ar ? "تم التوصيل" : "Mark delivered" } as const;

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-4">
      {order.status === "pending" && order.quote && (
        <form
          className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => setOrderShipping(order.id, Number(ship)), { onSuccess: () => setShip("") });
          }}
        >
          <p className="text-sm font-semibold text-amber-900">{ar ? "حدد رسوم الشحن قبل التأكيد" : "Set the shipping charge before confirming"}</p>
          <div className="flex gap-2">
            <Input type="number" min="0" step="0.5" inputMode="decimal" value={ship} onChange={(e) => setShip(e.target.value)} placeholder="SAR" aria-label={ar ? "رسوم الشحن" : "Shipping charge"} />
            <Button type="submit" variant="outline" disabled={pending || ship === ""}>{dict.common.save}</Button>
          </div>
        </form>
      )}
      {order.status === "pending" && (
        <>
          <Field label={dict.erp.fields.storage} htmlFor="ord-storage" hint={ar ? "تلقائي: أول مستودع يتوفر فيه كل شيء" : "Automatic: the first storage that has everything"}>
            <select id="ord-storage" className={nativeSelect} value={storage} onChange={(e) => setStorage(e.target.value)}>
              <option value="">{ar ? "تلقائي" : "Automatic"}</option>
              {storages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Button className="w-full" disabled={pending || order.quote} onClick={() => run(() => confirmOrder(order.id, storage || null), { success: ar ? "تم تأكيد الطلب وإنشاء الفاتورة" : "Order confirmed and invoiced" })}>
            {pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            {ar ? "تأكيد وإصدار الفاتورة" : "Confirm & create invoice"}
          </Button>
        </>
      )}
      {nextStatus && (
        <>
          <Input placeholder={ar ? "ملاحظة للعميل (اختياري)" : "Note to customer (optional)"} value={note} onChange={(e) => setNote(e.target.value)} />
          {order.email && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={email} onCheckedChange={(v) => setEmail(v === true)} />
              {ar ? "إرسال بريد إلى العميل" : "Email the customer"}
            </label>
          )}
          <Button className="w-full" disabled={pending} onClick={() => run(() => setOrderStatus(order.id, nextStatus, note || null, email), { onSuccess: () => setNote("") })}>
            {(() => {
              const I = icon[nextStatus];
              return pending ? <Loader2 className="animate-spin" /> : <I />;
            })()}
            {label[nextStatus]}
          </Button>
        </>
      )}
      {order.status !== "pending" && order.status !== "cancelled" && (
        <Button asChild variant="outline" className="w-full">
          <a
            href={waLink((order.status === "confirmed" ? "confirmed" : order.status) as "confirmed")}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => void logWhatsApp(order.id, `WhatsApp update: ${order.status}`)}
          >
            <MessageCircle />
            {ar ? "أرسل التحديث على واتساب" : "Send update on WhatsApp"}
          </a>
        </Button>
      )}
      {order.status !== "cancelled" && order.status !== "delivered" && (
        <ReasonDialog
          title={ar ? "إلغاء الطلب" : "Cancel order"}
          description={order.saleId ? (ar ? "سيتم إلغاء الفاتورة المرتبطة وإرجاع المخزون." : "The linked invoice will be cancelled and stock returned.") : undefined}
          onConfirm={(reason) => cancelOrder(order.id, reason)}
          trigger={
            <Button variant="destructive" className="w-full">
              <Ban />
              {ar ? "إلغاء الطلب" : "Cancel order"}
            </Button>
          }
        />
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
