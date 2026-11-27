import type { Locale } from "@/lib/i18n/config";
import type { SiteContent } from "./content";
import type { PublicProduct } from "./types";

/**
 * Common buyer questions, answered from the live website content and catalogue.
 * Shown on the homepage and published as FAQPage structured data for answer engines.
 */
export function buildFaq(content: SiteContent, products: PublicProduct[], locale: Locale): { q: string; a: string }[] {
  const ar = locale === "ar";
  const c = content.contact;
  const names = products.map((p) => (ar ? p.name_ar : p.name_en));
  const list = names.length ? names.join(ar ? "، " : ", ") : ar ? "تشكيلة من التمور السعودية" : "a range of Saudi dates";
  const reach = [c.phone && (ar ? `الهاتف ${c.phone}` : `phone ${c.phone}`), c.whatsapp && (ar ? `واتساب ${c.whatsapp}` : `WhatsApp ${c.whatsapp}`)].filter(Boolean).join(ar ? " أو " : " or ");
  return ar
    ? [
        { q: "ما أفضل تمور في المدينة المنورة؟", a: "أشهر تمور المدينة المنورة العجوة، ثم الصفاوي والسكري والمبروم والصقعي والعنبرة. تبيعها دار العالية للتمور في العوالي بالكيلو وفي علب الهدايا وبالجملة، مع الطلب أونلاين والتوصيل." },
        { q: "أين أشتري عجوة المدينة؟", a: `من دار العالية للتمور في ${c.address.ar} — سائبة بالكيلو أو في علب هدايا أو بالجملة، أو اطلبها من متجرنا الإلكتروني.` },
        { q: "أين تقع دار العالية للتمور؟", a: `نحن في ${c.address.ar}. ساعات العمل: ${c.hours.ar}.` },
        { q: "ما أنواع التمور التي تبيعونها؟", a: `نوفر حالياً: ${list}.` },
        { q: "هل تبيعون بالجملة والتجزئة؟", a: "نعم، نبيع بالجملة والتجزئة للأفراد والمحلات والفنادق والمناسبات." },
        { q: "كيف أطلب أو أعرف الأسعار؟", a: `تواصل معنا عبر ${reach}، أو أرسل طلب عرض سعر من صفحة التواصل، وسيرد فريقنا بالتوفر والأسعار.` },
        { q: "ما خيارات التعبئة المتوفرة؟", a: "نبيع سائباً بالكيلو، وفي علب وكراتين حسب الكمية المطلوبة." },
        { q: "كيف تحافظون على جودة التمور؟", a: "تُفرز تمورنا وتُصنف باحترافية وتُحفظ في مستودعات مبردة حتى التسليم." },
      ]
    : [
        { q: "What are the best dates in Madinah?", a: "Madinah is most famous for Ajwa, followed by Safawi, Sukkari, Mabroom, Sagai and Anbara. Dar Al-Aaliya Dates in Al-Awali sells them by the kilo, in gift boxes and wholesale, with online ordering and delivery." },
        { q: "Where can I buy Ajwa dates in Madinah?", a: `At Dar Al-Aaliya Dates in ${c.address.en} — loose by the kilo, in gift boxes or wholesale — or order from our online shop.` },
        { q: "Where is Dar Al-Aaliya Dates located?", a: `We are in ${c.address.en}. Opening days: ${c.hours.en}.` },
        { q: "Which date varieties do you sell?", a: `We currently supply: ${list}.` },
        { q: "Do you sell wholesale and retail?", a: "Yes. We sell both wholesale and retail — to individuals, shops, hotels and events." },
        { q: "How do I order or get prices?", a: `Contact us by ${reach}, or send a quotation request from the contact page and our team will reply with availability and pricing.` },
        { q: "What packaging options are available?", a: "Loose by the kilo, and in boxes and cartons depending on the quantity you need." },
        { q: "How do you keep the dates fresh?", a: "Our dates are professionally sorted and graded, then kept in cold storage until delivery." },
      ];
}
