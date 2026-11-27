"use client";
import Link from "next/link";
import { useState } from "react";
import { Ban, HandCoins, Loader2, Mail, MessageCircle, Printer, Receipt } from "lucide-react";
import { useApproval } from "@/components/erp/approval-dialog";
import { PaymentDialog, type PayDoc } from "@/components/erp/payment-dialog";
import { ReasonDialog } from "@/components/erp/reason-dialog";
import { useServerAction } from "@/components/erp/use-server-action";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";
import { ReturnDialog, type ReturnLine } from "../purchases/return-dialog";
import { cancelSale, emailInvoice, returnSale } from "./actions";

export function SaleActions({
  id,
  customer,
  doc,
  lines,
  whatsapp,
  canCollect,
  canRefund,
  canReturn,
  canCancel,
  shareText,
  customerEmail,
  invoiceNo,
  returnNeedsApproval = false,
  cancelNeedsApproval = false,
}: {
  id: string;
  customer: { id: string; label: string };
  doc: PayDoc | null;
  lines: ReturnLine[];
  whatsapp: string | null;
  canCollect: boolean;
  canRefund: boolean;
  canReturn: boolean;
  canCancel: boolean;
  shareText: string;
  customerEmail: string | null;
  invoiceNo?: string;
  /** cashier without sales.return / sales.cancel: an Admin/Manager approves with their PIN */
  returnNeedsApproval?: boolean;
  cancelNeedsApproval?: boolean;
}) {
  const { dict } = useI18n();
  const t = dict.erp;
  const approval = useApproval();
  const approve = async (action: "refund" | "cancel", reason: string, detail?: string) => {
    const id = await approval.ask({ action, reason, reference: invoiceNo, detail });
    return id ?? null;
  };
  const wa = whatsapp?.replace(/\D/g, "");
  return (
    <>
      {approval.dialog}
      <Button asChild variant="outline">
        <Link href={`/print/invoice/${id}`} target="_blank">
          <Printer />
          {dict.common.printA4}
        </Link>
      </Button>
      <Button asChild variant="outline">
        <Link href={`/print/invoice/${id}?format=receipt`} target="_blank">
          <Receipt />
          {dict.common.printReceipt}
        </Link>
      </Button>
      <Button asChild variant="outline" size="icon" aria-label="WhatsApp">
        <a href={`https://wa.me/${wa ?? ""}?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">
          <MessageCircle />
        </a>
      </Button>
      <EmailInvoice id={id} email={customerEmail} />
      {(canCollect || canRefund) && (doc || canRefund) && (
        <PaymentDialog
          purposes={[...(canCollect && doc ? (["customer_receipt"] as const) : []), ...(canRefund ? (["customer_refund"] as const) : [])]}
          party={customer}
          docs={doc ? [doc] : undefined}
          defaultAmount={doc?.outstanding}
          title={t.customers.receivePayment}
          trigger={
            <Button>
              <HandCoins />
              {t.customers.receivePayment}
            </Button>
          }
        />
      )}
      {canReturn && (
        <ReturnDialog
          title={t.sales.returnTitle}
          lines={lines}
          onSubmit={async (v) => {
            let approvals: string[] | undefined;
            if (returnNeedsApproval) {
              const a = await approve("refund", v.reason, invoiceNo);
              if (!a) return { ok: false as const, error: dict.erp.pos.needsApproval };
              approvals = [a];
            }
            return returnSale({ sale_id: id, date: v.date, reason: v.reason, lines: v.lines.map((l) => ({ sale_item_id: l.id, qty: l.qty })), approvals });
          }}
        />
      )}
      {canCancel && (
        <ReasonDialog
          title={t.sales.cancelTitle}
          description={t.sales.cancelHint}
          onConfirm={async (reason) => {
            if (!cancelNeedsApproval) return cancelSale(id, reason);
            const a = await approve("cancel", reason, invoiceNo);
            if (!a) return { ok: false as const, error: dict.erp.pos.needsApproval };
            return cancelSale(id, reason, a);
          }}
          trigger={
            <Button variant="destructive">
              <Ban />
              {dict.common.cancel}
            </Button>
          }
        />
      )}
    </>
  );
}

function EmailInvoice({ id, email }: { id: string; email: string | null }) {
  const { dict } = useI18n();
  const t = dict.erp.sales;
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(email ?? "");
  const { run, pending, error } = useServerAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" aria-label={t.emailInvoice} title={t.emailInvoice}>
          <Mail />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t.emailInvoice}</DialogTitle>
        </DialogHeader>
        <label className="space-y-1.5 text-sm">
          <span className="font-medium">{t.emailTo}</span>
          <Input type="email" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@example.com" />
        </label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button disabled={pending || !/.+@.+\..+/.test(to)} onClick={() => run(() => emailInvoice(id, to), { onSuccess: () => setOpen(false) })}>
            {pending ? <Loader2 className="animate-spin" /> : <Mail />}
            {t.emailInvoice}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
