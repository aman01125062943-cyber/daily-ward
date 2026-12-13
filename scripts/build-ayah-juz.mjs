/* يبني data/ayah-juz.json — لكل سورة، بداية كل مقطع من الآيات ورقم ملف الجزء اللي فيه نصّها.
   المصدر: data/juz/NN.json نفسه، يعني نفس النص اللي القارئ بيعرضه بالظبط.
   التشغيل: node scripts/build-ayah-juz.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const juzDir = path.join(root, 'data', 'juz');

const seenPages = new Set();
const ayahJuz = new Map(); // "s:a" -> juz

for (let j = 1; j <= 30; j++) {
  const file = path.join(juzDir, String(j).padStart(2, '0') + '.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const pages = (data.pages || []).slice().sort((a, b) => a.p - b.p);
  for (const pg of pages) {
    if (seenPages.has(pg.p)) continue; // صفحة مشتركة بين جزئين: تتحسب مرة واحدة
    seenPages.add(pg.p);
    for (const line of pg.lines || []) {
      if (line.kind !== 'text') continue;
      for (const t of line.tokens || []) {
        if (!t || !t.v || t.e) continue;
        if (!ayahJuz.has(t.v)) ayahJuz.set(t.v, j);
      }
    }
  }
}

const index = JSON.parse(fs.readFileSync(path.join(root, 'data', 'index.json'), 'utf8'));
const out = { version: 1, surahs: {} };
const missing = [];

for (const s of index.surahs) {
  const segs = [];
  let lastJuz = null;
  for (let a = 1; a <= s.count; a++) {
    const j = ayahJuz.get(s.n + ':' + a);
    if (!j) { missing.push(s.n + ':' + a); continue; }
    if (j !== lastJuz) { segs.push([a, j]); lastJuz = j; }
  }
  out.surahs[s.n] = segs;
}

fs.writeFileSync(path.join(root, 'data', 'ayah-juz.json'), JSON.stringify(out) + '\n');
console.log('surahs:', Object.keys(out.surahs).length, '| ayahs missing:', missing.length, missing.slice(0, 5).join(','));
