/* منطق نقي (بدون DOM) — بيتستخدم في التطبيق وفي الاختبارات */
(function (factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (typeof globalThis !== 'undefined') globalThis.WardLogic = api;
})(function () {
  var PRAYER_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

  /**
   * إشعارات الواجب دلوقتي.
   * opts: { times:{fajr,dhuhr,asr,maghrib,isha} بالدقايق، nowMin, done:{key:bool}, sent:[ids], preMidnightMin }
   * بيرجّع مصفوفة ids: اسم صلاة لكل نصيب فتح ولسه ما اتقراش، و'night' لو فاضل نصيب وقرب نص الليل.
   */
  function dueNotifs(opts) {
    opts = opts || {};
    var times = opts.times || {};
    var done = opts.done || {};
    var sent = opts.sent || [];
    var nowMin = +opts.nowMin;
    var preMidnight = opts.preMidnightMin == null ? 1290 : +opts.preMidnightMin; /* 21:30 */
    var out = [];
    if (!isFinite(nowMin)) return out;

    PRAYER_KEYS.forEach(function (k) {
      var at = times[k];
      if (at == null || !isFinite(+at)) return;
      if (nowMin < +at) return;
      if (done[k]) return;
      if (sent.indexOf(k) >= 0) return;
      out.push(k);
    });

    /* تذكير أذكار الصباح بعد الفجر، وأذكار المساء بعد المغرب — نافذة ٤ ساعات بعد الصلاة */
    var adh = opts.adhkarDone || {};
    var adhWin = opts.adhkarWindowMin == null ? 240 : +opts.adhkarWindowMin;
    if (times.fajr != null && isFinite(+times.fajr) && nowMin >= +times.fajr && nowMin <= +times.fajr + adhWin && !adh.morning && sent.indexOf('sabah') < 0) out.push('sabah');
    if (times.maghrib != null && isFinite(+times.maghrib) && nowMin >= +times.maghrib && nowMin <= +times.maghrib + adhWin && !adh.evening && sent.indexOf('masaa') < 0) out.push('masaa');

    var remaining = PRAYER_KEYS.some(function (k) { return !done[k]; });
    if (remaining && nowMin >= preMidnight && sent.indexOf('night') < 0) out.push('night');
    return out;
  }

  /** لو المستخدم فتح التطبيق بعد ما فاتته صلوات كتير، مانغرقوش: آخر نصيب فتح + تنبيه قبل نص الليل */
  function capDue(list) {
    var ADH = ['sabah', 'masaa'];
    var adh = (list || []).filter(function (x) { return ADH.indexOf(x) >= 0; });
    var prayers = (list || []).filter(function (x) { return x !== 'night' && ADH.indexOf(x) < 0; });
    var night = (list || []).indexOf('night') >= 0;
    var out = [];
    if (prayers.length) out.push(prayers[prayers.length - 1]);
    adh.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
    if (night) out.push('night');
    return out;
  }

  function notifText(id, info) {
    info = info || {};
    if (id === 'night') {
    
  return {
        title: 'فاضل نصيب النهاردة',
        body: info.left ? ('لسه فاضل نصيب ' + info.left + ' — اقرأه قبل نص الليل.') : 'لسه فاضل نصيب — اقرأه قبل نص الليل.'
      };
    }
    if (id === 'sabah') return { title: 'أذكار الصباح', body: 'ابدأ أذكار الصباح — ٢٤ ذكر.' };
    if (id === 'masaa') return { title: 'أذكار المساء', body: 'ابدأ أذكار المساء — ٢١ ذكر.' };
    var names = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
    return {
      title: 'نصيب ' + (names[id] || '') + ' فتح',
      body: info.range ? ('صفحة ' + info.range + (info.surah ? ' · ' + info.surah : '')) : 'افتح التطبيق واقرأ نصيبك.'
    };
  }

  /* ---------------- السلسلة ----------------
     القاعدة: اليوم بيتحسب لو فيه نصيب متقرّى أو أذكار.
     السلسلة الحالية = أطول سلسلة متصلة تنتهي بالنهاردة (لو النهاردة محسوب) أو بإمبارح (لو النهاردة لسه ما اتحسبش).
     يعني النهاردة ما بتكسرش السلسلة قبل ما تخلص، لكن ما بتزوّدهاش قبل ما تقرا. */
  function streak(counted, todayKey, keyToDate) {
    var has = function (k) { return !!counted[k]; };
    var shift = function (k, n) {
      var d = keyToDate(k);
      d.setDate(d.getDate() + n);
      var p = function (x) { return (x < 10 ? '0' : '') + x; };
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    };
    var todayDone = has(todayKey);
    var cur = todayDone ? todayKey : shift(todayKey, -1);
    var now = 0, guard = 0;
    while (has(cur) && guard++ < 4000) { now++; cur = shift(cur, -1); }
    var keys = Object.keys(counted).filter(has).sort();
    var best = 0, run = 0, prev = null;
    keys.forEach(function (k) {
      var d = keyToDate(k);
      if (prev && Math.round((d - prev) / 86400000) === 1) run++; else run = 1;
      if (run > best) best = run;
      prev = d;
    });
    return { current: now, best: Math.max(best, now), todayDone: todayDone };
  }

  /* ---------------- المفضلة ---------------- */
  function favHas(list, key) { return (list || []).some(function (f) { return f.key === key; }); }

  function favToggle(list, key, at) {
    list = (list || []).slice();
    var i = -1;
    for (var j = 0; j < list.length; j++) if (list[j].key === key) { i = j; break; }
    if (i >= 0) { list.splice(i, 1); return { list: list, added: false }; }
    list.unshift({ key: key, at: at || null });
    return { list: list, added: true };
  }

  /* ---------------- آخر موضع ---------------- */
  function posSave(prev, pos, nowKey) {
    if (!pos || !pos.ayahKey) return prev || null;
    return { ayahKey: pos.ayahKey, juz: pos.juz, portion: pos.portion, page: pos.page, dayKey: pos.dayKey || nowKey || null, at: pos.at || Date.now() };
  }

  /** هل الموضع المحفوظ يستاهل زرار «كمّل»؟ لازم يكون فيه آية، ومش نفس أول آية في نصيب النهاردة */
  function posWorthShowing(pos) { return !!(pos && pos.ayahKey); }


  /* ---------------- إدارة كاش الصوت ----------------
     entries: [{key, bytes, at}] — بنمسح الأقدم (LRU) لحد ما المساحة تدخل تحت السقف. */
  function sumBytes(entries) {
    var s = 0;
    (entries || []).forEach(function (e) { s += (+e.bytes || 0); });
    return s;
  }
  function evictPlan(entries, capBytes, addBytes) {
    var list = (entries || []).slice().sort(function (a, b) { return (+a.at || 0) - (+b.at || 0); });
    var total = sumBytes(list) + (+addBytes || 0);
    var out = [];
    while (total > capBytes && list.length) {
      var e = list.shift();
      out.push(e.key);
      total -= (+e.bytes || 0);
    }
    return out;
  }

  return {
    PRAYER_KEYS: PRAYER_KEYS,
    dueNotifs: dueNotifs,
    capDue: capDue,
    notifText: notifText,
    sumBytes: sumBytes,
    evictPlan: evictPlan,
    favHas: favHas,
    favToggle: favToggle,
    posSave: posSave,
    posWorthShowing: posWorthShowing,
    streak: streak
  };
});
