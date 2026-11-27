"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, FilePen, Loader2, Minus, PauseCircle, PlayCircle, Plus, Printer, RotateCcw, ScanBarcode, ShieldCheck, ShoppingBag, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useApproval, type ApprovalAction } from "@/components/erp/approval-dialog";
import { BarcodeScanner } from "@/components/erp/barcode-scanner";
import { EntitySelect, type Option } from "@/components/erp/entity-select";
import { Field, nativeSelect } from "@/components/erp/field";
import { Money } from "@/components/erp/money";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/client";
import { tpl } from "@/lib/i18n/dictionaries/en";
import { fmtMoney, fmtNumber, todayRiyadh } from "@/lib/i18n/format";
import { CURRENCIES, fmtCurrency, type Currency } from "@/lib/erp/currency";
import { cn } from "@/lib/utils";
import { createSale } from "../sales/actions";
import { QuickCustomer } from "../sales/sale-editor";
import { clearCart, findInvoice, previewPromos, saveCart, type PromoPreview } from "./actions";

export type PosProduct = {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  other: string;
  variety: string;
  grade: string | null;
  unit: string;
  weight_kg: number;
  retail: number;
  wholesale: number | null;
  stock: Record<string, number>;
  image: string | null;
  /** delivery charge, packaging, cards: no stock */
  service?: boolean;
};
export type SavedCart = {
  slot: number;
  status: CartStatus;
  customer_id: string | null;
  storage_id: string | null;
  data: Partial<CartData>;
  saved_lines: { id: string; qty: string }[] | null;
};
type Named = { id: string; name_en: string; name_ar: string };
type Customer = Option & { email: string | null; driver_id?: string | null };
type Driver = Option & { commission: string };
type Mode = "retail" | "wholesale" | "custom";
type Line = { id: string; qty: string; mode: Mode; custom: string };
type CartStatus = "new" | "working" | "on_hold" | "draft";
type PayMode = "full" | "partial" | "credit";
type CartData = {
  lines: Line[];
  customer: string | null;
  driver: string | null;
  discount: { kind: "amt" | "pct"; value: string };
  buyer: { name: string; phone: string; id_no: string };
  fulfilment: "pickup" | "delivery";
  address: string;
  notes: string;
  currency: Currency;
};
type Cart = CartData & { slot: number; status: CartStatus; saved: { id: string; qty: string }[] | null };

const r2 = (n: number) => Math.round(n * 100) / 100;
const AUTOPRINT_KEY = "pos-autoprint";
const SLOTS = [1, 2, 3, 4, 5];
const WEIGHTS = [0.5, 1, 2, 3, 4, 5];

/** Print the 80 mm slip through a hidden frame: no new tab, no extra click. */
function printSlip(id: string, reprint = false) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  frame.src = `/print/invoice/${id}?format=receipt&autoprint=1${reprint ? "&reprint=1" : ""}`;
  const cleanup = () => {
    window.removeEventListener("message", onMsg);
    frame.remove();
  };
  const onMsg = (e: MessageEvent) => {
    if (e.origin === window.location.origin && e.source === frame.contentWindow && e.data?.type === "slip-printed") setTimeout(cleanup, 500);
  };
  window.addEventListener("message", onMsg);
  setTimeout(cleanup, 120_000);
  document.body.appendChild(frame);
}

/** total quantity per product in a list of lines */
const qtyMap = (ls: { id: string; qty: string }[]) => {
  const m = new Map<string, number>();
  for (const l of ls) m.set(l.id, (m.get(l.id) ?? 0) + (Number(l.qty) || 0));
  return m;
};
const reducedFrom = (saved: { id: string; qty: string }[] | null, lines: { id: string; qty: string }[]) => {
  if (!saved?.length) return false;
  const now = qtyMap(lines);
  return [...qtyMap(saved)].some(([id, q]) => (now.get(id) ?? 0) < q - 1e-9);
};

export function PosScreen({
  products,
  customers: initialCustomers,
  drivers,
  defaultCustomer,
  storages,
  accounts,
  methods,
  vat,
  loyalty,
  rates,
  totals: initialTotals,
  savedCarts,
  canCollect,
  canOverridePrice,
  canDiscount,
  canRemove,
  canAddCustomer,
}: {
  products: PosProduct[];
  customers: Customer[];
  /** drivers and agents who earn commission on customers they refer */
  drivers: Driver[];
  defaultCustomer: string | null;
  storages: Named[];
  accounts: (Named & { kind: "cash" | "bank" })[];
  methods: (Named & { code: string; requires_verification: boolean })[];
  vat: { enabled: boolean; rate: number };
  loyalty: { enabled: boolean; pointValue: number; minRedeem: number };
  rates: Partial<Record<Currency, number>>;
  totals: { today: number; todayCount: number; month: number; monthCount: number };
  savedCarts: SavedCart[];
  canCollect: boolean;
  canOverridePrice: boolean;
  canDiscount: boolean;
  canRemove: boolean;
  canAddCustomer: boolean;
}) {
  const { dict, locale } = useI18n();
  const t = dict.erp.pos;
  const router = useRouter();
  const name = (r: Named) => (locale === "ar" ? r.name_ar : r.name_en);
  const approval = useApproval();
  const driverOf = useCallback((id: string | null) => initialCustomers.find((c) => c.value === id)?.driver_id ?? null, [initialCustomers]);

  const blank = useCallback(
    (slot: number): Cart => ({
      slot,
      status: "new",
      saved: null,
      lines: [],
      customer: defaultCustomer,
      driver: driverOf(defaultCustomer),
      discount: { kind: "amt", value: "" },
      buyer: { name: "", phone: "", id_no: "" },
      fulfilment: "pickup",
      address: "",
      notes: "",
      currency: "SAR",
    }),
    [defaultCustomer, driverOf],
  );

  const [carts, setCarts] = useState<Cart[]>(() => {
    const restored = savedCarts.map((c) => ({ ...blank(c.slot), ...c.data, slot: c.slot, status: c.status, customer: c.customer_id ?? defaultCustomer, saved: c.saved_lines }));
    return restored.length ? restored.sort((a, b) => a.slot - b.slot) : [blank(1)];
  });
  const [active, setActive] = useState(() => carts.find((c) => c.status === "working")?.slot ?? carts[0].slot);
  const cart = carts.find((c) => c.slot === active) ?? carts[0];
  const patchCart = useCallback((slot: number, patch: Partial<Cart> | ((c: Cart) => Partial<Cart>)) => {
    setCarts((cs) => cs.map((c) => (c.slot === slot ? { ...c, ...(typeof patch === "function" ? patch(c) : patch) } : c)));
  }, []);
  const locked = cart.status === "on_hold" || cart.status === "draft";

  const [stock, setStock] = useState(() => Object.fromEntries(products.map((p) => [p.id, p.stock])));
  const [storage, setStorage] = useState(() => {
    const sums = storages.map((s) => [s.id, products.reduce((n, p) => n + (p.stock[s.id] ?? 0), 0)] as const);
    return savedCarts.find((c) => c.storage_id)?.storage_id ?? sums.sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  });
  const [query, setQuery] = useState("");
  const [variety, setVariety] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [customers, setCustomers] = useState(initialCustomers);
  const [customerEmail, setCustomerEmail] = useState("");
  const [payMode, setPayMode] = useState<PayMode>(canCollect ? "full" : "credit");
  const [payMethod, setPayMethod] = useState(methods[0]?.id ?? "");
  const [payAccount, setPayAccount] = useState(accounts.find((a) => a.kind === "cash")?.id ?? accounts[0]?.id ?? "");
  const [partialAmt, setPartialAmt] = useState("");
  const [received, setReceived] = useState("");
  const [autoPrint, setAutoPrint] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [totals, setTotals] = useState(initialTotals);
  const [last, setLast] = useState<{ id: string; total: number } | null>(null);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnNo, setReturnNo] = useState("");
  const [coupon, setCoupon] = useState("");
  const [promo, setPromo] = useState<PromoPreview | null>(null);
  const [redeem, setRedeem] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- per-device preference, read after hydration
      if (localStorage.getItem(AUTOPRINT_KEY) === "0") setAutoPrint(false);
    } catch {}
  }, []);
  const toggleAutoPrint = (v: boolean) => {
    setAutoPrint(v);
    try {
      localStorage.setItem(AUTOPRINT_KEY, v ? "1" : "0");
    } catch {}
  };

  // ── server copy of each cart (debounced), so a reload or another device never loses a bill ──
  const pendingRemoval = useRef<Record<number, string | undefined>>({});
  const persist = useCallback(
    async (c: Cart, status: CartStatus = c.status) => {
      const { slot } = c;
      const data: CartData = {
        lines: c.lines, customer: c.customer, driver: c.driver, discount: c.discount, buyer: c.buyer,
        fulfilment: c.fulfilment, address: c.address, notes: c.notes, currency: c.currency,
      };
      const approvals = pendingRemoval.current[slot] ? [pendingRemoval.current[slot]!] : undefined;
      const res = await saveCart({ slot, status, customer_id: c.customer, storage_id: storage || null, data, approvals });
      if (res.ok) {
        pendingRemoval.current[slot] = undefined;
        if (status === "on_hold" || status === "draft" || approvals) patchCart(slot, { saved: c.lines.map(({ id, qty }) => ({ id, qty })) });
      }
      return res;
    },
    [patchCart, storage],
  );
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    const c = cart;
    if (c.status === "new" && !c.lines.length) return;
    clearTimeout(timers.current[c.slot]);
    timers.current[c.slot] = setTimeout(() => {
      // a reduced held bill is saved only after the approval is in hand
      if (reducedFrom(c.saved, c.lines) && !canRemove && !pendingRemoval.current[c.slot]) return;
      void persist(c, c.status === "new" ? "working" : c.status);
    }, 900);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- save whenever the active cart changes
  }, [cart]);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const varieties = useMemo(() => [...new Set(products.map((p) => p.variety))], [products]);
  const serviceIds = useMemo(() => new Set(products.filter((p) => p.service).map((p) => p.id)), [products]);
  const avail = useCallback((id: string) => (serviceIds.has(id) ? 1e9 : stock[id]?.[storage] ?? 0), [stock, storage, serviceIds]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter(
      (p) => (!variety || p.variety === variety) && (!q || [p.name, p.other, p.sku, p.barcode ?? "", p.variety].some((s) => s.toLowerCase().includes(q))),
    );
  }, [products, query, variety]);

  // ── prices & totals (custom prices are in the bill currency) ──
  const currency = cart.currency;
  const rate = currency === "SAR" ? 1 : rates[currency] ?? 0;
  const toCur = (sar: number) => (rate ? r2(sar / rate) : 0);
  const priceOf = (l: Line) => {
    const p = byId.get(l.id)!;
    if (l.mode === "custom") return Number(l.custom) || 0;
    return toCur(l.mode === "wholesale" && p.wholesale !== null ? p.wholesale : p.retail);
  };
  const qtyOf = (l: Line) => Number(l.qty) || 0;
  const lines = cart.lines;
  const gross = lines.reduce((s, l) => s + r2(qtyOf(l) * priceOf(l)), 0);
  const discVal = Number(cart.discount.value) || 0;
  const discount = Math.min(r2(cart.discount.kind === "pct" ? (gross * discVal) / 100 : discVal), gross);
  // offers & points are computed in SAR by the database; shown here in the bill currency
  const offerSar = promo && !promo.coupon_error ? Number(promo.discount) : 0;
  const pointsSar = redeem > 0 ? r2(redeem * loyalty.pointValue) : 0;
  const extra = rate ? Math.min(r2((offerSar + pointsSar) / rate), Math.max(gross - discount, 0)) : 0;
  const taxable = r2(gross - discount - extra);
  const vatAmt = vat.enabled ? r2((taxable * vat.rate) / 100) : 0;
  const total = r2(taxable + vatAmt);
  // mirrors the database conversion (each price converted and rounded, then totals)
  const grossSar = lines.reduce((s, l) => s + r2(qtyOf(l) * r2(priceOf(l) * rate)), 0);
  const discountSar = r2(discount * rate) + Math.min(r2(offerSar + pointsSar), Math.max(grossSar - r2(discount * rate), 0));
  const totalSar = r2(grossSar - discountSar + (vat.enabled ? r2(((grossSar - discountSar) * vat.rate) / 100) : 0));
  const count = lines.length;
  const money = (v: number) => (currency === "SAR" ? fmtMoney(v, locale) : fmtCurrency(v, currency, locale));
  const belowList = lines.filter((l) => l.mode === "custom" && r2(priceOf(l) * rate) < byId.get(l.id)!.retail - 1e-9);

  // live offers / member price / points for the open checkout
  const previewKey = open ? JSON.stringify([lines.map((l) => [l.id, l.qty, l.mode, l.custom]), coupon, cart.customer, currency]) : "";
  useEffect(() => {
    if (!previewKey) return;
    let live = true;
    const t = setTimeout(async () => {
      const res = await previewPromos(
        lines.filter((l) => qtyOf(l) > 0).map((l) => ({ product_id: l.id, qty: qtyOf(l), unit_price: r2(priceOf(l) * rate) })),
        coupon,
        cart.customer,
      );
      if (live) setPromo(res);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- previewKey captures the inputs
  }, [previewKey]);
  const points = promo?.points ?? 0;
  const canRedeem = loyalty.enabled && points >= loyalty.minRedeem && loyalty.pointValue > 0;

  // ── line editing ──
  const setLines = (fn: (ls: Line[]) => Line[]) => patchCart(active, (c) => ({ lines: fn(c.lines), status: c.status === "new" ? "working" : c.status }));
  const add = (p: PosProduct, qty = 1) => {
    if (locked) return toast.info(t.resume);
    setLines((ls) => {
      const i = ls.findIndex((l) => l.id === p.id);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, qty: String(r2(qtyOf(l) + qty)) } : l));
      return [...ls, { id: p.id, qty: String(qty), mode: "retail", custom: "" }];
    });
  };
  const setLine = (id: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  /** reducing a held/saved bill needs approval: ask first, revert if declined */
  const guardReduce = async (next: Line[]) => {
    if (canRemove || pendingRemoval.current[active] || !reducedFrom(cart.saved, next)) return true;
    const removed = [...qtyMap(cart.saved ?? [])]
      .filter(([id, q]) => (qtyMap(next).get(id) ?? 0) < q)
      .map(([id, q]) => `${byId.get(id)?.name ?? id}: ${fmtNumber(q, locale, 3)} → ${fmtNumber(qtyMap(next).get(id) ?? 0, locale, 3)}`);
    const id = await approval.ask({ action: "remove_item", detail: removed.join(" · "), old: cart.saved, new: next.map(({ id, qty }) => ({ id, qty })) });
    if (!id) return false;
    pendingRemoval.current[active] = id;
    return true;
  };
  const remove = async (id: string) => {
    const next = lines.filter((l) => l.id !== id);
    if (await guardReduce(next)) setLines(() => next);
  };
  const setQty = async (l: Line, v: string) => {
    const next = lines.map((x) => (x.id === l.id ? { ...x, qty: v } : x));
    if (Number(v) < qtyOf(l) && !(await guardReduce(next))) return;
    setLines(() => next);
  };
  const step = (l: Line, d: number) => setQty(l, String(Math.max(r2(qtyOf(l) + d), 0)));
  const setMode = (l: Line, mode: Mode) => setLine(l.id, { mode, custom: mode === "custom" && !l.custom ? String(priceOf(l)) : l.custom });

  const byCode = (code: string) => {
    const c = code.trim().toLowerCase();
    return products.find((p) => p.barcode?.toLowerCase() === c || p.sku.toLowerCase() === c);
  };
  const onScan = (code: string) => {
    const p = byCode(code);
    if (p) {
      add(p);
      toast.success(p.name, { duration: 1200 });
    } else toast.error(`${dict.common.noResults}: ${code}`);
  };
  const onSearchEnter = () => {
    const q = query.trim();
    if (!q) {
      if (count && !locked) setOpen(true); // empty search + Enter = checkout
      return;
    }
    const p = byCode(q) ?? (shown.length === 1 ? shown[0] : null);
    if (p) {
      add(p);
      setQuery("");
    } else toast.error(`${dict.common.noResults}: ${q}`);
  };

  const changeCurrency = (next: Currency) => {
    const nextRate = next === "SAR" ? 1 : rates[next] ?? 0;
    if (!nextRate) return;
    patchCart(active, (c) => ({
      currency: next,
      lines: c.lines.map((l) => (l.mode === "custom" && l.custom !== "" ? { ...l, custom: String(r2((Number(l.custom) * rate) / nextRate)) } : l)),
    }));
  };
  const setCustomer = (id: string | null) => patchCart(active, { customer: id, driver: customers.find((c) => c.value === id)?.driver_id ?? null });

  // ── carts ──
  const usedSlots = carts.map((c) => c.slot);
  const addCart = () => {
    const free = SLOTS.find((s) => !usedSlots.includes(s));
    if (!free) return toast.error(t.allCartsBusy);
    setCarts((cs) => [...cs, blank(free)].sort((a, b) => a.slot - b.slot));
    setActive(free);
    setTimeout(() => searchRef.current?.focus(), 30);
  };
  const setStatus = async (status: CartStatus) => {
    if (!count) return;
    const res = await persist(cart, status);
    if (!res.ok) return toast.error(res.error);
    patchCart(active, { status });
    toast.success(status === "on_hold" ? t.held : status === "draft" ? t.drafted : t.resume);
    // move on to a fresh cart so the next customer can be served
    if (status !== "working") {
      const fresh = carts.find((c) => c.slot !== active && c.status === "new" && !c.lines.length);
      if (fresh) setActive(fresh.slot);
      else if (carts.length < 5) addCart();
    }
  };
  const resetCart = (slot: number) => {
    pendingRemoval.current[slot] = undefined;
    setCarts((cs) => {
      const rest = cs.filter((c) => c.slot !== slot);
      const next = rest.length ? rest : [blank(1)];
      if (!rest.length || slot === active) setActive(rest.find((c) => c.status === "working")?.slot ?? next[0].slot);
      return rest.length ? rest : next;
    });
  };
  const clear = async () => {
    let approvals: string[] | undefined;
    if (cart.saved?.length && !canRemove) {
      const id = await approval.ask({ action: "remove_item", detail: tpl(t.cartN, { n: String(active) }), old: cart.saved, new: [] });
      if (!id) return;
      approvals = [id];
    }
    const res = await clearCart(active, approvals);
    if (!res.ok) return toast.error(res.error);
    if (carts.length > 1) resetCart(active);
    else setCarts([blank(active)]);
    toast.success(t.cleared);
  };

  // ── checkout ──
  const cust = customers.find((c) => c.value === cart.customer);
  const method = methods.find((m) => m.id === payMethod);
  const paidAmt = payMode === "full" ? totalSar : payMode === "partial" ? Math.min(Number(partialAmt) || 0, totalSar) : 0;
  const isCash = method?.code === "cash";
  const change = payMode === "full" && isCash && Number(received) > totalSar ? r2(Number(received) - totalSar) : 0;
  const valid = Boolean(
    cart.customer && storage && rate > 0 && count &&
      lines.every((l) => qtyOf(l) > 0 && priceOf(l) >= 0 && (l.mode !== "custom" || l.custom !== "")) &&
      (payMode !== "partial" || (paidAmt > 0 && paidAmt < totalSar)),
  );
  // choose the matching till automatically: cash → cash box, card / STC Pay / transfers → bank
  const pickMethod = (id: string) => {
    setPayMethod(id);
    const m = methods.find((x) => x.id === id);
    const want = m?.code === "cash" ? "cash" : "bank";
    const acct = accounts.find((a) => a.kind === want);
    if (acct) setPayAccount(acct.id);
  };

  const collectApprovals = async () => {
    const ids: string[] = [];
    const need: { action: ApprovalAction; detail: string; old: unknown; new: unknown }[] = [];
    if (belowList.length && !canOverridePrice)
      need.push({
        action: "price",
        detail: belowList.map((l) => `${byId.get(l.id)!.name}: ${byId.get(l.id)!.retail.toFixed(2)} → ${r2(priceOf(l) * rate).toFixed(2)} SAR`).join(" · "),
        old: belowList.map((l) => ({ product_id: l.id, price: byId.get(l.id)!.retail })),
        new: belowList.map((l) => ({ product_id: l.id, price: r2(priceOf(l) * rate) })),
      });
    if (discount > 0 && !canDiscount)
      need.push({ action: "discount", detail: `${money(gross)} − ${money(discount)} = ${money(taxable)}`, old: { total: grossSar }, new: { discount: discountSar } });
    if (reducedFrom(cart.saved, lines) && !canRemove && !pendingRemoval.current[active])
      need.push({ action: "remove_item", detail: tpl(t.cartN, { n: String(active) }), old: cart.saved, new: lines.map(({ id, qty }) => ({ id, qty })) });
    for (const n of need) {
      const id = await approval.ask(n);
      if (!id) return null;
      ids.push(id);
    }
    if (pendingRemoval.current[active]) ids.push(pendingRemoval.current[active]!);
    return ids;
  };

  const complete = async () => {
    if (!valid || busy) return;
    setError(null);
    const approvals = await collectApprovals();
    if (!approvals) return;
    setBusy(true);
    try {
      const res = await createSale(
        {
          customer_id: cart.customer!,
          currency,
          customer_email: cust && !cust.email ? customerEmail : "",
          storage_id: storage,
          driver_id: cart.driver,
          date: todayRiyadh(),
          notes: cart.notes || null,
          discount_amount: discount,
          lines: lines.map((l) => ({ product_id: l.id, qty: qtyOf(l), unit_price: priceOf(l), discount_amount: 0 })),
          payment:
            canCollect && paidAmt > 0 ? { amount: r2(paidAmt), method_id: payMethod, money_account_id: payAccount, reference: null } : null,
          delivery: cart.fulfilment === "delivery" ? { scheduled_date: todayRiyadh(), address: cart.address || null, notes: cart.notes || null } : null,
          buyer: { name: cart.buyer.name || null, phone: cart.buyer.phone || null, id_no: cart.buyer.id_no || null },
          fulfilment: cart.fulfilment,
          approvals: approvals.length ? approvals : undefined,
          cart_slot: active,
          apply_promos: true,
          coupon: promo?.coupon_error ? "" : coupon,
          redeem_points: canRedeem && redeem > 0 ? Math.min(redeem, points) : undefined,
        },
        { fast: true },
      );
      if (!res.ok || !res.data) {
        const msg = res.ok ? dict.common.error : res.error;
        setError(msg);
        toast.error(msg);
        return;
      }
      const id = res.data;
      if (autoPrint) printSlip(id);
      setStock((s) => {
        const next = { ...s };
        for (const l of lines) next[l.id] = { ...next[l.id], [storage]: r2((next[l.id]?.[storage] ?? 0) - qtyOf(l)) };
        return next;
      });
      setTotals((x) => ({ today: x.today + totalSar, todayCount: x.todayCount + 1, month: x.month + totalSar, monthCount: x.monthCount + 1 }));
      setLast({ id, total: totalSar });
      toast.success(autoPrint ? `${dict.erp.sales.posted} · ${t.printing}` : dict.erp.sales.posted, {
        action: { label: t.reprint, onClick: () => printSlip(id, true) },
      });
      // the server already removed this cart; start it afresh
      pendingRemoval.current[active] = undefined;
      setCarts((cs) => cs.map((c) => (c.slot === active ? blank(active) : c)));
      setCustomerEmail("");
      setPartialAmt("");
      setReceived("");
      setCoupon("");
      setRedeem(0);
      setPromo(null);
      setPayMode(canCollect ? "full" : "credit");
      setOpen(false);
      setTimeout(() => searchRef.current?.focus(), 50);
    } catch (e) {
      const msg = (e as Error)?.message || dict.common.error;
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const openReturn = async () => {
    const no = returnNo.trim();
    if (!no) return;
    const id = await findInvoice(no);
    if (!id) return toast.error(`${dict.common.noResults}: ${no}`);
    router.push(`/erp/sales/${id}?return=1`);
  };

  // "/" jumps to search from anywhere on the screen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA" && !open) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const unitLabel = (u: string) => dict.erp.units[u as keyof typeof dict.erp.units] ?? u;
  const statusLabel: Record<CartStatus, string> = { new: t.statusNew, working: t.statusWorking, on_hold: t.statusOnHold, draft: t.statusDraft };
  const statusTone: Record<CartStatus, string> = {
    new: "bg-muted text-muted-foreground",
    working: "bg-palm-100 text-palm-800",
    on_hold: "bg-amber-100 text-amber-900",
    draft: "bg-sky-100 text-sky-900",
  };

  return (
    <div className={cn("grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]", count > 0 && "pb-20 lg:pb-0")}>
      {approval.dialog}

      {/* ── products ─────────────────────────────── */}
      <section className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-semibold text-palm-900">{t.title}</h1>
          <div className="flex flex-wrap gap-2 text-sm">
            <Stat label={t.today} value={fmtMoney(totals.today, locale)} n={totals.todayCount} />
            <Stat label={t.month} value={fmtMoney(totals.month, locale)} n={totals.monthCount} />
            <Button variant="outline" size="sm" className="h-auto self-stretch" onClick={() => setReturnOpen(true)}>
              <RotateCcw />
              {t.returnRefund}
            </Button>
          </div>
        </div>

        {/* five independent carts */}
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label={t.cart}>
          {carts.map((c) => (
            <button
              key={c.slot}
              type="button"
              role="tab"
              aria-selected={c.slot === active}
              onClick={() => setActive(c.slot)}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-start text-sm transition-colors",
                c.slot === active ? "border-palm-800 bg-card shadow-sm ring-2 ring-palm-700/40" : "bg-card/60 hover:border-palm-700/50",
              )}
            >
              <ShoppingBag className="size-4 text-palm-700" />
              <span className="font-semibold">{tpl(t.cartN, { n: String(c.slot) })}</span>
              {c.lines.length > 0 && <span className="rounded-full bg-palm-800 px-1.5 text-xs text-cream">{c.lines.length}</span>}
              <span className={cn("rounded-full px-2 py-0.5 text-[0.68rem] font-semibold", statusTone[c.status])}>{statusLabel[c.status]}</span>
            </button>
          ))}
          {carts.length < 5 && (
            <Button variant="outline" className="h-auto shrink-0 rounded-xl" onClick={addCart}>
              <Plus />
              {t.addCart}
            </Button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-0 basis-full sm:basis-auto sm:flex-1">
            <ScanBarcode className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              ref={searchRef}
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onSearchEnter();
                } else if (e.key === "Escape") setQuery("");
              }}
              placeholder={t.searchProducts}
              aria-label={t.searchProducts}
              className="h-12 ps-11 text-base"
            />
          </div>
          <BarcodeScanner onScan={onScan} className="h-12 flex-1 px-4 sm:flex-none" />
          {storages.length > 1 && (
            <select aria-label={dict.erp.fields.storage} className={cn(nativeSelect, "h-12 w-auto max-w-44 flex-1 sm:flex-none")} value={storage} onChange={(e) => setStorage(e.target.value)}>
              {storages.map((s) => (
                <option key={s.id} value={s.id}>{name(s)}</option>
              ))}
            </select>
          )}
        </div>

        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label={dict.erp.fields.variety}>
          {[null, ...varieties].map((v) => (
            <button
              key={v ?? "all"}
              type="button"
              role="tab"
              aria-selected={variety === v}
              onClick={() => setVariety(v)}
              className={cn(
                "shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
                variety === v ? "border-palm-800 bg-palm-800 text-cream" : "bg-card text-foreground hover:border-palm-700/50",
              )}
            >
              {v ?? t.all}
            </button>
          ))}
        </div>

        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {shown.map((p, i) => {
            const a = avail(p.id);
            const inCart = lines.find((l) => l.id === p.id);
            const out = a <= 0;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={out || locked}
                  onClick={() => add(p)}
                  aria-pressed={Boolean(inCart)}
                  className={cn(
                    "group relative flex w-full flex-col overflow-hidden rounded-2xl border bg-card text-start shadow-xs transition",
                    "hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:translate-y-0",
                    inCart && "border-palm-700 ring-2 ring-palm-700/70",
                    (out || locked) && "cursor-not-allowed opacity-50 hover:translate-y-0 hover:shadow-xs",
                  )}
                >
                  <div className="relative aspect-[4/3] w-full bg-palm-50">
                    {p.image ? (
                      <Image src={p.image} alt="" fill sizes="(min-width: 1280px) 15vw, (min-width: 640px) 28vw, 45vw" quality={60} priority={i < 8} className="object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-muted-foreground"><ShoppingBag className="size-8" /></div>
                    )}
                    {inCart && (
                      <span className="absolute end-2 top-2 flex h-7 min-w-7 items-center justify-center gap-1 rounded-full bg-palm-800 px-2 text-xs font-bold text-cream shadow">
                        <Check className="size-3.5" />
                        {fmtNumber(qtyOf(inCart), locale, 3)}
                      </span>
                    )}
                    <span className={cn("absolute start-2 bottom-2 rounded-full px-2 py-0.5 text-[0.7rem] font-semibold shadow-sm", out ? "bg-destructive text-white" : "bg-white/90 text-palm-900")}>
                      {out ? t.noStock : tpl(t.left, { qty: `${fmtNumber(a, locale, 1)} ${unitLabel(p.unit)}` })}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-0.5 p-3">
                    <p className="line-clamp-1 font-semibold leading-tight">{p.name}</p>
                    <p className="line-clamp-1 text-xs text-muted-foreground">{p.variety}{p.grade ? ` · ${p.grade}` : ""}</p>
                    <p className="mt-1 font-semibold tabular-nums text-palm-800" dir="ltr">
                      {fmtMoney(p.retail, locale)} <span className="text-xs font-normal text-muted-foreground">/ {unitLabel(p.unit)}</span>
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
        {!shown.length && <p className="py-10 text-center text-muted-foreground">{dict.common.noResults}</p>}
      </section>

      {/* ── cart ─────────────────────────────── */}
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <div className="flex max-h-[calc(100dvh-6.5rem)] flex-col rounded-2xl border bg-card shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <h2 className="flex items-center gap-2 font-semibold">
              <ShoppingBag className="size-4" />
              {tpl(t.cartN, { n: String(active) })}
              <span className={cn("rounded-full px-2 py-0.5 text-[0.68rem] font-semibold", statusTone[cart.status])}>{statusLabel[cart.status]}</span>
            </h2>
            {(count > 0 || cart.saved?.length) && (
              <Button variant="ghost" size="sm" onClick={() => void clear()}>
                <Trash2 />
                {t.clear}
              </Button>
            )}
          </div>
          <div className="min-h-32 flex-1 overflow-y-auto">
            {!count ? (
              <p className="px-6 py-12 text-center text-sm text-muted-foreground">{t.emptyCart}</p>
            ) : (
              <ul className="divide-y">
                {lines.map((l) => {
                  const p = byId.get(l.id)!;
                  const short = qtyOf(l) > avail(l.id);
                  return (
                    <li key={l.id} className="space-y-2 px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{p.name}</p>
                          <p className={cn("text-xs tabular-nums", short ? "font-semibold text-destructive" : "text-muted-foreground")} dir="ltr">
                            {money(priceOf(l))}{p.unit === "kg" ? `/${dict.common.kg}` : ""} × {fmtNumber(qtyOf(l), locale, 3)} = {money(r2(qtyOf(l) * priceOf(l)))}
                          </p>
                        </div>
                        <Stepper value={l.qty} disabled={locked} onChange={(v) => void setQty(l, v)} onStep={(d) => void step(l, d)} label={p.unit === "kg" ? t.weight : dict.common.qty} />
                        <button type="button" disabled={locked} onClick={() => void remove(l.id)} className="text-muted-foreground hover:text-destructive disabled:opacity-40" aria-label={dict.common.remove}>
                          <X className="size-4" />
                        </button>
                      </div>
                      {p.unit === "kg" && !locked && <WeightPresets value={qtyOf(l)} onPick={(kg) => void setQty(l, String(kg))} locale={locale} kg={dict.common.kg} />}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="space-y-3 border-t p-4">
            {discount > 0 && (
              <div className="flex justify-between text-sm text-muted-foreground">
                <span>{t.discount}</span>
                <span className="tabular-nums" dir="ltr">− {money(discount)}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between">
              <span className="text-muted-foreground">{dict.common.total}</span>
              <span className="text-2xl font-semibold tabular-nums" dir="ltr">{money(total)}</span>
            </div>
            {locked ? (
              <Button className="h-12 w-full text-base" onClick={() => void setStatus("working")}>
                <PlayCircle />
                {t.resume}
              </Button>
            ) : (
              <>
                <Button className="h-12 w-full text-base" disabled={!count} onClick={() => setOpen(true)}>
                  {t.checkout}
                  <kbd className="ms-2 rounded border border-white/30 px-1.5 text-[0.7rem] font-normal opacity-80">Enter</kbd>
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" disabled={!count} onClick={() => void setStatus("on_hold")}>
                    <PauseCircle />
                    {t.hold}
                  </Button>
                  <Button variant="outline" disabled={!count} onClick={() => void setStatus("draft")}>
                    <FilePen />
                    {t.saveDraft}
                  </Button>
                </div>
              </>
            )}
            {last && (
              <Button variant="outline" className="w-full" onClick={() => printSlip(last.id, true)}>
                <Printer />
                {t.reprint} · <span dir="ltr">{fmtMoney(last.total, locale)}</span>
              </Button>
            )}
          </div>
        </div>
      </aside>

      {/* phones/tablets: the cart sits below the grid, so keep checkout one tap away */}
      {count > 0 && !locked && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 p-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur lg:hidden">
          <Button className="h-12 w-full justify-between text-base" onClick={() => setOpen(true)}>
            <span className="flex items-center gap-2">
              <ShoppingBag />
              {tpl(t.items, { n: String(count) })}
            </span>
            <span className="flex items-center gap-2">
              <span className="tabular-nums" dir="ltr">{money(total)}</span>· {t.checkout}
            </span>
          </Button>
        </div>
      )}

      {/* ── return / refund lookup ─────────────────── */}
      <Dialog open={returnOpen} onOpenChange={setReturnOpen}>
        <DialogContent className="sm:max-w-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void openReturn();
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>{t.returnRefund}</DialogTitle>
              <DialogDescription>{t.returnHint}</DialogDescription>
            </DialogHeader>
            <Field label={t.findInvoice} htmlFor="ret-no">
              <Input id="ret-no" dir="ltr" autoFocus value={returnNo} onChange={(e) => setReturnNo(e.target.value)} placeholder="INV-…" />
            </Field>
            <Button type="submit" className="w-full" disabled={!returnNo.trim()}>{t.open}</Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── checkout ─────────────────────────────── */}
      <Dialog open={open} onOpenChange={(v) => !busy && setOpen(v)}>
        <DialogContent
          className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl"
          onOpenAutoFocus={(e) => {
            // focus the complete button so a single Enter finishes the sale
            e.preventDefault();
            submitRef.current?.focus();
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void complete();
            }}
            onKeyDown={(e) => {
              // Enter completes the sale even when focus sits on a price/qty button or a select
              const el = e.target as HTMLElement;
              if (e.key !== "Enter" || !e.currentTarget.contains(el)) return;
              const isPlainButton = el.tagName === "BUTTON" && el.getAttribute("type") === "button" && !el.hasAttribute("aria-haspopup") && el.getAttribute("role") !== "combobox";
              if (isPlainButton || el.tagName === "SELECT") {
                e.preventDefault();
                void complete();
              }
            }}
            className="space-y-5"
          >
            <DialogHeader>
              <DialogTitle>{t.checkout} · {tpl(t.cartN, { n: String(active) })}</DialogTitle>
              <DialogDescription>{t.enterHint}</DialogDescription>
            </DialogHeader>

            <ul className="divide-y rounded-xl border">
              {lines.map((l) => {
                const p = byId.get(l.id)!;
                const below = belowList.includes(l);
                return (
                  <li key={l.id} className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-[1fr_auto] sm:items-center">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {p.name}
                        {p.grade && <span className="text-xs font-normal text-muted-foreground"> · {p.grade}</span>}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <ModeButton active={l.mode === "retail"} onClick={() => setMode(l, "retail")}>
                          {t.retail} <span dir="ltr" className="tabular-nums">{toCur(p.retail).toFixed(2)}</span>
                        </ModeButton>
                        {p.wholesale !== null && (
                          <ModeButton active={l.mode === "wholesale"} onClick={() => setMode(l, "wholesale")}>
                            {t.wholesale} <span dir="ltr" className="tabular-nums">{toCur(p.wholesale).toFixed(2)}</span>
                          </ModeButton>
                        )}
                        <ModeButton active={l.mode === "custom"} onClick={() => setMode(l, "custom")}>
                          {t.custom}
                        </ModeButton>
                        {l.mode === "custom" && (
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            autoFocus
                            value={l.custom}
                            onChange={(e) => setLine(l.id, { custom: e.target.value })}
                            className="h-8 w-28 tabular-nums"
                            aria-label={`${dict.common.unitPrice} (${currency})`}
                          />
                        )}
                        {below && !canOverridePrice && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
                            <ShieldCheck className="size-3.5" />
                            {t.needsApproval}
                          </span>
                        )}
                      </div>
                      {p.unit === "kg" && <WeightPresets className="mt-2" value={qtyOf(l)} onPick={(kg) => void setQty(l, String(kg))} locale={locale} kg={dict.common.kg} />}
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <Stepper value={l.qty} onChange={(v) => void setQty(l, v)} onStep={(d) => void step(l, d)} label={p.unit === "kg" ? t.weight : dict.common.qty} big />
                      <p className="w-28 text-end font-semibold tabular-nums" dir="ltr">{money(r2(qtyOf(l) * priceOf(l)))}</p>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={dict.erp.fields.customer} required className="sm:col-span-2">
                <div className="flex gap-2">
                  <EntitySelect className="h-10 min-w-0 flex-1" options={customers} value={cart.customer} onChange={setCustomer} />
                  {canAddCustomer && (
                    <QuickCustomer
                      onCreated={(c) => {
                        setCustomers((xs) => [...xs, c]);
                        setCustomer(c.value);
                      }}
                    />
                  )}
                </div>
              </Field>

              <fieldset className="grid grid-cols-1 gap-3 rounded-xl border p-3 sm:col-span-2 sm:grid-cols-3">
                <legend className="px-1 text-[0.82rem] font-medium">{t.customerDetails}</legend>
                <Input aria-label={dict.common.name} placeholder={dict.common.name} value={cart.buyer.name} onChange={(e) => patchCart(active, (c) => ({ buyer: { ...c.buyer, name: e.target.value } }))} />
                <Input aria-label={t.mobile} placeholder={t.mobile} dir="ltr" inputMode="tel" value={cart.buyer.phone} onChange={(e) => patchCart(active, (c) => ({ buyer: { ...c.buyer, phone: e.target.value } }))} />
                <Input aria-label={t.idNumber} placeholder={t.idNumber} dir="ltr" value={cart.buyer.id_no} onChange={(e) => patchCart(active, (c) => ({ buyer: { ...c.buyer, id_no: e.target.value } }))} />
                <div className="grid grid-cols-2 gap-2 sm:col-span-3" role="radiogroup" aria-label={t.fulfilment}>
                  <ModeButton big active={cart.fulfilment === "pickup"} onClick={() => patchCart(active, { fulfilment: "pickup" })}>{t.pickup}</ModeButton>
                  <ModeButton big active={cart.fulfilment === "delivery"} onClick={() => patchCart(active, { fulfilment: "delivery" })}>{t.delivery}</ModeButton>
                </div>
                {cart.fulfilment === "delivery" && (
                  <Input className="sm:col-span-3" aria-label={t.deliveryAddress} placeholder={t.deliveryAddress} value={cart.address} onChange={(e) => patchCart(active, { address: e.target.value })} />
                )}
                <Input className="sm:col-span-3" aria-label={t.notes} placeholder={t.notes} value={cart.notes} onChange={(e) => patchCart(active, { notes: e.target.value })} />
              </fieldset>

              {drivers.length > 0 && (
                <Field label={t.referredBy} className="sm:col-span-2">
                  <EntitySelect className="h-10" options={drivers} value={cart.driver} onChange={(v) => patchCart(active, { driver: v })} clearable placeholder={t.noReferral} />
                  {cart.driver && (
                    <p className="mt-1 text-xs text-palm-800">
                      {tpl(t.commissionTo, { name: drivers.find((d) => d.value === cart.driver)?.label ?? "" })} · {dict.erp.commissionTypes[(drivers.find((d) => d.value === cart.driver)?.commission ?? "none") as "none"]}
                    </p>
                  )}
                </Field>
              )}
              {cust && !cust.email && (
                <Field label={dict.erp.sales.customerEmail} htmlFor="pos-email">
                  <Input id="pos-email" type="email" dir="ltr" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} placeholder="name@example.com" />
                </Field>
              )}
              <Field label={dict.erp.sales.currency} htmlFor="pos-cur">
                <select id="pos-cur" className={nativeSelect} value={currency} onChange={(e) => changeCurrency(e.target.value as Currency)}>
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c} disabled={c !== "SAR" && !rates[c]}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label={t.discount} htmlFor="pos-disc" hint={discount > 0 && !canDiscount ? t.needsApproval : undefined} className="sm:col-span-2">
                <div className="flex gap-2">
                  <Input
                    id="pos-disc"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={cart.discount.value}
                    onChange={(e) => patchCart(active, (c) => ({ discount: { ...c.discount, value: e.target.value } }))}
                    className="tabular-nums"
                  />
                  <div className="grid w-32 shrink-0 grid-cols-2 gap-1" role="radiogroup">
                    <ModeButton active={cart.discount.kind === "amt"} onClick={() => patchCart(active, (c) => ({ discount: { ...c.discount, kind: "amt" } }))}>{currency}</ModeButton>
                    <ModeButton active={cart.discount.kind === "pct"} onClick={() => patchCart(active, (c) => ({ discount: { ...c.discount, kind: "pct" } }))}>%</ModeButton>
                  </div>
                </div>
              </Field>

              {canCollect && (
                <div className="space-y-3 sm:col-span-2">
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t.payMethod}>
                    <ModeButton big active={payMode === "full"} onClick={() => setPayMode("full")}>{t.paid}</ModeButton>
                    <ModeButton big active={payMode === "partial"} onClick={() => setPayMode("partial")}>{t.partial}</ModeButton>
                    <ModeButton big active={payMode === "credit"} onClick={() => setPayMode("credit")}>{t.onCredit}</ModeButton>
                  </div>
                  {payMode !== "credit" && (
                    <>
                      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={dict.erp.fields.method}>
                        {methods.map((m) => (
                          <ModeButton key={m.id} big active={payMethod === m.id} onClick={() => pickMethod(m.id)}>
                            <span className="px-3">{name(m)}</span>
                          </ModeButton>
                        ))}
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <select aria-label={dict.erp.fields.account} className={nativeSelect} value={payAccount} onChange={(e) => setPayAccount(e.target.value)}>
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>{name(a)}</option>
                          ))}
                        </select>
                        {payMode === "partial" ? (
                          <Input type="number" min="0" step="0.01" inputMode="decimal" aria-label={t.amountReceived} placeholder={`${t.amountReceived} (SAR)`} value={partialAmt} onChange={(e) => setPartialAmt(e.target.value)} className="tabular-nums" />
                        ) : isCash ? (
                          <Input type="number" min="0" step="0.01" inputMode="decimal" aria-label={t.amountReceived} placeholder={`${t.amountReceived} (SAR)`} value={received} onChange={(e) => setReceived(e.target.value)} className="tabular-nums" />
                        ) : null}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-xl border p-3 sm:grid-cols-2">
              <Field label={locale === "ar" ? "كود العرض" : "Coupon"} htmlFor="pos-coupon" error={promo?.coupon_error ?? undefined}>
                <Input id="pos-coupon" dir="ltr" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} placeholder="EID10" />
              </Field>
              {loyalty.enabled && (
                <Field
                  label={locale === "ar" ? `استبدال النقاط (الرصيد ${points})` : `Redeem points (balance ${points})`}
                  htmlFor="pos-redeem"
                  hint={canRedeem ? `1 = ${loyalty.pointValue} SAR` : locale === "ar" ? `الحد الأدنى ${loyalty.minRedeem}` : `Minimum ${loyalty.minRedeem}`}
                >
                  <Input id="pos-redeem" type="number" min="0" max={points} step="1" disabled={!canRedeem} value={redeem || ""} onChange={(e) => setRedeem(Math.max(0, Math.min(points, Math.floor(Number(e.target.value) || 0))))} />
                </Field>
              )}
              {promo && promo.applied.length > 0 && (
                <ul className="space-y-0.5 text-xs text-palm-800 sm:col-span-2">
                  {promo.applied.map((a, i) => (
                    <li key={i}>✓ {locale === "ar" ? a.name_ar : a.name_en}{Number(a.amount) > 0 ? ` · −${Number(a.amount).toFixed(2)} SAR` : ""}</li>
                  ))}
                  {promo.tier !== "standard" && <li className="text-muted-foreground">{promo.tier.toUpperCase()}</li>}
                </ul>
              )}
            </div>

            <dl className="space-y-1.5 rounded-xl bg-palm-50/60 p-4 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">{dict.common.subtotal}</dt><dd className="tabular-nums" dir="ltr">{money(gross)}</dd></div>
              {discount > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">{t.discount}</dt><dd className="tabular-nums" dir="ltr">− {money(discount)}</dd></div>}
              {extra > 0 && <div className="flex justify-between text-palm-800"><dt>{locale === "ar" ? "العروض والنقاط" : "Offers & points"}</dt><dd className="tabular-nums" dir="ltr">− {money(extra)}</dd></div>}
              {vat.enabled && <div className="flex justify-between"><dt className="text-muted-foreground">{dict.common.vat} ({vat.rate}%)</dt><dd className="tabular-nums" dir="ltr">{money(vatAmt)}</dd></div>}
              <div className="flex items-baseline justify-between text-lg font-semibold">
                <dt>{dict.common.total}</dt>
                <dd className="text-2xl tabular-nums" dir="ltr">{money(total)}</dd>
              </div>
              {currency !== "SAR" && (
                <div className="flex justify-between font-medium text-palm-800">
                  <dt>{dict.erp.sales.sarEquivalent}</dt>
                  <dd><Money value={totalSar} /></dd>
                </div>
              )}
              {canCollect && payMode !== "credit" && (
                <div className="flex justify-between"><dt className="text-muted-foreground">{dict.erp.fields.paid}</dt><dd><Money value={r2(paidAmt)} /></dd></div>
              )}
              {canCollect && payMode !== "full" && (
                <div className="flex justify-between font-semibold text-amber-900"><dt>{t.balanceDue}</dt><dd><Money value={r2(totalSar - paidAmt)} /></dd></div>
              )}
              {change > 0 && (
                <div className="flex justify-between font-semibold text-palm-800"><dt>{t.change}</dt><dd><Money value={change} /></dd></div>
              )}
            </dl>

            {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={autoPrint} onCheckedChange={(v) => toggleAutoPrint(v === true)} />
                {t.autoPrint}
              </label>
              <Button ref={submitRef} type="submit" className="h-12 px-8 text-base" disabled={!valid || busy}>
                {busy ? <Loader2 className="animate-spin" /> : <Printer />}
                {t.completeSale}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function WeightPresets({ value, onPick, locale, kg, className }: { value: number; onPick: (kg: number) => void; locale: string; kg: string; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-1", className)} role="group">
      {WEIGHTS.map((w) => (
        <button
          key={w}
          type="button"
          onClick={() => onPick(w)}
          className={cn(
            "rounded-md border px-2 py-0.5 text-xs font-medium tabular-nums transition-colors",
            Math.abs(value - w) < 1e-9 ? "border-palm-800 bg-palm-800 text-cream" : "bg-background hover:border-palm-700/50",
          )}
        >
          {w < 1 ? `${w * 1000}g` : `${fmtNumber(w, locale as "en", 0)}${kg}`}
        </button>
      ))}
    </div>
  );
}

function Stat({ label, value, n }: { label: string; value: string; n: number }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-1.5">
      <p className="text-[0.7rem] text-muted-foreground">{label}</p>
      <p className="font-semibold tabular-nums" dir="ltr">{value} <span className="text-xs font-normal text-muted-foreground">· {n}</span></p>
    </div>
  );
}

function Stepper({ value, onChange, onStep, label, big, disabled }: { value: string; onChange: (v: string) => void; onStep: (d: number) => void; label: string; big?: boolean; disabled?: boolean }) {
  const btn = cn("flex shrink-0 items-center justify-center rounded-md border bg-background hover:bg-muted disabled:opacity-40", big ? "size-10" : "size-8");
  return (
    <div className="flex items-center gap-1" dir="ltr">
      <button type="button" disabled={disabled} className={btn} onClick={() => onStep(-1)} aria-label="−1"><Minus className="size-4" /></button>
      <Input
        type="number"
        min="0"
        step="0.001"
        inputMode="decimal"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => e.target.select()}
        className={cn("px-1 text-center tabular-nums", big ? "h-10 w-20 text-base" : "h-8 w-16")}
        aria-label={label}
      />
      <button type="button" disabled={disabled} className={btn} onClick={() => onStep(1)} aria-label="+1"><Plus className="size-4" /></button>
    </div>
  );
}

function ModeButton({ active, onClick, children, big }: { active: boolean; onClick: () => void; children: React.ReactNode; big?: boolean }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg border font-medium transition-colors",
        big ? "h-11 text-sm" : "h-8 px-2.5 text-xs",
        active ? "border-palm-800 bg-palm-800 text-cream" : "bg-background hover:border-palm-700/50",
      )}
    >
      {children}
    </button>
  );
}
