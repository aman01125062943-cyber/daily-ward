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
