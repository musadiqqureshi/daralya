import type { Bi } from "./content";

/**
 * Buyer guides: long-form, bilingual answers to the questions people search
 * for ("best dates in Madinah", "Ajwa in Madinah", "where to buy dates in
 * Madinah", "تمور المدينة"…). Each guide is a crawlable page with Article,
 * FAQPage and BreadcrumbList structured data, and is listed in the sitemap
 * and llms.txt for answer engines.
 *
 * The text states general, verifiable facts about dates and Madinah. It makes
 * no ranking, award or certification claims about the business.
 */

export type GuideSection = { heading: Bi; body: Bi[]; bullets?: Bi[] };
export type Guide = {
  slug: string;
  title: Bi;
  /** search-result title (≤ ~60 chars) */
  seoTitle: Bi;
  /** search-result description (≤ ~155 chars) */
  description: Bi;
  /** short direct answer shown first — the snippet answer engines quote */
  answer: Bi;
  keywords: { en: string[]; ar: string[] };
  sections: GuideSection[];
  faq: { q: Bi; a: Bi }[];
  /** product varieties to feature under the guide (matched against product.variety / names) */
  varieties?: string[];
  updated: string;
};

const UPDATED = "2026-11-27";

export const GUIDES: Guide[] = [
  {
    slug: "best-dates-in-madinah",
    title: { en: "Best Dates in Madinah: A Buyer's Guide", ar: "أفضل تمور المدينة المنورة: دليل المشتري" },
    seoTitle: { en: "Best Dates in Madinah — Varieties, Prices & Where to Buy", ar: "أفضل تمور المدينة المنورة — الأنواع والأسعار ومكان الشراء" },
    description: {
      en: "Which dates are best in Madinah? Ajwa, Sukkari, Safawi, Mabroom and more — how they taste, how to choose quality, and where to buy fresh dates in Madinah.",
      ar: "ما أفضل تمور المدينة المنورة؟ العجوة والسكري والصفاوي والمبروم وغيرها — مذاقها وكيف تختار الجودة وأين تشتري التمور الطازجة في المدينة.",
    },
    answer: {
      en: "The dates Madinah is best known for are Ajwa, followed by Safawi, Sukkari, Mabroom, Sagai and Anbara. Ajwa is the variety most associated with Madinah; Sukkari is the sweetest everyday favourite; Safawi and Mabroom are soft, dark and popular as gifts. Dar Al-Aaliya Dates in Al-Awali, Madinah sells all of these loose by the kilo and in gift boxes, wholesale and retail.",
      ar: "أشهر تمور المدينة المنورة هي العجوة، ثم الصفاوي والسكري والمبروم والصقعي والعنبرة. العجوة أكثر صنف ارتباطاً بالمدينة، والسكري الأحلى والأكثر طلباً يومياً، والصفاوي والمبروم طريّان داكنان ومحبوبان كهدايا. تبيع دار العالية للتمور في العوالي بالمدينة المنورة كل هذه الأصناف سائبة بالكيلو وفي علب هدايا، بالجملة والتجزئة.",
    },
    keywords: {
      en: ["best dates in Madinah", "dates in Madinah", "Madinah dates", "best dates shop Madinah", "Medina dates", "buy dates Madinah"],
      ar: ["أفضل تمور المدينة", "تمور المدينة المنورة", "محل تمور المدينة", "أفضل محل تمور في المدينة", "شراء تمور المدينة"],
    },
    varieties: ["Ajwa", "Sukkari", "Sukari", "Safawi", "Mabroom", "Sagai", "Sugai", "Anbara", "Amber"],
    sections: [
      {
        heading: { en: "The varieties Madinah is famous for", ar: "الأصناف التي تشتهر بها المدينة المنورة" },
        body: [
          {
            en: "Madinah has been a date-growing oasis for centuries, and its farms produce some of the most sought-after varieties in Saudi Arabia. When people ask for the \"best dates in Madinah\", they usually mean one of these:",
            ar: "المدينة المنورة واحة نخيل منذ قرون، وتنتج مزارعها بعضاً من أكثر أصناف التمور طلباً في المملكة. وعندما يسأل الناس عن \"أفضل تمور المدينة\" فهم يقصدون غالباً أحد هذه الأصناف:",
          },
        ],
        bullets: [
          { en: "Ajwa — small, round, near-black and soft with a gentle, slightly fruity sweetness. The variety most closely linked with Madinah.", ar: "العجوة — صغيرة مستديرة داكنة تميل إلى السواد، طرية بحلاوة لطيفة. الصنف الأكثر ارتباطاً بالمدينة المنورة." },
          { en: "Sukkari — golden, very sweet and melt-in-the-mouth. The most popular everyday date across the Kingdom.", ar: "السكري — ذهبي اللون، شديد الحلاوة، يذوب في الفم. أكثر التمور طلباً يومياً في المملكة." },
          { en: "Safawi — long, dark brown to black, soft and moist; an excellent value alternative to Ajwa.", ar: "الصفاوي — طويل، بني داكن إلى أسود، طري ورطب؛ بديل ممتاز وأوفر من العجوة." },
          { en: "Mabroom — long, slender and chewy with a light caramel taste; a favourite premium gift date.", ar: "المبروم — طويل ونحيف، ممضوغ بطعم كراميل خفيف؛ من تمور الهدايا الفاخرة المفضلة." },
          { en: "Sagai (Sugai) — two-tone, crisp-tipped and less sweet; loved with Arabic coffee.", ar: "الصقعي — بلونين وطرف مقرمش وحلاوة أخف؛ محبوب مع القهوة العربية." },
          { en: "Anbara (Amber) — large, meaty and rich; one of the most prized Madinah varieties.", ar: "العنبرة — كبيرة ولحمية وغنية؛ من أثمن أصناف المدينة المنورة." },
        ],
      },
      {
        heading: { en: "How to choose good-quality dates", ar: "كيف تختار تموراً عالية الجودة" },
        body: [
          {
            en: "Quality varies more between grades than between shops, so look at the dates themselves before you buy:",
            ar: "تختلف الجودة بين الدرجات أكثر مما تختلف بين المحلات، لذا انظر إلى التمور نفسها قبل الشراء:",
          },
        ],
        bullets: [
          { en: "Even size and colour within the box — mixed sizes usually mean a lower grade.", ar: "تجانس الحجم واللون داخل العلبة — اختلاف الأحجام يعني غالباً درجة أقل." },
          { en: "Skin that is intact and not sugary-crystallised or sticky-wet.", ar: "قشرة سليمة غير متسكّرة وغير لزجة مبللة." },
          { en: "A clean, sweet smell with no sourness.", ar: "رائحة نظيفة حلوة دون حموضة." },
          { en: "Ask for the season and how the dates were stored — cold-stored dates keep their texture far longer.", ar: "اسأل عن موسم التمر وطريقة تخزينه — التمور المحفوظة بالتبريد تحتفظ بقوامها مدة أطول بكثير." },
          { en: "Taste before buying in bulk; a good shop will always let you.", ar: "تذوّق قبل الشراء بكميات كبيرة؛ المحل الجيد يسمح لك دائماً بذلك." },
        ],
      },
      {
        heading: { en: "Prices: what affects the cost per kilo", ar: "الأسعار: ما الذي يحدد سعر الكيلو" },
        body: [
          {
            en: "Date prices in Madinah depend on the variety, the grade (size and uniformity), the season and whether you buy loose or packed. Ajwa and Anbara are normally the most expensive; Sukkari and Sagai are usually the most affordable. Buying loose by the kilo is cheaper than gift-boxed dates, and wholesale quantities are priced lower again. Ask for today's price per kilo — prices change through the season.",
            ar: "يعتمد سعر التمر في المدينة المنورة على الصنف والدرجة (الحجم والتجانس) والموسم، وعلى الشراء سائباً أو معبأً. العجوة والعنبرة عادة الأغلى، والسكري والصقعي غالباً الأوفر. الشراء السائب بالكيلو أرخص من علب الهدايا، وكميات الجملة أرخص كذلك. اسأل عن سعر الكيلو اليوم — فالأسعار تتغير خلال الموسم.",
          },
        ],
      },
      {
        heading: { en: "Buying from Dar Al-Aaliya Dates", ar: "الشراء من دار العالية للتمور" },
        body: [
          {
            en: "Dar Al-Aaliya Dates is a dates and nuts trader in Al-Awali, Madinah. Our dates are sorted by grade and kept in cold storage, and you can buy loose by the kilo (500 g, 1 kg, 2 kg and more), in gift boxes, or by the carton for wholesale. Order online, visit us, or message us on WhatsApp for prices and delivery.",
            ar: "دار العالية للتمور منشأة لتجارة التمور والمكسرات في العوالي بالمدينة المنورة. نفرز تمورنا حسب الدرجة ونحفظها مبردة، ويمكنك الشراء سائباً بالكيلو (500 غ، 1 كغ، 2 كغ وأكثر)، أو في علب هدايا، أو بالكرتون للجملة. اطلب عبر الإنترنت أو زرنا أو راسلنا على واتساب للأسعار والتوصيل.",
          },
        ],
      },
    ],
    faq: [
      {
        q: { en: "What are the best dates to buy in Madinah?", ar: "ما أفضل تمور تُشترى من المدينة المنورة؟" },
        a: { en: "Ajwa is the date Madinah is most famous for. Sukkari is the sweetest crowd-pleaser, while Safawi, Mabroom and Anbara are premium choices for gifts.", ar: "العجوة أشهر تمور المدينة المنورة. والسكري الأحلى والأكثر قبولاً، بينما الصفاوي والمبروم والعنبرة خيارات فاخرة للهدايا." },
      },
      {
        q: { en: "Which Madinah dates are the sweetest?", ar: "ما أحلى تمور المدينة؟" },
        a: { en: "Sukkari is the sweetest of the common varieties. Ajwa and Sagai are milder.", ar: "السكري أحلى الأصناف الشائعة، والعجوة والصقعي أخف حلاوة." },
      },
      {
        q: { en: "Can I buy dates in Madinah by the kilo?", ar: "هل يمكن شراء التمر بالكيلو في المدينة؟" },
        a: { en: "Yes. Dar Al-Aaliya Dates sells loose dates by weight — 500 g, 1 kg, 2 kg, 5 kg or any custom amount — as well as gift boxes and wholesale cartons.", ar: "نعم. تبيع دار العالية للتمور التمر السائب بالوزن — 500 غ، 1 كغ، 2 كغ، 5 كغ أو أي وزن تريده — إضافة إلى علب الهدايا وكراتين الجملة." },
      },
    ],
    updated: UPDATED,
  },
  {
    slug: "ajwa-dates-madinah",
    title: { en: "Ajwa Dates of Madinah", ar: "عجوة المدينة المنورة" },
    seoTitle: { en: "Ajwa Dates in Madinah — Buy Authentic Ajwa Al-Madinah", ar: "عجوة المدينة المنورة — اشترِ عجوة المدينة الأصلية" },
    description: {
      en: "Everything about Ajwa dates from Madinah: what makes Ajwa special, how to recognise genuine Ajwa, grades and storage — and where to buy Ajwa in Madinah.",
      ar: "كل ما تريد معرفته عن عجوة المدينة المنورة: ما يميزها، وكيف تعرف العجوة الأصلية، ودرجاتها وتخزينها، وأين تشتريها في المدينة.",
    },
    answer: {
      en: "Ajwa is a soft, small, round, near-black date grown in Madinah and the variety most closely associated with the city. Genuine Ajwa has fine white lines near the cap, a matte (not shiny) skin and a mild, slightly fruity sweetness. You can buy Ajwa from Dar Al-Aaliya Dates in Al-Awali, Madinah — loose by the kilo, in gift boxes or wholesale.",
      ar: "العجوة تمرة طرية صغيرة مستديرة داكنة تميل إلى السواد، تُزرع في المدينة المنورة، وهي أكثر الأصناف ارتباطاً بالمدينة. للعجوة الأصلية خطوط بيضاء دقيقة قرب القمع وقشرة غير لامعة وحلاوة خفيفة. يمكنك شراء العجوة من دار العالية للتمور في العوالي بالمدينة المنورة — سائبة بالكيلو أو في علب هدايا أو بالجملة.",
    },
    keywords: {
      en: ["Ajwa dates", "Ajwa in Madinah", "Ajwa Madinah", "Ajwa Al Madinah", "buy Ajwa dates", "Ajwa dates price", "Medina Ajwa"],
      ar: ["عجوة المدينة", "عجوة المدينة المنورة", "تمر عجوة", "سعر العجوة", "شراء عجوة المدينة", "عجوة العالية"],
    },
    varieties: ["Ajwa"],
    sections: [
      {
        heading: { en: "Why Ajwa is special", ar: "لماذا العجوة مميزة" },
        body: [
          {
            en: "Ajwa is grown in and around Madinah and holds a special place for Muslims: it is mentioned in hadith, and many pilgrims make a point of bringing Ajwa home from Madinah for family and friends. Beyond its significance, it is simply a lovely date — soft, not overly sweet, with a light fruity, almost prune-like flavour.",
            ar: "تُزرع العجوة في المدينة المنورة وما حولها، ولها مكانة خاصة لدى المسلمين؛ فقد ورد ذكرها في الحديث الشريف، ويحرص كثير من الزوار على حمل العجوة من المدينة إلى أهلهم وأصدقائهم. وهي فوق ذلك تمرة رائعة — طرية، غير مفرطة الحلاوة، بطعم فاكهي خفيف.",
          },
        ],
      },
      {
        heading: { en: "How to recognise genuine Ajwa", ar: "كيف تعرف العجوة الأصلية" },
        body: [{ en: "Other dark varieties are sometimes sold as Ajwa. Look for:", ar: "تُباع أحياناً أصناف داكنة أخرى على أنها عجوة. ابحث عن:" }],
        bullets: [
          { en: "Small to medium, rounded shape — not long like Safawi or Mabroom.", ar: "شكل مستدير صغير إلى متوسط — ليس طويلاً كالصفاوي أو المبروم." },
          { en: "Very dark brown to black, matte skin with fine wrinkles.", ar: "لون بني داكن جداً إلى أسود، وقشرة غير لامعة بتجاعيد دقيقة." },
          { en: "Faint white lines near the stem end.", ar: "خطوط بيضاء خفيفة عند طرف القمع." },
          { en: "Soft, slightly dry flesh and a mild sweetness — noticeably less sweet than Sukkari.", ar: "لب طري جاف قليلاً وحلاوة خفيفة — أقل حلاوة من السكري بوضوح." },
          { en: "Buy from a seller who can tell you the origin and season of the batch.", ar: "اشترِ من بائع يستطيع إخبارك بمصدر الدفعة وموسمها." },
        ],
      },
      {
        heading: { en: "Grades and sizes", ar: "الدرجات والأحجام" },
        body: [
          {
            en: "Ajwa is sold by grade: larger, uniform, unblemished dates command the highest price, while smaller or mixed-size Ajwa is more affordable and tastes just as good for everyday eating. Ajwa is also pressed into paste (Ajwa paste) for baking and fillings.",
            ar: "تُباع العجوة حسب الدرجة: الحبات الكبيرة المتجانسة السليمة هي الأغلى، والعجوة الأصغر أو مختلفة الأحجام أوفر سعراً وبالطعم نفسه للأكل اليومي. وتُكبس العجوة أيضاً عجينةً للخبز والحشوات.",
          },
        ],
      },
      {
        heading: { en: "Storing Ajwa and taking it home", ar: "تخزين العجوة وحملها معك" },
        body: [
          {
            en: "Keep Ajwa in an airtight container in a cool place; in the fridge it stays soft for months, and it can be frozen for up to a year. For flights, sealed boxes or vacuum packs travel best — dates are generally allowed in luggage, but check your airline and destination country's food rules.",
            ar: "احفظ العجوة في وعاء محكم في مكان بارد؛ في الثلاجة تبقى طرية لأشهر، ويمكن تجميدها حتى سنة. للسفر، العلب المغلقة أو المفرغة من الهواء هي الأفضل — والتمور مسموحة عادةً في الأمتعة، لكن تحقق من شروط شركة الطيران وبلد الوصول.",
          },
        ],
      },
    ],
    faq: [
      {
        q: { en: "Where can I buy Ajwa dates in Madinah?", ar: "أين أشتري عجوة المدينة؟" },
        a: { en: "Dar Al-Aaliya Dates in Al-Awali, Madinah sells Ajwa loose by the kilo, in gift boxes and wholesale. You can also order online or on WhatsApp.", ar: "تبيع دار العالية للتمور في العوالي بالمدينة المنورة العجوة سائبة بالكيلو وفي علب هدايا وبالجملة، ويمكنك الطلب عبر الموقع أو واتساب." },
      },
      {
        q: { en: "Why is Ajwa more expensive than other dates?", ar: "لماذا العجوة أغلى من غيرها؟" },
        a: { en: "Ajwa is grown in a limited area around Madinah and is in high demand, especially from pilgrims, so it is usually priced above everyday varieties like Sukkari.", ar: "تُزرع العجوة في نطاق محدود حول المدينة المنورة ويكثر الطلب عليها خاصة من الزوار، لذا يكون سعرها عادة أعلى من الأصناف اليومية كالسكري." },
      },
      {
        q: { en: "How long do Ajwa dates last?", ar: "كم تدوم العجوة؟" },
        a: { en: "Several weeks at room temperature in a sealed container, months in the fridge, and up to a year frozen.", ar: "عدة أسابيع في درجة حرارة الغرفة في وعاء مغلق، وأشهراً في الثلاجة، وحتى سنة مجمدة." },
      },
    ],
    updated: UPDATED,
  },
  {
    slug: "where-to-buy-dates-in-madinah",
    title: { en: "Where to Buy Dates in Madinah", ar: "أين تشتري التمور في المدينة المنورة" },
    seoTitle: { en: "Where to Buy Dates in Madinah — Dates Shop in Al-Awali", ar: "أين تشتري التمور في المدينة المنورة — محل تمور في العوالي" },
    description: {
      en: "A practical guide for visitors and residents: where to buy dates in Madinah, what to ask, buying by the kilo vs gift boxes, packing for flights, and delivery.",
      ar: "دليل عملي للزوار والمقيمين: أين تشتري التمور في المدينة المنورة، وماذا تسأل، والشراء بالكيلو أو بالعلب، وتغليفها للسفر، والتوصيل.",
    },
    answer: {
      en: "In Madinah you can buy dates at the central date market, at shops around the Prophet's Mosque, and directly from traders near the farms in districts such as Al-Awali. Dar Al-Aaliya Dates is a dates trader in Al-Awali, Madinah selling Ajwa, Sukkari, Safawi, Mabroom and more by the kilo, in gift boxes and wholesale, with online ordering, WhatsApp orders and delivery.",
      ar: "في المدينة المنورة يمكنك شراء التمور من سوق التمور المركزي، ومن المحلات حول المسجد النبوي، ومباشرة من التجار قرب المزارع في أحياء مثل العوالي. دار العالية للتمور تاجر تمور في العوالي بالمدينة المنورة يبيع العجوة والسكري والصفاوي والمبروم وغيرها بالكيلو وفي علب هدايا وبالجملة، مع الطلب عبر الإنترنت وواتساب والتوصيل.",
    },
    keywords: {
      en: ["where to buy dates in Madinah", "dates shop Madinah", "dates market Madinah", "dates near Masjid Nabawi", "dates shop Al-Awali", "Madinah dates delivery"],
      ar: ["أين أشتري تمر في المدينة", "محل تمور المدينة", "سوق التمور المدينة", "تمور قرب المسجد النبوي", "تمور العوالي", "توصيل تمور المدينة"],
    },
    sections: [
      {
        heading: { en: "Your options in Madinah", ar: "خياراتك في المدينة المنورة" },
        body: [{ en: "Most visitors buy dates in one of three places:", ar: "يشتري معظم الزوار التمور من أحد ثلاثة أماكن:" }],
        bullets: [
          { en: "The central dates market — a wide choice and lively bargaining, but quality varies stall to stall.", ar: "سوق التمور المركزي — خيارات واسعة ومساومة، لكن الجودة تختلف من بسطة لأخرى." },
          { en: "Shops near the Prophet's Mosque — convenient between prayers, usually at higher prices.", ar: "المحلات قرب المسجد النبوي — مريحة بين الصلوات، وأسعارها أعلى غالباً." },
          { en: "Traders near the farms, such as in Al-Awali — closer to the source, often better value, with wholesale available.", ar: "التجار قرب المزارع مثل العوالي — أقرب إلى المصدر، وغالباً أوفر سعراً، مع توفر الجملة." },
        ],
      },
      {
        heading: { en: "What to ask before you buy", ar: "ماذا تسأل قبل الشراء" },
        body: [{ en: "A few questions go a long way:", ar: "بعض الأسئلة تفيد كثيراً:" }],
        bullets: [
          { en: "Which variety and grade is this, and is it this season's crop?", ar: "ما الصنف والدرجة، وهل هو من محصول هذا الموسم؟" },
          { en: "Has it been kept in cold storage?", ar: "هل حُفظ في تبريد؟" },
          { en: "What is the price per kilo loose, and per box?", ar: "كم سعر الكيلو سائباً، وكم سعر العلبة؟" },
          { en: "Can I taste it first?", ar: "هل يمكنني التذوق أولاً؟" },
          { en: "Can you vacuum-pack or box it for travel, or deliver to my hotel?", ar: "هل يمكن تفريغه من الهواء أو تعبئته للسفر، أو توصيله إلى الفندق؟" },
        ],
      },
      {
        heading: { en: "Loose by the kilo, gift boxes or wholesale", ar: "سائب بالكيلو أم علب هدايا أم جملة" },
        body: [
          {
            en: "Loose dates by weight give the best value for your own use. Gift boxes cost more but are ideal for presents and travel. If you are buying for a shop, restaurant, hotel, mosque or event, ask for wholesale pricing by the carton.",
            ar: "التمر السائب بالوزن هو الأوفر للاستخدام الشخصي. علب الهدايا أغلى لكنها مثالية للإهداء والسفر. وإن كنت تشتري لمحل أو مطعم أو فندق أو مسجد أو مناسبة، فاطلب سعر الجملة بالكرتون.",
          },
        ],
      },
      {
        heading: { en: "Dar Al-Aaliya Dates, Al-Awali", ar: "دار العالية للتمور، العوالي" },
        body: [
          {
            en: "We are a dates and nuts trader in Al-Awali, Madinah. Visit us, order on this website for delivery or pickup, or message us on WhatsApp. We can build custom gift boxes and handle bulk and international enquiries.",
            ar: "نحن منشأة لتجارة التمور والمكسرات في العوالي بالمدينة المنورة. زرنا، أو اطلب من هذا الموقع للتوصيل أو الاستلام، أو راسلنا على واتساب. نجهز علب هدايا حسب الطلب ونستقبل طلبات الجملة والشحن الدولي.",
          },
        ],
      },
    ],
    faq: [
      {
        q: { en: "Is it cheaper to buy dates in Madinah?", ar: "هل التمر أرخص في المدينة المنورة؟" },
        a: { en: "Usually yes for Madinah varieties like Ajwa, Safawi and Anbara, especially when you buy loose or from traders close to the farms.", ar: "غالباً نعم لأصناف المدينة كالعجوة والصفاوي والعنبرة، خاصة عند الشراء سائباً أو من التجار القريبين من المزارع." },
      },
      {
        q: { en: "Can dates be delivered to my hotel in Madinah?", ar: "هل يمكن توصيل التمر إلى فندقي في المدينة؟" },
        a: { en: "Yes — order on our website or WhatsApp and choose delivery, giving your hotel name and room or a pickup time.", ar: "نعم — اطلب عبر موقعنا أو واتساب واختر التوصيل مع اسم الفندق ورقم الغرفة، أو حدد وقتاً للاستلام." },
      },
      {
        q: { en: "Can I take dates from Madinah on a flight?", ar: "هل يمكن حمل التمر من المدينة في الطائرة؟" },
        a: { en: "Dates are generally allowed in checked and hand luggage when sealed, but rules differ by airline and country — check before you fly.", ar: "التمور مسموحة عادةً في الأمتعة المشحونة واليدوية إذا كانت مغلفة، لكن الشروط تختلف حسب شركة الطيران والبلد — تحقق قبل السفر." },
      },
    ],
    updated: UPDATED,
  },
  {
    slug: "madinah-date-varieties",
    title: { en: "Madinah Date Varieties Explained", ar: "أصناف تمور المدينة المنورة" },
    seoTitle: { en: "Madinah Date Varieties — Ajwa, Sukkari, Safawi, Mabroom & More", ar: "أصناف تمور المدينة — العجوة والسكري والصفاوي والمبروم وغيرها" },
    description: {
      en: "Compare Madinah date varieties side by side: taste, texture, colour, sweetness and best use for Ajwa, Sukkari, Safawi, Mabroom, Sagai, Anbara, Rabia and Medjool.",
      ar: "قارن أصناف تمور المدينة: المذاق والقوام واللون والحلاوة وأفضل استخدام للعجوة والسكري والصفاوي والمبروم والصقعي والعنبرة والربيعة والمجدول.",
    },
    answer: {
      en: "The main Madinah varieties are Ajwa (small, black, mild), Sukkari (golden, very sweet), Safawi (long, dark, moist), Mabroom (long, chewy, caramel), Sagai (two-tone, less sweet), Anbara (large, rich, premium) and Rabia (dark, firm). Choose Sukkari for sweetness, Ajwa for tradition, Sagai with coffee and Anbara or Mabroom for gifts.",
      ar: "أهم أصناف تمور المدينة: العجوة (صغيرة سوداء خفيفة الحلاوة)، والسكري (ذهبي شديد الحلاوة)، والصفاوي (طويل داكن رطب)، والمبروم (طويل ممضوغ بطعم الكراميل)، والصقعي (بلونين أقل حلاوة)، والعنبرة (كبيرة غنية فاخرة)، والربيعة (داكنة متماسكة). اختر السكري للحلاوة، والعجوة للأصالة، والصقعي مع القهوة، والعنبرة أو المبروم للهدايا.",
    },
    keywords: {
      en: ["Madinah date varieties", "types of dates in Madinah", "Sukkari dates", "Safawi dates", "Mabroom dates", "Sagai dates", "Anbara dates"],
      ar: ["أنواع تمور المدينة", "أصناف التمور", "تمر سكري", "تمر صفاوي", "تمر مبروم", "تمر صقعي", "تمر عنبرة"],
    },
    sections: [
      {
        heading: { en: "Variety by variety", ar: "صنفاً صنفاً" },
        body: [{ en: "A quick comparison of the varieties you will find in Madinah:", ar: "مقارنة سريعة بين الأصناف التي ستجدها في المدينة المنورة:" }],
        bullets: [
          { en: "Ajwa — round, black, soft; mild sweetness. Best for: daily eating, gifts, tradition.", ar: "العجوة — مستديرة سوداء طرية؛ حلاوة خفيفة. الأفضل: للأكل اليومي والهدايا والأصالة." },
          { en: "Sukkari — golden, soft or semi-dry; very sweet. Best for: dessert, children, with tea.", ar: "السكري — ذهبي، طري أو نصف جاف؛ شديد الحلاوة. الأفضل: كحلوى وللأطفال ومع الشاي." },
          { en: "Safawi — long, dark, moist; medium sweet. Best for: everyday value, Ramadan iftar.", ar: "الصفاوي — طويل داكن رطب؛ حلاوة متوسطة. الأفضل: للاستخدام اليومي وإفطار رمضان." },
          { en: "Mabroom — long, slim, chewy; light caramel. Best for: premium gifts, hospitality.", ar: "المبروم — طويل نحيف ممضوغ؛ كراميل خفيف. الأفضل: للهدايا الفاخرة والضيافة." },
          { en: "Sagai — golden with a crisp tip, firm; less sweet. Best for: Arabic coffee.", ar: "الصقعي — ذهبي بطرف مقرمش، متماسك؛ أقل حلاوة. الأفضل: مع القهوة العربية." },
          { en: "Anbara — large, fleshy, small seed; rich. Best for: luxury gifts.", ar: "العنبرة — كبيرة لحمية بنواة صغيرة؛ غنية. الأفضل: للهدايا الفاخرة." },
          { en: "Rabia — dark, firm, less sticky; mild. Best for: travel and storage.", ar: "الربيعة — داكنة متماسكة أقل لزوجة؛ معتدلة. الأفضل: للسفر والتخزين." },
          { en: "Medjool (Majdool) — very large and soft; rich toffee flavour. Best for: stuffing and gifting.", ar: "المجدول — كبير جداً وطري؛ طعم توفي غني. الأفضل: للحشو والإهداء." },
        ],
      },
      {
        heading: { en: "Fresh (rutab) vs dried (tamr)", ar: "الرطب والتمر" },
        body: [
          {
            en: "Many varieties are eaten at two stages: rutab, the soft, fresh stage in late summer, and tamr, the fully ripened, drier date available all year. Rutab is seasonal and should be refrigerated; tamr keeps far longer.",
            ar: "تؤكل أصناف كثيرة في مرحلتين: الرطب، وهو المرحلة الطرية الطازجة أواخر الصيف، والتمر، وهو الثمرة مكتملة النضج الأجف المتوفرة طوال العام. الرطب موسمي ويُحفظ في الثلاجة، والتمر يدوم مدة أطول بكثير.",
          },
        ],
      },
    ],
    faq: [
      {
        q: { en: "How many types of dates are there in Madinah?", ar: "كم عدد أنواع التمور في المدينة؟" },
        a: { en: "Dozens of varieties grow in the Madinah region; the best known are Ajwa, Safawi, Sukkari, Mabroom, Sagai, Anbara and Rabia.", ar: "تُزرع عشرات الأصناف في منطقة المدينة المنورة، وأشهرها العجوة والصفاوي والسكري والمبروم والصقعي والعنبرة والربيعة." },
      },
      {
        q: { en: "Which date is best for diabetics?", ar: "ما أفضل تمر لمرضى السكري؟" },
        a: { en: "All dates contain natural sugar. Less sweet varieties such as Ajwa or Sagai are often preferred, but anyone managing blood sugar should follow their doctor's advice on portions.", ar: "تحتوي كل التمور على سكر طبيعي. تُفضَّل غالباً الأصناف الأقل حلاوة كالعجوة أو الصقعي، لكن على من يتابع سكر الدم اتباع نصيحة طبيبه في الكميات." },
      },
    ],
    updated: UPDATED,
  },
  {
    slug: "dates-gifts-from-madinah",
    title: { en: "Dates Gift Boxes from Madinah", ar: "علب هدايا التمور من المدينة المنورة" },
    seoTitle: { en: "Madinah Dates Gift Boxes — Custom Gifts for Umrah & Hajj", ar: "علب هدايا تمور المدينة — هدايا العمرة والحج حسب الطلب" },
    description: {
      en: "Bringing dates home from Madinah? Build a custom gift box with Ajwa, Sukkari, Mabroom and more, add a greeting card, and get it packed for travel or shipped.",
      ar: "تريد حمل التمر من المدينة المنورة هدية؟ صمم علبة هدايا بالعجوة والسكري والمبروم وغيرها، وأضف بطاقة إهداء، واطلب تغليفها للسفر أو شحنها.",
    },
    answer: {
      en: "The most popular gifts from Madinah are Ajwa dates, mixed boxes of Madinah varieties, and dates paired with nuts. At Dar Al-Aaliya Dates you can build a custom gift box online — choose the varieties and weights, the packaging and a greeting card — and collect it, have it delivered in Madinah, or ask about shipping abroad.",
      ar: "أشهر الهدايا من المدينة المنورة هي العجوة، وعلب مشكلة من أصناف المدينة، والتمور مع المكسرات. في دار العالية للتمور يمكنك تصميم علبة هدايا عبر الإنترنت — باختيار الأصناف والأوزان والتغليف وبطاقة الإهداء — واستلامها أو توصيلها داخل المدينة أو الاستفسار عن الشحن الدولي.",
    },
    keywords: {
      en: ["Madinah dates gift box", "Umrah gifts dates", "Hajj gifts", "dates gift box Saudi", "custom dates box", "gifts from Madinah"],
      ar: ["علب هدايا تمور", "هدايا العمرة", "هدايا الحج", "هدايا من المدينة", "علبة تمر فاخرة", "تمور هدايا"],
    },
    varieties: ["Ajwa", "Mabroom", "Anbara", "Sukkari", "Sukari"],
    sections: [
      {
        heading: { en: "Building a gift box", ar: "تصميم علبة الهدايا" },
        body: [
          {
            en: "A good gift box mixes two to four varieties so the recipient can taste the difference — for example Ajwa, Sukkari and Mabroom. Pick a box size, choose the weight of each variety, add a greeting card with your message, and we pack it neatly with the contents labelled.",
            ar: "علبة الهدايا الجيدة تجمع من صنفين إلى أربعة ليتذوق المُهدى إليه الفرق — مثل العجوة والسكري والمبروم. اختر حجم العلبة ووزن كل صنف، وأضف بطاقة إهداء برسالتك، ونغلفها بعناية مع توضيح محتوياتها.",
          },
        ],
      },
      {
        heading: { en: "Gifts for Umrah and Hajj", ar: "هدايا العمرة والحج" },
        body: [
          {
            en: "Pilgrims often need many small gifts. Ask us for multiple identical boxes or 250 g–500 g packs — they are easy to carry and to share. We can prepare the order ahead of your departure day.",
            ar: "يحتاج المعتمرون والحجاج غالباً إلى هدايا صغيرة كثيرة. اطلب منا علباً متطابقة متعددة أو عبوات 250–500 غ — سهلة الحمل والتوزيع. ويمكننا تجهيز الطلب قبل يوم سفرك.",
          },
        ],
      },
      {
        heading: { en: "Shipping abroad", ar: "الشحن خارج المملكة" },
        body: [
          {
            en: "For international orders, send an international shipping enquiry with the destination country and quantity. Import rules for food differ by country, so we confirm what is possible before you pay.",
            ar: "للطلبات الدولية، أرسل استفسار شحن دولي مع بلد الوصول والكمية. تختلف أنظمة استيراد الأغذية من بلد لآخر، لذا نؤكد الإمكانية قبل الدفع.",
          },
        ],
      },
    ],
    faq: [
      {
        q: { en: "What is the best gift to bring from Madinah?", ar: "ما أفضل هدية من المدينة المنورة؟" },
        a: { en: "Ajwa dates are the classic gift from Madinah. A mixed box with Ajwa, Sukkari and Mabroom is a popular choice.", ar: "العجوة هي الهدية التقليدية من المدينة المنورة، والعلبة المشكلة بالعجوة والسكري والمبروم خيار محبوب." },
      },
      {
        q: { en: "Can I add a message to the gift box?", ar: "هل يمكن إضافة رسالة إلى علبة الهدية؟" },
        a: { en: "Yes — the gift box builder lets you add a greeting card and your own message.", ar: "نعم — تتيح أداة تصميم العلبة إضافة بطاقة إهداء ورسالتك الخاصة." },
      },
    ],
    updated: UPDATED,
  },
  {
    slug: "wholesale-dates-madinah",
    title: { en: "Wholesale Dates in Madinah", ar: "تمور بالجملة في المدينة المنورة" },
    seoTitle: { en: "Wholesale Dates Supplier in Madinah — Bulk Dates by the Carton", ar: "مورد تمور بالجملة في المدينة المنورة — تمور بالكرتون" },
    description: {
      en: "Bulk and wholesale dates from Madinah for shops, hotels, restaurants, caterers, mosques and events. Ajwa, Sukkari, Safawi and more by the carton, with delivery.",
      ar: "تمور بالجملة من المدينة المنورة للمحلات والفنادق والمطاعم والمطابخ والمساجد والمناسبات. عجوة وسكري وصفاوي وغيرها بالكرتون مع التوصيل.",
    },
    answer: {
      en: "Dar Al-Aaliya Dates supplies wholesale dates from Al-Awali, Madinah — Ajwa, Sukkari, Safawi, Mabroom, Sagai and more by the carton or in bulk, cold-stored and graded, with delivery by our own drivers. Send a wholesale enquiry with the varieties and quantities you need for a price.",
      ar: "تورّد دار العالية للتمور التمور بالجملة من العوالي بالمدينة المنورة — العجوة والسكري والصفاوي والمبروم والصقعي وغيرها بالكرتون أو بالكميات الكبيرة، مفروزة ومحفوظة بالتبريد، مع التوصيل بسائقينا. أرسل طلب جملة بالأصناف والكميات المطلوبة لعرض السعر.",
    },
    keywords: {
      en: ["wholesale dates Madinah", "bulk dates Saudi Arabia", "dates supplier Madinah", "dates distributor", "dates for hotels", "Ramadan dates bulk"],
      ar: ["تمور بالجملة المدينة", "مورد تمور", "موزع تمور", "تمور للفنادق", "تمور رمضان بالجملة", "تمور بالكرتون"],
    },
    sections: [
      {
        heading: { en: "Who we supply", ar: "من نورّد لهم" },
        body: [{ en: "We supply dates in bulk to:", ar: "نورّد التمور بالجملة إلى:" }],
        bullets: [
          { en: "Shops, supermarkets and dates retailers", ar: "المحلات والأسواق ومتاجر التمور" },
          { en: "Hotels, restaurants and caterers", ar: "الفنادق والمطاعم ومطابخ الإعاشة" },
          { en: "Mosques, charities and Ramadan iftar programmes", ar: "المساجد والجمعيات وبرامج إفطار الصائم" },
          { en: "Events, weddings and corporate gifting", ar: "المناسبات والأعراس وهدايا الشركات" },
        ],
      },
      {
        heading: { en: "How wholesale ordering works", ar: "كيف يتم طلب الجملة" },
        body: [
          {
            en: "Send a wholesale enquiry with the varieties, grades and quantities you need and your delivery location. We reply with availability and pricing, and repeat customers can buy on account. Every batch is graded and cold-stored, and we can tell you its origin and receiving date.",
            ar: "أرسل طلب جملة بالأصناف والدرجات والكميات المطلوبة وموقع التوصيل، ونرد عليك بالتوفر والأسعار، ويمكن للعملاء الدائمين الشراء بالآجل. كل دفعة مفروزة ومحفوظة بالتبريد، ونستطيع إخبارك بمصدرها وتاريخ استلامها.",
          },
        ],
      },
    ],
    faq: [
      {
        q: { en: "What is the minimum wholesale order?", ar: "ما الحد الأدنى لطلب الجملة؟" },
        a: { en: "It depends on the variety; send an enquiry and we will confirm carton sizes and pricing.", ar: "يعتمد على الصنف؛ أرسل استفساراً وسنؤكد أحجام الكراتين والأسعار." },
      },
      {
        q: { en: "Do you deliver wholesale orders outside Madinah?", ar: "هل توصلون طلبات الجملة خارج المدينة؟" },
        a: { en: "Yes, within Saudi Arabia on request, and international shipping can be quoted separately.", ar: "نعم، داخل المملكة عند الطلب، ويُسعّر الشحن الدولي بشكل منفصل." },
      },
    ],
    updated: UPDATED,
  },
];

export const getGuide = (slug: string) => GUIDES.find((g) => g.slug === slug) ?? null;
