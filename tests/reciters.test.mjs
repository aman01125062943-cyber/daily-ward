import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const d = JSON.parse(readFileSync(new URL('../data/reciters.json', import.meta.url), 'utf8'));

test('القرّاء الخمسة المعتمدين موجودين والمنشاوي الافتراضي', () => {
  const folders = d.reciters.map((r) => r.folder);
  assert.deepEqual(folders, [
    'Minshawy_Murattal_128kbps',
    'Husary_128kbps',
    'Abdul_Basit_Murattal_192kbps',
    'MaherAlMuaiqly128kbps',
    'Abdurrahmaan_As-Sudais_192kbps'
  ]);
  assert.equal(d.default, 'Minshawy_Murattal_128kbps');
  assert.equal(new Set(folders).size, 5);
  for (const r of d.reciters) assert.ok(r.name && r.folder);
  assert.match(d.url_pattern, /everyayah\.com/);
});

test('نمط الرابط SSSAAA بصفر بادئ', () => {
  const u = d.url_pattern.replace('<folder>', d.default).replace('<SSS>', '001').replace('<AAA>', '001');
  assert.equal(u, 'https://everyayah.com/data/Minshawy_Murattal_128kbps/001001.mp3');
});

test('٦٤kbps للأوفلاين: أربعة من الخمسة عندهم نسخة، والمنشاوي لأ', () => {
  const with64 = d.reciters.filter((r) => r.folder64);
  assert.equal(with64.length, 4);
  const minshawy = d.reciters.find((r) => r.folder === 'Minshawy_Murattal_128kbps');
  assert.equal(minshawy.folder64, null);
  for (const r of with64) assert.match(r.folder64, /64kbps$/);
});

test('خطة المسح: بتمسح الأقدم الأول وبتحافظ على الجديد', async () => {
  await import('../assets/ward-logic.js');
  const L = globalThis.WardLogic;
  const MB = 1048576;
  const entries = [
    { key: 'j1', bytes: 40 * MB, at: 100 },
    { key: 'j2', bytes: 40 * MB, at: 200 },
    { key: 'j3', bytes: 40 * MB, at: 300 }
  ];
  assert.deepEqual(L.evictPlan(entries, 200 * MB, 0), [], 'تحت السقف مفيش مسح');
  assert.deepEqual(L.evictPlan(entries, 100 * MB, 0), ['j1'], '١٢٠ على سقف ١٠٠: يمسح واحد بس');
  assert.deepEqual(L.evictPlan(entries, 79 * MB, 0), ['j1', 'j2'], 'سقف ٧٩: يمسح اتنين');
  const withNew = entries.concat([{ key: 'j4', bytes: 90 * MB, at: 400 }]);
  const plan = L.evictPlan(withNew, 200 * MB, 0);
  assert.ok(!plan.includes('j4'), 'الجزء الجديد مايتسمحش');
  assert.equal(L.sumBytes(entries), 120 * MB);
});
