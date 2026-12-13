# الورد اليومي — قرآن وأذكار

تطبيق ويب لمتابعة ورد القرآن اليومي: جزء كل يوم مقسوم على الصلوات الخمس، بصفحات المصحف، مع صوت التلاوة، والأذكار وعدّادها. عربي بالكامل، RTL، وشغال أوفلاين بعد أول زيارة.

**English summary:** A daily Qur'an reading tracker (one juz a day split across the five prayers) with mushaf pages, recitation audio, and dhikr counters. Static site on GitHub Pages, offline-capable, no build step.

## الصفحات
- `index.html` — الرئيسية (ورد النهاردة + الأنصبة).
- `ward/` — القارئ (صفحات المصحف، التلاوة، أوضاع القراءة).
- `adhkar/` — الأذكار والعدّاد.
- `privacy.html`, `terms.html` — الخصوصية والشروط.

## الكود
- `assets/app.js` — كل منطق التطبيق (الراوتر، الورد، القارئ، الإحصاءات، الترتيب).
- `assets/prayer.js` — مواقيت الصلاة.
- `assets/config.js` — إعدادات عامة (client id بتاع جوجل، مشروع جوجل). **مفيش أي مفاتيح سرية هنا.**
- `assets/analytics.js` — عدّاد زيارات مجهول (abacus.jasoncameron.dev، namespace `dailyward`).
- `sw.js` — service worker (كاش `ward-v2-N`).
- `data/` — `index.json` (فهرس الأجزاء والسور)، `juz/01..30.json` (صفحات المصحف)، `adhkar.json`.
- `fonts/` — خطوط عربية (Amiri، IBM Plex Sans Arabic) محلية.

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
