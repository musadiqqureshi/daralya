"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { CartBox, CartItem } from "@/lib/site/shop-types";

const KEY = "dad-cart-v1";
type State = { items: CartItem[]; boxes: CartBox[] };
type Cart = State & {
  ready: boolean;
  count: number;
  add: (productId: string, qty: number, box?: number) => void;
  setQty: (productId: string, qty: number, box?: number) => void;
  remove: (productId: string, box?: number) => void;
  addBox: (b: Omit<CartBox, "box">, items: CartItem[]) => number;
  removeBox: (box: number) => void;
  clear: () => void;
};

const Ctx = createContext<Cart | null>(null);
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const same = (i: CartItem, id: string, box?: number) => i.product_id === id && (i.box ?? 0) === (box ?? 0);

/** Browser-side basket for the online shop. Prices and stock are always re-checked on the server. */
export function CartProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ items: [], boxes: [] });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the basket lives in this browser; read it after hydration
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
      add: (id, qty, box) =>
        save((s) => {
          const i = s.items.findIndex((x) => same(x, id, box));
          if (i >= 0) return { ...s, items: s.items.map((x, j) => (j === i ? { ...x, qty: r3(x.qty + qty) } : x)) };
          return { ...s, items: [...s.items, { product_id: id, qty: r3(qty), ...(box ? { box } : {}) }] };
        }),
      setQty: (id, qty, box) =>
        save((s) => ({ ...s, items: qty > 0 ? s.items.map((x) => (same(x, id, box) ? { ...x, qty: r3(qty) } : x)) : s.items.filter((x) => !same(x, id, box)) })),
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
