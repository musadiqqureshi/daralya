export const ORDER_STATUS = {
  en: { pending: "New", confirmed: "Confirmed", packing: "Packing", dispatched: "Dispatched", delivered: "Delivered", cancelled: "Cancelled" },
  ar: { pending: "جديد", confirmed: "مؤكد", packing: "قيد التجهيز", dispatched: "تم الشحن", delivered: "تم التوصيل", cancelled: "ملغى" },
};
export const orderTone: Record<string, string> = {
  pending: "bg-amber-100 text-amber-900",
  confirmed: "bg-sky-100 text-sky-900",
  packing: "bg-violet-100 text-violet-900",
  dispatched: "bg-palm-100 text-palm-800",
  delivered: "bg-emerald-100 text-emerald-900",
  cancelled: "bg-muted text-muted-foreground",
};
