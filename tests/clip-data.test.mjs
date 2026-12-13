/* اختبارات صانع المقاطع: خريطة الأجزاء (data/ayah-juz.json) ونص الآيات اللي بيتجمّع منها */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));

const index = read('data/index.json');
const map = read('data/ayah-juz.json');

const juzCache = new Map();
function juz(n) {
  if (!juzCache.has(n)) juzCache.set(n, read('data/juz/' + String(n).padStart(2, '0') + '.json'));
  return juzCache.get(n);
}

/* نفس قاعدة clip/clip.js: كلمات الآية من توكنز الصفحات، من غير علامة ربع الحزب ۞ */
function ayahText(s, a) {
  const key = s + ':' + a;
  const words = [];
  const seen = new Set();
  for (let j = 1; j <= 30; j++) {
    for (const pg of juz(j).pages) {
      if (seen.has(pg.p)) continue;
      for (const l of pg.lines || []) {
        if (l.kind !== 'text') continue;
        for (const t of l.tokens || []) {
          if (t.e || t.v !== key) continue;
          const w = String(t.t).replace(/\u06DE/g, '').trim();
          if (w) words.push(w);
        }
      }
    }
  }
  return words.join(' ');
}

test('كل سورة ليها خريطة أجزاء', () => {
  for (const s of index.surahs) {
    const segs = map.surahs[s.n];
    assert.ok(Array.isArray(segs) && segs.length > 0, 'سورة ' + s.n + ' من غير خريطة');
    assert.equal(segs[0][0], 1, 'سورة ' + s.n + ' لازم تبدأ من الآية ١');
  }
});

test('نطاقات الخريطة متسلسلة وكل جزء موجود', () => {
  for (const s of index.surahs) {
    const segs = map.surahs[s.n];
    for (let i = 1; i < segs.length; i++) {
      assert.ok(segs[i][0] > segs[i - 1][0], 'سورة ' + s.n + ': نطاقات مش متسلسلة');
    }
    for (const [, j] of segs) {
      assert.ok(j >= 1 && j <= 30, 'سورة ' + s.n + ': رقم جزء غلط ' + j);
      assert.ok(fs.existsSync(path.join(root, 'data/juz/' + String(j).padStart(2, '0') + '.json')));
    }
  }
});

test('الآية بتلاقي الجزء الصح', () => {
  const juzFor = (s, a) => {
    let j = map.surahs[s][0][1];
    for (const [start, jj] of map.surahs[s]) if (a >= start) j = jj;
    return j;
  };
  assert.equal(juzFor(1, 1), 1);
  assert.equal(juzFor(2, 141), 1);
  assert.equal(juzFor(2, 142), 2);
  assert.equal(juzFor(2, 253), 3);
  assert.equal(juzFor(114, 6), 30);
});

test('نص الآيات بيطلع كامل من ملفات الأجزاء', () => {
  /* أول آية في كل سورة + آية على حد جزء + آخر آية في المصحف */
  for (const s of index.surahs) {
    const t = ayahText(s.n, 1);
    assert.ok(t.length > 0, 'سورة ' + s.n + ': أول آية من غير نص');
  }
  assert.ok(ayahText(2, 142).length > 0, '٢:١٤٢ على حد الجزء ١/٢');
  /* آية الكرسي: من غير تشكيل لازم تبدأ بـ«الله» وتكون طويلة */
  const bare = t => t.replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '');
  assert.ok(bare(ayahText(2, 255)).startsWith('ٱلله'), '٢:٢٥٥ لازم تبدأ بـ«ٱلله»');
  assert.ok(ayahText(2, 255).split(' ').length > 35, '٢:٢٥٥ طويلة');
  assert.ok(ayahText(114, 6).length > 0);
});

test('علامة ربع الحزب ۞ مش بتفضل في نص الكليب', () => {
  let found = 0;
  for (let j = 1; j <= 30; j++) {
    for (const pg of juz(j).pages) {
      for (const l of pg.lines || []) {
        if (l.kind !== 'text') continue;
        for (const t of l.tokens || []) if (String(t.t).includes('\u06DE')) found++;
      }
    }
  }
  assert.ok(found > 0, 'المصدر فيه علامات ربع — لو اختفت راجع البيانات');
  assert.ok(!ayahText(2, 253).includes('\u06DE'));
});
