import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
await import('../assets/ward-logic.js');
const L = globalThis.WardLogic;
const d = JSON.parse(readFileSync(new URL('../data/adhkar-day.json', import.meta.url), 'utf8'));

test('أذكار الصباح والمساء: العدد بعد الاستبعاد', () => {
  assert.equal(d.sets.morning.length, 24);
  assert.equal(d.sets.evening.length, 21);
});

test('كل ذكر له نص وعدد ومصدر وحكم ومرجع مختصر', () => {
  for (const set of ['morning', 'evening']) {
    for (const it of d.sets[set]) {
      assert.ok(it.text && it.text.length > 5, it.id + ' نص');
      assert.ok(Number.isInteger(it.count) && it.count > 0, it.id + ' عدد');
      assert.ok(it.source && it.source.length > 10, it.id + ' مصدر');
      assert.ok(['صحيح', 'حسن'].includes(it.grade), it.id + ' حكم');
      assert.ok(it.ref && it.ref.length > 2, it.id + ' مرجع مختصر');
    }
  }
});

test('المستبعدون موثّقون: واحد لضعف الإسناد واثنان خارج قائمة حصن المسلم', () => {
  assert.equal(d.excluded.length, 1);
  assert.match(d.excluded[0].source, /ضعيف/);
  assert.equal(d.not_in_hisn.length, 2);
  assert.ok(d.rule && d.rule.includes('حصن المسلم'));
  const ids = [...d.sets.morning, ...d.sets.evening].map((x) => x.id);
  assert.ok(!ids.includes('d29'), 'المستبعد الضعيف مش موجود في القوائم');
});

test('تذكير أذكار الصباح بيطلع بعد الفجر ومش قبله', () => {
  const times = { fajr: 300, dhuhr: 720, asr: 900, maghrib: 1020, isha: 1140 };
  const done = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
  const before = L.dueNotifs({ times, nowMin: 290, done, sent: [], adhkarDone: {} });
  assert.ok(!before.includes('sabah'));
  const after = L.dueNotifs({ times, nowMin: 310, done, sent: [], adhkarDone: {} });
  assert.ok(after.includes('sabah'));
  const finished = L.dueNotifs({ times, nowMin: 310, done, sent: [], adhkarDone: { morning: true } });
  assert.ok(!finished.includes('sabah'));
  const late = L.dueNotifs({ times, nowMin: 300 + 300, done, sent: [], adhkarDone: {} });
  assert.ok(!late.includes('sabah'), 'بره نافذة ٤ ساعات');
});

test('تذكير أذكار المساء بيطلع بعد المغرب', () => {
  const times = { fajr: 300, dhuhr: 720, asr: 900, maghrib: 1020, isha: 1140 };
  const done = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
  const out = L.dueNotifs({ times, nowMin: 1030, done, sent: [], adhkarDone: {} });
  assert.ok(out.includes('masaa'));
  const no = L.dueNotifs({ times, nowMin: 1030, done, sent: [], adhkarDone: { evening: true } });
  assert.ok(!no.includes('masaa'));
});

test('capDue مابيسيبش تذكير الأذكار يضيع وسط الصلوات', () => {
  const out = L.capDue(['fajr', 'dhuhr', 'sabah', 'night']);
  assert.deepEqual(out, ['dhuhr', 'sabah', 'night']);
  assert.equal(L.notifText('sabah').title, 'أذكار الصباح');
  assert.equal(L.notifText('masaa').title, 'أذكار المساء');
});
