# خطوات النشر (Deploy)

```bash
git checkout main
git pull
# ١) غيّر أرقام الإصدار: index.html (app.css/app.js/prayer.js ?v=) و sw.js (ward-v2-N)
node --check assets/app.js      # لازم يعدي من غير أخطاء
node --check clip/clip.js && node --check clip/player.js
npm test                        # لازم يعدي كله
node scripts/build-ayah-juz.mjs # لو ملفات data/juz/ اتغيّرت
git add -A
git commit -m "وصف التغيير"
git push origin main
```
GitHub Pages بيبني من `main` تلقائيًا (دقيقة–دقيقتين). تأكد:
```bash
curl -s "https://aman01125062943-cyber.github.io/daily-ward/index.html?cb=$(date +%s)" | grep "app.js?v="
```

## تتأكد إن الكاش اتجدد
بروفايل نضيف → DevTools → Application → Cache Storage: لازم تلاقي `ward-v2-N-shell` و`ward-v2-N-data`.

## رجوع لنسخة قديمة
```bash
git revert <commit> && git push origin main
```
