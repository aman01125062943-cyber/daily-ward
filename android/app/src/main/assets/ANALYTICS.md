# عدّاد الزيارات (Analytics)

عدّاد زيارات عام، من غير تسجيل حساب في أي خدمة ومن غير كوكيز ومن غير أي بيانات شخصية.
بيستخدم عدّاد Abacus العام: https://abacus.jasoncameron.dev

## الملفات
- `assets/analytics.js` — ملف صغير بيتحمّل من كل صفحة بالسطر:
  `<script src="assets/analytics.js?v=1" defer></script>`
- بيتبعت طلب واحد بس لكل تحميل صفحة: `GET https://abacus.jasoncameron.dev/hit/<ns>/<key>`
  بـ`fetch` مع `keepalive` و`credentials: omit` و`referrerPolicy: no-referrer`.
- مفيش كوكيز، مفيش localStorage، مفيش IP أو user id بيتخزن عندنا، والرقم مش بيتعرض في الواجهة.
- أي خطأ (الخدمة وقعت أو الشبكة قطعت) بيتلقط في صمت ومش بيوقف التطبيق ولا بيأخر التحميل.

## الـnamespace
`dailyward`

## المفاتيح (keys)
| key | الصفحة |
| --- | --- |
| `home` | `/daily-ward/` — الصفحة الرئيسية |
| `ward` | `/daily-ward/ward/` — ورد النهاردة |
| `adhkar` | `/daily-ward/adhkar/` — الأذكار |

## قراءة العدّاد
```
GET https://abacus.jasoncameron.dev/get/dailyward/home
GET https://abacus.jasoncameron.dev/get/dailyward/ward
GET https://abacus.jasoncameron.dev/get/dailyward/adhkar
```
كل واحد بيرجع JSON بالشكل: `{"value": <عدد الزيارات>}`

## قياس الجلسات (v2) — مجهول برضه
- `assets/analytics-sessions.js` — بيقيس الجلسات والمدة والشاشات، وبيتبعت لـ Supabase.
- بيتحمّل من كل صفحة بالسطرين:
  ```html
  <script>window.APP_ANALYTICS={app:"ward",url:"https://<project>.supabase.co",key:"sb_publishable_..."};</script>
  <script src="assets/analytics-sessions.js?v=1" defer></script>
  ```
- الجدول: `public.app_events` (كتابة فقط للمجهول، القراءة الخام مقفولة؛ القراءة المجمّعة عبر `rpc/analytics_live`).
- بيتبعت: معرّف جلسة عشوائي (sessionStorage، بيتمسح مع التاب)، تصنيف الجهاز/المتصفح/النظام، اسم الشاشة من الـhash، ومدة البقاء على الشاشة.
- مفيش كوكيز، مفيش أسماء/إيميلات/حسابات، ومفيش أي بيانات بتتعرض في الواجهة.
- `?qa=1` بيعلّم الزيارة كاختبار (`qa=true`) وبتتستبعد من الأرقام المعروضة.
- أي فشل في الشبكة أو الخدمة بيتلقط في صمت.
