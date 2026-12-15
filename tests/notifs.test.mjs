/* اختبارات منطق إشعارات المواعيد (assets/ward-logic.js) */
import test from 'node:test';
import assert from 'node:assert/strict';
await import('../assets/ward-logic.js');
const L = globalThis.WardLogic;

const TIMES = { fajr: 311, dhuhr: 710, asr: 878, maghrib: 1017, isha: 1100 }; /* 05:11 · 11:50 · 14:38 · 16:57 · 18:20 */
const none = { fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false };

test('قبل الفجر: مفيش إشعارات', () => {
  assert.deepEqual(L.dueNotifs({ times: TIMES, nowMin: 300, done: none, sent: [] }), []);
});

test('بعد الفجر بـ٩ دقايق: إشعار الفجر بس', () => {
  assert.deepEqual(L.dueNotifs({ times: TIMES, nowMin: 320, done: none, sent: [] }), ['fajr']);
});

test('بعد الظهر: فجر + ظهر (لو الاتنين ما اتقراوش)', () => {
  assert.deepEqual(L.dueNotifs({ times: TIMES, nowMin: 720, done: none, sent: [] }), ['fajr', 'dhuhr']);
});

test('لو الفجر اتقرا: مفيش إشعار ليه', () => {
  const done = { ...none, fajr: true };
  assert.deepEqual(L.dueNotifs({ times: TIMES, nowMin: 720, done, sent: [] }), ['dhuhr']);
});

test('الإشعار ما يتكررش: اللي اتبعت بيتشال', () => {
  assert.deepEqual(L.dueNotifs({ times: TIMES, nowMin: 720, done: none, sent: ['fajr'] }), ['dhuhr']);
  assert.deepEqual(L.dueNotifs({ times: TIMES, nowMin: 720, done: none, sent: ['fajr', 'dhuhr'] }), []);
});

test('قبل نص الليل: إشعار واحد «فاضل نصيب»', () => {
  const done = { ...none, fajr: true, dhuhr: true, asr: true, maghrib: true };
  const r = L.dueNotifs({ times: TIMES, nowMin: 1300, done, sent: ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] });
  assert.deepEqual(r, ['night']);
});

test('لو خلّص كل الأنصبة: مفيش إشعار قبل نص الليل', () => {
  const done = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
  assert.deepEqual(L.dueNotifs({ times: TIMES, nowMin: 1300, done, sent: [] }), []);
});

test('إشعار «فاضل نصيب» ما يتكررش', () => {
  const done = { ...none, fajr: true, dhuhr: true, asr: true, maghrib: true };
  assert.deepEqual(L.dueNotifs({ times: TIMES, nowMin: 1330, done, sent: ['night', 'fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] }), []);
});

test('نصوص الإشعارات', () => {
  assert.equal(L.notifText('fajr').title, 'نصيب الفجر فتح');
  assert.equal(L.notifText('isha', { range: '٩٩–١٠١', surah: 'سورة النساء ٢٤–١٤٧' }).body, 'صفحة ٩٩–١٠١ · سورة النساء ٢٤–١٤٧');
  assert.equal(L.notifText('night', { left: 'العشاء' }).title, 'فاضل نصيب النهاردة');
});

test('مفيش إشعار لصلاة مواقيتها مش معروفة', () => {
  assert.deepEqual(L.dueNotifs({ times: { fajr: 311 }, nowMin: 1200, done: none, sent: [], preMidnightMin: 1440 }), ['fajr']);
});

test('لو فاتت صلوات كتير: إشعار واحد بس (آخر نصيب) + تنبيه نص الليل', () => {
  assert.deepEqual(L.capDue(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'night']), ['isha', 'night']);
  assert.deepEqual(L.capDue(['fajr']), ['fajr']);
  assert.deepEqual(L.capDue(['night']), ['night']);
  assert.deepEqual(L.capDue([]), []);
});
