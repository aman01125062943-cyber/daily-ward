# الورد اليومي — قرآن وأذكار

تطبيق ويب لمتابعة ورد القرآن اليومي: جزء كل يوم مقسوم على الصلوات الخمس، بصفحات المصحف، مع صوت التلاوة، والأذكار وعدّادها. عربي بالكامل، RTL، وشغال أوفلاين بعد أول زيارة.

**English summary:** A daily Qur'an reading tracker (one juz a day split across the five prayers) with mushaf pages, recitation audio, and dhikr counters. Static site on GitHub Pages, offline-capable, no build step.

## الصفحات
- `index.html` — الرئيسية (ورد النهاردة + الأنصبة).
- `ward/` — القارئ (صفحات المصحف، التلاوة، أوضاع القراءة).
- `adhkar/` — الأذكار والعدّاد.
- `clip/` — صانع مقاطع القرآن: من الآية اللي بتقراها تطلع فيديو ٩:١٦ (١٠٨٠×١٩٢٠) بصوت القارئ الحقيقي.
- `privacy.html`, `terms.html` — الخصوصية والشروط.

## الكود
- `assets/app.js` — كل منطق التطبيق (الراوتر، الورد، القارئ، الإحصاءات، الترتيب).
- `assets/prayer.js` — مواقيت الصلاة.
- `assets/config.js` — إعدادات عامة (client id بتاع جوجل، مشروع جوجل). **مفيش أي مفاتيح سرية هنا.**
- `assets/analytics.js` — عدّاد زيارات مجهول (abacus.jasoncameron.dev، namespace `dailyward`).
- `clip/` — صانع المقاطع: `player.js` (الرسم على الكانفس والتسجيل)، `clip.js` (التوصيل والبيانات)، `clip.css`، `reciters.json`.
- `sw.js` — service worker (كاش `ward-v2-N`).
- `data/` — `index.json` (فهرس الأجزاء والسور)، `juz/01..30.json` (صفحات المصحف)، `adhkar.json`.
- `fonts/` — خطوط عربية محلية: **Scheherazade New** (نص القرآن — رخصة OFL في `fonts/OFL-ScheherazadeNew.txt`)، Amiri، IBM Plex Sans Arabic، Tajawal.
- `data/tanzil/` — نص تانزيل العثماني بعلامات الوقف (٣٠ ملف، جزء لكل ملف). **المصدر وطريقة التنزيل في `data/SOURCE.md`**.

## صانع المقاطع (`clip/`)
الوصول ليه من القارئ: زرار الكليب في شريط الصفحة (أو شريط ملء الشاشة)، أو بالضغط على رقم الآية في المصحف.
بيفتح على نفس السورة والآية ونفس القارئ: `clip/?s=2&a=255&to=258&r=Minshawy_Murattal_128kbps`.

- **النص** من ملفات الأجزاء بتاعة التطبيق نفسه (`data/juz/NN.json`) — نفس النص اللي في القارئ بالظبط، من غير أي مصدر خارجي.
- **الصوت** من everyayah.com بصوت القارئ الحقيقي (٨ قرّاء في `clip/reciters.json`).
- **الخط** Amiri Quran + Tajawal من `fonts/`، والفيديو ١٠٨٠×١٩٢٠ بحد أقصى ١٠ آيات.
- **التصدير** بيتم في المتصفح (MediaRecorder): webm بصوت opus، تنزيل على طول.

`data/ayah-juz.json` بيقول كل آية في أي ملف جزء — بيتولّد من ملفات الأجزاء:
```bash
node scripts/build-ayah-juz.mjs
```
شغّله تاني لو ملفات `data/juz/` اتغيّرت.

## تشغيله محليًا
```bash
cd daily-ward
python3 -m http.server 8080
# افتح http://localhost:8080/daily-ward/
```
لازم تفتح من جذر فيه اسم الفولدر `daily-ward` لأن المسارات نسبية.

## النشر
- GitHub Pages من فرع `main` في `aman01125062943-cyber/daily-ward`.
- الرابط: https://aman01125062943-cyber.github.io/daily-ward/

## إصدار جديد — مهم
1. `index.html`: `assets/app.css?v=NN` و`assets/app.js?v=NN` و`assets/prayer.js?v=NN` (خليهم نفس الرقم).
2. `sw.js`: `var VERSION = 'ward-v2-N';`
3. `analytics.js?v=` لو الملف نفسه اتغير.

## البيانات
- كل حاجة بتتخزن في `localStorage` على جهاز المستخدم: `ward.settings.v1` (الإعدادات)، `ward.log.v1` (الأنصبة والآيات والأذكار اللي خلصها)، `ward.user.v1` (بيانات حساب جوجل لو سجّل).
- **مفيش سيرفر ولا قاعدة بيانات حاليًا.** الترتيب الحالي محلي (صف المستخدم نفسه بس) ومش ترتيب حقيقي بين الناس.

## الباك إند
مفيش. الخطة: نفس Supabase بتاع تطبيق الأطفال — حساب للكبير، مزامنة تقدم، وترتيب حقيقي. السكيما في `docs/backend-schema.sql`.

## نقل الاستضافة
ستاتيك بالكامل: أي هوست (Netlify/Cloudflare Pages/nginx). سيب `sw.js` في الجذر، وخلي `index.html` نقطة الدخول. المسارات داخل `daily-ward/` نسبية، فلو غيّرت اسم الفولدر غيّر المسارات في `assets/analytics.js` (`BY_PATH`).
