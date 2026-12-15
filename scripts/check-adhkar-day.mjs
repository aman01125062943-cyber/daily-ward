/* تحقق من ملف أذكار الصباح/المساء: كل ذكر له نص وعدد ومرجع، والتقسيم سليم */
import fs from 'node:fs';
const d = JSON.parse(fs.readFileSync(new URL('../data/adhkar-day.json', import.meta.url)));
const sets = d.sets || {};
let bad = 0;
for (const name of ['morning', 'evening']) {
  const arr = sets[name] || [];
  if (!arr.length) { console.error('فاضي:', name); bad++; }
  arr.forEach((x, i) => {
    if (!x.text || !x.text.trim()) { console.error(name, i, 'بدون نص'); bad++; }
    if (!(x.count > 0)) { console.error(name, i, 'بدون عدد'); bad++; }
    if (!x.source || !x.source.trim()) { console.error(name, i, 'بدون مرجع'); bad++; }
  });
  console.log(name, arr.length, 'ذكر · مجموع التكرارات:', arr.reduce((a, x) => a + x.count, 0));
}
if (!d.source || !d.source.url) { console.error('مفيش مصدر'); bad++; }
if (bad) { console.error('مشاكل:', bad); process.exit(1); }
console.log('OK');

/* قاعدة الإدراج: كل بند لازم يكون له مصدر، والمستبعدين لازم يكونوا موثّقين */
if (!d.rule) fail('الملف لازم يحتوي على حقل rule (قاعدة الإدراج)');
if (!Array.isArray(d.not_in_hisn) || !d.not_in_hisn.length) fail('لازم قائمة not_in_hisn موثّقة');
if (!Array.isArray(d.excluded) || !d.excluded.length) fail('لازم قائمة excluded موثّقة');
