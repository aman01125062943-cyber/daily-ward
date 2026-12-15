/* يبني data/tanzil/NN.json (٣٠ ملف) من ملف نص تانزيل المنزّل — من غير أي تعديل على النص.
   التشغيل: node scripts/build-tanzil-juz.mjs /path/to/tanzil-uthmani-marks.txt */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2];
if (!src) { console.error('usage: node scripts/build-tanzil-juz.mjs <tanzil-file.txt>'); process.exit(1); }
const raw = fs.readFileSync(src);
const text = raw.toString('utf8');
const tz = new Map();
for (const line of text.split('\n')) {
  const p = line.trim().split('|');
  if (p.length >= 3) tz.set(p[0] + ':' + p[1], p[2]);
}
if (tz.size !== 6236) { console.error('expected 6236 ayahs, got ' + tz.size); process.exit(1); }
fs.mkdirSync(path.join(root, 'data', 'tanzil'), { recursive: true });
/* الآيات بتتحدد من حدود الجزء في data/index.json (from→to)، مش من توكنات الصفحات —
   عشان صفحة آخر الجزء/أوله فيها آيات من الجزء اللي جنبه، والتوكنات ممكن يكون فيها فراغ. */
const index = JSON.parse(fs.readFileSync(path.join(root, 'data', 'index.json'), 'utf8'));
const surahCount = (n) => (index.surahs[n - 1] || {}).count || 0;
function juzKeys(from, to) {
  const [s1, y1] = from.split(':').map(Number);
  const [s2, y2] = to.split(':').map(Number);
  const out = [];
  for (let s = s1; s <= s2; s++) {
    const lo = s === s1 ? y1 : 1;
    const hi = s === s2 ? y2 : surahCount(s);
    for (let y = lo; y <= hi; y++) out.push(s + ':' + y);
  }
  return out;
}
for (const jz of index.juzs) {
  const j = jz.j;
  const keys = juzKeys(jz.from, jz.to);
  const out = { juz: j, source: 'tanzil.net uthmani (with pause marks)', ayahs: {} };
  for (const k of keys) { const t = tz.get(k); if (t) out.ayahs[k] = t; }
  fs.writeFileSync(path.join(root, 'data', 'tanzil', String(j).padStart(2, '0') + '.json'), JSON.stringify(out), 'utf8');
}
fs.writeFileSync(path.join(root, 'data', 'tanzil', '_meta.json'), JSON.stringify({
  source: 'tanzil.net', type: 'uthmani', marks: true, sajdah: true, rub: true,
  url: 'https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=txt-2&marks=true&sajdah=true&rub=true&agree=true',
  downloaded: new Date().toISOString().slice(0, 10), ayahs: tz.size,
  sha256: crypto.createHash('sha256').update(raw).digest('hex')
}, null, 1), 'utf8');
console.log('ok: 30 files from ' + tz.size + ' ayahs');
