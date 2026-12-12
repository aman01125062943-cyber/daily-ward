// اختبار حدود الأجزاء والأنصبة — node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJSON = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

const ranges = readJSON('data/portion-ranges.json');
const index = readJSON('data/index.json');
const quarters = readJSON('data/quarters.json');
const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

// حدود الأجزاء الثلاثين في مصحف المدينة (ترقيم ٦٠٤ صفحة).
// اتراجعت ١٢ ديسمبر ٢٠٢٦ على ثلاث مراجع مستقلة واتفقوا كلهم:
//   ١) Tanzil Quran metadata (QuranData.Juz)
//   ٢) طبعة quran-uthmani على alquran.cloud (حقل juz و page لكل آية)
//   ٣) مراجع الأجزاء في alquran.cloud /v1/meta
const CANON = [
  [1, '1:1', '2:141'], [2, '2:142', '2:252'], [3, '2:253', '3:92'],
  [4, '3:93', '4:23'], [5, '4:24', '4:147'], [6, '4:148', '5:81'],
  [7, '5:82', '6:110'], [8, '6:111', '7:87'], [9, '7:88', '8:40'],
  [10, '8:41', '9:92'], [11, '9:93', '11:5'], [12, '11:6', '12:52'],
  [13, '12:53', '14:52'], [14, '15:1', '16:128'], [15, '17:1', '18:74'],
  [16, '18:75', '20:135'], [17, '21:1', '22:78'], [18, '23:1', '25:20'],
  [19, '25:21', '27:55'], [20, '27:56', '29:45'], [21, '29:46', '33:30'],
  [22, '33:31', '36:27'], [23, '36:28', '39:31'], [24, '39:32', '41:46'],
  [25, '41:47', '45:37'], [26, '46:1', '51:30'], [27, '51:31', '57:29'],
  [28, '58:1', '66:12'], [29, '67:1', '77:50'], [30, '78:1', '114:6']
];

const counts = index.surahs.map((s) => s.count);
const cum = [0];
for (let i = 0; i < counts.length; i++) cum.push(cum[i] + counts[i]);
const TOTAL = cum[cum.length - 1];

function ord(key) {
  assert.match(key, /^\d{1,3}:\d{1,3}$/, `bad ayah key: ${key}`);
  const [s, a] = key.split(':').map(Number);
  assert.ok(s >= 1 && s <= 114, `surah out of range in ${key}`);
  assert.ok(a >= 1 && a <= counts[s - 1], `ayah ${a} out of range for surah ${s}`);
  return cum[s - 1] + a;
}

// خريطة الصفحات من ملفات المصحف نفسها (data/juz/*.json)
const pageMap = new Map();
for (const f of readdirSync(join(ROOT, 'data/juz')).filter((f) => f.endsWith('.json'))) {
  const d = readJSON(`data/juz/${f}`);
  for (const pg of d.pages) pageMap.set(pg.p, { from: pg.from, to: pg.to });
}
const pageOf = (key) => {
  const o = ord(key);
  for (const [p, r] of pageMap) if (o >= ord(r.from) && o <= ord(r.to)) return p;
  return null;
};

const juzKeys = () => Array.from({ length: 30 }, (_, i) => String(i + 1));
const allPortions = () => juzKeys().flatMap((j) => ranges[j].map((p, i) => ({ juz: Number(j), i, ...p })));

test('30 juzs, each split into 5 portions in prayer order', () => {
  assert.deepEqual(Object.keys(ranges).sort((a, b) => a - b), juzKeys());
  for (const j of juzKeys()) {
    assert.equal(ranges[j].length, 5, `juz ${j} must have 5 portions`);
    for (const p of ranges[j]) {
      assert.deepEqual(Object.keys(p), ['p1', 'p2', 'from', 'to'], `juz ${j} portion shape`);
    }
  }
  assert.deepEqual(index.juzs.map((x) => x.j), Array.from({ length: 30 }, (_, i) => i + 1));
  assert.deepEqual(index.juzs[0].portions.map((p) => p.prayer), PRAYERS);
});

test('every ayah key is valid and inside its surah', () => {
  for (const p of allPortions()) {
    assert.ok(ord(p.from) < ord(p.to), `juz ${p.juz} portion ${p.i + 1}: from must come before to`);
  }
});

test('each juz starts exactly where the previous juz ended (no gaps, no overlaps)', () => {
  for (let j = 2; j <= 30; j++) {
    const prevEnd = ord(ranges[String(j - 1)][4].to);
    const start = ord(ranges[String(j)][0].from);
    assert.equal(start, prevEnd + 1, `juz ${j} starts at ${ranges[String(j)][0].from}, expected ayah right after juz ${j - 1} (${ranges[String(j - 1)][4].to})`);
  }
});

test('portions inside each juz are contiguous', () => {
  for (const j of juzKeys()) {
    const ps = ranges[j];
    for (let i = 1; i < ps.length; i++) {
      assert.equal(ord(ps[i].from), ord(ps[i - 1].to) + 1, `juz ${j}: portion ${i + 1} must start right after portion ${i}`);
    }
  }
});

test('juz boundaries match the Madinah mushaf (604-page numbering)', () => {
  for (const [j, from, to] of CANON) {
    const ps = ranges[String(j)];
    assert.equal(ps[0].from, from, `juz ${j} first ayah`);
    assert.equal(ps[4].to, to, `juz ${j} last ayah`);
    assert.equal(index.juzs[j - 1].from, from, `index.json juz ${j} from`);
    assert.equal(index.juzs[j - 1].to, to, `index.json juz ${j} to`);
  }
});

test('the file covers the whole Quran exactly once', () => {
  const first = ord(ranges['1'][0].from);
  const last = ord(ranges['30'][4].to);
  assert.equal(first, 1, 'must start at 1:1');
  assert.equal(last, TOTAL, 'must end at the last ayah of the Quran');
  let sum = 0;
  for (const p of allPortions()) sum += ord(p.to) - ord(p.from) + 1;
  assert.equal(sum, TOTAL, 'total ayahs covered must equal 6236');
});

test('page numbers agree with the mushaf page map', () => {
  for (const p of allPortions()) {
    assert.ok(p.p1 <= p.p2, `juz ${p.juz} portion ${p.i + 1}: p1 > p2`);
    assert.equal(pageOf(p.from), p.p1, `juz ${p.juz} portion ${p.i + 1}: ${p.from} is on page ${pageOf(p.from)}, file says p1=${p.p1}`);
    assert.equal(pageOf(p.to), p.p2, `juz ${p.juz} portion ${p.i + 1}: ${p.to} is on page ${pageOf(p.to)}, file says p2=${p.p2}`);
  }
});

test('no page is skipped; pages only overlap where a juz boundary falls mid-page', () => {
  let prev = null;
  for (const p of allPortions()) {
    if (prev) {
      const sameJuz = prev.juz === p.juz;
      if (sameJuz) {
        assert.equal(p.p1, prev.p2 + 1, `juz ${p.juz}: portion ${p.i + 1} must start on the page after portion ${p.i}`);
      } else {
        assert.ok(p.p1 === prev.p2 + 1 || p.p1 === prev.p2, `juz ${p.juz}: pages must not be skipped (prev p2=${prev.p2}, p1=${p.p1})`);
        if (p.p1 === prev.p2) {
          const midPage = pageMap.get(p.p1).from !== p.from;
          assert.ok(midPage, `juz ${p.juz} shares page ${p.p1} with juz ${prev.juz} but starts at the top of that page`);
        }
      }
    }
    prev = p;
  }
  assert.equal(allPortions()[0].p1, 1, 'first portion must start on page 1');
  assert.equal(allPortions().at(-1).p2, 604, 'last portion must end on page 604');
  const pages = new Set();
  for (const p of allPortions()) for (let n = p.p1; n <= p.p2; n++) pages.add(n);
  assert.equal(pages.size, 604, 'every page 1..604 must be covered');
});

test('data/index.json is built from portion-ranges.json (app cannot drift)', () => {
  for (let j = 1; j <= 30; j++) {
    const ps = ranges[String(j)];
    const ij = index.juzs[j - 1];
    assert.equal(ij.from, ps[0].from);
    assert.equal(ij.to, ps[4].to);
    assert.equal(ij.p1, ps[0].p1);
    assert.equal(ij.p2, ps[4].p2);
    assert.equal(ij.pages, ps[4].p2 - ps[0].p1 + 1);
    ij.portions.forEach((p, i) => {
      assert.deepEqual(
        { prayer: p.prayer, from: p.from, to: p.to, p1: p.p1, p2: p.p2 },
        { prayer: PRAYERS[i], from: ps[i].from, to: ps[i].to, p1: ps[i].p1, p2: ps[i].p2 },
        `index.json juz ${j} portion ${i + 1} drifted from portion-ranges.json`
      );
    });
  }
});

test('quarters.json hizb-quarter juz labels match the mushaf', () => {
  assert.equal(quarters.quarters.length, 240);
  assert.equal(quarters.quarters[0].key, '1:1');
  for (const q of quarters.quarters) {
    const o = ord(q.key);
    const juz = CANON.find(([, from, to]) => o >= ord(from) && o <= ord(to))[0];
    assert.equal(q.juz, juz, `quarter ${q.n} (${q.key}) is in juz ${juz}, file says ${q.juz}`);
    assert.equal(q.page, pageOf(q.key), `quarter ${q.n} (${q.key}) page`);
  }
});

test('every page of every portion can be rendered from the juz page files', () => {
  const pagesIn = new Map();
  for (const f of readdirSync(join(ROOT, 'data/juz')).filter((f) => f.endsWith('.json'))) {
    const d = readJSON(`data/juz/${f}`);
    pagesIn.set(d.j, new Set(d.pages.map((p) => p.p)));
  }
  for (const p of allPortions()) {
    for (let n = p.p1; n <= p.p2; n++) {
      const own = pagesIn.get(p.juz).has(n);
      const fromPrev = p.i === 0 && p.juz > 1 && pagesIn.get(p.juz - 1).has(n);
      assert.ok(own || fromPrev, `juz ${p.juz} portion ${p.i + 1}: page ${n} is not in data/juz/${String(p.juz).padStart(2, '0')}.json (nor the previous juz file)`);
    }
  }
});
