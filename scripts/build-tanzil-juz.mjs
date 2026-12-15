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
for (let j = 1; j <= 30; j++) {
  const d = JSON.parse(fs.readFileSync(path.join(root, 'data', 'juz', String(j).padStart(2, '0') + '.json'), 'utf8'));
  const keys = [];
  const seen = new Set();
  for (const pg of (d.pages || []).slice().sort((a, b) => a.p - b.p)) {
    for (const l of pg.lines || []) for (const tk of l.tokens || []) {
      if (tk.v && !seen.has(tk.v)) { seen.add(tk.v); keys.push(tk.v); }
    }
  }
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
