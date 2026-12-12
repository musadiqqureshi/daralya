"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { AlertTriangle, Gift, Loader2, Minus, Plus, ShoppingBag, Trash2, Truck } from "lucide-react";
import { useCart } from "@/components/site/cart-context";
import { useI18n } from "@/lib/i18n/client";
import { fmtWeight, packageError, type GiftBoxOption, type PackageRules, type ShopProduct, type ShopSettings, type ShopVariety } from "@/lib/site/shop-types";
import { cn } from "@/lib/utils";
import { placeOrder, quoteBasket, type Quote } from "../shop/actions";

const input = "h-11 w-full rounded-xl border border-palm-900/15 bg-white px-3 text-palm-900 placeholder:text-muted-foreground/70 focus:border-palm-700 focus:outline-none focus:ring-2 focus:ring-palm-700/20";
const COUNTRIES: [string, string, string][] = [
  ["SA", "Saudi Arabia", "السعودية"], ["AE", "United Arab Emirates", "الإمارات"], ["KW", "Kuwait", "الكويت"], ["QA", "Qatar", "قطر"], ["BH", "Bahrain", "البحرين"],
  ["OM", "Oman", "عُمان"], ["JO", "Jordan", "الأردن"], ["EG", "Egypt", "مصر"], ["PK", "Pakistan", "باكستان"], ["IN", "India", "الهند"], ["BD", "Bangladesh", "بنغلاديش"],
  ["ID", "Indonesia", "إندونيسيا"], ["MY", "Malaysia", "ماليزيا"], ["TR", "Türkiye", "تركيا"], ["GB", "United Kingdom", "المملكة المتحدة"], ["US", "United States", "الولايات المتحدة"],
  ["CA", "Canada", "كندا"], ["DE", "Germany", "ألمانيا"], ["FR", "France", "فرنسا"], ["AU", "Australia", "أستراليا"], ["ZA", "South Africa", "جنوب أفريقيا"], ["NG", "Nigeria", "نيجيريا"],
];

export function Checkout({
  varieties,
  products,
  boxes,
  settings,
  rules,
  images,
}: {
  images: Record<string, string | null>;
  varieties: ShopVariety[];
  products: ShopProduct[];
  boxes: GiftBoxOption[];
  settings: ShopSettings | null;
  rules: PackageRules;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const cart = useCart();
  const router = useRouter();
  const boxById = useMemo(() => new Map(boxes.map((b) => [b.id, b])), [boxes]);
  // every sellable grade → its variety (package lines) and loose products (gift-box contents)
  const gradeOf = useMemo(() => {
    const m = new Map<string, { v: ShopVariety; g: ShopVariety["grades"][number] }>();
    for (const v of varieties) for (const g of v.grades) m.set(g.id, { v, g });
    return m;
  }, [varieties]);
  const productOf = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const sar = (v: number) => `${v.toLocaleString(ar ? "ar-SA" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${ar ? "ر.س" : "SAR"}`;

  const [fulfilment, setFulfilment] = useState<"delivery" | "pickup">("delivery");
  const [coupon, setCoupon] = useState("");
  const [applied, setApplied] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", email: "", city: "", address: "", hotel: "", preferred_date: "", notes: "", whatsapp_opt_in: true, country: "SA" });
  const [payment, setPayment] = useState<"cod" | "bank_transfer">(settings?.shop_cod_enabled === false ? "bank_transfer" : "cod");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [quoting, setQuoting] = useState(false);

  // lines whose grade / product is still sold
  const items = cart.items
    .map((it, index) => ({ it, index }))
    .filter(({ it }) => (it.package_kg !== undefined ? gradeOf.has(it.product_id) && !gradeOf.get(it.product_id)!.g.sold_out : productOf.has(it.product_id)));
  const packageLines = items.filter(({ it }) => it.package_kg !== undefined && !it.box);
  const looseLines = items.filter(({ it }) => it.package_kg === undefined && !it.box);
  const dropped = cart.items.length - items.length;
  const stale = packageLines.filter(({ it }) => it.price !== undefined && it.price !== gradeOf.get(it.product_id)!.g.price);

  const basket = {
    items: items.map(({ it }) => ({ product_id: it.product_id, qty: it.qty, box: it.box, package_kg: it.package_kg, boxes: it.boxes, price: it.price })),
    boxes: cart.boxes.filter((b) => boxById.has(b.option_id)),
    fulfilment,
    coupon: applied || undefined,
    country: form.country,
    city: form.city || undefined,
  };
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
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [basketKey, cart.ready]);

  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));
  const acceptPrices = () => stale.forEach(({ it, index }) => cart.updateLine(index, { price: gradeOf.get(it.product_id)!.g.price }));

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
        <p className="mt-4 text-lg text-palm-900">{ar ? "سلتك فارغة" : "Your bag is empty"}</p>
        <Link href="/shop" className="mt-6 inline-flex h-12 items-center rounded-full bg-palm-800 px-7 font-semibold text-cream hover:bg-palm-700">{ar ? "تسوّق التمور" : "Shop dates"}</Link>
      </div>
    );

  const packageLine = ({ it, index }: (typeof items)[number]) => {
    const { v, g } = gradeOf.get(it.product_id)!;
    const kg = it.package_kg!;
    const n = it.boxes ?? 1;
    const opts = rules.presets.includes(kg) ? rules.presets : [...rules.presets, kg].sort((a, b) => a - b);
    const err = packageError(kg, rules, ar);
    const price = it.price ?? g.price;
    return (
      <li key={`${index}`} className="grid grid-cols-[4rem_1fr] gap-4 py-5 sm:grid-cols-[4.5rem_1fr_auto]">
        <div className="relative size-16 overflow-hidden rounded-xl bg-beige sm:size-[4.5rem]">
          {images[g.id] && <Image src={images[g.id]!} alt="" fill sizes="72px" className="object-cover" />}
        </div>
        <div className="min-w-0 space-y-2">
          <p className="font-semibold text-palm-900">
            <Link href={`/shop/${v.slug}`} className="hover:underline">{ar ? v.name_ar : v.name_en}</Link>
          </p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="sr-only" htmlFor={`g-${index}`}>{ar ? "الدرجة" : "Grade"}</label>
            <select id={`g-${index}`} className="h-9 rounded-lg border border-palm-900/15 bg-white px-2" value={g.id} onChange={(e) => cart.updateLine(index, { product_id: e.target.value, price: gradeOf.get(e.target.value)!.g.price })}>
              {v.grades.filter((x) => !x.sold_out || x.id === g.id).map((x) => (
                <option key={x.id} value={x.id}>{ar ? x.name_ar : x.name_en} · {x.price.toFixed(2)}</option>
              ))}
            </select>
            <label className="sr-only" htmlFor={`p-${index}`}>{ar ? "وزن العلبة" : "Package weight"}</label>
            <select id={`p-${index}`} className="h-9 rounded-lg border border-palm-900/15 bg-white px-2 tabular-nums" value={kg} onChange={(e) => cart.updateLine(index, { package_kg: Number(e.target.value) })}>
              {opts.map((w) => <option key={w} value={w}>{fmtWeight(w, ar)} {ar ? "/ علبة" : "/ box"}</option>)}
            </select>
            <span className="flex items-center gap-1" dir="ltr">
              <button type="button" aria-label="−" disabled={n <= 1} onClick={() => cart.updateLine(index, { boxes: n - 1 })} className="flex size-9 items-center justify-center rounded-full border border-palm-900/15 disabled:opacity-40"><Minus className="size-3.5" /></button>
              <span className="w-10 text-center font-semibold tabular-nums">{n}</span>
              <button type="button" aria-label="+" disabled={n >= rules.maxBoxes} onClick={() => cart.updateLine(index, { boxes: n + 1 })} className="flex size-9 items-center justify-center rounded-full border border-palm-900/15 disabled:opacity-40"><Plus className="size-3.5" /></button>
            </span>
            <span className="text-muted-foreground">{ar ? "علب" : "boxes"}</span>
          </div>
          <p className="text-sm text-muted-foreground tabular-nums">
            {sar(price)} / {ar ? "كغ" : "kg"} × {fmtWeight(kg, ar)} × {n} = {fmtWeight(Math.round(kg * n * 1000) / 1000, ar)}
          </p>
          {err && <p className="text-sm text-destructive">{err}</p>}
        </div>
        <div className="col-span-2 flex items-center justify-between gap-4 sm:col-span-1 sm:flex-col sm:items-end">
          <p className="font-semibold tabular-nums text-palm-900">{sar(Math.round(price * kg * n * 100) / 100)}</p>
          <button type="button" onClick={() => cart.removeLine(index)} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-destructive"><Trash2 className="size-4" />{ar ? "حذف" : "Remove"}</button>
        </div>
      </li>
    );
  };

  const looseLine = ({ it, index }: (typeof items)[number]) => {
    const p = productOf.get(it.product_id)!;
    return (
      <li key={`${index}`} className="flex items-center justify-between gap-4 py-3 text-sm">
        <span>{ar ? p.name_ar : p.name_en} · {fmtWeight(it.qty, ar)}</span>
        <span className="flex items-center gap-3">
          <span className="font-semibold tabular-nums">{sar(Math.round(it.qty * p.price * 100) / 100)}</span>
          {!it.box && <button type="button" onClick={() => cart.removeLine(index)} aria-label={ar ? "حذف" : "Remove"} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button>}
        </span>
      </li>
    );
  };

  const d = quote?.delivery;
  const deliveryText = !quote
    ? "—"
    : fulfilment === "pickup"
      ? ar ? "استلام من المحل" : "Pickup"
      : quote.shipping_quote
        ? ar ? "تُسعّر بعد الطلب" : "Quoted after order"
        : d?.free || !quote.delivery_fee
          ? ar ? "توصيل مجاني" : "Free delivery"
          : sar(quote.delivery_fee);

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
      <div className="space-y-8 lg:col-span-7">
        {dropped > 0 && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{ar ? "أُزيلت أصناف لم تعد متوفرة من سلتك." : "Items that are no longer available were left out of your bag."}</p>}
        {stale.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span className="flex items-center gap-2"><AlertTriangle className="size-4" />{ar ? "تغيّرت أسعار بعض الدرجات منذ إضافتها." : "Some grade prices changed since you added them."}</span>
            <button type="button" onClick={acceptPrices} className="rounded-full bg-amber-900 px-4 py-1.5 font-semibold text-white">{ar ? "تحديث الأسعار" : "Update prices"}</button>
          </div>
        )}
        {packageLines.length > 0 && (
          <section className="rounded-[1.5rem] border border-palm-900/10 bg-white/70 px-5">
            <ul className="divide-y divide-palm-900/10">{packageLines.map(packageLine)}</ul>
          </section>
        )}
        {looseLines.length > 0 && (
          <section className="rounded-[1.5rem] border border-palm-900/10 bg-white/70 px-5 py-2">
            <ul className="divide-y divide-palm-900/10">{looseLines.map(looseLine)}</ul>
          </section>
        )}
        {cart.boxes.map((b) => {
          const opt = boxById.get(b.option_id);
          if (!opt) return null;
          const inside = items.filter(({ it }) => it.box === b.box);
          const kg = inside.reduce((s, { it }) => s + it.qty, 0);
          return (
            <section key={b.box} className="rounded-[1.5rem] border border-gold-500/40 bg-gold-100/40 px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 font-semibold text-palm-900"><Gift className="size-4 text-gold-700" />{ar ? opt.name_ar : opt.name_en} · {fmtWeight(kg, ar)} / {fmtWeight(opt.capacity_kg, ar)}</p>
                <button type="button" onClick={() => cart.removeBox(b.box)} className="text-sm text-muted-foreground hover:text-destructive">{ar ? "حذف العلبة" : "Remove box"}</button>
              </div>
              {b.card && <p className="mt-1 text-sm text-muted-foreground">{ar ? "بطاقة إهداء" : "Greeting card"}{b.message ? `: “${b.message}”` : ""}</p>}
              <ul className="divide-y divide-palm-900/10">{inside.map(looseLine)}</ul>
            </section>
          );
        })}
        <div className="flex flex-wrap gap-4 text-sm font-semibold text-palm-800">
          <Link href="/shop" className="hover:text-palm-600">{ar ? "+ أضف صنفاً آخر" : "+ Add another variety"}</Link>
          <Link href="/shop/gift-box" className="inline-flex items-center gap-1 hover:text-palm-600"><Gift className="size-4" />{ar ? "أضف علبة هدايا" : "Add a gift box"}</Link>
        </div>

        <form
          id="checkout"
          className="scroll-mt-28 space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <fieldset className="space-y-4">
            <legend className="font-display text-3xl font-semibold text-palm-900">{ar ? "بيانات المستلم" : "Recipient details"}</legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Lbl label={ar ? "الاسم" : "Name"} err={errors.name}><input required className={input} value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" /></Lbl>
              <Lbl label={ar ? "رقم الجوال" : "Mobile number"} err={errors.phone}><input required className={input} dir="ltr" inputMode="tel" placeholder="+966 5x xxx xxxx" value={form.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" /></Lbl>
              <Lbl label={ar ? "البريد الإلكتروني (اختياري)" : "Email (optional)"} err={errors.email}><input type="email" className={input} dir="ltr" value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" /></Lbl>
              <label className="flex items-center gap-2 self-end pb-3 text-sm text-palm-900">
                <input type="checkbox" checked={form.whatsapp_opt_in} onChange={(e) => set("whatsapp_opt_in", e.target.checked)} className="size-4 accent-current" />
                {ar ? "أرسلوا لي تحديثات الطلب على واتساب" : "Send me order updates on WhatsApp"}
              </label>
            </div>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="font-display text-3xl font-semibold text-palm-900">{ar ? "التوصيل" : "Delivery"}</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup">
              {(["delivery", "pickup"] as const).map((f) => (
                <button key={f} type="button" role="radio" aria-checked={fulfilment === f} onClick={() => setFulfilment(f)} className={cn("h-12 rounded-xl border font-semibold", fulfilment === f ? "border-palm-800 bg-palm-800 text-cream" : "border-palm-900/15 bg-white text-palm-900")}>
                  {f === "delivery" ? (ar ? "توصيل / شحن" : "Delivery / shipping") : ar ? "استلام من المحل (العوالي)" : "Pickup (Al-Awali)"}
                </button>
              ))}
            </div>
            {fulfilment === "delivery" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Lbl label={ar ? "الدولة" : "Country"}>
                  <select className={input} value={form.country} onChange={(e) => set("country", e.target.value)} autoComplete="country">
                    {COUNTRIES.map(([c, en, a]) => <option key={c} value={c}>{ar ? a : en}</option>)}
                  </select>
                </Lbl>
                <Lbl label={ar ? "المدينة" : "City"} err={errors.city}><input required className={input} value={form.city} onChange={(e) => set("city", e.target.value)} autoComplete="address-level2" placeholder={ar ? "المدينة المنورة" : "Madinah"} /></Lbl>
                <Lbl label={ar ? "العنوان" : "Address"} className="sm:col-span-2" err={errors.address}><input className={input} value={form.address} onChange={(e) => set("address", e.target.value)} autoComplete="street-address" /></Lbl>
                <Lbl label={ar ? "الفندق ورقم الغرفة (للزوار، اختياري)" : "Hotel & room (visitors, optional)"} className="sm:col-span-2"><input className={input} value={form.hotel} onChange={(e) => set("hotel", e.target.value)} /></Lbl>
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Lbl label={ar ? "التاريخ المفضل (اختياري)" : "Preferred date (optional)"}><input type="date" className={input} value={form.preferred_date} onChange={(e) => set("preferred_date", e.target.value)} /></Lbl>
              <Lbl label={ar ? "ملاحظات التوصيل" : "Delivery notes"}><input className={input} value={form.notes} onChange={(e) => set("notes", e.target.value)} /></Lbl>
            </div>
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
          <button type="submit" disabled={pending || !quote || stale.length > 0} className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-palm-800 text-lg font-semibold text-cream hover:bg-palm-700 disabled:opacity-60">
            {pending && <Loader2 className="size-5 animate-spin" />}
            {ar ? "تأكيد الطلب" : "Place order"}{quote ? ` · ${sar(quote.total)}` : ""}
          </button>
          {quote?.shipping_quote && fulfilment === "delivery" && (
            <p className="text-sm text-muted-foreground">{ar ? "رسوم الشحن تُحدد بعد الطلب ونؤكدها معك قبل التجهيز." : "We'll confirm the shipping charge with you before packing."}</p>
          )}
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
              <Row k={ar ? "الوزن الإجمالي" : "Total weight"} v={fmtWeight(Number(quote.total_kg), ar)} />
              <Row k={ar ? "المجموع" : "Subtotal"} v={sar(quote.subtotal)} />
              {quote.promotions.filter((p) => p.amount > 0).map((p, i) => <Row key={i} k={ar ? p.name_ar : p.name_en} v={`− ${sar(p.amount)}`} tone="text-palm-700" />)}
              <Row k={ar ? "التوصيل" : "Delivery"} v={deliveryText} tone={quote.shipping_quote && fulfilment === "delivery" ? "text-gold-700" : undefined} />
              {quote.vat > 0 && !quote.vat_included && <Row k={`${ar ? "ضريبة القيمة المضافة" : "VAT"} ${settings?.vat_rate ?? ""}%`} v={sar(quote.vat)} />}
              <div className="flex items-baseline justify-between border-t border-palm-900/15 pt-3 text-xl font-semibold text-palm-900">
                <dt>{ar ? "الإجمالي" : "Total"}</dt>
                <dd className="tabular-nums">{sar(quote.total)}</dd>
              </div>
              {quote.vat > 0 && quote.vat_included && <p className="text-xs text-muted-foreground">{ar ? `شامل ضريبة القيمة المضافة ${sar(quote.vat)}` : `Includes VAT of ${sar(quote.vat)}`}</p>}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">{quoting ? (ar ? "جارٍ الحساب…" : "Calculating…") : quoteErr}</p>
          )}
          {quote && fulfilment === "delivery" && (
            <div className="space-y-1 rounded-xl bg-palm-50 p-3 text-sm text-palm-900">
              {d && (ar ? d.label_ar : d.label_en) && <p className="flex items-center gap-2"><Truck className="size-4 shrink-0" />{ar ? d.label_ar : d.label_en}</p>}
              {quote.packing.boxes > 1 && (
                <p className="text-muted-foreground">{ar ? `يُشحن في ${quote.packing.boxes} كراتين بحد أقصى ${quote.packing.box_kg} كغ لكل كرتون` : `Ships in ${quote.packing.boxes} cartons of up to ${quote.packing.box_kg} kg each`}</p>
              )}
            </div>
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
