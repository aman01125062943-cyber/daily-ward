import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const map = JSON.parse(fs.readFileSync(new URL('../data/ayah-page.json', import.meta.url)));
const index = JSON.parse(fs.readFileSync(new URL('../data/index.json', import.meta.url)));

/* أرقام الصفحات دي متأخدة من quran.com API: api.quran.com/api/v4/verses/by_key/<key> → page_number */
const QURAN_COM = { '4:24': 82, '4:86': 91, '4:147': 101, '2:45': 7, '7:100': 163, '18:77': 302, '36:40': 442 };

test('خريطة آية→صفحة مطابقة لـquran.com', () => {
  for (const [k, page] of Object.entries(QURAN_COM)) assert.equal(map[k], page, k);
});

test('كل الآيات موجودة في الخريطة (6236)', () => {
  assert.equal(Object.keys(map).length, 6236);
});

test('حدود الأجزاء مطابقة لـquran.com (الجزء ٥ = 4:24 → 4:147، صفحة 82–101، 20 صفحة)', () => {
  const j5 = index.juzs[4];
  assert.equal(j5.from, '4:24');
  assert.equal(j5.to, '4:147');
  assert.equal(map[j5.from], 82);
  assert.equal(map[j5.to], 101);
  assert.equal(map[j5.to] - map[j5.from] + 1, 20);
});

test('الـ30 جزء متصلة: نهاية كل جزء + 1 = بداية اللي بعده', () => {
  /* ترتيب المصحف كامل من مفاتيح الخريطة نفسها (6236 آية) */
  const order = Object.keys(map).sort((x, y) => {
    const [s1, a1] = x.split(':').map(Number), [s2, a2] = y.split(':').map(Number);
    return s1 - s2 || a1 - a2;
  });
  const pos = new Map(order.map((k, i) => [k, i]));
  for (let i = 0; i < 29; i++) {
    const cur = index.juzs[i], nxt = index.juzs[i + 1];
    assert.equal(pos.get(nxt.from), pos.get(cur.to) + 1, `juz ${i + 1}→${i + 2}`);
  }
  assert.equal(index.juzs[0].from, '1:1');
  assert.equal(index.juzs[29].to, '114:6');
});

test('صفحات الجزء من الخريطة تساوي p1/p2 المخزنة', () => {
  for (const jz of index.juzs) {
    assert.equal(map[jz.from], jz.p1, `juz ${jz.j} p1`);
    assert.equal(map[jz.to], jz.p2, `juz ${jz.j} p2`);
  }
});
