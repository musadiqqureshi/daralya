"use client";
import { useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { setApprovalPin } from "@/app/erp/(app)/pos/actions";
import { Field } from "@/components/erp/field";
import { Section } from "@/components/erp/section";
import { useServerAction } from "@/components/erp/use-server-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/client";

/** Admin / Manager sets the PIN they type at the counter to approve restricted edits. */
export function ApprovalPinForm({ hasPin }: { hasPin: boolean }) {
  const { dict, locale } = useI18n();
  const t = dict.erp.pos;
  const [pin, setPin] = useState("");
  const [set, setSet] = useState(hasPin);
  const { run, pending, error } = useServerAction();
  return (
    <Section title={t.pinTitle} description={t.pinHelp}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => setApprovalPin(pin), { onSuccess: () => { setPin(""); setSet(true); } });
        }}
      >
        <p className="flex items-center gap-2 text-sm">
          <ShieldCheck className={set ? "size-4 text-palm-700" : "size-4 text-muted-foreground"} />
          {set ? (locale === "ar" ? "تم تعيين رمز الاعتماد" : "Approval PIN is set") : locale === "ar" ? "لا يوجد رمز بعد" : "No approval PIN yet"}
        </p>
        <Field label={t.pinNew} htmlFor="approval-pin">
          <Input id="approval-pin" type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
        </Field>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={pending || pin.length < 4}>
          {pending ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
          {dict.common.save}
        </Button>
      </form>
    </Section>
  );
}
