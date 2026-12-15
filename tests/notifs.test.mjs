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

test('بعد الفجر بـ٩ دقايق: إشعار الفجر + تذكير أذكار الصباح', () => {
  /* من v112 بقى فيه تذكير أذكار الصباح بعد الفجر (نافذة ٤ ساعات) */
  assert.deepEqual(L.dueNotifs({ times: TIMES, nowMin: 320, done: none, sent: [] }), ['fajr', 'sabah']);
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

/* ---------------- السلسلة ---------------- */
const D = (k) => { const p = k.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
const counted = (keys) => { const o = {}; keys.forEach(k => o[k] = true); return o; };

test('سلسلة: النهاردة محسوبة ⇒ بتزوّد السلسلة', () => {
  const r = L.streak(counted(['2026-12-15', '2026-12-14']), '2026-12-15', D);
  assert.deepEqual(r, { current: 2, best: 2, todayDone: true });
});

test('سلسلة: النهاردة لسه ما اتحسبتش ⇒ ما بتكسرش وما بتزوّدش', () => {
  const r = L.streak(counted(['2026-12-14', '2026-12-13']), '2026-12-15', D);
  assert.deepEqual(r, { current: 2, best: 2, todayDone: false });
});

test('سلسلة: مفيش قراءة امبارح ⇒ السلسلة صفر حتى لو النهاردة لسه مفتوح', () => {
  const r = L.streak(counted(['2026-12-10']), '2026-12-15', D);
  assert.equal(r.current, 0);
  assert.equal(r.best, 1);
});

test('سلسلة: يوم ناقص في النص بيقسّم السلسلة', () => {
  const r = L.streak(counted(['2026-12-15', '2026-12-14', '2026-12-12']), '2026-12-15', D);
  assert.equal(r.current, 2);
  assert.equal(r.best, 2);
});

test('سلسلة: أطول سلسلة ممكن تكون أقدم من الحالية', () => {
  const r = L.streak(counted(['2026-12-15', '2026-12-01', '2026-11-30', '2026-11-29']), '2026-12-15', D);
  assert.equal(r.current, 1);
  assert.equal(r.best, 3);
});
