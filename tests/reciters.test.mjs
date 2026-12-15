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
