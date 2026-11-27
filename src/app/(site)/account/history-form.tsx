"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2, Mail } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { requestOrderHistory, signOutOrders } from "../shop/actions";

export function HistoryForm() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-4 rounded-[1.5rem] border border-palm-900/10 bg-white/70 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await requestOrderHistory(email);
          setMsg({ ok: r.ok, text: r.ok ? r.message ?? "" : r.error });
        });
      }}
    >
      <p className="text-foreground/80">{ar ? "أدخل البريد الذي استخدمته عند الطلب، وسنرسل لك رابطاً لعرض طلباتك." : "Enter the email you used when ordering and we'll send you a link to see your orders."}</p>
      <input type="email" required dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className="h-11 w-full rounded-xl border border-palm-900/15 bg-white px-3" />
      {msg && <p role="status" className={msg.ok ? "text-sm text-palm-700" : "text-sm text-destructive"}>{msg.text}</p>}
      <button type="submit" disabled={pending} className="inline-flex h-12 items-center gap-2 rounded-full bg-palm-800 px-7 font-semibold text-cream hover:bg-palm-700 disabled:opacity-60">
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
        {ar ? "أرسل الرابط" : "Email me a link"}
      </button>
    </form>
  );
}

export function SignOut() {
  const { locale } = useI18n();
  const router = useRouter();
  return (
    <button type="button" className="font-semibold text-palm-800 underline" onClick={async () => { await signOutOrders(); router.refresh(); }}>
      {locale === "ar" ? "تسجيل الخروج" : "Sign out"}
    </button>
  );
}
