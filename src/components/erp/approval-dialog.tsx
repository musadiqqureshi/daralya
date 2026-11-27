"use client";
import { useCallback, useRef, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, nativeSelect } from "@/components/erp/field";
import { useI18n } from "@/lib/i18n/client";
import { tpl } from "@/lib/i18n/dictionaries/en";
import { grantApproval, listApprovers, type ApprovalRequest } from "@/app/erp/(app)/pos/actions";

export type ApprovalAction = ApprovalRequest["action"];
type Ask = { action: ApprovalAction; detail?: string; old?: unknown; new?: unknown; reference?: string; reason?: string };
type Approver = { id: string; full_name: string; role: string };

/**
 * Admin / Manager approval at the counter. `ask()` opens a dialog where the
 * approver picks their name and types their own PIN; it resolves to a
 * single-use approval id (or null if cancelled). The database checks the PIN,
 * logs who approved what and why, and consumes the approval on the action.
 */
export function useApproval() {
  const { dict } = useI18n();
  const t = dict.erp.pos;
  const [req, setReq] = useState<Ask | null>(null);
  const [approvers, setApprovers] = useState<Approver[] | null>(null);
  const [approver, setApprover] = useState("");
  const [pin, setPin] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const resolver = useRef<((id: string | null) => void) | null>(null);

  const ask = useCallback(async (r: Ask) => {
    setReq(r);
    setPin("");
    setReason(r.reason ?? "");
    setError(null);
    const list = approvers ?? (await listApprovers());
    setApprovers(list);
    setApprover((a) => (list.some((x) => x.id === a) ? a : list[0]?.id ?? ""));
    return new Promise<string | null>((res) => {
      resolver.current = res;
    });
  }, [approvers]);

  const close = (id: string | null) => {
    resolver.current?.(id);
    resolver.current = null;
    setReq(null);
  };

  const submit = async () => {
    if (!req || busy) return;
    setBusy(true);
    setError(null);
    const res = await grantApproval({ approver_id: approver, pin, action: req.action, reason, old: req.old, new: req.new, reference: req.reference });
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.ok ? dict.common.error : res.error);
      setPin("");
      return;
    }
    close(res.data);
  };

  const label: Record<ApprovalAction, string> = {
    price: t.actionPrice, discount: t.actionDiscount, total: t.actionDiscount, remove_item: t.actionRemove, weight: t.actionRemove,
    refund: t.actionRefund, cancel: t.actionCancel, stock: t.actionRemove,
  };
  const name = approvers?.find((a) => a.id === approver)?.full_name ?? "";

  const dialog = (
    <Dialog open={Boolean(req)} onOpenChange={(v) => !v && !busy && close(null)}>
      <DialogContent className="sm:max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-palm-700" />
              {t.approvalTitle}
            </DialogTitle>
            <DialogDescription>{t.approvalHint}</DialogDescription>
          </DialogHeader>
          {req && (
            <div className="rounded-lg bg-palm-50 px-3 py-2 text-sm">
              <p className="font-semibold text-palm-900">{label[req.action]}</p>
              {req.detail && <p className="mt-0.5 text-muted-foreground">{req.detail}</p>}
            </div>
          )}
          {approvers && approvers.length === 0 ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{t.noApprovers}</p>
          ) : (
            <>
              <Field label={t.approver} htmlFor="appr-who">
                <select id="appr-who" className={nativeSelect} value={approver} onChange={(e) => setApprover(e.target.value)}>
                  {(approvers ?? []).map((a) => (
                    <option key={a.id} value={a.id}>{a.full_name}</option>
                  ))}
                </select>
              </Field>
              <Field label={dict.common.reason} htmlFor="appr-reason" required>
                <Input id="appr-reason" value={reason} onChange={(e) => setReason(e.target.value)} minLength={3} maxLength={300} required />
              </Field>
              <Field label={t.pin} htmlFor="appr-pin" required>
                <Input
                  id="appr-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  pattern="\d{4,8}"
                  maxLength={8}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                  className="text-center text-2xl tracking-[0.5em]"
                  required
                />
              </Field>
            </>
          )}
          {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(null)} disabled={busy}>{dict.common.cancel}</Button>
            <Button type="submit" disabled={busy || !approver || pin.length < 4 || reason.trim().length < 3}>
              {busy ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
              {name ? `${t.approve} · ${name}` : t.approve}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );

  return { ask, dialog, approvedBy: (n: string) => tpl(t.approved, { name: n }) };
}
