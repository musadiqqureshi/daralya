"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { CartBox, CartItem } from "@/lib/site/shop-types";

const KEY = "dad-cart-v2";
type State = { items: CartItem[]; boxes: CartBox[] };
type Cart = State & {
  ready: boolean;
  count: number;
  /** add a package line (grade × package weight × boxes); the same grade and weight merge into one line */
  addPackage: (line: { product_id: string; package_kg: number; boxes: number; price: number }) => void;
  /** gift-box contents and other loose quantities */
  add: (productId: string, qty: number, box?: number) => void;
  setQty: (productId: string, qty: number, box?: number) => void;
  /** change a bag line in place (grade, package weight, box count) */
  updateLine: (index: number, patch: Partial<CartItem>) => void;
  removeLine: (index: number) => void;
  remove: (productId: string, box?: number) => void;
  addBox: (b: Omit<CartBox, "box">, items: CartItem[]) => number;
  removeBox: (box: number) => void;
  clear: () => void;
};

const Ctx = createContext<Cart | null>(null);
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const same = (i: CartItem, id: string, box?: number) => i.product_id === id && (i.box ?? 0) === (box ?? 0) && i.package_kg === undefined;
/** two package lines with the same grade and weight become one */
const merge = (items: CartItem[]) => {
  const out: CartItem[] = [];
  for (const it of items) {
    const j = it.package_kg !== undefined ? out.findIndex((o) => o.package_kg === it.package_kg && o.product_id === it.product_id && !o.box && !it.box) : -1;
    if (j >= 0) {
      const boxes = (out[j].boxes ?? 1) + (it.boxes ?? 1);
      out[j] = { ...out[j], boxes, qty: r3(boxes * it.package_kg!), price: it.price ?? out[j].price };
    } else out.push(it);
  }
  return out;
};

/** Browser-side shopping bag. Prices, weights and stock are always re-checked on the server. */
export function CartProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ items: [], boxes: [] });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the bag lives in this browser; read it after hydration
      if (raw) setState(JSON.parse(raw) as State);
    } catch {}
    setReady(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY && e.newValue) {
        try {
          setState(JSON.parse(e.newValue) as State);
        } catch {}
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const save = useCallback((fn: (s: State) => State) => {
    setState((s) => {
      const next = fn(s);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const value = useMemo<Cart>(
    () => ({
      ...state,
      ready,
      count: state.items.filter((i) => !i.box).length + state.boxes.length,
      addPackage: (l) =>
        save((s) => ({ ...s, items: merge([...s.items, { product_id: l.product_id, package_kg: l.package_kg, boxes: l.boxes, qty: r3(l.package_kg * l.boxes), price: l.price }]) })),
      add: (id, qty, box) =>
        save((s) => {
          const i = s.items.findIndex((x) => same(x, id, box));
          if (i >= 0) return { ...s, items: s.items.map((x, j) => (j === i ? { ...x, qty: r3(x.qty + qty) } : x)) };
          return { ...s, items: [...s.items, { product_id: id, qty: r3(qty), ...(box ? { box } : {}) }] };
        }),
      setQty: (id, qty, box) =>
        save((s) => ({ ...s, items: qty > 0 ? s.items.map((x) => (same(x, id, box) ? { ...x, qty: r3(qty) } : x)) : s.items.filter((x) => !same(x, id, box)) })),
      updateLine: (index, patch) =>
        save((s) => ({
          ...s,
          items: merge(
            s.items.map((x, j) => {
              if (j !== index) return x;
              const n = { ...x, ...patch };
              if (n.package_kg !== undefined) n.qty = r3(n.package_kg * (n.boxes ?? 1));
              return n;
            }),
          ),
        })),
      removeLine: (index) => save((s) => ({ ...s, items: s.items.filter((_, j) => j !== index) })),
      remove: (id, box) => save((s) => ({ ...s, items: s.items.filter((x) => !same(x, id, box)) })),
      addBox: (b, items) => {
        const no = Math.max(0, ...state.boxes.map((x) => x.box)) + 1;
        save((s) => ({ items: [...s.items, ...items.map((i) => ({ ...i, box: no }))], boxes: [...s.boxes, { ...b, box: no }] }));
        return no;
      },
      removeBox: (box) => save((s) => ({ items: s.items.filter((x) => x.box !== box), boxes: s.boxes.filter((x) => x.box !== box) })),
      clear: () => save(() => ({ items: [], boxes: [] })),
    }),
    [state, ready, save],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCart must be used inside CartProvider");
  return c;
}
