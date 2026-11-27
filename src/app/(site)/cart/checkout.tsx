"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Gift, Loader2, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useCart } from "@/components/site/cart-context";
import { useI18n } from "@/lib/i18n/client";
import { fmtWeight, type GiftBoxOption, type ShopProduct, type ShopSettings } from "@/lib/site/shop-types";
import { cn } from "@/lib/utils";
import { placeOrder, quoteBasket, type Quote } from "../shop/actions";

const input = "h-11 w-full rounded-xl border border-palm-900/15 bg-white px-3 text-palm-900 placeholder:text-muted-foreground/70 focus:border-palm-700 focus:outline-none focus:ring-2 focus:ring-palm-700/20";

export function Checkout({ products, boxes, settings, images }: { products: ShopProduct[]; boxes: GiftBoxOption[]; settings: ShopSettings | null; images: Record<string, string | null> }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const cart = useCart();
  const router = useRouter();
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const boxById = useMemo(() => new Map(boxes.map((b) => [b.id, b])), [boxes]);
  const sar = (v: number) => `${v.toLocaleString(ar ? "ar-SA" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${ar ? "ر.س" : "SAR"}`;

  const [fulfilment, setFulfilment] = useState<"delivery" | "pickup">("delivery");
  const [coupon, setCoupon] = useState("");
  const [applied, setApplied] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", email: "", city: "Madinah", address: "", hotel: "", preferred_date: "", notes: "", whatsapp_opt_in: true, country: "SA" });
  const [payment, setPayment] = useState<"cod" | "bank_transfer">(settings?.shop_cod_enabled === false ? "bank_transfer" : "cod");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [quoting, setQuoting] = useState(false);

  // drop items that are no longer sold online
  const items = cart.items.filter((i) => byId.has(i.product_id));
  const basket = { items: items.map((i) => ({ product_id: i.product_id, qty: i.qty, box: i.box })), boxes: cart.boxes.filter((b) => boxById.has(b.option_id)), fulfilment, coupon: applied || undefined };
  const basketKey = JSON.stringify(basket);

  useEffect(() => {
    const b = JSON.parse(basketKey) as typeof basket;
    if (!cart.ready || !b.items.length) return;
    let live = true;
    const t = setTimeout(async () => {
      setQuoting(true);
      const r = await quoteBasket(b);
      if (!live) return;
      setQuoting(false);
      if (r.ok && r.data) {
        setQuote(r.data);
        setQuoteErr(r.data.coupon_error);
      } else {
        setQuote(null);
        setQuoteErr(r.ok ? null : r.error);
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [basketKey, cart.ready]);

  const loose = items.filter((i) => !i.box);
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const submit = () => {
    setError(null);
    setErrors({});
    start(async () => {
      const r = await placeOrder({ ...basket, ...form, coupon: applied || undefined, payment_method: payment });
      if (!r.ok || !r.data) {
        setError(r.ok ? "Error" : r.error);
        if (!r.ok && r.fieldErrors) setErrors(r.fieldErrors);
        return;
      }
      cart.clear();
      router.push(`/track?no=${encodeURIComponent(r.data.order_no)}&t=${r.data.token}&new=1`);
    });
  };

  if (!cart.ready) return <div className="py-24 text-center text-muted-foreground"><Loader2 className="mx-auto size-6 animate-spin" /></div>;
  if (!items.length)
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <ShoppingBag className="mx-auto size-10 text-gold-600" />
        <p className="mt-4 text-lg text-palm-900">{ar ? "سلتك فارغة" : "Your basket is empty"}</p>
        <Link href="/shop" className="mt-6 inline-flex h-12 items-center rounded-full bg-palm-800 px-7 font-semibold text-cream hover:bg-palm-700">{ar ? "تسوّق التمور" : "Shop dates"}</Link>
      </div>
    );

  const line = (id: string, qty: number, box?: number) => {
    const p = byId.get(id)!;
    const name = ar ? p.name_ar : p.name_en;
    const step = p.unit === "kg" ? 0.25 : 1;
    return (
      <li key={`${id}-${box ?? 0}`} className="flex items-center gap-4 py-4">
        <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-beige">
          {images[id] && <Image src={images[id]!} alt="" fill sizes="64px" className="object-cover" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-palm-900">{name}</p>
          <p className="text-sm text-muted-foreground tabular-nums">{sar(p.price)} / {p.unit === "kg" ? (ar ? "كغ" : "kg") : p.unit}</p>
        </div>
        <div className="flex items-center gap-1" dir="ltr">
          <button type="button" aria-label="−" className="flex size-8 items-center justify-center rounded-full border border-palm-900/15" onClick={() => cart.setQty(id, Math.round((qty - step) * 1000) / 1000, box)}><Minus className="size-3.5" /></button>
          <span className="w-16 text-center text-sm font-semibold tabular-nums">{p.unit === "kg" ? fmtWeight(qty, ar) : qty}</span>
          <button type="button" aria-label="+" className="flex size-8 items-center justify-center rounded-full border border-palm-900/15" onClick={() => cart.setQty(id, Math.round((qty + step) * 1000) / 1000, box)}><Plus className="size-3.5" /></button>
        </div>
        <p className="w-24 text-end font-semibold tabular-nums text-palm-900">{sar(Math.round(qty * p.price * 100) / 100)}</p>
        {!box && (
          <button type="button" onClick={() => cart.remove(id, box)} aria-label={ar ? "حذف" : "Remove"} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button>
        )}
      </li>
    );
  };

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
      <div className="space-y-8 lg:col-span-7">
        {loose.length > 0 && (
          <section className="rounded-[1.5rem] border border-palm-900/10 bg-white/70 px-5">
            <ul className="divide-y divide-palm-900/10">{loose.map((i) => line(i.product_id, i.qty))}</ul>
          </section>
        )}
        {cart.boxes.map((b) => {
          const opt = boxById.get(b.option_id);
          if (!opt) return null;
          const inside = items.filter((i) => i.box === b.box);
          const kg = inside.reduce((s, i) => s + i.qty, 0);
          return (
            <section key={b.box} className="rounded-[1.5rem] border border-gold-500/40 bg-gold-100/40 px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 font-semibold text-palm-900"><Gift className="size-4 text-gold-700" />{ar ? opt.name_ar : opt.name_en} · {fmtWeight(kg, ar)} / {fmtWeight(opt.capacity_kg, ar)}</p>
                <button type="button" onClick={() => cart.removeBox(b.box)} className="text-sm text-muted-foreground hover:text-destructive">{ar ? "حذف العلبة" : "Remove box"}</button>
              </div>
              {b.card && <p className="mt-1 text-sm text-muted-foreground">{ar ? "بطاقة إهداء" : "Greeting card"}{b.message ? `: “${b.message}”` : ""}</p>}
              <ul className="divide-y divide-palm-900/10">{inside.map((i) => line(i.product_id, i.qty, b.box))}</ul>
            </section>
          );
        })}
        <Link href="/shop/gift-box" className="inline-flex items-center gap-2 text-sm font-semibold text-palm-800 hover:text-palm-600"><Gift className="size-4" />{ar ? "أضف علبة هدايا" : "Add a gift box"}</Link>

        <form
          className="space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <fieldset className="space-y-4">
            <legend className="font-display text-3xl font-semibold text-palm-900">{ar ? "بياناتك" : "Your details"}</legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Lbl label={ar ? "الاسم" : "Name"} err={errors.name}><input required className={input} value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" /></Lbl>
              <Lbl label={ar ? "رقم الجوال" : "Mobile number"} err={errors.phone}><input required className={input} dir="ltr" inputMode="tel" placeholder="+966 5x xxx xxxx" value={form.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" /></Lbl>
              <Lbl label={ar ? "البريد الإلكتروني (اختياري)" : "Email (optional)"} err={errors.email}><input type="email" className={input} dir="ltr" value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" /></Lbl>
              <label className="flex items-center gap-2 self-end pb-3 text-sm text-palm-900">
                <input type="checkbox" checked={form.whatsapp_opt_in} onChange={(e) => set("whatsapp_opt_in", e.target.checked)} className="size-4 accent-[#173d32]" />
                {ar ? "أرسلوا لي تحديثات الطلب على واتساب" : "Send me order updates on WhatsApp"}
              </label>
            </div>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="font-display text-3xl font-semibold text-palm-900">{ar ? "التوصيل" : "Delivery"}</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup">
              {(["delivery", "pickup"] as const).map((f) => (
                <button key={f} type="button" role="radio" aria-checked={fulfilment === f} onClick={() => setFulfilment(f)} className={cn("h-12 rounded-xl border font-semibold", fulfilment === f ? "border-palm-800 bg-palm-800 text-cream" : "border-palm-900/15 bg-white text-palm-900")}>
                  {f === "delivery" ? (ar ? "توصيل" : "Delivery") : ar ? "استلام من المحل (العوالي)" : "Pickup (Al-Awali)"}
                </button>
              ))}
            </div>
            {fulfilment === "delivery" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Lbl label={ar ? "المدينة" : "City"}><input className={input} value={form.city} onChange={(e) => set("city", e.target.value)} autoComplete="address-level2" /></Lbl>
                <Lbl label={ar ? "الفندق ورقم الغرفة (للزوار)" : "Hotel & room (visitors)"}><input className={input} value={form.hotel} onChange={(e) => set("hotel", e.target.value)} /></Lbl>
                <Lbl label={ar ? "العنوان" : "Address"} className="sm:col-span-2" err={errors.address}><input className={input} value={form.address} onChange={(e) => set("address", e.target.value)} autoComplete="street-address" /></Lbl>
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Lbl label={ar ? "التاريخ المفضل (اختياري)" : "Preferred date (optional)"}><input type="date" className={input} value={form.preferred_date} onChange={(e) => set("preferred_date", e.target.value)} /></Lbl>
              <Lbl label={ar ? "ملاحظات" : "Notes"}><input className={input} value={form.notes} onChange={(e) => set("notes", e.target.value)} /></Lbl>
            </div>
            <p className="text-sm text-muted-foreground">
              {ar ? "خارج المملكة؟ " : "Outside Saudi Arabia? "}
              <Link href="/contact?category=export" className="font-semibold text-palm-800 underline">{ar ? "أرسل استفسار شحن دولي" : "Send an international shipping enquiry"}</Link>
            </p>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="font-display text-3xl font-semibold text-palm-900">{ar ? "الدفع" : "Payment"}</legend>
            {settings?.shop_cod_enabled !== false && (
              <PayOption checked={payment === "cod"} onSelect={() => setPayment("cod")} title={ar ? "الدفع عند الاستلام" : "Cash on delivery / pickup"} body={ar ? "ادفع نقداً أو بالبطاقة عند استلام الطلب." : "Pay cash or card when you receive your order."} />
            )}
            {settings?.shop_bank_enabled !== false && (
              <PayOption checked={payment === "bank_transfer"} onSelect={() => setPayment("bank_transfer")} title={ar ? "تحويل بنكي" : "Bank transfer"} body={(ar ? settings?.shop_bank_details_ar : settings?.shop_bank_details_en) ?? ""} />
            )}
          </fieldset>

          {error && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
          <button type="submit" disabled={pending || !quote} className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-palm-800 text-lg font-semibold text-cream hover:bg-palm-700 disabled:opacity-60">
            {pending && <Loader2 className="size-5 animate-spin" />}
            {ar ? "تأكيد الطلب" : "Place order"}{quote ? ` · ${sar(quote.total)}` : ""}
          </button>
        </form>
      </div>

      <aside className="lg:col-span-5">
        <div className="sticky top-24 space-y-4 rounded-[1.5rem] border border-palm-900/10 bg-white/70 p-6">
          <h2 className="font-display text-3xl font-semibold text-palm-900">{ar ? "ملخص الطلب" : "Order summary"}</h2>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setApplied(coupon.trim().toUpperCase());
            }}
          >
            <input className={input} placeholder={ar ? "كود الخصم" : "Coupon code"} value={coupon} onChange={(e) => setCoupon(e.target.value)} dir="ltr" />
            <button type="submit" className="h-11 shrink-0 rounded-xl border border-palm-800 px-4 font-semibold text-palm-900">{ar ? "تطبيق" : "Apply"}</button>
          </form>
          {quoteErr && <p className="text-sm text-destructive">{quoteErr}</p>}
          {quote ? (
            <dl className={cn("space-y-2 text-[0.95rem]", quoting && "opacity-60")}>
              <Row k={ar ? "المجموع" : "Subtotal"} v={sar(quote.subtotal)} />
              {quote.promotions.filter((p) => p.amount > 0).map((p, i) => <Row key={i} k={ar ? p.name_ar : p.name_en} v={`− ${sar(p.amount)}`} tone="text-palm-700" />)}
              {quote.promotions.filter((p) => !p.amount).map((p, i) => <Row key={`f${i}`} k={ar ? p.name_ar : p.name_en} v="✓" tone="text-palm-700" />)}
              {fulfilment === "delivery" && <Row k={ar ? "التوصيل" : "Delivery"} v={quote.delivery_fee ? sar(quote.delivery_fee) : ar ? "مجاني" : "Free"} />}
              {quote.vat > 0 && <Row k={`${ar ? "ضريبة القيمة المضافة" : "VAT"} ${settings?.vat_rate ?? ""}%`} v={sar(quote.vat)} />}
              <div className="flex items-baseline justify-between border-t border-palm-900/15 pt-3 text-xl font-semibold text-palm-900">
                <dt>{ar ? "الإجمالي" : "Total"}</dt>
                <dd className="tabular-nums">{sar(quote.total)}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">{quoting ? (ar ? "جارٍ الحساب…" : "Calculating…") : quoteErr}</p>
          )}
          {settings?.shop_free_delivery_over && fulfilment === "delivery" && quote && quote.delivery_fee > 0 && (
            <p className="text-sm text-gold-700">{ar ? `أضف ${sar(settings.shop_free_delivery_over - (quote.subtotal - quote.discount))} للحصول على توصيل مجاني` : `Add ${sar(settings.shop_free_delivery_over - (quote.subtotal - quote.discount))} more for free delivery`}</p>
          )}
        </div>
      </aside>
    </div>
  );
}

function Lbl({ label, err, children, className }: { label: string; err?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="text-sm font-medium text-palm-900">{label}</span>
      {children}
      {err && <span className="text-xs text-destructive">{err}</span>}
    </label>
  );
}

function Row({ k, v, tone }: { k: string; v: string; tone?: string }) {
  return (
    <div className={cn("flex justify-between gap-4", tone)}>
      <dt className={tone ? "" : "text-muted-foreground"}>{k}</dt>
      <dd className="tabular-nums">{v}</dd>
    </div>
  );
}

function PayOption({ checked, onSelect, title, body }: { checked: boolean; onSelect: () => void; title: string; body: string }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onSelect} className={cn("block w-full rounded-2xl border p-4 text-start", checked ? "border-palm-800 bg-palm-50 ring-2 ring-palm-700/30" : "border-palm-900/15 bg-white")}>
      <span className="font-semibold text-palm-900">{title}</span>
      {body && <span className="mt-1 block whitespace-pre-line text-sm text-muted-foreground">{body}</span>}
    </button>
  );
}
