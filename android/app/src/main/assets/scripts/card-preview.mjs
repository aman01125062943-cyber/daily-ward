// يطبع نص كارت النشر لجزء معيّن زي ما بيتولد من data/index.json.
// الاستخدام: node scripts/card-preview.mjs [rootDir] [juz...]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const AR = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const ar = (n) => String(n).replace(/\d/g, (d) => AR[+d]);
const root = process.argv[2] || '.';
const wanted = process.argv.slice(3).map(Number);
const data = JSON.parse(readFileSync(join(root, 'data/index.json'), 'utf8'));
const NAMES = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر',
  'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر',
  'التاسع عشر', 'العشرون', 'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون',
  'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون', 'التاسع والعشرون', 'الثلاثون'];
const LABELS = ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء'];
const surah = (n) => data.surahs[n - 1].name.replace(/^سُورَةُ\s+/, '');
const range = (from, to) => {
  const [fs, fa] = from.split(':').map(Number);
  const [ts, ta] = to.split(':').map(Number);
  return fs === ts ? `${surah(fs)} ${ar(fa)}–${ar(ta)}` : `${surah(fs)} ${ar(fa)} – ${surah(ts)} ${ar(ta)}`;
};

for (const j of wanted) {
  const x = data.juzs[j - 1];
  console.log(`— الجزء ${NAMES[j - 1]} (${ar(j)}) · الحزب ${ar(j * 2 - 1)}–${ar(j * 2)}`);
  console.log(`  ${range(x.from, x.to)} · صفحة ${ar(x.p1)}–${ar(x.p2)}`);
  x.portions.forEach((p, i) => {
    console.log(`  ${LABELS[i]}: ${range(p.from, p.to)} · صفحة ${ar(p.p1)}–${ar(p.p2)}`);
  });
}
