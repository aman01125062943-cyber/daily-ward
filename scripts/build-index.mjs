// يبني data/index.json من data/portion-ranges.json (مصدر الحقيقة الوحيد لحدود الأنصبة).
// الاستخدام: node scripts/build-index.mjs [rootDir]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const root = process.argv[2] || '.';
const readJSON = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

const ranges = readJSON('data/portion-ranges.json');
const current = readJSON('data/index.json');

const juzs = [];
for (let j = 1; j <= 30; j++) {
  const ps = ranges[String(j)];
  if (!Array.isArray(ps) || ps.length !== 5) throw new Error(`juz ${j}: expected 5 portions`);
  juzs.push({
    j,
    from: ps[0].from,
    to: ps[4].to,
    p1: ps[0].p1,
    p2: ps[4].p2,
    pages: ps[4].p2 - ps[0].p1 + 1,
    portions: ps.map((p, i) => ({
      prayer: PRAYERS[i],
      from: p.from,
      to: p.to,
      p1: p.p1,
      p2: p.p2,
      pages: p.p2 - p.p1 + 1
    }))
  });
}

const out = {
  surahs: current.surahs,
  juzs,
  basmala: current.basmala,
  version: new Date().toISOString().slice(0, 10)
};
writeFileSync(join(root, 'data/index.json'), JSON.stringify(out));
console.log(`${root}/data/index.json: ${juzs.length} juzs, version ${out.version}`);
