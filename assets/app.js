/* الورد اليومي — app */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  /* SVG elements have no .hidden property, so toggle the attribute instead */
  function setH(el, on) { if (!el) return; if (on) el.setAttribute('hidden', ''); else el.removeAttribute('hidden'); }

  /* ---------------- storage ---------------- */
  var K_SET = 'ward.settings.v1', K_LOG = 'ward.log.v1';
  function readJSON(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var settings = Object.assign({ city: 'cairo', method: 'egyptian', override: false, theme: 'light', speed: 3, quick: {}, sound: true, fontScale: 1.15, readMode: 'scroll', readSpeed: 1, manualJuz: null, khatma: null, immersive: false, clipHint: false, remind: false, lastNotify: null, cardTheme: 'dark', notified: null, lastPos: null, reciter: 'Minshawy_Murattal_128kbps', playRate: 1, repeat: 1, translate: false, toolsVisible: true }, readJSON(K_SET, {}));

  /* v123: «تمرير حر بين الصفحات» بقى الوضع الافتراضي — ترقية لمرة واحدة */
  if (!settings.modeV2) {
    if (settings.readMode === 'recite' || !settings.readMode) settings.readMode = 'scroll';
    settings.modeV2 = true;
    try { localStorage.setItem(K_SET, JSON.stringify(settings)); } catch (e) {}
  }
  var log = readJSON(K_LOG, {});

  function saveSettings() { writeJSON(K_SET, settings); }
  function saveLog() { writeJSON(K_LOG, log); }
  function dayLog(key) {
    if (!log[key]) log[key] = { adhkar: {}, ayahs: 0, done: [] };
    var d = log[key];
    if (!d.adhkar) d.adhkar = {};
    if (typeof d.ayahs !== 'number') d.ayahs = 0;
    if (!Array.isArray(d.done)) d.done = [];
    return d;
  }

  /* ---------------- السلسلة والإشعار اليومي ---------------- */
  function dayCounted(k) {
    var d = log[k];
    if (!d) return false;
    if ((d.done || []).length > 0) return true;
    if ((d.ayahs || 0) > 0) return true;
    var ad = d.adhkar || {};
    for (var id in ad) if (ad[id] > 0) return true;
    return false;
  }

  /** السلسلة: أيام متتالية فيها نصيب أو أذكار، بترجع من النهاردة (أو من إمبارح لو النهاردة لسه مفتوح) */
  function streakStats() {
    var counted = {};
    Object.keys(log).forEach(function (k) { if (dayCounted(k)) counted[k] = true; });
    var r = window.WardLogic ? window.WardLogic.streak(counted, dayKeyOf(new Date()), keyToDate) : { current: 0, best: 0, todayDone: false };
    return { now: r.current, best: r.best, todayDone: r.todayDone };
  }


  function paintStreak() {
    var el = $('#streakTitle'), sub = $('#streakSub');
    if (!el) return;
    var s = streakStats();
    el.textContent = s.now > 0 ? ('🔥 سلسلة ' + arNum(s.now) + (s.now === 1 ? ' يوم' : ' يوم')) : 'سلسلة ٠ يوم';
    sub.textContent = s.todayDone
      ? ('كمّلت النهاردة ✓ · أطول سلسلة: ' + arNum(s.best) + ' يوم')
      : (s.now === 0
        ? 'اقرأ نصيب واحد النهاردة والسلسلة تبدأ.'
        : ('النهاردة لسه ما اتحسبتش — اقرأ نصيبك · أطول سلسلة: ' + arNum(s.best) + ' يوم'));
    var cb = $('#chkRemind'); if (cb) cb.checked = !!settings.remind;
  }

  function paintContinueAndFavs() {
    var card = $('#continueCard'), sub = $('#continueSub');
    if (card && sub) {
      var lp = settings.lastPos;
      if (lp && lp.ayahKey) {
        var a = String(lp.ayahKey).split(':');
        sub.textContent = 'الجزء ' + arNum(lp.juz || juzOfAyah(lp.ayahKey)) + ' · صفحة ' + arNum(lp.page || pageOf(lp.ayahKey)) +
          ' · سورة ' + suraName(+a[0]) + ' ' + arNum(+a[1]);
        card.hidden = false;
      } else { card.hidden = true; }
    }
    var fc = $('#favsCount');
    if (fc) fc.textContent = arNum(FAVS.length);
  }

  function notifySupported() { return typeof window !== 'undefined' && 'Notification' in window; }

  /** إشعار واحد في اليوم: لما يكون فات أول نصيب ومفيش قراءة النهاردة */
  /** إشعارات المواعيد: إشعار واحد لكل صلاة فتح نصيبها، وواحد قبل نص الليل لو لسه فاضل — وكل واحد بيتسجل إنه اتبعت */
  function tickNotifs(w) {
    if (!settings.remind || !notifySupported()) return [];
    if (Notification.permission !== 'granted') return [];
    var L = window.WardLogic;
    if (!L) return [];
    w = w || activeWard();
    var today = dayKeyOf(new Date());
    if (!settings.notified || settings.notified.day !== today) settings.notified = { day: today, ids: [] };
    var juz = juzForDate(w.date);
    var done = {};
    for (var i = 0; i < 5; i++) done[PRAYERS[i].key] = portionDone(juz, i, today);
    var nowMin = Prayer.nowMinutes(city().tz);
    var adhDone = { morning: adhSetDone('morning'), evening: adhSetDone('evening') };
    var due = L.dueNotifs({ times: w.times, nowMin: nowMin, done: done, sent: settings.notified.ids, adhkarDone: adhDone });
    /* كل اللي فات بيتسجل إنه اتبعت، بس بنعرض آخر واحد بس + تنبيه نص الليل */
    due.forEach(function (id) { if (L.capDue(due).indexOf(id) < 0) settings.notified.ids.push(id); });
    due = L.capDue(due);
    var fired = [];
    due.forEach(function (id) {
      var info = {};
      if (id === 'night') {
        var left = -1;
        for (var k = 0; k < 5; k++) if (!done[PRAYERS[k].key]) left = k;
        info.left = left >= 0 ? PRAYERS[left].name : '';
      } else {
        var idx = -1;
        for (var q = 0; q < 5; q++) if (PRAYERS[q].key === id) idx = q;
        if (idx >= 0) {
          var p = dayPortions(w.date)[idx];
          info.range = arNum(p.p1) + '–' + arNum(p.p2);
          info.surah = ayahRangeLabel(p.from, p.to);
        }
      }
      var t = L.notifText(id, info);
      try {
        new Notification(t.title, { body: t.body, tag: 'ward-' + today + '-' + id, dir: 'rtl', lang: 'ar' });
        settings.notified.ids.push(id);
        fired.push(id);
        toast(t.title); /* نفس التنبيه جوه التطبيق لو مفتوح */
      } catch (e) {}
    });
    if (fired.length) saveSettings();
    return fired;
  }



  /* ---------------- helpers ---------------- */
  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  function arNum(n) { return String(n).replace(/[0-9]/g, function (d) { return AR_DIGITS[+d]; }); }
  function fmtT(m) { return arNum(Prayer.fmt(m)); }
  function pad(n, l) { n = String(n); while (n.length < l) n = '0' + n; return n; }
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function dayKeyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2); }
  function keyToDate(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }

  function urlParam(n) { try { return new URLSearchParams(location.search).get(n); } catch (e) { return null; } }

  function applyTheme() {
    var ov = urlParam('theme');
    var t = (ov === 'dark' || ov === 'light') ? ov : (settings.theme || 'light'); /* الافتراضي فاتح — الليلي المستخدم بيختاره */
    var dark = t === 'dark' || (t === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var im = document.getElementById('icoMoon'), is2 = document.getElementById('icoSun');
    if (im && is2) { setH(im, dark); setH(is2, !dark); }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0B1512' : '#0D3B2E');
    $$('#themeSeg button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-theme-set') === t); });
    $$('[data-theme-toggle]').forEach(function (el) {
      el.textContent = dark ? '\u2600\uFE0F' : '\u{1F319}';
      el.setAttribute('aria-label', dark ? 'الوضع الفاتح' : 'الوضع الليلي');
    });
  }

  function toggleTheme() {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    settings.theme = dark ? 'light' : 'dark';
    saveSettings(); applyTheme();
  }

  var JUZ_NAMES = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر',
    'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر',
    'التاسع عشر', 'العشرون', 'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون',
    'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون', 'التاسع والعشرون', 'الثلاثون'];
  var PRAYERS = [
    { key: 'fajr', name: 'الفجر', label: 'بعد الفجر' },
    { key: 'dhuhr', name: 'الظهر', label: 'بعد الظهر' },
    { key: 'asr', name: 'العصر', label: 'بعد العصر' },
    { key: 'maghrib', name: 'المغرب', label: 'بعد المغرب' },
    { key: 'isha', name: 'العشاء', label: 'بعد العشاء' }
  ];
  var PRAYER_ICONS = {
    fajr: '<path d="M4 17h16M8 17a4 4 0 0 1 8 0M12 5v2M5.6 8.6l1.4 1.4M18.4 8.6 17 10M3 20.5h18" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    dhuhr: '<circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.6"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    asr: '<circle cx="12" cy="13" r="4" stroke="currentColor" stroke-width="1.6"/><path d="M12 4v2M4 13H2M22 13h-2M6 7 4.6 5.6M18 7l1.4-1.4M4 19h16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    maghrib: '<path d="M4 16h16M8 16a4 4 0 0 1 8 0M12 4v2M6 8 4.6 6.6M18 8l1.4-1.4M3 20h18" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    isha: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>'
  };

  var INDEX = null;
  var VIEW_DAY = null;
  var JUZ_CACHE = {};
  var ADHKAR = null;

  function toast(msg, ms, micNotice) {
    var t = $('#toast');
    var reader = $('#reader');
    t.textContent = msg;
    t.hidden = false;
    t.classList.toggle('mic-toast', !!micNotice);
    if (reader) reader.classList.toggle('mic-toast-visible', !!micNotice);
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      t.hidden = true;
      t.classList.remove('mic-toast');
      if (reader) reader.classList.remove('mic-toast-visible');
    }, ms || 2200);
  }

  /* ---------------- prayer times ---------------- */
  function city() { return Prayer.CITIES[settings.city] || Prayer.CITIES.cairo; }
  function timesFor(date) {
    var c = city();
    return Prayer.times({
      y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate(),
      lat: c.lat, lng: c.lng, tz: c.tz, method: settings.method
    });
  }

  /* ---------------- ward day ---------------- */
  var START_DAY = new Date(2026, 11, 11); /* 11 Dec 2026 → juz 1 */

  function activeWard() {
    var now = new Date();
    var t = timesFor(now);
    if (t.fajr != null && Prayer.nowMinutes(city().tz) < t.fajr) {
      var y = addDays(now, -1);
      return { date: y, times: timesFor(y) };
    }
    return { date: now, times: t };
  }

  function wardFor(date) { return { date: date, times: timesFor(date) }; }
  function isPastDay(date) { return startOfDay(date).getTime() < startOfDay(new Date()).getTime(); }
  function isToday(date) { return startOfDay(date).getTime() === startOfDay(new Date()).getTime(); }

  function manualJuz() {
    var m = parseInt(settings.manualJuz, 10);
    return (m >= 1 && m <= 30) ? m : 0;
  }

  function juzForDate(date) {
    var days = Math.round((startOfDay(date) - startOfDay(START_DAY)) / 86400000);
    return ((days % 30) + 30) % 30 + 1;
  }

  function portionsOf(juz) {
    return (INDEX && INDEX.juzs[juz - 1]) ? INDEX.juzs[juz - 1].portions : [];
  }

  function portionDone(juz, i, dayKey) {
    var d = log[dayKey];
    return !!(d && d.done && d.done.indexOf(juz + ':' + i) >= 0);
  }

  function portionUnlocked(i, times, wardDate) {
    if (settings.override) return true;
    if (wardDate && isPastDay(wardDate)) return true;
    if (wardDate && !isToday(wardDate)) return false;
    var p = PRAYERS[i];
    var at = times[p.key];
    if (!at) return true;
    return Prayer.nowMinutes(city().tz) >= at;
  }

  function nextUnfinished(juz, times, dayKey, wardDate) {
    for (var i = 0; i < 5; i++) {
      if (portionUnlocked(i, times, wardDate) && !portionDone(juz, i, dayKey)) return i;
    }
    return -1;
  }

  /* ---------------- data ---------------- */
  function loadJSON(url) {
    return fetch(url, { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
      return r.json();
    });
  }
  function loadIndex() {
    if (INDEX) return Promise.resolve(INDEX);
    return loadJSON('data/index.json').then(function (d) { INDEX = d; return d; });
  }
  function loadJuz(j) {
    if (JUZ_CACHE[j]) return Promise.resolve(JUZ_CACHE[j]);
    return loadJSON('data/juz/' + pad(j, 2) + '.json').then(function (d) { JUZ_CACHE[j] = d; return d; });
  }
  function loadAdhkar() {
    if (ADHKAR) return Promise.resolve(ADHKAR);
    return loadJSON('data/adhkar.json').then(function (d) {
      if (d && d.groups && d.groups.length) {
        var flat = [];
        ADHKAR_GROUPS = d.groups.map(function (g) {
          (g.items || []).forEach(function (it) { flat.push(it); });
          return { id: g.id, name: g.name || '', items: g.items || [] };
        });
        ADHKAR = flat;
      } else {
        ADHKAR_GROUPS = null;
        ADHKAR = (d && d.items) || [];
      }
      return ADHKAR;
    });
  }
  /* ---------------- أذكار الصباح والمساء ---------------- */
  var ADHDAY = null, ADH_SET = 'morning';
  function loadAdhkarDay() {
    if (ADHDAY) return Promise.resolve(ADHDAY);
    return loadJSON('data/adhkar-day.json').then(function (d) { ADHDAY = d; return d; });
  }
  function adhSetDone(set) {
    var d = log[dayKeyOf(new Date())];
    return !!(d && d.adhkarDay && d.adhkarDay[set]);
  }
  function openAdhkarDay(set) {
    if (set === 'morning' || set === 'evening') ADH_SET = set;
    ['view-home','view-adhkar','view-stats','view-dhikr','view-day','view-plan','view-favs','view-search','view-khatma'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.hidden = true;
    });
    var host = document.getElementById('view-adhkar-day');
    if (!host) return;
    host.hidden = false;
    window.scrollTo(0, 0);
    renderAdhkarDay();
  }
  function renderAdhkarDay() {
    loadAdhkarDay().then(function (data) {
      var items = (data.sets && data.sets[ADH_SET]) || [];
      var d = dayLog(dayKeyOf(new Date()));
      var host = document.getElementById('adhDayList');
      if (!host) return;
      host.innerHTML = '';
      var doneCount = 0;
      items.forEach(function (it) {
        var k = 'ad-' + it.id;
        var n = d.adhkar[k] || 0;
        var full = n >= it.count;
        if (full) doneCount++;
        var el = document.createElement('button');
        el.className = 'adh' + (full ? ' full' : '');
        el.setAttribute('data-id', it.id);
        el.setAttribute('data-count', String(n));
        el.innerHTML =
          '<span class="adh-text">' + it.text + '</span>' +
          '<span class="adh-row">' +
            '<span class="adh-ref">' + (it.ref || '') + '</span>' +
            '<span class="adh-grade' + (it.grade === 'حسن' ? ' hasan' : '') + '">' + (it.grade || '') + '</span>' +
            '<span class="adh-count">' + arNum(n) + '<small>من ' + arNum(it.count) + '</small></span>' +
          '</span>';
        el.onclick = function () {
          var cur = d.adhkar[k] || 0;
          if (cur >= it.count) { d.adhkar[k] = 0; }
          else { d.adhkar[k] = cur + 1; playClick(); }
          saveLog();
          renderAdhkarDay();
        };
        host.appendChild(el);
      });
      var total = items.length;
      if (total && doneCount >= total) {
        d.adhkarDay = d.adhkarDay || {};
        if (!d.adhkarDay[ADH_SET]) { d.adhkarDay[ADH_SET] = true; saveLog(); }
      }
      var bar = document.getElementById('adhDayBar');
      if (bar) bar.style.width = (total ? Math.round(doneCount / total * 100) : 0) + '%';
      var sub = document.getElementById('adhDaySub');
      if (sub) sub.textContent = arNum(doneCount) + ' من ' + arNum(total) + ' خلصوا';
      if (ADH_SET === 'morning' && data.excluded && data.excluded.length) {
        var note = document.createElement('p');
        note.className = 'adh-note';
        note.id = 'adhExcludedNote';
        note.textContent = 'ذكر واحد مستبعد لضعف إسناده — «' + data.excluded[0].text + '» · ' + data.excluded[0].reason;
        host.appendChild(note);
      }
      var tabs = document.getElementById('adhDayTabs');
      if (tabs) {
        Array.prototype.forEach.call(tabs.children, function (b) {
          b.classList.toggle('on', b.getAttribute('data-set') === ADH_SET);
          b.onclick = function () { ADH_SET = b.getAttribute('data-set'); renderAdhkarDay(); };
        });
      }
      var ts = document.getElementById('adhDayTeaserSub');
      if (ts) {
        ts.textContent = 'الصباح ' + arNum((data.sets.morning || []).length) + ' ذكر · المساء ' + arNum((data.sets.evening || []).length) + ' ذكر';
      }
    }).catch(function () { toast('تعذّر تحميل الأذكار، جرّب تاني'); });
  }

  function surahName(n) {
    var s = INDEX && INDEX.surahs[n - 1];
    return s ? s.name : 'سورة ' + n;
  }
  function ayahRangeLabel(f, t) {
    if (!f || !t) return '';
    var fp = String(f).split(':'), tp = String(t).split(':');
    var fs = surahName(+fp[0]), ts = surahName(+tp[0]);
    if (+fp[0] === +tp[0]) return fs + ' ' + arNum(+fp[1]) + '–' + arNum(+tp[1]);
    return fs + ' ' + arNum(+fp[1]) + ' – ' + ts + ' ' + arNum(+tp[1]);
  }

  function imageFor(juz) { return 'img/ward-' + pad(((juz - 1) % 10) + 1, 2) + '.jpg'; }

  /* ---------------- home ---------------- */
  /* ---------------- خطة الختم ---------------- */
  function khatmaPlan() {
    var k = settings.khatma;
    if (!k || !k.on) return null;
    var days = Math.max(1, Math.min(365, parseInt(k.days, 10) || 30));
    var start = k.start ? keyToDate(k.start) : startOfDay(new Date());
    return { days: days, start: start };
  }

  var GA = null;
  function globalAyahs() {
    if (GA) return GA;
    GA = [];
    for (var j = 1; j <= 30; j++) GA = GA.concat(ayahList(INDEX.juzs[j - 1].from, INDEX.juzs[j - 1].to));
    return GA;
  }

  /** نصيب اليوم حسب الخطة: من الآية كذا لكذا (توزيع متساوي على عدد آيات القرآن) */
  function khatmaSpanFor(date) {
    var p = khatmaPlan();
    if (!p) return null;
    var elapsed = Math.round((startOfDay(date).getTime() - p.start.getTime()) / 86400000);
    if (elapsed < 0 || elapsed >= p.days) return null;
    var ga = globalAyahs(), N = ga.length, per = N / p.days;
    var a = Math.floor(elapsed * per), b = Math.min(N - 1, Math.max(a, Math.floor((elapsed + 1) * per) - 1));
    return {
      days: p.days, elapsed: elapsed, dayNo: elapsed + 1,
      ayahFrom: ga[a], ayahTo: ga[b],
      from: juzOfAyah(ga[a]), to: juzOfAyah(ga[b])
    };
  }

  function daySpan(date) {
    var st = khatmaSpanFor(date);
    if (st) return st;
    var j = juzForDate(date), jz = INDEX.juzs[j - 1];
    return { days: 30, elapsed: 0, dayNo: 0, ayahFrom: jz.from, ayahTo: jz.to, from: j, to: j, plain: true };
  }

  function dayPortions(date) {
    var sp = daySpan(date);
    if (sp.plain) return portionsOf(sp.from);
    var list = ayahList(sp.ayahFrom, sp.ayahTo), n = list.length, out = [];
    var A = INDEX.juzs[sp.from - 1], B = INDEX.juzs[sp.to - 1];
    var pg1 = A.p1, pg2 = B.p2;
    for (var i = 0; i < 5; i++) {
      var a = Math.floor(i * n / 5), b = Math.max(a, Math.floor((i + 1) * n / 5) - 1);
      out.push({
        prayer: (PRAYERS[i] || {}).key || ('p' + i), from: list[a], to: list[b],
        p1: pageOf(list[a]), p2: pageOf(list[b])
      });
    }
    return out;
  }

  var PAGE_MAP = null;
  function loadPageMap() {
    return loadJSON('data/ayah-page.json').then(function (m) { PAGE_MAP = m; }).catch(function () {});
  }
  function pageOf(k) {
    if (PAGE_MAP && PAGE_MAP[k]) return PAGE_MAP[k];
    /* احتياطي: حدود الجزء بس — ومش بنعرض رقم غير مؤكد لو الخريطة نفسها لسه ما وصلتش */
    if (!PAGE_MAP) return null;
    var j = juzOfAyah(k), jz = INDEX.juzs[j - 1];
    return k === jz.from ? jz.p1 : jz.p2;
  }
  function pageRangeLabel(fromKey, toKey) {
    var a = pageOf(fromKey), b = pageOf(toKey);
    return (a == null || b == null) ? '—' : (arNum(a) + '–' + arNum(b));
  }

  /** مصدر واحد للحقيقة: نصيب اليوم بالكامل (آية البداية والنهاية)، وكل حاجة تتولّد منه */
  function dayRange(date) {
    var sp = daySpan(date);
    var a = sp.ayahFrom.split(':'), b = sp.ayahTo.split(':');
    return {
      sp: sp,
      ayahFrom: sp.ayahFrom, ayahTo: sp.ayahTo,
      juzFrom: sp.from, juzTo: sp.to,
      pageFrom: pageOf(sp.ayahFrom), pageTo: pageOf(sp.ayahTo),
      surahFrom: { n: +a[0], a: +a[1] }, surahTo: { n: +b[0], a: +b[1] },
      ayahs: ayahList(sp.ayahFrom, sp.ayahTo).length
    };
  }

  /** نطاق مختصر: «النساء ٢٤–١٤٧» لو نفس السورة، وإلا «النساء ٢٤ – المائدة ٨١» */
  function compactRangeLabel(r) {
    var a = r.surahFrom, b = r.surahTo;
    if (a.n === b.n) return suraName(a.n) + ' ' + arNum(a.a) + '–' + arNum(b.a);
    return suraName(a.n) + ' ' + arNum(a.a) + ' – ' + suraName(b.n) + ' ' + arNum(b.a);
  }

  function rangeLabel(r) {
    return 'سورة ' + suraName(r.surahFrom.n) + ' ' + arNum(r.surahFrom.a) + ' – سورة ' + suraName(r.surahTo.n) + ' ' + arNum(r.surahTo.a);
  }

  function dayLabel(sp) {
    return sp.from === sp.to ? ('الجزء ' + arNum(sp.from)) : ('الجزء ' + arNum(sp.from) + '–' + arNum(sp.to));
  }

  function khatmaStatus() {
    var st = khatmaSpanFor(new Date());
    if (!st) return null;
    var dk = dayKeyOf(new Date()), done = 0;
    for (var i = 0; i < 5; i++) if (portionDone(st.from, i, dk)) done++;
    var doneUnits = st.elapsed * 5 + done, totalUnits = st.days * 5;
    return {
      days: st.days, dayNo: st.dayNo, from: st.from, to: st.to,
      doneToday: done, percent: Math.min(100, Math.round(doneUnits / totalUnits * 100)),
      khatmas: Math.floor(st.elapsed / st.days),
      remainingDays: Math.max(0, st.days - st.elapsed)
    };
  }

  function khatmaLabel(st) { return dayLabel(st); }

  function paintKhatmaCard() {
    var hero = document.getElementById('hero');
    if (!hero || !hero.parentNode) return;
    var old = document.getElementById('khatmaCard');
    if (old) old.parentNode.removeChild(old);
    var st = khatmaStatus();
    var card = document.createElement('div');
    card.id = 'khatmaCard';
    card.className = 'khatma-card';
    if (!st) {
      card.innerHTML = '<div class="kc-top"><span class="kc-t">خطة الختم</span><a class="kc-edit" href="#/khatma">اختار خطة</a></div>' +
        '<div class="kc-main">حدد مدة تختم فيها القرآن، والتطبيق يوزّع الأجزاء عليك كل يوم.</div>' +
        '';
    } else {
      card.innerHTML = '<div class="kc-top"><span class="kc-t">خطة الختم · ' + arNum(st.days) + ' يوم</span><a class="kc-edit" href="#/khatma">تغيير</a></div>' +
        '<div class="kc-main">النهاردة (' + arNum(st.dayNo) + '/' + arNum(st.days) + '): <b>' + khatmaLabel(st) + '</b>' +
          (function () { var dr = dayRange(new Date()); return ' · ' + arNum(dr.ayahs) + ' آية · صفحة ' + arNum(dr.pageFrom) + '–' + arNum(dr.pageTo); })() + '</div>' +
        '<div class="kc-bar"><i style="width:' + Math.max(2, st.percent) + '%"></i></div>' +
        '<div class="kc-foot">خلصت ' + arNum(st.percent) + '٪ · فاضل ' + arNum(st.remainingDays) + ' يوم · ' + arNum(st.khatmas) + ' ختمة كاملة</div>';
      card.innerHTML += '';
    }
    var anchorEl = document.getElementById('portions') || document.getElementById('quickRow') || hero;
    anchorEl.parentNode.insertBefore(card, anchorEl.nextSibling); /* تحت الأنصبة — مش فوق الطية */

  }

  /* ---------------- قراءة ٥ دقايق ---------------- */
  var QUICK = { timer: null, left: 300, date: null, done: false };

  function quickAyahs(date, n) {
    var dr = dayRange(date);
    var list = ayahList(dr.ayahFrom, dr.ayahTo).slice(0, n || 10);
    return list;
  }

  function quickMarkDone(date) {
    var k = dayKeyOf(date);
    if (!settings.quick) settings.quick = {};
    settings.quick[k] = 1;
    saveSettings();
  }

  function openQuickView() {
    var date = new Date();
    var host = document.getElementById('view-quick');
    if (!host) {
      host = document.createElement('section');
      host.id = 'view-quick'; host.className = 'view';
      document.body.appendChild(host);
    }
    ['view-home', 'view-adhkar', 'view-stats', 'view-dhikr', 'view-day', 'view-search', 'view-khatma'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.hidden = true;
    });
    host.hidden = false;
    window.scrollTo(0, 0);
    var keys = quickAyahs(date, 10);
    var dr = dayRange(date);
    host.innerHTML = '<div class="quick-wrap">' +
      '<div class="quick-bar">' +
        '<a class="quick-x" href="#/home" aria-label="رجوع">\u2715</a>' +
        '<div class="quick-timer"><b id="quickLeft">٥:٠٠</b><span class="quick-sub">من نصيب النهاردة · ' + arNum(keys.length) + ' آية</span></div>' +
      '</div>' +
      '<div class="quick-prog"><i id="quickProg" style="width:0%"></i></div>' +
      '<div id="quickBody" class="quick-body"><div class="day-load">بنجهّز…</div></div>' +
      '<div id="quickEnd" class="quick-end" hidden>' +
        '<div class="qe-emoji">🌿</div>' +
        '<div class="qe-t">خلصت ٥ دقايق — تحب تكمل؟</div>' +
        '<a class="qe-b" href="?d=' + dayKeyOf(date) + '#/day/' + dayKeyOf(date) + '">كمّل باقي ورد النهاردة</a>' +
        '<a class="qe-b alt" href="#/home">كفاية كده النهاردة</a>' +
      '</div>' +
      '</div>';
    loadTanzil(juzOfAyah(keys[0])).then(function (map) {
      var body = document.getElementById('quickBody');
      if (!body) return;
      var html = '';
      keys.forEach(function (k) {
        var t = map[k];
        if (!t) return;
        html += '<span class="day-ay" data-k="' + k + '"><span class="ay-body">' + t + '</span> <span class="end">' + arNum(parseInt(k.split(':')[1], 10)) + '</span></span>';
      });
      body.innerHTML = html || '<div class="day-load">النص مش متاح دلوقتي.</div>';
    }).catch(function () {
      var body = document.getElementById('quickBody');
      if (body) body.innerHTML = '<div class="day-load">النص مش متاح دلوقتي.</div>';
    });
    /* مؤقت ٥ دقايق */
    clearInterval(QUICK.timer);
    QUICK.left = 300; QUICK.date = date; QUICK.done = false;
    var tick = function () {
      var el = document.getElementById('quickLeft'), pr = document.getElementById('quickProg');
      if (!el) { clearInterval(QUICK.timer); return; }
      var m = Math.floor(QUICK.left / 60), sec = QUICK.left % 60;
      el.textContent = arNum(m) + ':' + (sec < 10 ? '٠' : '') + arNum(sec);
      if (pr) pr.style.width = Math.round((300 - QUICK.left) / 300 * 100) + '%';
      if (QUICK.left <= 0) {
        clearInterval(QUICK.timer);
        var end = document.getElementById('quickEnd');
        if (end) end.hidden = false;
        if (!QUICK.done) { QUICK.done = true; quickMarkDone(date); }
        return;
      }
      QUICK.left--;
    };
    tick();
    QUICK.timer = setInterval(tick, 1000);
  }

  function openKhatmaView() {
    var host = document.getElementById('view-khatma');
    if (!host) {
      host = document.createElement('section');
      host.id = 'view-khatma'; host.className = 'view';
      document.body.appendChild(host);
    }
    ['view-home', 'view-adhkar', 'view-stats', 'view-dhikr', 'view-day', 'view-search'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.hidden = true;
    });
    host.hidden = false;
    window.scrollTo(0, 0);
    var st = khatmaStatus();
    var cur = settings.khatma && settings.khatma.on ? (settings.khatma.preset || '') : '';
    var opt = function (val, label) {
      return '<button class="kopt' + (cur === val ? ' active' : '') + '" data-preset="' + val + '">' + label + '</button>';
    };
    host.innerHTML = '<div class="khatma-wrap">' +
      '<h2 class="k-title">خطة الختم</h2>' +
      '<p class="k-sub">اختار المدة اللي عايز تختم فيها القرآن — التطبيق هيوزّع الـ٣٠ جزء عليك بالتساوي.</p>' +
      '<div class="k-group"><div class="k-gh">أيام</div><div class="k-opts">' +
        opt('15d', '١٥ يوم') + opt('20d', '٢٠ يوم') + opt('30d', '٣٠ يوم') + opt('60d', '٦٠ يوم') +
      '</div></div>' +
      '<div class="k-group"><div class="k-gh">في الشهر</div><div class="k-opts">' +
        opt('1m', 'مرة في الشهر') + opt('2m', 'مرتين في الشهر') + opt('3m', '٣ مرات في الشهر') +
      '</div></div>' +
      '<div class="k-group"><div class="k-gh">مخصص</div><div class="k-custom">' +
        '<input id="kDays" type="number" inputmode="numeric" min="1" max="365" placeholder="عدد الأيام">' +
        '<button id="kApply" class="k-apply">ابدأ</button></div></div>' +
      (st ? '<div class="k-now">خطتك الحالية: <b>' + arNum(st.days) + ' يوم</b> · بدأت ' + dayKeyOf(khatmaPlan().start) +
        ' · النهاردة ' + khatmaLabel(st) + '</div><button id="kStop" class="k-stop">إيقاف الخطة</button>' : '') +
      '</div>';
    var set = function (days, preset) {
      settings.khatma = { on: true, days: days, start: dayKeyOf(startOfDay(new Date())), preset: preset };
      saveSettings(); renderHome(); openKhatmaView();
    };
    Array.prototype.forEach.call(host.querySelectorAll('.kopt'), function (b) {
      b.onclick = function () {
        var v = b.getAttribute('data-preset');
        var d = v === '1m' ? 30 : v === '2m' ? 15 : v === '3m' ? 10 : parseInt(v, 10);
        set(d, v);
      };
    });
    var ap = document.getElementById('kApply');
    if (ap) ap.onclick = function () {
      var n = parseInt(document.getElementById('kDays').value, 10);
      if (!n || n < 1 || n > 365) { toast('اكتب عدد أيام بين ١ و٣٦٥'); return; }
      set(n, 'custom');
    };
    var stp = document.getElementById('kStop');
    if (stp) stp.onclick = function () { settings.khatma = null; saveSettings(); renderHome(); openKhatmaView(); };
  }

  function renderHome() {
    var w = VIEW_DAY ? wardFor(VIEW_DAY) : activeWard();
    var dayKey = dayKeyOf(w.date);
    var sp0 = daySpan(w.date);
    var cycleJuz = sp0.from;
    var mj = manualJuz();
    var juz = mj || cycleJuz;
    var jd = INDEX.juzs[juz - 1];

    var today = new Date();
    var fmtLong = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
  var fmtShort = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
    var fmtHijri = null;
    try {
      fmtHijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) {}
    /* التاريخ فوق بيتبع يوم الورد نفسه (اللي بيفتح عند الفجر)، مش ساعة الجهاز */
    var wardD = w && w.date ? w.date : today;
    $('#todayLine').textContent = fmtLong.format(wardD) + (fmtHijri ? ' · ' + fmtHijri.format(wardD) : '');

    paintKhatmaCard();
    $('#heroJuz').textContent = dayLabel(sp0);
    $('#heroDay').textContent = fmtLong.format(w.date);
    /* لو إحنا بعد نص الليل وقبل الفجر: ورد إمبارح لسه شغال — نقولها صريح تحت الكارت */
    var nowD = new Date();
    var wardIsPrev = dayKeyOf(w.date) !== dayKeyOf(nowD);
    var untilEl = $('#heroUntil');
    if (untilEl) {
      if (wardIsPrev) {
        var nf = timesFor(nowD);
        untilEl.textContent = 'ورد ' + fmtShort.format(w.date) + ' شغال لحد فجر ' + fmtShort.format(nowD) + (nf && nf.fajr != null ? ' (' + fmtT(nf.fajr) + ')' : '');
        untilEl.hidden = false;
      } else { untilEl.hidden = true; }
    }
    $('#heroHizb').textContent = 'الحزب ' + arNum(sp0.from * 2 - 1) + '–' + arNum(sp0.to * 2);
    $('#heroImg').style.backgroundImage = 'url("' + imageFor(cycleJuz) + '")';

    var doneCount = 0;
    for (var i = 0; i < 5; i++) if (portionDone(cycleJuz, i, dayKey)) doneCount++;
    var nx = nextUnfinished(cycleJuz, w.times, dayKey, w.date);
    var lockedIdx = -1;
    for (var li = 0; li < 5; li++) { if (!portionUnlocked(li, w.times, w.date)) { lockedIdx = li; break; } }

    $('#heroTitle').textContent = doneCount === 5 ? 'وردك كامل النهاردة' : 'وردك النهاردة';
    var sub;
    if (doneCount === 5) sub = 'تمّ الجزء ' + JUZ_NAMES[cycleJuz - 1] + ' كامل. تقبّل الله.';
    else if (nx >= 0) {
      var pp = dayPortions(w.date)[nx];
      var dr = dayRange(w.date);
      sub = dayLabel(dr.sp) + ' · ' + arNum(dr.ayahs) + ' آية · صفحة ' + pageRangeLabel(dr.ayahFrom, dr.ayahTo) + ' · ' + compactRangeLabel(dr);
    }
    else if (lockedIdx >= 0) sub = 'نصيب ' + PRAYERS[lockedIdx].label + ' هيفتح ' + fmtT(w.times[PRAYERS[lockedIdx].key]);
    else sub = 'كل الأنصبة مفتوحة';
    $('#heroSub').textContent = sub;
    paintStreak();
    paintContinueAndFavs();

    var ringC = 2 * Math.PI * 18;
    $('#ringFg').style.strokeDasharray = ringC;
    $('#ringFg').style.strokeDashoffset = String(ringC * (1 - doneCount / 5));
    $('#ringTxt').textContent = arNum(doneCount) + '/' + arNum(5);

    $('#btnContinue').textContent = doneCount === 5 ? 'افتح الجزء' : (nx >= 0 ? 'افتح نصيب ' + PRAYERS[nx].name : 'استعرض الأنصبة');
    $('#btnContinue').onclick = function () { openReader(cycleJuz, nx >= 0 ? nx : 0, w.date); };

    $('#portionsTitle').textContent = mj ? 'أنصبة الجزء ' + JUZ_NAMES[mj - 1] : 'أنصبة اليوم';
    var pickT = $('#juzPickTitle'), pickS = $('#juzPickSub'), pickC = $('#juzPickCta');
    if (pickT) {
    if (mj) {
      var mFirst = portionsOf(mj)[0], mLast = portionsOf(mj)[4];
      pickT.textContent = 'اختيار يدوي · الجزء ' + JUZ_NAMES[mj - 1];
      pickS.textContent = 'الحزب ' + arNum(mj * 2 - 1) + '–' + arNum(mj * 2) + ' · ' + ayahRangeLabel(mFirst.from, mLast.to);
      pickC.textContent = 'تغيير';
    } else {
      pickT.textContent = 'اختار جزء من ١ لـ٣٠';
      pickS.textContent = 'تفتح أي جزء في أي وقت — ورد النهاردة بيفضل زي ما هو';
      pickC.textContent = 'اختار';
    }
    }

    var hint = '';
    if (mj) {
      var mDone = 0;
      for (var mi = 0; mi < 5; mi++) if (portionDone(mj, mi, dayKey)) mDone++;
      hint = mDone === 5 ? 'خلصت الجزء ✓' : (lockedIdx >= 0 ? 'فاضل نصيب ' + PRAYERS[lockedIdx].name : 'مفتوح الآن');
    }
    else if (doneCount === 5) hint = 'خلصت وردك ✓';
    else if (lockedIdx >= 0) hint = 'فاضل نصيب ' + PRAYERS[lockedIdx].name + ' يفتح ' + fmtT(w.times[PRAYERS[lockedIdx].key]);
    else hint = 'مفتوح الآن';
    $('#portionHint').textContent = hint;

    var host = $('#portions');
    host.innerHTML = '';
    PRAYERS.forEach(function (pr, idx) {
      var p = dayPortions(w.date)[idx];
      var done = portionDone(juz, idx, dayKey);
      var open = portionUnlocked(idx, w.times, w.date);
      var state = done ? 'تم' : (open ? 'مفتوح' : 'مقفول');
      var cls = done ? 'done' : (open ? 'open' : '');
      var chip = done ? 'finished' : (open ? 'ready' : 'locked');
      var at = w.times[pr.key];
      var el = document.createElement('button');
      el.className = 'portion ' + cls;
      el.innerHTML =
        '<span class="p-ico"><svg viewBox="0 0 24 24" fill="none">' + PRAYER_ICONS[pr.key] + '</svg></span>' +
        '<span class="p-main">' +
          '<span class="p-title">' + pr.label + (done ? ' <svg viewBox="0 0 24 24" width="15" height="15" fill="none"><path d="M5 12.5 10 17.5 19 7" stroke="#1F6B45" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' : '') + '</span>' +
          '<span class="p-sub">' + (at != null ? fmtT(at) : '—') + ' · صفحة ' + arNum(p.p1) + '–' + arNum(p.p2) + '</span>' +
          '<span class="p-ayah">' + ayahRangeLabel(p.from, p.to) + '</span>' +
        '</span>' +
        '<span class="p-state ' + chip + '">' + state + '</span>';
      el.onclick = function () {
        if (!open) { showLockedInfo(pr, at, idx, juz); return; }
        settings.manualJuz = null;
        saveSettings();
        openReader(cycleJuz, idx, w.date);
      };
      host.appendChild(el);
    });

    var d = dayLog(dayKey);
    var todayTotal = 0;
    Object.keys(d.adhkar).forEach(function (k) { todayTotal += d.adhkar[k] || 0; });
    var countEl = $('#adhkarCounterValue');
    if (countEl) {
      countEl.textContent = 'النهاردة: ' + arNum(todayTotal) + ' ذكر';
      countEl.hidden = false;
    }
    var tsEl = $('#teaserSub');
    if (tsEl) {
      loadAdhkarDay().then(function (dd) {
        var m = (dd.sets.morning || []).length, e2 = (dd.sets.evening || []).length;
        var dm = 0, de = 0;
        (dd.sets.morning || []).forEach(function (it) { if ((d.adhkar['ad-' + it.id] || 0) >= it.count) dm++; });
        (dd.sets.evening || []).forEach(function (it) { if ((d.adhkar['ad-' + it.id] || 0) >= it.count) de++; });
        tsEl.textContent = 'أذكار الصباح ' + arNum(dm) + '/' + arNum(m) + ' · المساء ' + arNum(de) + '/' + arNum(e2);
      }).catch(function () { tsEl.textContent = 'أذكار الصباح والمساء'; });
    }
    renderPrayerStrip(juz, dayKey, w);
  }

  /* شريط الصلوات الخمس: اسم + وقت + حالة، والدوس بيفتح النصيب أو بيقول إمتى يفتح */
  function renderPrayerStrip(juz, dayKey, w) {
    var host = $('#prayerStrip');
    if (!host) return;
    host.innerHTML = '';
    PRAYERS.forEach(function (pr, idx) {
      var p = dayPortions(w.date)[idx];
      var done = portionDone(juz, idx, dayKey);
      var open = portionUnlocked(idx, w.times, w.date);
      var at = w.times[pr.key];
      var el = document.createElement('button');
      el.className = 'ps-cell' + (done ? ' done' : (open ? ' open' : ''));
      el.setAttribute('data-prayer', pr.key);
      el.innerHTML = '<span class="ps-n">' + pr.label.replace('صلاة ', '').replace('بعد ', '') + '</span>' +
        '<span class="ps-t">' + (at != null ? fmtT(at) : '—') + '</span>' +
        '<span class="ps-s">' + (done ? 'تم' : (open ? 'مفتوح' : 'مقفول')) + '</span>';
      el.onclick = function () {
        if (!open) { showLockedInfo(pr, at, idx, juz); return; }
        settings.manualJuz = null;
        saveSettings();
        openReader(daySpan(w.date).from, idx, w.date);
      };
      host.appendChild(el);
    });
  }

  function showLockedInfo(pr, at, idx, juz) {
    var lock = $('#lock');
    var ms = at != null ? (at - Prayer.nowMinutes(city().tz)) * 60000 : 0;
    var h = Math.floor(ms / 3600000), m = Math.round((ms % 3600000) / 60000);
    $('#lockTitle').textContent = 'نصيب ' + pr.label + ' لسه مقفول';
    $('#lockTimer').textContent = at != null ? 'يفتح ' + fmtT(at) : '';
    $('#lockBody').innerHTML =
      '<div style="text-align:center;padding:26px 10px">' +
      '<div style="font-family:Amiri,serif;font-size:23px;color:#F3E8D2;margin-bottom:10px">' +
      (ms > 0 ? 'فاضل ' + (h > 0 ? arNum(h) + ' ساعة و' : '') + arNum(Math.max(m, 0)) + ' دقيقة' : '') + '</div>' +
      '<p style="color:rgba(244,239,226,.6);font-size:13px;line-height:1.9">كل نصيب بيفتح بعد صلاته،<br>عشان الورد يمشي مع يومك مش كله مرة واحدة.</p>' +
      '</div>';
    $('#lockHint').textContent = 'الجزء ' + JUZ_NAMES[juz - 1];
    lock.hidden = false;
    $('#lockEscape').onclick = function () { lock.hidden = true; };
    lock.onclick = function (e) { if (e.target === lock) lock.hidden = true; };
  }

  /* ---------------- reader ---------------- */
  var R = { juz: null, portion: null, pages: [], idx: 0, ayahs: [], qi: 0, locked: false, maxIdx: 0 };
  var lastManualScrollAt = 0, manualScrollIntentUntil = 0;

  function showReturnToAyah(show) {
    var button = $('#returnToAyah');
    if (!button) return;
    setH(button, !show);
    button.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
  function isAyahVisible(k) {
    var wrap = $('#mushafWrap'), el = k ? wordsOf(k)[0] : null;
    if (!wrap || !el) return true;
    var wr = wrap.getBoundingClientRect(), r = el.getBoundingClientRect();
    return r.bottom > wr.top + 20 && r.top < wr.bottom - 20;
  }

  /* ---------------- immersive reading (hide the bars) ---------------- */
  var floatTimer = null;
  function floatSync() {
    var on = !!(R.playing || WM.running);
    if ($('#floatIcoPlay') && $('#floatIcoPause')) {
      setH($('#floatIcoPlay'), on);
      setH($('#floatIcoPause'), !on);
    }
    if ($('#floatPlay')) $('#floatPlay').setAttribute('aria-label', on ? 'إيقاف' : 'تشغيل');
  }
  function floatHide() {
    var f = $('#readerFloat');
    if (floatTimer) { clearTimeout(floatTimer); floatTimer = null; }
    if (!f) return;
    f.classList.remove('show');
    f.setAttribute('aria-hidden', 'true');
  }
  function floatShow(ms) {
    var f = $('#readerFloat');
    if (!f || R.locked) return;
    f.classList.add('show');
    f.setAttribute('aria-hidden', 'false');
    floatSync();
    if (floatTimer) clearTimeout(floatTimer);
    floatTimer = setTimeout(floatHide, ms || 3200);
  }
  function floatToggle() {
    var f = $('#readerFloat');
    if (!f) return;
    if (f.classList.contains('show')) floatHide(); else floatShow();
  }

  function refitReader() {
    if (readMode() === 'follow') {
      var wrap = $('#mushafWrap'), ratio = 0;
      if (wrap && wrap.scrollHeight > wrap.clientHeight) {
        ratio = wrap.scrollTop / (wrap.scrollHeight - wrap.clientHeight);
      }
      renderAllPages();
      if (wrap) wrap.scrollTop = ratio * Math.max(0, wrap.scrollHeight - wrap.clientHeight);
      return;
    }
    $$('#mushafStage .page:not(.gone)').forEach(function (pg) { fitPage(pg); });
  }

  function paintReaderTools() {
    var rd = $('#reader'), b = $('#btnToolsToggle');
    if (!rd || !b) return;
    var visible = settings.toolsVisible !== false;
    rd.classList.toggle('tools-hidden', !visible);
    b.textContent = visible ? 'إخفاء الأدوات' : 'إظهار الأدوات';
    b.setAttribute('aria-expanded', visible ? 'true' : 'false');
    b.setAttribute('aria-label', visible ? 'إخفاء الأدوات' : 'إظهار الأدوات');
  }

  function toggleReaderTools() {
    settings.toolsVisible = settings.toolsVisible === false;
    saveSettings();
    paintReaderTools();
  }

  function paintImmersiveBtn(on) {
    var b = $('#btnFull');
    if (!b) return;
    b.classList.toggle('on', !!on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-label', on ? 'إظهار القوائم' : 'ملء الشاشة');
  }

  function applyImmersive(on, quiet) {
    var rd = $('#reader');
    if (!rd) return;
    on = !!on;
    rd.classList.toggle('immersive', on);
    settings.immersive = on;
    saveSettings();
    paintImmersiveBtn(on);
    if (!on) floatHide();
    refitReader();
    if (on && !quiet) floatShow(3000);
  }

  var wake = { lock: null, want: false };
  function wakeSupported() { return !!(navigator.wakeLock && navigator.wakeLock.request); }
  function wakeAcquire() {
    if (!wakeSupported() || wake.lock || !wake.want) return;
    try {
      navigator.wakeLock.request('screen').then(function (l) {
        wake.lock = l;
        l.addEventListener('release', function () { wake.lock = null; });
      }).catch(function () {});
    } catch (e) {}
  }
  function wakeSet(on) {
    wake.want = !!on;
    if (!on) {
      var l = wake.lock;
      wake.lock = null;
      try { if (l) { var pr = l.release(); if (pr && pr.catch) pr.catch(function () {}); } } catch (e) {}
      return;
    }
    wakeAcquire();
  }
  /* اليوم اللي الصفحة اترسمت بيه — لو التاب قعد مفتوح ليوم تاني بنعيد التحميل */
  window.__wardLoadedDay = dayKeyOf(new Date());
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    /* اليوم اتغيّر والتاب كان مفتوح؟ نعيد التحميل عشان ورد النهاردة */
    try {
      if (dayKeyOf(new Date()) !== window.__wardLoadedDay) { location.reload(); return; }
    } catch (e) {}
    if (wake.want) wakeAcquire();
  });

  /* ---------------- المفضلة + آخر موضع (كله localStorage، بدون حساب) ---------------- */
  var FAVS = readJSON('ward.favs.v1', []);
  function saveFavs() { writeJSON('ward.favs.v1', FAVS); }
  function currentAyahKey() { return (R.ayahs && R.ayahs[R.qi]) ? R.ayahs[R.qi] : null; }

  function saveLastPos() {
    if (R.autoEntry) return; /* الفتح التلقائي من لينك الورد مش بيتسجل كـ«آخر موضع» */
    var k = currentAyahKey();
    if (!k || !window.WardLogic) return;
    var pg = R.pages && R.pages[R.idx];
    settings.lastPos = window.WardLogic.posSave(settings.lastPos, {
      ayahKey: k, juz: R.juz, portion: R.portion, page: pg ? pg.p : null,
      dayKey: dayKeyOf(R.day || new Date())
    });
    saveSettings();
  }

  function paintFavBtn() {
    var b = $('#btnFav');
    if (!b) return;
    var k = currentAyahKey();
    var on = !!(k && window.WardLogic && window.WardLogic.favHas(FAVS, k));
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-label', on ? 'شيل من المفضلة' : 'أضف للمفضلة');
  }

  function toggleFav() {
    var k = currentAyahKey();
    if (!k) { toast('افتح آية الأول'); return; }
    if (!window.WardLogic) return;
    var r = window.WardLogic.favToggle(FAVS, k, new Date().toISOString());
    FAVS = r.list; saveFavs(); paintFavBtn();
    toast(r.added ? 'اتحفظت في المفضلة ⭐' : 'اتشالت من المفضلة');
  }

  function portionOfAyah(key) {
    var j = juzOfAyah(key);
    var ps = (INDEX.juzs[j - 1] || {}).portions || [];
    var rank = function (k) { var q = String(k).split(':'); return (+q[0]) * 1000 + (+q[1]); };
    var v = rank(key);
    for (var i = 0; i < ps.length; i++) if (v >= rank(ps[i].from) && v <= rank(ps[i].to)) return { juz: j, portion: i };
    return { juz: j, portion: 0 };
  }

  function openAtAyah(key, page) {
    if (!key) return;
    var loc = portionOfAyah(key);
    openReader(loc.juz, loc.portion, new Date(), { startPage: page || pageOf(key) });
  }

  function openReader(juz, portion, wardDate, opts) {
    opts = opts || {};
    lastManualScrollAt = 0;
    showReturnToAyah(false);
    R.autoEntry = !!opts.autoEntry;
    R.juz = juz; R.portion = portion; R.idx = 0; R.maxIdx = 0; R.qi = 0;
    var pt = $('#playerTime');
    if (pt) pt.textContent = '٠:٠٠';
    setTimeout(function () {
      var pa = $('#playerAyah');
      if (pa && R.ayahs && R.ayahs.length) pa.textContent = 'آية ' + arNum(+R.ayahs[0].split(':')[1]);
    }, 0);
    R.day = wardDate || new Date(); startedOnce = false; wasPaused = false;
    var rd = $('#reader');
    rd.style.pointerEvents = '';
    document.body.classList.add('reader-open');
    rd.classList.toggle('immersive', !!settings.immersive);
    paintImmersiveBtn(!!settings.immersive);
    paintReaderTools();
    rd.hidden = false;
    wakeSet(true);
    $('#readerTitle').textContent = 'الجزء ' + arNum(juz) + ' · ' + PRAYERS[portion].name;
    document.body.style.overflow = 'hidden';
    loadJuz(juz).then(function (data) {
      var p = INDEX.juzs[juz - 1].portions[portion];
      var pages = data.pages || [];
      /* حد الجزء ممكن يقع في نص صفحة: أول صفحة في النصيب ساعتها بتتاخد من ملف الجزء اللي قبله */
      if (juz > 1 && pages.length && p.p1 < pages[0].p) {
        return loadJuz(juz - 1).then(function (prev) {
          var extra = (prev.pages || []).filter(function (pg) { return pg.p >= p.p1 && pg.p < pages[0].p; });
          return extra.concat(pages);
        });
      }
      return pages;
    }).then(function (pages) {
      var p = INDEX.juzs[juz - 1].portions[portion];
      R.range = { from: p.from, to: p.to };
      R.pages = pages.filter(function (pg) { return pg.p >= p.p1 && pg.p <= p.p2; });
      R.ayahs = [];
      R.pages.forEach(function (pg) {
        pg.lines.forEach(function (l) {
          if (l.kind !== 'text') return;
          l.tokens.forEach(function (t) { if (t.e && R.ayahs.indexOf(t.v) < 0) R.ayahs.push(t.v); });
        });
      });
      if (opts.startPage) {
        var si = -1;
        for (var q = 0; q < R.pages.length; q++) if (R.pages[q].p === opts.startPage) { si = q; break; }
        if (si > 0) { R.idx = si; R.maxIdx = Math.max(R.maxIdx || 0, si); }
      }
      if (isScrollLayout()) setFollowLayout(true);
      else renderPage('next');
      updateReaderChrome();
      saveLastPos();
      if (settings.immersive) floatShow(3000);
      if (!settings.clipHint) {
        settings.clipHint = true; saveSettings();
        setTimeout(function () { toast('دوس على رقم الآية 🎬 تطلع منها كليب'); }, 900);
      }
      if (juz < 30) loadJuz(juz + 1).catch(function () {});
    }).catch(function (err) {
      toast('تعذّر تحميل صفحات الجزء، جرّب تاني');
      console.error(err);
    });
  }

  function closeReader() {
    micStop();
    asrStop();
    wakeSet(false);
    exitLock();
    pauseAudio();
    silentStop();
    floatHide();
    $('#reader').hidden = true;
    document.body.classList.remove('reader-open');
    document.body.style.overflow = '';
    renderHome();
  }

  /** حدود النصيب الحالي بالآيات — الصفحة الأخيرة في الجزء ممكن تحتوي آية من الجزء اللي بعده، فمش بنعرضها */
  function inPortion(key) {
    if (!R.range || !key) return true;
    var rank = function (k) { var q = String(k).split(':'); return (+q[0]) * 1000 + (+q[1]); };
    var v = rank(key);
    return v >= rank(R.range.from) && v <= rank(R.range.to);
  }

  function pageLinesHTML(pg) {
    var slots = {};
    pg.lines.forEach(function (l) {
      if (l.kind === 'banner') {
        var bs = +l.surah;
        var hasOwn = pg.lines.some(function (x) { return x.kind === 'basmala' && +x.surah === bs; });
        var withB = !hasOwn && bs !== 1 && bs !== 9 && INDEX.basmala;
        slots[l.ln] = '<div class="line banner"><span class="sname">' + surahName(bs) + '</span>' +
          (withB ? '<span class="basmala">' + INDEX.basmala + '</span>' : '') + '</div>';
      } else if (l.kind === 'basmala') {
        slots[l.ln] = '<div class="line banner"><span class="basmala">' + (INDEX.basmala || '') + '</span></div>';
      } else {
        var inner = '';
        var keep = l.tokens.filter(function (t) { return inPortion(t.v); });
        if (!keep.length) { slots[l.ln] = ''; return; }
        keep.forEach(function (t) {
          if (t.e) inner += '<span class="end" data-a="' + t.v + '">' + t.t + '</span>';
          else inner += '<span class="w" data-a="' + t.v + '">' + t.t + '</span>';
        });
        var nWords = keep.filter(function (t) { return !t.e; }).length;
        slots[l.ln] = '<div class="line' + (nWords <= 4 ? ' short' : '') + '">' + inner + '</div>';
      }
    });
    var last = 1;
    for (var ln = 1; ln <= 15; ln++) { if (slots[ln]) last = ln; }
    var html = '';
    for (var l2 = 1; l2 <= last; l2++) {
      html += slots[l2] || '<div class="line empty">&nbsp;</div>';
    }
    return html;
  }

  var QUARTER = null;
  function loadQuarters() {
    if (QUARTER) return Promise.resolve(QUARTER);
    return fetch('data/quarters.json').then(function (r) { return r.json(); }).then(function (d) {
      var map = {};
      (d.quarters || []).forEach(function (q) { if (q && q.key) map[q.key] = q.n; });
      QUARTER = map;
      return map;
    }).catch(function () { QUARTER = {}; return QUARTER; });
  }

  function buildPageEl(pg) {
    var page = document.createElement('div');
    page.className = 'page';
    var juzName = 'الجزء ' + JUZ_NAMES[R.juz - 1];
    page.innerHTML =
      '<div class="page-head"><span>' + juzName + '</span><span class="pg-juz">' + surahName(+pg.from.split(':')[0]) + '</span></div>' +
      '<div class="lines">' + pageLinesHTML(pg) + '</div>' +
      '<div class="page-foot"><span>' + arNum(pg.p) + '</span></div>';
    if (QUARTER) {
      var seen = {};
      $$('.w', page).forEach(function (el) {
        var a = el.getAttribute('data-a');
        if (QUARTER[a] && !seen[a]) {
          seen[a] = 1;
          var m = document.createElement('span');
          m.className = 'qmark';
          m.setAttribute('title', 'بداية الربع ' + arNum(QUARTER[a]));
          m.textContent = '\u06de';
          el.parentNode.insertBefore(m, el);
        }
      });
      var qn = Object.keys(seen);
      if (qn.length) {
        var chip = document.createElement('span');
        chip.className = 'pg-q';
        chip.textContent = 'ربع ' + arNum(QUARTER[qn[0]]);
        var head = $('.page-head', page);
        if (head) head.appendChild(chip);
      }
    }
    return page;
  }

  function renderPage(dir, animate) {
    if (isScrollLayout()) {
      var sw = $('#mushafWrap');
      if (sw) {
        var dy = (dir === 'prev' ? -1 : 1) * Math.round(sw.clientHeight * 0.88);
        try { sw.scrollBy({ top: dy, behavior: 'smooth' }); } catch (e) { sw.scrollTop += dy; }
      }
      return;
    }
    var pg = R.pages[R.idx];
    if (!pg) return;
    var stage = $('#mushafStage');
    var page = buildPageEl(pg);
    if (animate) page.className += (dir === 'prev' ? ' enter-prev' : ' enter-next');
    var old = $$('.page', stage);
    stage.appendChild(page);
    fitPage(page);
    if (old.length) {
      old.forEach(function (o) { o.classList.add('gone'); });
      setTimeout(function () { old.forEach(function (o) { o.remove(); }); }, 430);
    }
    if (R.playing || WM.running) highlightCurrent();
    if (R.idx > R.maxIdx) R.maxIdx = R.idx;
    if (isToday(R.day || new Date())) markRead(pg);
    updateReaderChrome();
  }

  /* continuous column used by the auto-scroll mode */
  function renderAllPages() {
    var stage = $('#mushafStage'), wrap = $('#mushafWrap');
    if (!stage || !wrap) return;
    stage.innerHTML = '';
    var h = wrap.clientHeight;
    R.pages.forEach(function (pg) {
      var page = buildPageEl(pg);
      stage.appendChild(page);
      page.style.height = h + 'px';
      fitPage(page);
    });
    stage.style.height = (R.pages.length * (h + 12)) + 'px';
  }

  function scrollAyahIntoView(k) {
    var wrap = $('#mushafWrap');
    var el = k ? wordsOf(k)[0] : null;
    if (!wrap || !el) return;
    if (Date.now() - lastManualScrollAt < 6000) {
      showReturnToAyah(!isAyahVisible(k));
      return;
    }
    showReturnToAyah(false);
    var wr = wrap.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (r.top >= wr.top + 20 && r.bottom <= wr.bottom - 20) return;
    try { wrap.scrollTo({ top: wrap.scrollTop + (r.top - wr.top) - wr.height * 0.25, behavior: 'smooth' }); }
    catch (e) { wrap.scrollTop = wrap.scrollTop + (r.top - wr.top) - wr.height * 0.25; }
  }

  function centerWord(el) {
    var wrap = $('#mushafWrap');
    if (!wrap || !el) return;
    var wr = wrap.getBoundingClientRect(), r = el.getBoundingClientRect();
    var delta = r.top - (wr.top + wr.height * 0.42);
    if (Math.abs(delta) < wr.height * 0.12) return;
    try { wrap.scrollTo({ top: wrap.scrollTop + delta, behavior: 'smooth' }); }
    catch (e) { wrap.scrollTop = wrap.scrollTop + delta; }
  }

  function fitPage(page) {
    var wrap = page.parentNode.parentNode;
    var stageW = wrap.clientWidth;
    var stageH = wrap.clientHeight;
    if (stageW <= 0 || stageH <= 0) return;
    var lines = $('.lines', page);
    var used = $$('.line', page).filter(function (l) { return !l.classList.contains('empty'); });
    if (!used.length) return;
    var slotH = (stageH - 24) / used.length;
    var scale = settings.fontScale || 1;
    var REF = 100;
    lines.style.fontSize = REF + 'px';
    used.forEach(function (l) { l.style.fontSize = ''; });
    var target = used.map(function (l) {
      var sum = 0, n = l.children.length;
      for (var i = 0; i < n; i++) sum += l.children[i].getBoundingClientRect().width;
      sum += 0.16 * REF * Math.max(0, n - 1);
      var availW = l.clientWidth || (stageW - 24);
      var byW = sum > 0 ? 0.97 * REF * availW / sum : REF;
      return Math.min(byW, slotH / 1.24);
    });
    var minT = Math.min.apply(null, target);
    var base = Math.min(minT * scale, 70);
    base = Math.max(9, base);
    lines.style.fontSize = base.toFixed(2) + 'px';
    used.forEach(function (l, i) {
      var f = Math.min(base, target[i]);
      l.style.fontSize = f.toFixed(2) + 'px';
    });
  }

  function markRead(pg) {
    var keys = [];
    (pg.lines || []).forEach(function (l) {
      (l.tokens || []).forEach(function (t) { if (t.v && keys.indexOf(t.v) < 0) keys.push(t.v); });
    });
    if (!keys.length) return;
    var d = dayLog(dayKeyOf(new Date()));
    if (!Array.isArray(d.read)) d.read = [];
    var changed = false;
    keys.forEach(function (k) { if (d.read.indexOf(k) < 0) { d.read.push(k); changed = true; } });
    if (changed) { d.ayahs = d.read.length; saveLog(); }
  }

  function updateReaderChrome() {
    var total = R.pages.length || 1;
    var pct = ((R.idx + 1) / total) * 100;
    $('#readerBar').style.width = pct.toFixed(1) + '%';
    var pg = R.pages[R.idx];
    if (pg) {
      $('#readerTitle').textContent = 'الجزء ' + arNum(R.juz) + ' · ' + PRAYERS[R.portion].name + ' · ' + arNum(R.idx + 1) + '/' + arNum(R.pages.length);
    }
    var atEnd = R.idx >= R.pages.length - 1;
    $('#doneBar').hidden = !atEnd || !isToday(R.day || new Date());
    $('#btnPrevPage').style.opacity = R.idx === 0 ? .35 : 1;
    $('#btnNextPage').style.opacity = atEnd ? .35 : 1;
  }

  function goPage(delta) {
    if (isScrollLayout()) {
      var wrap = $('#mushafWrap');
      if (!wrap) return;
      var h = wrap.clientHeight + 12;
      wrap.scrollTop = wrap.scrollTop + delta * h;
      return;
    }
    var next = R.idx + delta;
    if (next < 0 || next >= R.pages.length) return;
    R.idx = next;
    R.autoEntry = false;
    renderPage(delta > 0 ? 'next' : 'prev', true);
    saveLastPos(); paintFavBtn();
  }

  /* ---------------- صانع المقاطع (clip/) ---------------- */
  /* من الآية اللي هو واقف عليها في الورد: يفتح صانع المقاطع على نفس السورة والآية ونفس القارئ */
  var CLIP_RECITER = 'Minshawy_Murattal_128kbps'; /* نفس قارئ الورد (ayahUrl فوق) */
  /* ---------------- بطاقة الآية: صورة جاهزة للمشاركة ---------------- */
  var CARD = { key: null };
  var CARD_URL = 'https://aman01125062943-cyber.github.io/daily-ward/';
  var QR_PROMISE = null;
  function qrImage() {
    if (QR_PROMISE) return QR_PROMISE;
    QR_PROMISE = new Promise(function (res) {
      var i = new Image();
      i.onload = function () { res(i); };
      i.onerror = function () { res(null); };
      i.src = 'img/qr-ward.png';
    });
    return QR_PROMISE;
  }

  function wrapArabic(ctx, text, maxW) {
    var words = String(text).split(/\s+/), lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var t = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = words[i]; }
      else line = t;
    }
    if (line) lines.push(line);
    return lines;
  }

  function ayahTextOf(key) {
    return loadTanzil(juzOfAyah(key)).then(function (map) { return (map && map[key]) || null; });
  }

  function buildCard(key, theme) {
    var p = String(key).split(':');
    return Promise.all([ayahTextOf(key), qrImage()]).then(function (res) {
      if (!res[0]) throw new Error('no text');
      return drawCard(res[0], p, theme, res[1]);
    });
  }

  function drawCard(text, p, theme, qrImg) {
    var dark = theme !== 'light';
    var W = 1080, H = 1350;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    var fam = '"Scheherazade New", "Amiri Quran", serif';
    var ink = dark ? '#F7F2E5' : '#1E2B26';
    var gold = dark ? '#C8A55A' : '#8A6A2A';
    var mute = dark ? 'rgba(247,242,229,.66)' : 'rgba(30,43,38,.66)';
    var ready = (document.fonts && document.fonts.load) ? document.fonts.load('400 60px "Scheherazade New"', 'بسم الله') : Promise.resolve();
    return ready.then(function () {
      /* خلفية */
      var g = ctx.createLinearGradient(0, 0, W, H);
      if (dark) { g.addColorStop(0, '#0D3B2E'); g.addColorStop(.55, '#0A2C22'); g.addColorStop(1, '#071F19'); }
      else { g.addColorStop(0, '#FFFDF7'); g.addColorStop(1, '#F3EEDF'); }
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      /* إطار ذهبي */
      ctx.strokeStyle = dark ? 'rgba(195,154,78,.75)' : 'rgba(160,120,50,.65)';
      ctx.lineWidth = 4;
      ctx.strokeRect(46, 46, W - 92, H - 92);
      /* ترويسة */
      ctx.textAlign = 'center';
      ctx.direction = 'rtl';
      ctx.fillStyle = gold;
      ctx.font = '600 34px "Plex Arabic", system-ui, sans-serif';
      ctx.fillText('الورد اليومي', W / 2, 130);
      /* الآية — المساحة المتاحة فوق منطقة الـQR */
      var bottomZone = 520;               /* ارتفاع QR + اللينك + التذييل */
      var avail = H - 230 - bottomZone - 40;   /* من تحت الترويسة لحد فوق السورة (بفاصل يمنع التلاصق) */
      var size = 62, lines;
      for (;;) {
        ctx.font = '400 ' + size + 'px ' + fam;
        lines = wrapArabic(ctx, text, W - 220);
        if (lines.length * size * 1.55 <= avail || size <= 32) break;
        size -= 4;
      }
      ctx.fillStyle = ink;
      var lh = size * 1.55;
      var blockTop = 230;
      var startY = blockTop + (avail - (lines.length - 1) * lh) / 2;
      lines.forEach(function (ln, i) { ctx.fillText(ln, W / 2, startY + i * lh); });
      /* السورة ورقم الآية */
      var yLabel = H - bottomZone - 6;
      ctx.font = '600 36px "Plex Arabic", system-ui, sans-serif';
      ctx.fillStyle = gold;
      ctx.fillText('سورة ' + suraName(+p[0]) + ' · آية ' + arNum(+p[1]), W / 2, yLabel);
      /* الـQR على لوحة فاتحة — يبان مقروء في الثيمين */
      var qs = 210, qx = (W - qs) / 2, qy = H - bottomZone + 34;
      var pad = 14;
      ctx.save();
      ctx.fillStyle = '#FFFDF7';
      var r = 18, x0 = qx - pad, y0 = qy - pad, w0 = qs + pad * 2, h0 = qs + pad * 2;
      ctx.beginPath();
      ctx.moveTo(x0 + r, y0); ctx.arcTo(x0 + w0, y0, x0 + w0, y0 + h0, r);
      ctx.arcTo(x0 + w0, y0 + h0, x0, y0 + h0, r); ctx.arcTo(x0, y0 + h0, x0, y0, r);
      ctx.arcTo(x0, y0, x0 + w0, y0, r); ctx.closePath(); ctx.fill();
      if (qrImg) { try { ctx.drawImage(qrImg, qx, qy, qs, qs); } catch (e) {} }
      ctx.restore();
      /* اللينك المكتوب — احتياطي لو الـQR ما اتقراش */
      ctx.font = '400 26px "Plex Arabic", system-ui, sans-serif';
      ctx.fillStyle = mute;
      ctx.fillText(CARD_URL.replace(/^https?:\/\//, ''), W / 2, qy + qs + 46);
      /* التذييل */
      ctx.font = '400 26px "Plex Arabic", system-ui, sans-serif';
      ctx.fillStyle = mute;
      ctx.fillText('وردك من القرآن كل يوم — جزء مقسوم على الصلوات', W / 2, H - 74);
      return cv;
    });
  }


  function renderCardPreview() {
    var host = $('#cardPreview');
    if (!host || !CARD.key) return;
    host.innerHTML = '';
    buildCard(CARD.key, settings.cardTheme).then(function (cv) {
      cv.style.width = '100%';
      host.appendChild(cv);
    }).catch(function () { host.textContent = 'تعذّر تجهيز البطاقة'; });
  }

  function openCard(key) {
    var k = key || R.ayahs[R.qi] || null;
    if (!k) { toast('افتح صفحة من المصحف الأول'); return; }
    CARD.key = k;
    $('#cardSheet').hidden = false;
    $$('#cardThemeSeg button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-card-theme') === settings.cardTheme); });
    renderCardPreview();
  }

  function shareCard() {
    if (!CARD.key) return;
    var name = 'ward-card-' + CARD.key.replace(':', '-') + '.png';
    buildCard(CARD.key, settings.cardTheme).then(function (cv) {
      cv.toBlob(function (blob) {
        if (!blob) { toast('تعذّر تجهيز الصورة'); return; }
        var file = null;
        try { file = new File([blob], name, { type: 'image/png' }); } catch (e) {}
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: 'بطاقة آية' }).catch(function () { downloadBlob(blob, name, 'البطاقة اتحفظت في التنزيلات'); });
          return;
        }
        downloadBlob(blob, name, 'البطاقة اتحفظت في التنزيلات');
      }, 'image/png');
    }).catch(function () { toast('تعذّر تجهيز الصورة'); });
  }

  function openClip(k) {
    if (!k) k = R.ayahs[R.qi] || null;
    if (!k) { toast('افتح صفحة من المصحف الأول'); return; }
    var p = String(k).split(':');
    if (p.length !== 2) return;
    pauseAudio();
    var url = 'clip/?s=' + encodeURIComponent(p[0]) + '&a=' + encodeURIComponent(p[1]) +
      '&r=' + encodeURIComponent(CLIP_RECITER);
    var w = window.open(url, '_blank');
    if (w) { try { w.opener = null; } catch (e) {} }
  }

  /* ---------------- audio ---------------- */
  var audio = new Audio();
  audio.preload = 'metadata';
  R.playing = false;
  var audioRetry = {};

  var RECITERS = [
    { name: 'المنشاوي', folder: 'Minshawy_Murattal_128kbps', folder64: null, qc: 9 },
    { name: 'محمود خليل الحصري', folder: 'Husary_128kbps', folder64: 'Husary_64kbps', qc: 6 },
    { name: 'عبد الباسط عبد الصمد', folder: 'Abdul_Basit_Murattal_192kbps', folder64: 'Abdul_Basit_Murattal_64kbps', qc: 2 },
    { name: 'ماهر المعيقلي', folder: 'MaherAlMuaiqly128kbps', folder64: 'Maher_AlMuaiqly_64kbps', qc: null },
    { name: 'عبد الرحمن السديس', folder: 'Abdurrahmaan_As-Sudais_192kbps', folder64: 'Abdurrahmaan_As-Sudais_64kbps', qc: 3 }
  ];
  function reciterObj() {
    var f = reciterFolder();
    for (var i = 0; i < RECITERS.length; i++) if (RECITERS[i].folder === f) return RECITERS[i];
    return RECITERS[0];
  }
  /* الأوفلاين بينزل ٦٤kbps لو متاح، والبث على ١٢٨ */
  function offlineFolder() {
    /* لو المستخدم مختارش قارئ بنفسه: الأوفلاين الافتراضي الحصري ٦٤ (٣٥ ميجا للجزء بدل ٥٤) */
    if (!settings.reciterPicked) return 'Husary_64kbps';
    return reciterObj().folder64 || reciterFolder();
  }
  function offlineUrl(k) {
    var p = k.split(':');
    var f = offlineFolder();
    return 'https://everyayah.com/data/' + f + '/' + pad(p[0], 3) + pad(p[1], 3) + '.mp3';
  }
  function reciterFolder() {
    var f = settings.reciter;
    for (var i = 0; i < RECITERS.length; i++) if (RECITERS[i].folder === f) return f;
    return 'Minshawy_Murattal_128kbps';
  }
  function reciterName(f) {
    for (var i = 0; i < RECITERS.length; i++) if (RECITERS[i].folder === (f || reciterFolder())) return RECITERS[i].name;
    return 'المنشاوي';
  }
  function ayahUrl(k) {
    var p = k.split(':');
    return 'https://everyayah.com/data/' + reciterFolder() + '/' + pad(p[0], 3) + pad(p[1], 3) + '.mp3';
  }

  function playCurrent() {
    if (MIC.on || ASR.on) {
      asrStop();
      micStop();
      micDiagShow(true);
      micDiagSet('#mdErr', 'متوقف');
      micDiagSet('#mdText', 'المايك اتوقف لأن تشغيل التلاوة بدأ. اضغط المايك للمتابعة بصوتك.');
    }
    var k = R.ayahs[R.qi];
    if (!k) return;
    var want = ayahUrl(k);
    /* لو نفس الآية متحمّلة وواقفة في نصها: كمّل من مكانها بدل ما ترجع للأول */
    var resume = (audio.src && audio.src.indexOf(want) >= 0 && audio.currentTime > 0.3 && audio.currentTime < (audio.duration || 1e9) - 0.3);
    if (!resume) audio.src = want;
    audio.playbackRate = +settings.playRate || 1;
    R.repLeft = +settings.repeat || 1;
    fetchSegments(k);
    var pr = audio.play();
    if (pr && pr.catch) pr.catch(function () {});
    R.playing = true;
    setH($('#icoPlay'), true);
    setH($('#icoPause'), false);
    highlightCurrent();
  }

  function pauseAudio() {
    R.playing = false;
    try { audio.pause(); } catch (e) {}
    setH($('#icoPlay'), false);
    setH($('#icoPause'), true);
  }

  var startedOnce = false, wasPaused = false;
  function toggleAudio() {
    if (!R.ayahs.length) return;
    var m = readMode();
    if (m === 'mushaf') { toast('وضع المصحف من غير صوت — اختار «تلاوة بالصوت» من أوضاع القراءة'); return; }
    if (m === 'silent') { if (WM.running) silentStop(); else silentStart(); return; }
    if (R.playing) { pauseAudio(); wasPaused = true; return; }
    if (!startedOnce || !wasPaused) {
      var pg = R.pages[R.idx];
      if (pg) {
        for (var i = 0; i < pg.lines.length; i++) {
          var l = pg.lines[i];
          if (l.kind !== 'text') continue;
          for (var j = 0; j < l.tokens.length; j++) {
            var k = l.tokens[j].v;
            if (R.ayahs.indexOf(k) >= 0) { R.qi = R.ayahs.indexOf(k); i = 1e9; break; }
          }
        }
      }
      startedOnce = true;
    }
    wasPaused = false;
    playCurrent();
  }

  /* ---------------- الترجمة (QuranEnc · Rowwad) ---------------- */
  var TR_SHOW = null, TR_CACHE = {}, TR_BASE = 'https://quranenc.com/api/v1/translation/aya/english_rwwad/';
  function trKey(k) { return String(k); }
  function renderTranslation(k) {
    TR_SHOW = k;
    var panel = $('#transPanel');
    if (!panel) return;
    if (!settings.translate) { panel.hidden = true; return; }
    panel.hidden = false;
    var txt = $('#trText'), fn = $('#trFn'), tg = $('#trFnToggle');
    var hit = TR_CACHE[trKey(k)];
    if (hit) {
      txt.textContent = hit.translation;
      var f = (hit.footnotes || '').trim();
      fn.textContent = f;
      fn.hidden = true;
      tg.hidden = !f;
      tg.textContent = 'الحواشي';
      return;
    }
    txt.textContent = '…';
    fn.hidden = true; tg.hidden = true;
    var p = String(k).split(':');
    fetch(TR_BASE + p[0] + '/' + p[1]).then(function (r) { return r.json(); }).then(function (j) {
      var res = (j && j.result) || {};
      TR_CACHE[trKey(k)] = { translation: res.translation || '', footnotes: res.footnotes || '' };
      if (trKey(k) === trKey(TR_SHOW)) renderTranslation(k);
    }).catch(function () { txt.textContent = 'الترجمة مش متاحة دلوقتي — محتاجة نت.'; });
  }
  function toggleTranslate() {
    settings.translate = !settings.translate;
    saveSettings();
    var b = $('#btnTrans'); if (b) b.setAttribute('aria-pressed', settings.translate ? 'true' : 'false');
    var k = R.ayahs && R.ayahs[R.qi];
    if (settings.translate && k) renderTranslation(k);
    else { var p = $('#transPanel'); if (p) p.hidden = true; }
  }
  function highlightCurrent() {
    var k = R.ayahs[R.qi];
    $$('.w.cur, .end.cur').forEach(function (e) { e.classList.remove('cur'); });
    paintAyah(k);
    if (!k) return;
    var paEl = $('#playerAyah'); if (paEl) paEl.textContent = 'آية ' + arNum(+k.split(':')[1]);
    if (settings.translate) renderTranslation(k);
    /* jump to the page that holds this ayah */
    fetchSegments(k);
    if (isScrollLayout()) { buildPlan(k); if (qcId()) paintWord(0); if (readMode() === 'scroll') scrollAyahIntoView(k); return; }
    for (var i = 0; i < R.pages.length; i++) {
      var has = R.pages[i].lines.some(function (l) {
        return l.kind === 'text' && l.tokens.some(function (t) { return t.v === k; });
      });
      if (has && i !== R.idx) { R.idx = i; renderPage('next', true); return; }
    }
    buildPlan(k);
    if (qcId()) paintWord(0);
  }

  /* ---------------- reading modes ---------------- */
  var MODES = {
    recite: { label: 'تلاوة بالصوت', desc: 'الشيخ بيقرا والكلمة بتنوّر معاه', audio: true },
    follow: { label: 'تلاوة + تمرير تلقائي', desc: 'الصفحة بتطلع لفوق لوحدها والكلمة في نص الشاشة', audio: true },
    silent: { label: 'تظليل صامت', desc: 'من غير صوت، بسرعة قراءة هادية', audio: false },
    scroll: { label: 'تمرير حر بين الصفحات', desc: 'اسحب لأي صفحة قبل أو بعد، والتظليل بيمشي مع صفحته', audio: true },
    mushaf: { label: 'وضع المصحف', desc: 'تقليب بالسحب، من غير صوت ولا تظليل', audio: false }
  };
  function readMode() { return MODES[settings.readMode] ? settings.readMode : 'recite'; }
  function isScrollLayout() { var m = readMode(); return m === 'follow' || m === 'scroll'; }

  var WM = { k: null, words: [], i: 0, timer: null, running: false };

  var SPEEDS = [
    { k: 0.65, n: 'بطيء' },
    { k: 1.0, n: 'عادي' },
    { k: 1.6, n: 'سريع' },
    { k: 2.4, n: 'سريع جدًا' }
  ];
  function speedIdx() {
    var i = parseInt(settings.speedIdx, 10);
    return (i >= 0 && i < SPEEDS.length) ? i : 1;
  }
  function speedFactor() { return SPEEDS[speedIdx()].k; }
  function paintSpeedLabel() {
    var el = $('#speedLabel');
    if (el) el.textContent = SPEEDS[speedIdx()].n;
  }
  function setSpeed(i) {
    settings.speedIdx = i;
    saveSettings();
    paintSpeedLabel();
    paintSpeedGrid();
    if (WM.running) { if (WM.timer) { clearTimeout(WM.timer); WM.timer = null; } silentStep(); }
  }
  function paintSpeedGrid() {
    var host = $('#speedGrid');
    if (!host) return;
    $$('#speedGrid button').forEach(function (b, i) { b.classList.toggle('on', i === speedIdx()); });
  }
  function renderSpeedGrid() {
    var host = $('#speedGrid');
    if (!host || host.children.length) { paintSpeedGrid(); return; }
    SPEEDS.forEach(function (sp, i) {
      var b = document.createElement('button');
      b.textContent = sp.n;
      b.onclick = function () { setSpeed(i); toast('سرعة التظليل: ' + sp.n); };
      host.appendChild(b);
    });
    paintSpeedGrid();
  }

  function stripTashkeel(s) {
    return String(s).replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');
  }

  function wordsOf(k) {
    return $$('.page:not(.gone) .w[data-a="' + k + '"]');
  }

  function buildPlan(k) {
    var els = wordsOf(k);
    WM.k = k; WM.i = 0; WM.words = [];
    if (!els.length) return false;
    var arr = els.map(function (el) {
      var t = stripTashkeel(el.textContent);
      var letters = (t.match(/[\u0621-\u064A]/g) || []).length;
      var pauses = (String(el.textContent).match(/[\u06D6-\u06ED]/g) || []).length;
      return { el: el, w: Math.max(2, letters) + pauses * 2, at: 0 };
    });
    var total = arr.reduce(function (a, b) { return a + b.w; }, 0) || 1, acc = 0;
    arr.forEach(function (o) { acc += o.w; o.at = acc / total; });
    WM.words = arr;
    return true;
  }

  function paintAyah(k) {
    $$('.w.curAyah').forEach(function (e) { e.classList.remove('curAyah'); });
    if (!k) { clearAyahBand(); return; }
    wordsOf(k).forEach(function (e) { e.classList.add('curAyah'); });
    drawAyahBand(k);
  }

  /* باند خلفية على الآية الحالية كاملة — طبقة مستقلة ورا النص */
  function clearAyahBand() {
    $$('.ayah-band-layer').forEach(function (l) { l.innerHTML = ''; });
  }

  function drawAyahBand(k) {
    var first = wordsOf(k)[0];
    if (!first) { clearAyahBand(); return; }
    var page = first.closest('.page');
    if (!page) { clearAyahBand(); return; }
    var layer = page.querySelector('.ayah-band-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'ayah-band-layer';
      page.insertBefore(layer, page.firstChild);
    }
    layer.innerHTML = '';
    var els = $$('.w[data-a="' + k + '"], .end[data-a="' + k + '"]', page);
    if (!els.length) return;
    var pr = page.getBoundingClientRect();
    /* التجميع بالسطر نفسه (مش بأعلى الـrect) عشان دايرة الرقم تندمج مع سطرها
       وما تعملش مستطيل زيادة بارتفاع مختلف */
    var byLine = [];
    els.forEach(function (el) {
      var line = el.closest('.line') || el.closest('.lines') || page;
      var g = null;
      for (var q = 0; q < byLine.length; q++) if (byLine[q].line === line) { g = byLine[q]; break; }
      if (!g) { g = { line: line, top: 1e9, bottom: -1e9, left: 1e9, right: -1e9 }; byLine.push(g); }
      var rects = el.getClientRects();
      for (var i = 0; i < rects.length; i++) {
        var r = rects[i];
        if (!r.width && !r.height) continue;
        g.top = Math.min(g.top, r.top); g.bottom = Math.max(g.bottom, r.bottom);
        g.left = Math.min(g.left, r.left); g.right = Math.max(g.right, r.right);
      }
    });
    var rows = byLine.filter(function (g) { return g.bottom > g.top; });
    rows.sort(function (a, b) { return a.top - b.top; });
    if (!rows.length) return;
    var padX = 6, padTop = 4, padBottom = 4;
    var R = -1e9, L = 1e9;
    rows.forEach(function (g) { R = Math.max(R, g.right + padX); L = Math.min(L, g.left - padX); });
    /* الصفوف تتلاقى بالظبط (مفيش تراكب ولا فراغ) */
    for (var i = 0; i < rows.length - 1; i++) {
      var mid = (rows[i].bottom + rows[i + 1].top) / 2;
      rows[i].bottom = mid; rows[i + 1].top = mid;
    }
    rows[0].top -= padTop;
    rows[rows.length - 1].bottom += padBottom;

    /* مسار واحد متواصل: كورنر مستدير للبلوك كله بس (فوق وأول وآخر صف) */
    var rad = 10;
    var t0 = rows[0].top - pr.top, bN = rows[rows.length - 1].bottom - pr.top;
    var Ls = rows.map(function (g) { return g.left - pr.left - padX; });
    var xR = R - pr.left, xL0 = Ls[0], xLN = Ls[Ls.length - 1];
    var d = 'M ' + (xR - rad) + ' ' + t0 +
            ' L ' + (xL0 + rad) + ' ' + t0 +
            ' Q ' + xL0 + ' ' + t0 + ' ' + xL0 + ' ' + (t0 + rad);
    for (var q = 0; q < rows.length; q++) {
      var bq = rows[q].bottom - pr.top;
      d += ' L ' + Ls[q] + ' ' + bq;
      if (q < rows.length - 1) d += ' L ' + Ls[q + 1] + ' ' + bq;
    }
    d += ' L ' + (xR - rad) + ' ' + bN +
         ' Q ' + xR + ' ' + bN + ' ' + xR + ' ' + (bN - rad) +
         ' L ' + xR + ' ' + (t0 + rad) +
         ' Q ' + xR + ' ' + t0 + ' ' + (xR - rad) + ' ' + t0 + ' Z';
    var svgNS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'ayah-band-svg');
    svg.setAttribute('viewBox', '0 0 ' + pr.width + ' ' + pr.height);
    svg.setAttribute('preserveAspectRatio', 'none');
    var path = document.createElementNS(svgNS, 'path');
    path.setAttribute('class', 'ayah-band-path');
    path.setAttribute('d', d);
    svg.appendChild(path);
    layer.appendChild(svg);
  }

  function paintWord(i) {
    WM.words.forEach(function (o) { o.el.classList.remove('cur'); });
    var o = WM.words[i];
    if (!o) return;
    o.el.classList.add('cur');
    if (readMode() === 'follow') centerWord(o.el);
  }

  /* توقيتات الكلمات الحقيقية من quran.com (لكل قارئ) — مفتاح: <recitationId>|<ayah> */
  var SEG = {};
  var SEG_PENDING = {};

  function qcId() {
    var o = reciterObj();
    return (o && o.qc) ? o.qc : 0;
  }
  function segKey(k) { return qcId() + '|' + k; }

  function fetchSegments(k) {
    var id = qcId();
    if (!id || !k) return;
    var key = id + '|' + k;
    if (Object.prototype.hasOwnProperty.call(SEG, key) || SEG_PENDING[key]) return;
    SEG_PENDING[key] = true;
    fetch('https://api.quran.com/api/v4/recitations/' + id + '/by_ayah/' + k + '?fields=segments')
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var af = (j.audio_files || [])[0];
        var seg = (af && af.segments) || null;
        SEG[key] = (seg && seg.length) ? seg.map(function (x) { return [x[0], x[1], x[2], x[3]]; }) : null;
        SEG_PENDING[key] = false;
      })
      .catch(function () { SEG_PENDING[key] = false; });
  }

  /* التظليل بيتحرك من currentTime على توقيتات الكلمات الحقيقية (مش تقسيم متساوي) */
  function karaoke() {
    if (!audio.duration || !WM.words.length) return;
    var k = WM.k;
    if (!k) return;
    var seg = SEG[segKey(k)];
    if (seg === undefined) { fetchSegments(k); return; }
    if (!seg) return; /* القارئ ده مالوش توقيتات كلمات — مفيش تظليل كلمة بكلمة */
    var ms = audio.currentTime * 1000;
    var idx = 0;
    for (var i = 0; i < seg.length; i++) {
      if (ms >= seg[i][2]) idx = seg[i][0]; else break;
    }
    if (idx !== WM.i) { WM.i = idx; paintWord(idx); }
  }

  function renderJuzGrid() {
    var host = $('#juzGrid');
    if (!host) return;
    host.innerHTML = '';
    var cur = manualJuz();
    for (var n = 1; n <= 30; n++) {
      (function (num) {
        var b = document.createElement('button');
        b.className = 'juz-cell' + (cur === num ? ' on' : '');
        b.innerHTML = '<span class="jc-num">' + arNum(num) + '</span><span class="jc-hizb">حزب ' + arNum(num * 2 - 1) + '–' + arNum(num * 2) + '</span>';
        b.onclick = function () {
          settings.manualJuz = num;
          saveSettings();
          $('#juzSheet').hidden = true;
          renderHome();
          toast('فتحت الجزء ' + JUZ_NAMES[num - 1] + ' — اختيار يدوي');
        };
        host.appendChild(b);
      })(n);
    }
  }

  function openJuzSheet() {
    renderJuzGrid();
    $('#juzSheet').hidden = false;
  }

  /* ---------------- ورقة التنقّل: جزء / سورة / صفحة ---------------- */
  var NAV_TAB = 'juz';

  /* ---------------- المايك: يقرأ والكلمة تتظلل معاه ---------------- */
  var MIC = { rec: null, on: false, i: 0, ayah: null, quiet: false, restartTimer: null };

  function micSR() { return window.SpeechRecognition || window.webkitSpeechRecognition || null; }

  function micNorm(t) {
    return String(t || '')
      .replace(/[\u0617-\u061A\u064B-\u0652\u0670\u06D6-\u06ED\u0640\u0653-\u0655]/g, '')
      .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
      .replace(/\u0649/g, '\u064A').replace(/\u0626/g, '\u064A')
      .replace(/\u0624/g, '\u0648').replace(/\u0629/g, '\u0647')
      .replace(/[^\u0621-\u064A ]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  function paintMicBtn() {
    var b = $('#btnMic');
    if (!b) return;
    b.classList.toggle('on', !!MIC.on || !!ASR.on);
    b.setAttribute('aria-pressed', MIC.on ? 'true' : 'false');
    b.setAttribute('aria-label', MIC.on ? 'إيقاف المايك' : 'اقرأ والمايك يتابعك');
  }

  function micReset() {
    MIC.i = 0;
    MIC.ayah = WM.k || (R.ayahs && R.ayahs[R.qi]) || null;
  }

  /* يدوّر على الكلمة اللي اتقالت جوّا الآية الحالية ويحرّك التظليل */
  function micFeed(text) {
    if (R.playing && audio && !audio.paused) return; /* الصوت شغال → الصوت هو اللي بيظلل */
    if (!WM.words.length) { highlightCurrent(); }
    var toks = micNorm(text).split(' ').filter(Boolean);
    if (!toks.length || !WM.words.length) return;
    var tk = toks[toks.length - 1];
    for (var d = 0; d < 8; d++) {
      var idx = MIC.i + d;
      if (idx >= WM.words.length) break;
      var ex = micNorm(WM.words[idx].el.textContent);
      if (!ex) continue;
      if (ex === tk || ex.indexOf(tk) === 0 || tk.indexOf(ex) === 0) {
        MIC.i = idx;
        WM.i = idx;
        paintWord(idx);
        scrollAyahIntoView(WM.k);
        return;
      }
    }
    /* When the reader finishes an ayah, listen for the opening words of the next. */
    var nextKey = R.ayahs && R.ayahs[(Number(R.qi) || 0) + 1];
    if (nextKey && MIC.i >= WM.words.length - 4) {
      var nextWords = wordsOf(nextKey), nextIdx = -1;
      for (var n = 0; n < Math.min(4, nextWords.length); n++) {
        var first = micNorm(nextWords[n].textContent);
        if (first && (first === tk || first.indexOf(tk) === 0 || tk.indexOf(first) === 0)) { nextIdx = n; break; }
      }
      if (nextIdx >= 0) {
        R.qi++;
        highlightCurrent();
        MIC.ayah = WM.k;
        MIC.i = nextIdx;
        WM.i = nextIdx;
        paintWord(nextIdx);
        scrollAyahIntoView(WM.k);
      }
    }
  }

  var MIC_LANGS = ['ar-SA', 'ar-EG', ''];
  var MIC_LANG_IDX = 0;

  function micDiagShow(on) {
    var d = $('#micDiag'); if (!d) return;
    d.hidden = !on;
  }
  function micDiagSet(id, v) { var e = $(id); if (e) e.textContent = v; }

  function micDiagInit() {
    micDiagShow(true);
    micDiagSet('#mdSr', micSR() ? 'موجود' : 'مش موجود');
    micDiagSet('#mdLang', MIC_LANGS[MIC_LANG_IDX] || 'بدون تحديد');
    micDiagSet('#mdErr', '—');
    var td = $('#mdText');
    if (td && (!td.textContent || td.textContent === '—')) td.textContent = 'بيسمع…';
    micDiagSet('#mdPerm', 'بنسأل…');
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'microphone' }).then(function (st) {
        micDiagSet('#mdPerm', st.state);
      }).catch(function () { micDiagSet('#mdPerm', 'مش معروف'); });
    } else {
      micDiagSet('#mdPerm', 'المتصفح مش بيدعم الاستعلام');
    }
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (st) {
        micDiagSet('#mdPerm', 'مسموح');
        st.getTracks().forEach(function (t) { t.stop(); });
      }).catch(function (e) {
        micDiagSet('#mdPerm', 'مرفوض: ' + ((e && e.name) || 'خطأ'));
      });
    } else {
      micDiagSet('#mdPerm', 'getUserMedia مش موجود');
    }
  }

  /* ---------------- مايك السيرفر (quran-asr-tiny) — بديل أدق من تعرّف المتصفح ---------------- */
  var ASR = { on: false, stream: null, ctx: null, proc: null, src: null, buf: [], session: null, timer: null, endpoint: '', requestController: null, requestTimeout: null, requestInFlight: false, fallbackStarted: false, runId: 0 };
  var ASR_REQUEST_TIMEOUT_MS = 8000;

  function asrEndpoint() { return (settings.asrEndpoint || '').replace(/\/$/, ''); }

  function micFailureText(code) {
    if (code === 'unsupported' || code === 'SpeechRecognition') return 'التعرّف على الصوت غير مدعوم في المتصفح. جرّب متصفحًا آخر أو اكتب بدل التسجيل.';
    if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'NotAllowedError' || code === 'SecurityError') return 'إذن المايك مرفوض. اسمح للموقع أو اكتب بدل التسجيل.';
    if (code === 'language-not-supported') return 'التعرّف الصوتي مش بيدعم اللغة هنا. اكتب بدل التسجيل.';
    if (code === 'network' || code === 'network-error') return 'خدمة التعرّف الصوتي مش متاحة دلوقتي. اكتب بدل التسجيل.';
    if (code === 'audio-capture' || code === 'NotFoundError' || code === 'NotReadableError') return 'الميكروفون مش متاح على الجهاز. اكتب بدل التسجيل.';
    return 'المايك مش متاح. اكتب بدل التسجيل.';
  }

  function micShowUnavailable(message, code, permission) {
    asrStop();
    micStop();
    micDiagShow(true);
    micDiagSet('#mdSr', micSR() ? 'موجود' : 'مش موجود');
    micDiagSet('#mdPerm', permission || 'غير معروف');
    micDiagSet('#mdLang', MIC_LANGS[MIC_LANG_IDX] || 'بدون تحديد');
    micDiagSet('#mdErr', code || '—');
    micDiagSet('#mdText', message);
    toast(message, 6000, true);
  }

  function asrFallbackToBrowser(err) {
    if (!ASR.on || ASR.fallbackStarted) return;
    ASR.fallbackStarted = true;
    var resumeIndex = Math.max(0, Number(WM.i) || 0);
    var permissionEl = $('#mdPerm');
    var permission = permissionEl && permissionEl.textContent ? permissionEl.textContent : 'غير معروف';
    var code = err && err.name === 'TimeoutError' ? 'timeout' : (err && err.message && err.message.indexOf('HTTP ') === 0 ? 'server' : 'network');
    asrStop();
    if (!micSR()) {
      micShowUnavailable('المايك مش متاح. اكتب بدل التسجيل.', 'SpeechRecognition غير مدعوم', permission);
      return;
    }
    MIC_LANG_IDX = 0;
    if (!micStart(true, resumeIndex)) return;
    micDiagSet('#mdSr', 'المتصفح');
    micDiagSet('#mdLang', MIC_LANGS[MIC_LANG_IDX] || 'بدون تحديد');
    micDiagSet('#mdPerm', permission);
    micDiagSet('#mdErr', 'ASR ' + code);
    micDiagSet('#mdText', 'مفيش اتصال، بنسجّل بمايك المتصفح.');
    toast('مفيش اتصال، بنسجّل بمايك المتصفح.', 4000, true);
  }

  function asrStart() {
    if (!asrEndpoint()) return false;
    ASR.fallbackStarted = false;
    ASR.runId++;
    ASR.on = true;
    ASR.session = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    ASR.buf = [];
    micDiagShow(true);
    micDiagSet('#mdSr', 'سيرفر (quran-asr-tiny)');
    micDiagSet('#mdLang', 'ar (الموديل)');
    micDiagSet('#mdErr', '—');
    micDiagSet('#mdPerm', 'بنسأل…');
    micDiagSet('#mdText', 'بيسمع…');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.AudioContext) {
      asrFallbackToBrowser({ name: 'CaptureUnsupported' });
      return true;
    }
    navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }).then(function (st) {
      if (!ASR.on) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
      ASR.stream = st;
      micDiagSet('#mdPerm', 'مسموح');
      var ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
      ASR.ctx = ctx;
      var src = ctx.createMediaStreamSource(st);
      var proc = ctx.createScriptProcessor(4096, 1, 1);
      ASR.src = src; ASR.proc = proc;
      proc.onaudioprocess = function (ev) {
        if (!ASR.on) return;
        var inp = ev.inputBuffer.getChannelData(0);
        var copy = new Float32Array(inp.length);
        copy.set(inp);
        ASR.buf.push(copy);
      };
      src.connect(proc);
      proc.connect(ctx.destination);
      ASR.timer = setInterval(asrSend, 3000);
      toast('اقرأ بصوتك، والتظليل هيتبعك');
    }).catch(function (e) {
      if (!ASR.on) return;
      var code = (e && e.name) || 'unknown';
      if (code === 'NotAllowedError' || code === 'SecurityError' || code === 'NotFoundError' || code === 'NotReadableError') {
        micShowUnavailable(micFailureText(code), code, code === 'NotAllowedError' || code === 'SecurityError' ? 'مرفوض' : 'غير متاح');
        return;
      }
      asrFallbackToBrowser(e);
    });
    return true;
  }

  function asrStop() {
    ASR.on = false;
    ASR.runId++;
    if (ASR.timer) { clearInterval(ASR.timer); ASR.timer = null; }
    if (ASR.requestTimeout) { clearTimeout(ASR.requestTimeout); ASR.requestTimeout = null; }
    var controller = ASR.requestController;
    ASR.requestController = null;
    ASR.requestInFlight = false;
    if (controller) { try { controller.abort(); } catch (e) {} }
    if (ASR.proc) { try { ASR.proc.disconnect(); } catch (e) {} }
    if (ASR.src) { try { ASR.src.disconnect(); } catch (e) {} }
    if (ASR.stream) { ASR.stream.getTracks().forEach(function (t) { t.stop(); }); }
    if (ASR.ctx) { try { ASR.ctx.close(); } catch (e) {} }
    ASR.stream = ASR.ctx = ASR.proc = ASR.src = null;
    ASR.buf = [];
  }

  function asrSend() {
    if (!ASR.on || ASR.requestInFlight || !ASR.buf.length) return;
    var total = 0, i;
    for (i = 0; i < ASR.buf.length; i++) total += ASR.buf[i].length;
    var all = new Float32Array(total), o = 0;
    for (i = 0; i < ASR.buf.length; i++) { all.set(ASR.buf[i], o); o += ASR.buf[i].length; }
    ASR.buf = [];
    if (total < 8000) return;
    var bytes = new Uint8Array(all.buffer);
    var b64 = '';
    for (i = 0; i < bytes.length; i += 0x8000) {
      b64 += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    b64 = btoa(b64);
    var k = WM.k || (R.ayahs && R.ayahs[R.qi]);
    var words = [];
    if (k) {
      var els = $$('.w[data-a="' + k + '"], .end[data-a="' + k + '"]');
      words = els.filter(function (e) { return e.classList.contains('w'); }).map(function (e) { return e.textContent; });
    }
    if (!words.length) return;
    var body = JSON.stringify({ ayah: k, words: words, sample_rate: 16000, session: ASR.session, pcm_b64: b64 });
    var runId = ASR.runId;
    var controller = window.AbortController ? new window.AbortController() : null;
    var request = { method: 'POST', headers: { 'content-type': 'application/json' }, body: body };
    if (controller) request.signal = controller.signal;
    ASR.requestController = controller;
    ASR.requestInFlight = true;
    ASR.requestTimeout = setTimeout(function () {
      if (ASR.on && ASR.runId === runId) asrFallbackToBrowser({ name: 'TimeoutError' });
    }, ASR_REQUEST_TIMEOUT_MS);
    Promise.resolve().then(function () { return fetch(asrEndpoint() + '/match', request); })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (j) {
        if (!ASR.on || ASR.runId !== runId) return;
        if (ASR.requestTimeout) { clearTimeout(ASR.requestTimeout); ASR.requestTimeout = null; }
        ASR.requestController = null;
        ASR.requestInFlight = false;
        window.__wardLastAsr = j;
        micDiagSet('#mdErr', '—');
        micDiagSet('#mdText', (j.text || '').slice(-70) || 'لم يسمع شيئًا');
        if (j.rtf) micDiagSet('#mdLang', 'RTF ' + j.rtf);
        if (!WM.words.length) highlightCurrent();
        if (typeof j.word_index === 'number' && j.word_index >= 0 && j.word_index >= WM.i && WM.words[j.word_index]) {
          WM.i = j.word_index;
          paintWord(j.word_index);
          scrollAyahIntoView(WM.k);
        }
      })
      .catch(function (e) {
        if (!ASR.on || ASR.runId !== runId) return;
        if (ASR.requestTimeout) { clearTimeout(ASR.requestTimeout); ASR.requestTimeout = null; }
        ASR.requestController = null;
        ASR.requestInFlight = false;
        asrFallbackToBrowser(e);
      });
  }

  function micStart(quiet, resumeIndex) {
    var SR = micSR();
    if (!SR) {
      micShowUnavailable(micFailureText('unsupported'), 'SpeechRecognition غير مدعوم', 'غير متاح');
      return false;
    }
    micDiagInit();
    if (!WM.words.length) highlightCurrent();
    if (typeof resumeIndex === 'number') {
      MIC.i = Math.max(0, Math.min(resumeIndex, Math.max(0, WM.words.length - 1)));
      MIC.ayah = WM.k || (R.ayahs && R.ayahs[R.qi]) || null;
    } else {
      micReset();
    }
    MIC.quiet = !!quiet;
    MIC.got = false;
    var rec = new SR();
    var lang = MIC_LANGS[MIC_LANG_IDX];
    if (lang) rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = function (ev) {
      var t = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) t += ev.results[i][0].transcript + ' ';
      t = t.trim();
      if (t) { MIC.got = true; micDiagSet('#mdText', t); micDiagSet('#mdErr', '—'); }
      micFeed(t);
    };
    rec.onerror = function (ev) {
      var code = (ev && ev.error) || 'unknown';
      if (code === 'no-speech') { micDiagSet('#mdErr', 'مفيش صوت'); micDiagSet('#mdText', 'ماسمعناش صوت واضح. اتكلم قريب من الميكروفون وتأكد من إذنه.'); return; }
      if (code === 'language-not-supported' && MIC_LANG_IDX < MIC_LANGS.length - 1) {
        MIC_LANG_IDX++;
        micDiagSet('#mdLang', MIC_LANGS[MIC_LANG_IDX] || 'بدون تحديد');
        micRestart();
        return;
      }
      micShowUnavailable(micFailureText(code), code, code === 'not-allowed' || code === 'service-not-allowed' ? 'مرفوض' : 'غير متاح');
    };
    rec.onend = function () {
      if (MIC.on) { try { rec.start(); } catch (e) { micShowUnavailable(micFailureText((e && e.name) || 'unknown'), (e && e.name) || 'restart', 'غير متاح'); } }
    };
    try { rec.start(); } catch (e) {
      var startCode = (e && e.name) || 'start';
      micShowUnavailable(micFailureText(startCode), startCode, startCode === 'NotAllowedError' ? 'مرفوض' : 'غير متاح');
      return false;
    }
    MIC.rec = rec; MIC.on = true;
    var mb0 = document.getElementById('btnMic'); if (mb0) mb0.classList.add('listening');
    paintMicBtn();
    if (MIC.silentTimer) clearTimeout(MIC.silentTimer);
    MIC.silentTimer = setTimeout(function () {
      if (!MIC.on || MIC.got) return;
      micDiagSet('#mdText', 'لم يسمع شيئًا');
      if (MIC_LANG_IDX < MIC_LANGS.length - 1) {
        MIC_LANG_IDX++;
        micDiagSet('#mdLang', MIC_LANGS[MIC_LANG_IDX] || 'بدون تحديد');
        micDiagSet('#mdText', 'ماسمعناش صوت لحد دلوقتي، بجرب إعداد لغة تاني.');
        micRestart();
      } else {
        micShowUnavailable('ماسمعناش صوت. اتأكد إن المايك مسموح له واتكلم قريب منه.', 'no-speech', 'غير معروف');
      }
    }, 6000);
    if (!quiet) toast('اقرأ بصوتك، والكلام اللي بيتسمع هيظهر تحت');
    return true;
  }

  function micStop() {
    if (MIC.silentTimer) { clearTimeout(MIC.silentTimer); MIC.silentTimer = null; }
    if (MIC.restartTimer) { clearTimeout(MIC.restartTimer); MIC.restartTimer = null; }
    MIC.on = false;
    MIC.quiet = false;
    if (MIC.rec) { try { MIC.rec.onend = null; MIC.rec.stop(); } catch (e) {} }
    MIC.rec = null;
    var mb1 = document.getElementById('btnMic'); if (mb1) mb1.classList.remove('listening');
    paintMicBtn();
  }

  function micRestart() {
    if (MIC.restartTimer) clearTimeout(MIC.restartTimer);
    if (MIC.rec) { try { MIC.rec.onend = null; MIC.rec.stop(); } catch (e) {} }
    MIC.rec = null; MIC.on = false;
    var quiet = MIC.quiet;
    var resumeIndex = MIC.i;
    MIC.restartTimer = setTimeout(function () {
      MIC.restartTimer = null;
      if (!MIC.on) micStart(quiet, resumeIndex);
    }, 250);
  }

  function toggleMic() {
    if (ASR.on) {
      asrStop(); micDiagShow(true); micDiagSet('#mdErr', 'متوقف');
      micDiagSet('#mdText', 'أوقفت المايك. اضغط الزر لتشغيله مجددًا.'); paintMicBtn(); return;
    }
    if (MIC.on) {
      micStop(); micDiagShow(true); micDiagSet('#mdErr', 'متوقف');
      micDiagSet('#mdText', 'أوقفت المايك. اضغط الزر لتشغيله مجددًا.'); paintMicBtn(); return;
    }
    if (R.playing && audio && !audio.paused) { pauseAudio(); wasPaused = true; }
    if (asrEndpoint()) {
      asrStart();
      paintMicBtn();
      return;
    }
    MIC_LANG_IDX = 0;
    var t0 = $('#mdText'); if (t0) t0.textContent = 'بيسمع…';
    micStart();
  }

  function openNavSheet() {
    var sh = $('#navSheet'); if (!sh) return;
    sh.hidden = false;
    paintNavTab(NAV_TAB || 'juz');
  }

  function paintNavTab(t) {
    NAV_TAB = t;
    $$('#navTabs .nav-tab').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-nt') === t);
    });
    var j = $('#navJuz'), s2 = $('#navSurah'), p = $('#navPage');
    if (j) j.hidden = t !== 'juz';
    if (s2) s2.hidden = t !== 'surah';
    if (p) p.hidden = t !== 'page';
    if (t === 'juz') renderNavJuz();
    if (t === 'surah') { var q = $('#navSurahQ'); renderNavSurah(q ? q.value : ''); }
  }

  function renderNavJuz() {
    var host = $('#navJuzGrid'); if (!host) return;
    host.innerHTML = '';
    var cur = R.juz || manualJuz() || 1;
    for (var n = 1; n <= 30; n++) {
      (function (num) {
        var b = document.createElement('button');
        b.className = 'juz-cell' + (num === cur ? ' on' : '');
        b.innerHTML = '<span class="jc-num">' + arNum(num) + '</span><span class="jc-hizb">' + (JUZ_NAMES[num - 1] || '') + '</span>';
        b.onclick = function () { navGoJuz(num); };
        host.appendChild(b);
      })(n);
    }
  }

  function navGoJuz(num) {
    var jj = INDEX.juzs[num - 1];
    if (!jj || !jj.from) return;
    $('#navSheet').hidden = true;
    openAtAyah(jj.from);
    toast('الجزء ' + JUZ_NAMES[num - 1]);
  }

  function renderNavSurah(q) {
    var host = $('#navSurahList'); if (!host) return;
    host.innerHTML = '';
    var nq = normAr(q || '').trim();
    (INDEX.surahs || []).forEach(function (su) {
      var nm = suraName(su.n);
      var hit = !nq || normAr(nm).indexOf(nq) >= 0 || String(su.n) === nq || normAr(arNum(su.n)).indexOf(nq) === 0;
      if (!hit) return;
      var b = document.createElement('button');
      var isCur = !!(R.ayahs && R.ayahs[0] && (+String(R.ayahs[0]).split(':')[0]) === su.n);
      b.className = 'nav-row' + (isCur ? ' on' : '');
      b.innerHTML = '<span class="nr-n">' + arNum(su.n) + '</span><span class="nr-t">' + nm + '</span><span class="nr-m">' + arNum(su.count) + ' آية</span>';
      b.onclick = function () {
        $('#navSheet').hidden = true;
        openAtAyah(su.n + ':1');
        toast('سورة ' + nm);
      };
      host.appendChild(b);
    });
  }

  function navGoPage(v) {
    var pg = parseInt(v, 10);
    if (!(pg >= 1 && pg <= 604)) { toast('رقم الصفحة من ١ لـ٦٠٤'); return; }
    var key = null;
    if (PAGE_MAP) { for (var kk in PAGE_MAP) { if (PAGE_MAP[kk] === pg) { key = kk; break; } } }
    if (!key) { toast('مش لاقي الصفحة دي'); return; }
    $('#navSheet').hidden = true;
    openAtAyah(key, pg);
    toast('صفحة ' + arNum(pg));
  }

  function paintModeSheet() {
    $$('#modeList button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-mode') === readMode());
    });
  }

  function openModeSheet() {
    paintModeSheet();
    $('#modeSheet').hidden = false;
  }

  function clearHighlights() {
    clearAyahBand();
    $$('.w.curAyah').forEach(function (e) { e.classList.remove('curAyah'); });
    $$('.w.cur').forEach(function (e) { e.classList.remove('cur'); });
    WM.words = []; WM.k = null; WM.i = 0;
  }

  function setFollowLayout(on) {
    var rd = $('#reader');
    if (!rd) return;
    rd.classList.toggle('scrollmode', !!on);
    var wrap = $('#mushafWrap'), stage = $('#mushafStage');
    if (on) {
      renderAllPages();
      var k = R.ayahs[R.qi];
      var el = k ? wordsOf(k)[0] : null;
      if (el) centerWord(el);
    } else {
      if (stage) { stage.style.height = ''; stage.innerHTML = ''; }
      if (wrap) wrap.scrollTop = 0;
      renderPage(0, 'next');
    }
  }

  function applyReadMode(m) {
    if (!MODES[m]) return;
    var wasStacked = isScrollLayout();
    settings.readMode = m;
    saveSettings();
    if (m !== 'recite' && m !== 'follow' && m !== 'scroll') pauseAudio();
    if (m !== 'silent') silentStop();
    if (isScrollLayout() !== wasStacked) setFollowLayout(isScrollLayout());
    if (m === 'mushaf') { clearHighlights(); toast('وضع المصحف — اسحب لتقليب الصفحة'); }
    else {
      if (!WM.k || m === 'silent' || isScrollLayout()) highlightCurrent();
      toast(MODES[m].label + ' — شغّل من الزرار اللي تحت');
    }
  }

  function onWordTap(e) {
    if ($('#reader').hidden || R.locked) return;
    var el = e.target && e.target.closest ? e.target.closest('.w') : null;
    if (!el) return;
    var k = el.getAttribute('data-a');
    if (!k) return;
    var idx = R.ayahs.indexOf(k);
    if (idx < 0) return;
    if (idx !== R.qi) { R.qi = idx; highlightCurrent(); }
    var wi = -1;
    for (var i = 0; i < WM.words.length; i++) { if (WM.words[i].el === el) { wi = i; break; } }
    if (wi >= 0) { WM.i = wi; paintWord(wi); }
    if (readMode() === 'silent' && !WM.running) { silentStart(); }
  }

  function silentStop() {
    WM.running = false;
    floatSync();
    if (WM.timer) { clearTimeout(WM.timer); WM.timer = null; }
    if ($('#icoPlay') && $('#icoPause')) { setH($('#icoPlay'), false); setH($('#icoPause'), true); }
  }

  function ayahLetters(k) {
    var n = 0;
    wordsOf(k).forEach(function (el) {
      n += (stripTashkeel(el.textContent).match(/[\u0621-\u064A]/g) || []).length;
    });
    return n || 20;
  }

  function silentStep() {
    if (!WM.running) return;
    if (!R.ayahs.length || !R.ayahs[R.qi]) { silentStop(); return; }
    if (WM.timer) { clearTimeout(WM.timer); WM.timer = null; }
    var ms = (700 + ayahLetters(R.ayahs[R.qi]) * 55) / speedFactor();
    WM.timer = setTimeout(silentNext, Math.max(900, Math.min(12000, Math.round(ms))));
  }

  function silentNext() {
    if (!WM.running) return;
    if (R.qi < R.ayahs.length - 1) {
      R.qi++;
      highlightCurrent();
      silentStep();
    } else {
      silentStop();
      toast('خلص نصيب ' + PRAYERS[R.portion].name);
    }
  }

  function silentStart() {
    if (!R.ayahs.length) return;
    WM.running = true;
    setH($('#icoPlay'), true);
    setH($('#icoPause'), false);
    floatSync();
    highlightCurrent();
    silentStep();
  }

  audio.addEventListener('play', floatSync);
  audio.addEventListener('pause', floatSync);
  audio.addEventListener('timeupdate', function () {
    if (!audio.duration) return;
    if (readMode() === 'recite' || readMode() === 'follow' || readMode() === 'scroll') karaoke();
    $('#playerSeek').style.width = ((audio.currentTime / audio.duration) * 100).toFixed(1) + '%';
    var left = Math.max(0, audio.duration - audio.currentTime);
    $('#playerTime').textContent = arNum(Math.floor(left / 60)) + ':' + arNum(pad(Math.floor(left % 60), 2));
  });
  audio.addEventListener('ended', function () {
    var k = R.ayahs[R.qi];
    if (k) {
      var d = dayLog(dayKeyOf(new Date()));
      if (d.ayahs === undefined) d.ayahs = 0;
      saveLog();
    }
    /* تكرار الآية: 0 = ∞ */
    var rep = +settings.repeat || 1;
    if (rep === 0) { playCurrent(); return; }
    if (R.repLeft == null) R.repLeft = rep;
    R.repLeft--;
    if (R.repLeft > 0) { playCurrent(); return; }
    R.repLeft = rep;
    if (R.qi < R.ayahs.length - 1) { R.qi++; playCurrent(); }
    else { pauseAudio(); toast('خلص نصيب ' + PRAYERS[R.portion].name); $('#doneBar').hidden = R.locked; }
  });
  audio.addEventListener('error', function () {
    var k = R.ayahs[R.qi];
    if (!k) return;
    if (!audioRetry[k]) {
      audioRetry[k] = 1;
      setTimeout(function () { audio.src = ayahUrl(k) + '?r=1'; var p = audio.play(); if (p && p.catch) p.catch(function () {}); }, 700);
    } else {
      pauseAudio();
      toast('الصوت مش عارف يحمّل — اتأكد من النت');
    }
  });

  /* ---------------- lock mode ---------------- */
  var wakeLock = null;

  function enterLock() {
    R.locked = true;
    var rd = $('#reader');
    rd.classList.add('locked');
    $('#doneBar').hidden = R.idx < R.pages.length - 1;
    $('#lockHint') && ($('#lockHint').textContent = '');
    document.documentElement.classList.add('lockmode');
    document.body.classList.add('lockmode');
    if ('wakeLock' in navigator) {
      navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }).catch(function () {});
    }
    history.pushState({ wardLock: 1 }, '');
    $('#lockHint').textContent = 'اضغط مطولًا على القفل للخروج';
    toast('الشاشة مقفولة لحد ما تخلّص نصيبك', 2600);
  }

  function exitLock() {
    if (!R.locked) return;
    R.locked = false;
    $('#reader').classList.remove('locked');
    $('#doneBar').hidden = true;
    if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; }
    document.documentElement.classList.remove('lockmode');
    document.body.classList.remove('lockmode');
    if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) {} }
  }

  /* long-press the lock icon to escape */
  var suppressLockClick = false;
  (function () {
    var btn = $('#btnLock'), timer = null;
    function start() {
      timer = setTimeout(function () {
        if (R.locked) {
          suppressLockClick = true;
          setTimeout(function () { suppressLockClick = false; }, 700);
          exitLock(); toast('تم إلغاء القفل');
        }
      }, 1600);
    }
    function stop() { clearTimeout(timer); }
    ['mousedown', 'touchstart'].forEach(function (e) { btn.addEventListener(e, start, { passive: true }); });
    ['mouseup', 'mouseleave', 'touchend', 'touchcancel'].forEach(function (e) { btn.addEventListener(e, stop, { passive: true }); });
  })();

  /* ---------------- adhkar ---------------- */
  var ADHKAR_GROUPS = null;
  var ADHKAR_GROUP_TITLES = {
    fajr: 'أذكار بعد صلاة الفجر',
    dhuhr: 'أذكار بعد صلاة الظهر',
    asr: 'أذكار بعد صلاة العصر',
    maghrib: 'أذكار بعد صلاة المغرب',
    isha: 'أذكار بعد صلاة العشاء'
  };
  function dhikrButton(it, d) {
    var n = d.adhkar[it.id] || 0;
    var el = document.createElement('button');
    el.className = 'dhikr' + (n >= it.target ? ' full' : '');
    el.innerHTML =
      '<span class="d-text">' + it.text + '</span>' +
      '<span class="d-count">' + arNum(n) + '<small>من ' + arNum(it.target) + '</small></span>';
    el.onclick = function () { location.hash = '#/dhikr/' + it.id; };
    return el;
  }
  function renderAdhkar() {
    loadAdhkar().then(function (items) {
      var key = dayKeyOf(new Date());
      var d = dayLog(key);
      var host = $('#adhkarList');
      host.innerHTML = '';
      var total = 0;
      items.forEach(function (it) { total += (d.adhkar[it.id] || 0); });
      if (ADHKAR_GROUPS && ADHKAR_GROUPS.length) {
        var nav = document.createElement('div');
        nav.className = 'adhkar-nav';
        ADHKAR_GROUPS.forEach(function (g, i) {
          var chip = document.createElement('button');
          chip.className = 'adhkar-chip';
          chip.textContent = (ADHKAR_GROUP_TITLES[g.id] || g.name || g.id).replace('أذكار بعد صلاة ', '');
          chip.onclick = function () {
            var sec = document.getElementById('adhkar-sec-' + g.id);
            if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
          };
          nav.appendChild(chip);
        });
        host.appendChild(nav);
        ADHKAR_GROUPS.forEach(function (g) {
          var h = document.createElement('h3');
          h.className = 'adhkar-sec-title';
          h.id = 'adhkar-sec-' + g.id;
          h.textContent = ADHKAR_GROUP_TITLES[g.id] || g.name || g.id;
          host.appendChild(h);
          g.items.forEach(function (it) { host.appendChild(dhikrButton(it, d)); });
        });
      } else {
        items.forEach(function (it) { host.appendChild(dhikrButton(it, d)); });
      }
      $('#adhkarSub').textContent = 'النهاردة: ' + arNum(total) + ' ذكر';
      loadAdhkarDay().then(function (dd) {
        var ts = $('#adhDayTeaserSub');
        if (ts && dd && dd.sets) ts.textContent = 'الصباح ' + arNum((dd.sets.morning || []).length) + ' ذكر · المساء ' + arNum((dd.sets.evening || []).length) + ' ذكر';
      }).catch(function () {});
    }).catch(function () { toast('تعذّر تحميل الأذكار، جرّب تاني'); });
  }

  /* ---------------- dhikr screen + tasbih ---------------- */
  var BEADS = 33, dhikrCur = null, AC = null;

  function audioCtx() {
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    if (!AC) { try { AC = new C(); } catch (e) { return null; } }
    if (AC.state === 'suspended') { try { AC.resume(); } catch (e) {} }
    return AC;
  }

  function playClick() {
    if (settings.sound === false) return;
    var c = audioCtx(); if (!c) return;
    var t = c.currentTime;
    var o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1180, t);
    o.frequency.exponentialRampToValueAtTime(720, t + 0.05);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.085, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + 0.1);
  }

  function playChime() {
    if (settings.sound === false) return;
    var c = audioCtx(); if (!c) return;
    [659.25, 880, 1318.5].forEach(function (f, i) {
      var t = c.currentTime + i * 0.1;
      var o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.07, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g); g.connect(c.destination);
      o.start(t); o.stop(t + 0.52);
    });
  }

  function buildBeads() {
    var svg = $('#beads');
    if (!svg || svg.childNodes.length) return;
    var NS = 'http://www.w3.org/2000/svg', cx = 100, cy = 100, rr = 78, br = 6.1;
    for (var i = 0; i < BEADS; i++) {
      var a = (i / BEADS) * Math.PI * 2 - Math.PI / 2;
      var c = document.createElementNS(NS, 'circle');
      c.setAttribute('class', 'bead');
      c.setAttribute('cx', (cx + rr * Math.cos(a)).toFixed(2));
      c.setAttribute('cy', (cy + rr * Math.sin(a)).toFixed(2));
      c.setAttribute('r', br);
      svg.appendChild(c);
    }
  }

  function paintDhikr() {
    if (!dhikrCur) return;
    var d = dayLog(dayKeyOf(new Date()));
    var n = d.adhkar[dhikrCur.id] || 0;
    var target = dhikrCur.target || 100;
    var done = n >= target;
    $('#dhikrNum').textContent = arNum(n);
    $('#dhikrGoal').textContent = 'من ' + arNum(target);
    $('#dhikrBar').style.width = Math.min(100, (n / target) * 100) + '%';
    $('#dhikrDone').hidden = !done;
    var frac = done ? 1 : (n % target) / target;
    var on = Math.round(frac * BEADS);
    $$('#beads .bead').forEach(function (b, i) {
      b.classList.toggle('full', done);
      b.classList.toggle('on', !done && i < on);
    });
    var tot = 0;
    Object.keys(d.adhkar).forEach(function (k) { tot += d.adhkar[k] || 0; });
    $('#dhikrSub').textContent = 'النهاردة: ' + arNum(tot) + ' ذكر';
    $('#btnDhikrSound').textContent = 'الصوت: ' + (settings.sound === false ? 'مقفول' : 'شغال');
  }

  function openDhikr(id) {
    loadAdhkar().then(function (items) {
      var it = null;
      items.forEach(function (x) { if (x.id === id) it = x; });
      if (!it) { location.hash = '#/adhkar'; return; }
      dhikrCur = it;
      $('#dhikrTitle').textContent = it.short;
      $('#dhikrText').textContent = it.text;
      buildBeads();
      paintDhikr();
    }).catch(function () { toast('تعذّر تحميل الذكر، جرّب تاني'); });
  }

  function tapDhikr() {
    if (!dhikrCur) return;
    var d = dayLog(dayKeyOf(new Date()));
    var n = (d.adhkar[dhikrCur.id] || 0) + 1;
    d.adhkar[dhikrCur.id] = n;
    saveLog();
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
    var target = dhikrCur.target || 100;
    if (n % target === 0) { playChime(); toast('تم ' + arNum(n) + ' ذكر — تقبّل الله'); }
    else playClick();
    paintDhikr();
  }

  /* ---------------- account (Google Sign-In) ---------------- */
  var USER_KEY = 'ward.user.v1';
  var user = readJSON(USER_KEY, null);
  var CFG = window.WARD_CONFIG || {};

  function b64utf8(b64) {
    var bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function onGoogleCredential(resp) {
    try {
      var payload = JSON.parse(b64utf8(resp.credential.split('.')[1]));
      user = {
        sub: payload.sub,
        name: payload.name || '',
        given: payload.given_name || '',
        email: payload.email || '',
        picture: payload.picture || '',
        at: Date.now()
      };
      writeJSON(USER_KEY, user);
      renderAccount();
      renderLeaderboard();
      toast('أهلًا ' + (user.given || user.name));
    } catch (e) {
      toast('مش عارف أكمّل تسجيل الدخول');
    }
  }

  function initGoogle() {
    if (!CFG.googleClientId) return false;
    if (!(window.google && google.accounts && google.accounts.id)) return false;
    try {
      google.accounts.id.initialize({
        client_id: CFG.googleClientId,
        callback: onGoogleCredential,
        auto_select: false,
        cancel_on_tap_outside: true
      });
      return true;
    } catch (e) { return false; }
  }

  function renderAccount() {
    var box = $('#accountBox');
    if (!box) return;
    if (user && user.email) {
      box.innerHTML =
        '<div class="acc-row">' +
          (user.picture ? '<img class="acc-avatar" src="' + user.picture + '" alt="" referrerpolicy="no-referrer">' : '<span class="acc-avatar ph"></span>') +
          '<div class="acc-txt"><strong>' + (user.name || 'مسجل') + '</strong><small>' + user.email + '</small></div>' +
          '<button class="btn ghost sm" id="btnSignOut">خروج</button>' +
        '</div>' +
        '<p class="acc-note">الاسم والإيميل محفوظين على جهازك.</p>';
      var out = $('#btnSignOut');
      if (out) out.onclick = function () {
        user = null;
        try { localStorage.removeItem(USER_KEY); } catch (e) {}
        if (window.google && google.accounts && google.accounts.id) { try { google.accounts.id.disableAutoSelect(); } catch (e) {} }
        renderAccount(); renderLeaderboard(); toast('خرجت من الحساب');
      };
      return;
    }
    box.innerHTML =
      '<div class="acc-row"><div class="acc-txt"><strong>سجّل بجوجل</strong>' +
      '<small>عشان تظهر في الترتيب وتلاقي أرقامك على أي جهاز</small></div></div>' +
      '<div id="gsiBtn" class="gsi-wrap"></div>' +
      '<p class="acc-note" id="gsiNote">التسجيل اختياري — كل حاجة شغالة من غير حساب.</p>';
    var ok = initGoogle();
    if (ok) {
      try {
        google.accounts.id.renderButton($('#gsiBtn'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'ar' });
      } catch (e) { ok = false; }
    }
    if (!ok) {
      var note = $('#gsiNote');
      if (note) note.textContent = 'زرار جوجل مش محمّل (محتاج نت أول مرة). جرّب بعد ما النت يرجع.';
    }
  }

  var lbTrack = 'khatma';

  function myRangeTotals(days) {
    var keys = rangeKeys(days), portions = 0, dhikr = 0, ayahs = 0;
    keys.forEach(function (k) {
      var d = log[k];
      if (!d) return;
      portions += (d.done || []).length;
      ayahs += d.ayahs || 0;
      Object.keys(d.adhkar || {}).forEach(function (id) { dhikr += d.adhkar[id] || 0; });
    });
    return { portions: portions, dhikr: dhikr, ayahs: ayahs };
  }

  function leaderboardRows(track) {
    var rows = [];
    if (!user || !user.sub) return rows;
    var t = myRangeTotals(statsRange);
    rows.push({
      id: user.sub,
      name: user.name || 'أنا',
      given: user.given || '',
      picture: user.picture || '',
      me: true,
      value: track === 'khatma' ? t.portions : t.dhikr,
      extra: track === 'khatma' ? (arNum(t.ayahs) + ' آية') : ''
    });
    rows.sort(function (a, b) { return b.value - a.value; });
    return rows;
  }

  function lbValueLabel(track, v) {
    if (track === 'khatma') return arNum(v) + ' نصيب';
    return arNum(v) + ' ذكر';
  }

  function renderLeaderboard() {
    var host = $('#leaderboard');
    var hint = $('#lbHint');
    if (!host) return;
    var track = lbTrack;
    var rows = leaderboardRows(track);
    var total = rows.length;
    var myRank = 0;
    rows.forEach(function (r, i) { if (r.me) myRank = i + 1; });

    var head =
      '<div class="lb-head">' +
        '<div class="lb-tracks" id="lbTracks">' +
          '<button data-track="khatma"' + (track === 'khatma' ? ' class="on"' : '') + '>الختمة</button>' +
          '<button data-track="dhikr"' + (track === 'dhikr' ? ' class="on"' : '') + '>الذاكرين</button>' +
        '</div>' +
        (myRank ? '<span class="lb-mine">دورك: ' + arNum(myRank) + ' من ' + arNum(total) + '</span>' : '') +
      '</div>';

    if (!user || !user.sub) {
      if (hint) hint.textContent = 'للمسجلين';
      host.innerHTML = head +
        '<div class="lb-signin">' +
          '<p>سجّل بجوجل عشان تدخل الترتيب ويبان دورك.</p>' +
          '<div id="lbGsi" class="gsi-wrap"></div>' +
          '<p class="lb-note" id="lbGsiNote">التسجيل اختياري — الورد والأذكار شغالين من غير حساب.</p>' +
        '</div>';
      wireLbTracks();
      var ok = initGoogle();
      if (ok) {
        try { google.accounts.id.renderButton($('#lbGsi'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'ar' }); }
        catch (e) { ok = false; }
      }
      setTimeout(function () {
        var box = $('#lbGsi');
        if (!box) return;
        if (box.children.length) return;
        box.innerHTML = '<button class="gbtn" id="lbSignInBtn">' +
          '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.3-.2-1.9H12v3.6h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.2Z"/><path fill="#34A853" d="M12 22c2.7 0 4.9-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14Z"/><path fill="#EA4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.8-2.8A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.6 9.4 6 12 6Z"/></svg>' +
          '<span>سجّل بجوجل</span></button>';
        var n = $('#lbGsiNote');
        if (n) n.textContent = 'التسجيل اختياري — لو الزرار مش شغال، افتح الصفحة على النت وجرب تاني.';
        var b = $('#lbSignInBtn');
        if (b) b.onclick = function () {
          if (window.google && google.accounts && google.accounts.id) {
            try { google.accounts.id.prompt(); return; } catch (e) {}
          }
          toast('زرار جوجل محتاج نت أول مرة');
        };
      }, 600);
      return;
    }

    if (hint) hint.textContent = track === 'khatma' ? 'الأنصبة المكتملة' : 'عدد الأذكار';
    var list = rows.map(function (r, i) {
      var rank = i + 1;
      var cls = 'lb-row' + (r.me ? ' me' : '') + (rank === 1 ? ' first' : '');
      var av = r.picture
        ? '<img class="lb-av" src="' + r.picture + '" alt="" referrerpolicy="no-referrer">'
        : '<span class="lb-av ph">' + (r.given || r.name || '؟').slice(0, 1) + '</span>';
      return '<div class="' + cls + '">' +
          '<span class="lb-rank">' + arNum(rank) + '</span>' +
          av +
          '<span class="lb-name">' + (r.name || 'أنا') +
            (rank === 1 ? '<span class="lb-crown">الأول</span>' : '') +
            (r.me ? '<span class="lb-you">أنت</span>' : '') +
          '</span>' +
          '<span class="lb-val">' + lbValueLabel(track, r.value) + (r.extra ? '<small>' + r.extra + '</small>' : '') + '</span>' +
        '</div>';
    }).join('');

    var mineRow = rows[myRank - 1];
    host.innerHTML = head +
      '<div class="lb-list">' + list + '</div>' +
      (myRank ? '<div class="lb-mine-bar">دورك: ' + arNum(myRank) + ' من ' + arNum(total) + ' — ' + lbValueLabel(track, mineRow ? mineRow.value : 0) + '</div>' : '') +
      '<p class="lb-note">' + (total === 1
        ? 'لسه مفيش حد تاني في القائمة. اسمك هيظهر هنا أول ما تبدأ، والترتيب بيتحدّث مع كل نصيب وذكر.'
        : 'الترتيب بيتحدّث مع كل نصيب وذكر.') + '</p>';
    wireLbTracks();
  }

  function wireLbTracks() {
    var t = $('#lbTracks');
    if (!t) return;
    $$('#lbTracks button').forEach(function (b) {
      b.onclick = function () {
        lbTrack = b.getAttribute('data-track');
        renderLeaderboard();
      };
    });
  }

  /* ---------------- stats ---------------- */
  var statsTab = 'all', statsRange = 30;
  var PALETTE = ['#C0553F', '#12463A', '#8E5BB5', '#C39A4E', '#6FB3A0', '#2A7A65', '#3B6FB5', '#8A5A3B', '#C2547E', '#4E7A2E', '#0D3B2B'];

  function rangeKeys(days) {
    var out = [], today = startOfDay(new Date());
    for (var i = days - 1; i >= 0; i--) out.push(dayKeyOf(addDays(today, -i)));
    return out;
  }

  function renderStats() {
    var keys = rangeKeys(statsRange);
    var perDhikr = {}, totalDhikr = 0, totalAyahs = 0, portions = 0;
    keys.forEach(function (k) {
      var d = log[k];
      if (!d) return;
      Object.keys(d.adhkar || {}).forEach(function (id) {
        var v = d.adhkar[id] || 0;
        perDhikr[id] = (perDhikr[id] || 0) + v;
        totalDhikr += v;
      });
      totalAyahs += d.ayahs || 0;
      portions += (d.done || []).length;
    });

    var fmtHijri = null;
    try { fmtHijri = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' }); } catch (e) {}
    $('#statsSub').textContent = fmtHijri ? fmtHijri.format(new Date()) : '';

    var body = $('#statsBody');
    var items = ADHKAR || [];
    var segs = [];

    if (statsTab === 'all') {
      segs.push({ label: 'قرآن', value: totalAyahs, color: '#0D3B2E' });
      items.forEach(function (it, i) {
        if (perDhikr[it.id]) segs.push({ label: it.short, value: perDhikr[it.id], color: PALETTE[(i + 1) % PALETTE.length] });
      });
      body.innerHTML = donutCard(segs, arNum(totalAyahs) + ' آية · ' + arNum(totalDhikr) + ' ذكر', 'آيات وأذكار', 'الوحدات مختلفة، كل واحدة معروضة لوحدها') + listRows(segs, totalAyahs + totalDhikr);
    } else if (statsTab === 'quran') {
      var perDay = keys.map(function (k) { return { k: k, v: (log[k] && log[k].ayahs) || 0 }; });
      segs = perDay.filter(function (x) { return x.v > 0; }).map(function (x, i) {
        return { label: shortDate(x.k), value: x.v, color: PALETTE[i % PALETTE.length] };
      });
      body.innerHTML = donutCard(segs, totalAyahs, 'آية اتقريت', arNum(portions) + ' نصيب مكتمل') + listRows(segs, totalAyahs);
    } else if (statsTab === 'adhkar') {
      items.forEach(function (it, i) {
        if (perDhikr[it.id]) segs.push({ label: it.short, value: perDhikr[it.id], color: PALETTE[i % PALETTE.length] });
      });
      body.innerHTML = donutCard(segs, totalDhikr, 'ذكر', 'في ' + arNum(statsRange) + ' يوم') + listRows(segs, totalDhikr);
    } else {
      var rows = keys.slice().reverse().filter(function (k) { return log[k]; }).slice(0, statsRange);
      var max = 1;
      rows.forEach(function (k) {
        var d = log[k], sum = d.ayahs || 0;
        Object.keys(d.adhkar || {}).forEach(function (id) { sum += d.adhkar[id] || 0; });
        if (sum > max) max = sum;
      });
      var html = '<div class="card"><div class="rep">';
      if (!rows.length) html += '<p class="empty">لسه مفيش تسجيل. ابدأ وردك النهاردة.</p>';
      rows.forEach(function (k) {
        var d = log[k], sum = d.ayahs || 0;
        Object.keys(d.adhkar || {}).forEach(function (id) { sum += d.adhkar[id] || 0; });
        html += '<div class="rep-row"><span class="rep-day">' + shortDate(k) + '</span><span class="rep-bar"><i style="width:' + Math.max(3, (sum / max) * 100) + '%"></i></span><span class="sval">' + arNum(sum) + '</span></div>';
      });
      html += '</div></div>';
      body.innerHTML = html;
    }
  }

  function shortDate(k) {
    var d = keyToDate(k);
    return arNum(d.getDate()) + '/' + arNum(d.getMonth() + 1);
  }

  function donutCard(segs, total, label, sub) {
    segs = segs.filter(function (s) { return s.value > 0; });
    if (!total || !segs.length) {
      return '<div class="donut-card"><div class="empty-state">' +
        '<div class="empty-ring"><span></span></div>' +
        '<p class="empty-title">لسه مفيش تسجيل في الفترة دي</p>' +
        '<p class="empty-sub">أول ما تبدأ وردك أو أذكارك، أرقامك هتظهر هنا.</p>' +
        '</div></div>';
    }
    var C = 2 * Math.PI * 74, acc = 0;
    var sum = segs.reduce(function (a, s) { return a + s.value; }, 0) || 1;
    var circles = segs.map(function (s) {
      var len = (s.value / sum) * C;
      var c = '<circle cx="110" cy="110" r="74" fill="none" stroke="' + s.color + '" stroke-width="26" stroke-dasharray="' + Math.max(len - 2.5, 0.5) + ' ' + (C - Math.max(len - 2.5, 0.5)) + '" stroke-dashoffset="' + (-acc) + '" stroke-linecap="butt"/>';
      acc += len;
      return c;
    }).join('');
    return '<div class="donut-card"><div class="donut-wrap"><svg viewBox="0 0 220 220">' +
      '<circle cx="110" cy="110" r="74" fill="none" stroke="rgba(18,35,28,.06)" stroke-width="26"/>' + circles + '</svg>' +
      '<div class="donut-center"><div><strong>' + arNum(total) + '</strong><span>' + label + '</span></div></div></div>' +
      '<p class="list-title">التفصيل</p><p class="list-sub">' + sub + '</p></div>';
  }

  function listRows(segs, total) {
    segs = (segs || []).filter(function (s) { return s.value > 0; });
    if (!segs.length) return '';
    var sum = segs.reduce(function (a, s) { return a + s.value; }, 0) || 1;
    var rows = segs.map(function (s) {
      return '<div class="srow"><span class="sdot" style="background:' + s.color + '"></span>' +
        '<span class="slabel">' + s.label + '</span><span class="sval">' + arNum(s.value) + '</span></div>';
    }).join('');
    return '<div class="card" style="margin-top:14px"><div class="slist">' + rows + '</div></div>';
  }

  /* ---------------- settings ---------------- */
  function openSheet() {
    $('#selCity').value = settings.city;
    $('#selMethod').value = settings.method;
    $('#chkOverride').checked = !!settings.override;
    renderTimesPreview();
    $('#sheet').hidden = false;
  }
  function renderTimesPreview() {
    var c = Prayer.CITIES[$('#selCity').value] || Prayer.CITIES.cairo;
    var t = Prayer.times({
      y: new Date().getFullYear(), m: new Date().getMonth() + 1, d: new Date().getDate(),
      lat: c.lat, lng: c.lng, tz: c.tz, method: $('#selMethod').value
    });
    $('#timesPreview').innerHTML = PRAYERS.map(function (p) {
      return '<div><b>' + p.name + '</b>' + (t[p.key] != null ? fmtT(t[p.key]) : '—') + '</div>';
    }).join('');
  }

  /* ---------------- nav / router ---------------- */
  function buildNav() {
    var nav = document.createElement('div');
    nav.className = 'nav';
    nav.innerHTML = '<div class="nav-inner">' +
      '<button data-nav="#/home" class="active"><svg viewBox="0 0 24 24" fill="none"><path d="M4 5.5h7.5v13H4zM12.5 5.5H20v13h-7.5z" stroke="currentColor" stroke-width="1.5"/><path d="M11.6 5.5v13" stroke="currentColor" stroke-width="1.5"/></svg><span>الورد</span></button>' +
      '<button data-nav="#/adhkar"><svg viewBox="0 0 24 24" fill="none"><path d="M12 4c1 1.5 1.5 2.9 1.5 4.2 0 2.3-1.5 3.6-1.5 3.6s-1.5-1.3-1.5-3.6C10.5 6.9 11 5.5 12 4Z" fill="currentColor"/><circle cx="7" cy="15" r="1.6" fill="currentColor"/><circle cx="12" cy="17" r="1.6" fill="currentColor"/><circle cx="17" cy="15" r="1.6" fill="currentColor"/></svg><span>الأذكار</span></button>' +
      '<button data-nav="#/stats"><svg viewBox="0 0 24 24" fill="none"><path d="M5 19V9M12 19V5M19 19v-6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>إحصائيات</span></button>' +
      '</div>';
    document.body.appendChild(nav);
  }

  function setNavActive(route) {
    $$('.nav-inner button').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-nav') === route);
    });
  }


  /* ---------------- صفحة يوم متشارك: قراءة + استماع ---------------- */
  var DAY = { date: null, audio: null, list: [], i: 0, playing: false };
  window.__DAY = DAY;

  function dayParamDate() {
    var q;
    try { q = new URLSearchParams(location.search); } catch (e) { return null; }
    var d = q.get('d');
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) { var dd = keyToDate(d); if (!isNaN(dd.getTime())) return dd; }
    var n = parseInt(q.get('day'), 10);
    if (n >= 1 && n <= 30) return addDays(START_DAY, n - 1);
    return null;
  }

  function ayahList(fromKey, toKey) {
    var a = String(fromKey).split(':').map(Number), b = String(toKey).split(':').map(Number);
    var out = [], s = a[0], y = a[1], guard = 0;
    while ((s < b[0] || (s === b[0] && y <= b[1])) && guard++ < 6000) {
      out.push(s + ':' + y);
      y++;
      var cnt = (INDEX.surahs[s - 1] || {}).count || 0;
      if (cnt && y > cnt) { s++; y = 1; }
    }
    return out;
  }

  /* النص المعروض = نص تانزيل العثماني بالحرف (data/tanzil/NN.json) — المصدر موثّق في data/SOURCE.md.
     لو ملف تانزيل مش موجود، بنرجع لتوكنات data/juz/NN.json. */
  var TZ_CACHE = {};
  function loadTanzil(juz) {
    if (TZ_CACHE[juz]) return Promise.resolve(TZ_CACHE[juz]);
    return loadJSON('data/tanzil/' + pad(juz, 2) + '.json').then(function (d) {
      TZ_CACHE[juz] = d.ayahs || {};
      return TZ_CACHE[juz];
    });
  }

  function ayahTexts(juz) {
    return Promise.all([loadJuz(juz), loadTanzil(juz).catch(function () { return null; })]).then(function (res) {
      var d = res[0], tz = res[1];
      var map = {};
      (d.pages || []).forEach(function (pg) {
        (pg.lines || []).forEach(function (ln) {
          (ln.tokens || []).forEach(function (tk) {
            if (!tk.v) return;
            /* U+0640 تطويل شكلي قبل الألف الخنجرية — بيتشال في العرض بس (مش من الملف) عشان الحركات تقرب من الحروف */
            var tv = String(tk.t).replace(/\u0640/g, '');
            map[tk.v] = (map[tk.v] || '') + (tk.e ? ' ' + tv : (map[tk.v] ? ' ' : '') + tv);
          });
        });
      });
      if (tz) { Object.keys(tz).forEach(function (k) { map[k] = tz[k]; }); }
      return map;
    });
  }

  function ayahTextsSpan(sp) {
    var js = [];
    for (var j = sp.from; j <= sp.to; j++) js.push(j);
    return Promise.all(js.map(function (j) { return loadTanzil(j).catch(function () { return null; }); }))
      .then(function (maps) {
        var map = {};
        maps.forEach(function (m) { if (m) Object.keys(m).forEach(function (k) { map[k] = m[k]; }); });
        return map;
      });
  }

  function dayShare(date) {
    var url = location.origin + location.pathname + '?d=' + dayKeyOf(date);
    var j = daySpan(date).from;
    var txt = 'ورد يوم ' + dayKeyOf(date) + ' — ' + dayLabel(daySpan(date));
    if (navigator.share) { navigator.share({ title: 'الورد اليومي', text: txt, url: url }).catch(function () {}); return; }
    if (navigator.clipboard) { navigator.clipboard.writeText(url).then(function () { toast('اتنسخ لينك الورد على جهازك'); }).catch(function () { toast(url, 5000); }); return; }
    toast(url, 5000);
  }

  function dayAudioStop() {
    DAY.playing = false;
    if (SILENT.on) silentStop();
    clearTimeout(DAY.timer);
    if (DAY.audio) { try { DAY.audio.pause(); } catch (e) {} }
    var b = document.getElementById('dayListen');
    dayHighlight(null);
    if (b) b.textContent = '🔊 استمع للورد';
  }

  function dayAudioFail() {
    DAY.playing = false;
    dayHighlight(null);
    var b = document.getElementById('dayListen');
    if (b) b.textContent = '🔊 استمع للورد';
    toast('الصوت مش متاح دلوقتي — تقدر تقرا الورد عادي');
  }

  function dayAudioNext() {
    var k = DAY.list[DAY.i];
    if (!k) { DAY.playing = false; var b = document.getElementById('dayListen'); if (b) b.textContent = '🔊 استمع للورد'; return; }
    var btn = document.getElementById('dayListen');
    if (btn) btn.textContent = '⏹ وقف الاستماع (' + arNum(DAY.i + 1) + '/' + arNum(DAY.list.length) + ')';
    DAY.audio.src = ayahUrl(k);
    dayHighlight(k);
    var pr = DAY.audio.play();
    if (pr && pr.catch) pr.catch(dayAudioFail);
    /* لو الصوت ما اشتغلش في ٩ ثواني (شبكة/ملف مش موجود) — نوقف ونقول للمستخدم، القراءة تفضل شغالة */
    clearTimeout(DAY.timer);
    DAY.timer = setTimeout(function () {
      if (!DAY.playing) return;
      var a = DAY.audio;
      if (!a || a.readyState < 3 || a.currentTime < 0.2) dayAudioFail();
    }, 9000);
  }

  function dayAudioToggle(date) {
    if (DAY.playing) { dayAudioStop(); return; }
    var j = daySpan(date).from;
    var jz = INDEX.juzs[j - 1];
    var list = [];
    jz.portions.forEach(function (p) { list = list.concat(ayahList(p.from, p.to)); });
    if (!list.length) { dayAudioFail(); return; }
    DAY.list = list; DAY.i = 0; DAY.playing = true;
    if (!DAY.audio) {
      DAY.audio = new Audio();
      DAY.audio.preload = 'metadata';
      DAY.audio.addEventListener('playing', function () { clearTimeout(DAY.timer); });
      DAY.audio.addEventListener('ended', function () { clearTimeout(DAY.timer); DAY.i++; dayAudioNext(); });
      DAY.audio.addEventListener('error', dayAudioFail);
    }
    dayAudioNext();
  }

  /* ---------------- تظليل الآية اللي بتتقرأ ---------------- */
  function dayHighlight(k) {
    var old = document.querySelectorAll('.day-ay.playing');
    for (var i = 0; i < old.length; i++) old[i].classList.remove('playing');
    if (!k) return;
    var all = document.querySelectorAll('.day-ay[data-k="' + k + '"]');
    for (var j = 0; j < all.length; j++) all[j].classList.add('playing');
    var ov = document.getElementById('readMode');
    var el = (ov && ov.querySelector('.day-ay[data-k="' + k + '"]')) || document.querySelector('.day-ay[data-k="' + k + '"]');
    if (el && el.scrollIntoView) {
      try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { el.scrollIntoView(); }
    }
  }

  /* ---------------- وضع القراءة الكامل ---------------- */
  var READ_KEY = 'ward_reading';
  function openReadMode() {
    if (document.getElementById('readMode')) return;
    var body = document.getElementById('dayBody');
    if (!body || !body.querySelector('.day-ay')) { toast('النص لسه بيتحمّل'); return; }
    var ov = document.createElement('div');
    ov.id = 'readMode';
    ov.className = 'readmode';
    ov.innerHTML =
      '<div class="readmode-bar">' +
        '<button id="readModeClose" class="readmode-x" type="button" aria-label="خروج من وضع القراءة">\u2715</button>' +
        '<span class="readmode-hint">اسحب لتحت أو دوس ✕ للخروج</span>' +
        '<button class="readmode-theme" type="button" data-theme-toggle aria-label="تبديل الوضع">\u{1F319}</button>' +
      '</div>' +
      '<div class="readmode-body" id="readModeBody">' + body.innerHTML + '</div>';
    document.body.appendChild(ov);
    document.body.classList.add('reading');
    document.getElementById('readModeClose').onclick = closeReadMode;
    var rt = document.querySelector('#readMode .readmode-theme');
    if (rt) rt.onclick = toggleTheme;
    applyTheme();
    writeJSON(READ_KEY, 1);
    try { var fs = ov.requestFullscreen || ov.webkitRequestFullscreen; if (fs) { var pr = fs.call(ov); if (pr && pr.catch) pr.catch(function () {}); } } catch (e) {}
    var sy = 0, sx = 0;
    ov.addEventListener('touchstart', function (e) {
      var b = document.getElementById('readModeBody');
      if (b && b.scrollTop > 4) { sy = -1; return; }
      var t = e.touches[0]; sy = t.clientY; sx = t.clientX;
    }, { passive: true });
    ov.addEventListener('touchend', function (e) {
      if (sy < 0) return;
      var t = e.changedTouches[0];
      if (t.clientY - sy > 90 && Math.abs(t.clientX - sx) < 70) closeReadMode();
    }, { passive: true });
  }

  function closeReadMode() {
    var ov = document.getElementById('readMode');
    if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    document.body.classList.remove('reading');
    writeJSON(READ_KEY, 0);
    if (document.fullscreenElement && document.exitFullscreen) { try { var pr = document.exitFullscreen(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {} }
  }

  function restoreReadMode() {
    if (!readJSON(READ_KEY, 0)) return;
    if (!document.getElementById('dayBody')) return;
    openReadMode();
  }

  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-quick]') : null;
    if (t) { e.preventDefault(); location.hash = '#/quick'; }
  });

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeReadMode(); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    if (readJSON(READ_KEY, 0) && !document.getElementById('readMode')) restoreReadMode();
  });

  /* ---------------- التمرير العمودي: وضع الاستماع / القراءة الصامتة ---------------- */
  var SPEEDS = [
    { n: 'بطيء جدًا', dwell: 12000, anim: 1100 },
    { n: 'بطيء', dwell: 9000, anim: 900 },
    { n: 'متوسط', dwell: 7000, anim: 700 },
    { n: 'سريع', dwell: 5000, anim: 500 },
    { n: 'سريع جدًا', dwell: 3000, anim: 320 }
  ];
  var SILENT = { on: false, timer: null, i: 0, date: null };

  function speedIdx() {
    var v = parseInt(settings.speed, 10);
    return (v >= 1 && v <= 5) ? v : 3;
  }
  function speedName() { return SPEEDS[speedIdx() - 1].n; }
  function cycleSpeed() {
    var v = speedIdx() % 5 + 1;
    settings.speed = v; saveSettings();
    var b = document.getElementById('daySpeed');
    if (b) b.textContent = '⚡ السرعة: ' + speedName();
    if (SILENT.on) { silentStop(); silentStart(SILENT.date); }
    return v;
  }

  function silentStop() {
    SILENT.on = false;
    clearTimeout(SILENT.timer);
    var b = document.getElementById('daySilent');
    if (b) b.textContent = '📖 اقرأ بهدوء (مؤقت)';
    dayHighlight(null);
  }

  function silentStep() {
    if (!SILENT.on) return;
    var k = SILENT.list[SILENT.i];
    if (!k) { silentStop(); toast('خلص نصيب اليوم — تقبّل الله'); return; }
    dayHighlight(k);
    var b = document.getElementById('daySilent');
    if (b) b.textContent = '⏹ وقف القراءة (' + arNum(SILENT.i + 1) + '/' + arNum(SILENT.list.length) + ')';
    SILENT.i++;
    SILENT.timer = setTimeout(silentStep, SPEEDS[speedIdx() - 1].dwell);
  }

  function silentStart(date) {
    var sp = daySpan(date);
    var list = [];
    dayPortions(date).forEach(function (p) { list = list.concat(ayahList(p.from, p.to)); });
    if (!list.length) { toast('النص مش متاح دلوقتي'); return; }
    SILENT.list = list; SILENT.i = 0; SILENT.on = true; SILENT.date = date;
    silentStep();
  }

  function silentToggle(date) {
    if (SILENT.on) { silentStop(); return; }
    if (DAY.playing) dayAudioStop();
    silentStart(date);
  }

  function openDayView(date) {
    var host = document.getElementById('view-day');
    if (!host) {
      host = document.createElement('section');
      host.id = 'view-day';
      host.className = 'view';
      document.body.appendChild(host);
    }
    ['view-home', 'view-adhkar', 'view-stats', 'view-dhikr'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.hidden = true;
    });
    host.hidden = false;
    window.scrollTo(0, 0);
    dayAudioStop();
    silentStop();

    var j = daySpan(date).from;
    var jz = INDEX.juzs[j - 1];
    var spD = daySpan(date);
    var hij = '';
    try { hij = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(date); } catch (e) {}
    var greg = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);

    host.innerHTML =
      '<div class="day-wrap">' +
        '<div class="day-top"><div class="day-h">' + greg + (hij ? ' · ' + hij : '') + '</div>' +
          '<button class="day-theme" type="button" data-theme-toggle aria-label="تبديل الوضع">\u{1F319}</button>' +
          '<a class="day-search" href="#/search" aria-label="بحث">\u{1F50D}</a></div>' +
        '<div class="day-j">' + dayLabel(spD) + '</div>' +
        '<div class="day-btns">' +
          '<button id="dayListen" class="day-b" type="button">🔊 استمع للورد</button>' +
          '<button id="dayRead" class="day-b alt" type="button">📖 اقرأ الورد</button>' +
          '<button id="dayShareBtn" class="day-b ghost" type="button">🔗 شارك</button>' +
          '<button id="daySilent" class="day-b alt" type="button">📖 اقرأ بهدوء (مؤقت)</button>' +
          '<button id="daySpeed" class="day-b ghost" type="button">⚡ السرعة: ' + speedName() + '</button>' +
        '</div>' +
        '<div id="dayBody" class="day-body"><div class="day-load">بنجهّز الورد…</div></div>' +
        '<div class="plan-link"><a href="#/plan">📅 جدول الـ٣٠ يوم كامل</a></div>' +
      '</div>';

    document.getElementById('dayListen').onclick = function () { dayAudioToggle(date); };
    document.getElementById('dayRead').onclick = function () { openReadMode(); };
    document.getElementById('dayShareBtn').onclick = function () { dayShare(date); };
    var sBtn = document.getElementById('daySilent');
    if (sBtn) sBtn.onclick = function () { silentToggle(date); };
    var spBtn = document.getElementById('daySpeed');
    if (spBtn) spBtn.onclick = cycleSpeed;
    var dt = document.querySelector('#view-day .day-theme');
    if (dt) dt.onclick = toggleTheme;

    return ayahTextsSpan(spD).then(function (map) {
      var body = document.getElementById('dayBody');
      if (!body) return;
      var html = '';
      dayPortions(date).forEach(function (p, i) {
        var nm = (PRAYERS[i] || {}).name || p.prayer;
        var tmv = timesFor(date)[(PRAYERS[i] || {}).key];
        var tms = (tmv == null || tmv === '') ? '' : fmtT(tmv);
        html += '<div class="day-part"><div class="day-pt">' + nm + (tms ? ' · ' + tms : '') + '</div>';
        var list = ayahList(p.from, p.to);
        list.forEach(function (k) {
          var t = map[k];
          if (!t) return;
          var kn = String(k).split(':');
          html += '<span class="day-ay" data-k="' + k + '"><span class="ay-body">' + t + '</span> <span class="end">' + arNum(parseInt(kn[1], 10)) + '</span></span>';
        });
        html += '</div>';
      });
      body.innerHTML = html || '<div class="day-load">النص مش متاح للجزء ده.</div>';
      restoreReadMode();
      var sk = null;
      try { sk = new URLSearchParams(location.search).get('a'); } catch (e) {}
      if (urlParam('read') === '1' && !document.getElementById('readMode')) openReadMode();
      if (sk) {
        var target = document.querySelector('#view-day .day-ay[data-k="' + sk + '"]');
        if (target) {
          target.classList.add('flash');
          try { target.scrollIntoView({ block: 'center' }); } catch (e) { target.scrollIntoView(); }
          setTimeout(function () { target.classList.remove('flash'); }, 2200);
        }
      }
    }).catch(function () {
      var body = document.getElementById('dayBody');
      if (body) body.innerHTML = '<div class="day-load">النص مش متاح دلوقتي.</div>';
    });
  }


  /* ---------------- جدول ٣٠ يوم (من بيانات المشروع نفسها) ---------------- */
  var AR_MONTH = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function planRows() {
    var rows = [];
    for (var n = 1; n <= 30; n++) {
      var d = addDays(START_DAY, n - 1);
      var j = juzForDate(d);
      var tms = timesFor(d);
      rows.push({
        n: n,
        date: d,
        key: dayKeyOf(d),
        juz: j,
        times: PRAYERS.map(function (p) { return { k: p.key, name: p.name, t: tms[p.key] }; }),
        portions: (INDEX.juzs[j - 1] || {}).portions || [],
        adhkar: (ADHKAR || []).length
      });
    }
    return rows;
  }

  function openPlanView() {
    var host = document.getElementById('view-plan');
    if (!host) {
      host = document.createElement('section');
      host.id = 'view-plan';
      host.className = 'view';
      document.body.appendChild(host);
    }
    ['view-home', 'view-adhkar', 'view-stats', 'view-dhikr', 'view-day'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.hidden = true;
    });
    host.hidden = false;
    window.scrollTo(0, 0);
    var rows = planRows();
    var html = '<div class="plan-wrap"><h1 class="plan-h">جدول ٣٠ يوم</h1>' +
      '<div class="plan-sub">الجزء والأنصبة والمواقيت من بيانات المشروع · الأذكار ' + arNum((ADHKAR || []).length) + ' ذكر لكل صلاة</div>' +
      '<div class="plan-table"><div class="plan-row head"><span>اليوم</span><span>التاريخ</span><span>الجزء</span><span>المواقيت</span><span>الحالة</span></div>';
    rows.forEach(function (r) {
      var times = r.times.map(function (t) { return (t.t == null ? '—' : fmtT(t.t)); }).join(' · ');
      html += '<div class="plan-row" data-j="' + r.juz + '">' +
        '<span class="pc">' + arNum(r.n) + '</span>' +
        '<span class="pd">' + arNum(parseInt(r.key.slice(8), 10)) + ' ' + AR_MONTH[r.date.getMonth()] + '</span>' +
        '<span class="pj">' + arNum(r.juz) + '</span>' +
        '<span class="pt">' + times + '</span>' +
        '<span class="ps" data-ready="?">…</span>' +
      '</div>';
    });
    html += '</div></div>';
    host.innerHTML = html;
    /* حالة الجاهزية: هل ملف الجزء موجود فعلًا على السيرفر */
    rows.forEach(function (r) {
      var url = 'data/juz/' + pad(r.juz, 2) + '.json';
      fetch(url, { method: 'HEAD' }).then(function (res) {
        var cell = host.querySelector('.plan-row[data-j="' + r.juz + '"] .ps');
        if (cell) { cell.textContent = res.ok ? '✅' : '⚠️'; cell.setAttribute('data-ready', res.ok ? '1' : '0'); }
      }).catch(function () {
        var cell = host.querySelector('.plan-row[data-j="' + r.juz + '"] .ps');
        if (cell) { cell.textContent = '⚠️'; cell.setAttribute('data-ready', '0'); }
      });
    });
  }

  /* ---------------- البحث في الآيات والسور ---------------- */
  var SEARCH = null;
  var SEARCH_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
  function normAr(x) {
    var s = String(x).replace(SEARCH_RE, '');
    s = s.replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627').replace(/\u0649/g, '\u064A')
         .replace(/\u0626/g, '\u064A').replace(/\u0624/g, '\u0648').replace(/\u0629/g, '\u0647');
    return s.replace(/\s+/g, ' ').trim();
  }
  function loadSearchIndex() {
    if (SEARCH) return Promise.resolve(SEARCH);
    return loadJSON('data/search-index.json').then(function (d) { SEARCH = d; return d; });
  }
  var JUZ_OF = null;
  function juzOfAyah(k) {
    if (!JUZ_OF) {
      JUZ_OF = {};
      var rank = function (key) { var p = String(key).split(':'); return (+p[0]) * 10000 + (+p[1]); };
      INDEX.juzs.forEach(function (jz) {
        var a = rank(jz.from), b = rank(jz.to);
        for (var j = 1; j <= 114; j++) { /* حدود السور */ }
        JUZ_OF[jz.j] = { a: a, b: b };
      });
    }
    var p = String(k).split(':'); var v = (+p[0]) * 10000 + (+p[1]);
    for (var j = 1; j <= 30; j++) { var r = JUZ_OF[j]; if (v >= r.a && v <= r.b) return j; }
    return 1;
  }

  /* ---------------- المصادر والتراخيص ---------------- */
  function openSourcesView() {
    var host = document.getElementById('view-sources');
    if (!host) {
      host = document.createElement('section');
      host.id = 'view-sources'; host.className = 'view';
      document.body.appendChild(host);
    }
    ['view-home','view-adhkar','view-adhkar-day','view-stats','view-dhikr','view-day','view-plan','view-favs','view-search','view-khatma'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.hidden = true;
    });
    host.hidden = false;
    window.scrollTo(0, 0);
    host.innerHTML = '<div class="src-wrap">' +
      '<h2>المصادر والتراخيص</h2>' +
      '<div class="src-item"><h3>نص القرآن الكريم</h3>' +
        '<p>Tanzil Quran Text — Copyright (C) 2007–2021 Tanzil Project · رخصة CC BY 3.0.</p>' +
        '<p>مسموح بالنسخ الحرفي، وممنوع أي تعديل، مع الإسناد والربط بـ<a href="https://tanzil.net" target="_blank" rel="noopener">tanzil.net</a>.</p></div>' +
      '<div class="src-item"><h3>الترجمة الإنجليزية</h3>' +
        '<p>English Translation — Rowwad Translation Center (إصدار 1.0.22)، منشورة على <a href="https://quranenc.com" target="_blank" rel="noopener">QuranEnc.com</a>.</p>' +
        '<p>إعادة النشر مسموحة بشرط: عدم أي تعديل أو إضافة أو حذف، وذكر الناشر والمصدر بوضوح.</p></div>' +
      '<div class="src-item"><h3>التلاوات الصوتية</h3>' +
        '<p>ملفات الآيات من <a href="https://everyayah.com" target="_blank" rel="noopener">everyayah.com</a> — المنشاوي · الحصري · عبد الباسط · المعيقلي · السديس.</p></div>' +
      '<p class="foot-note">التطبيق مجاني بدون إعلانات، والنص والترجمة معروضان زي ما هما من المصدر.</p>' +
      '</div>';
  }
  function openFavsView() {
    var host = document.getElementById('view-favs');
    if (!host) {
      host = document.createElement('section');
      host.id = 'view-favs'; host.className = 'view';
      document.body.appendChild(host);
    }
    ['view-home', 'view-adhkar', 'view-stats', 'view-dhikr', 'view-day', 'view-search', 'view-khatma'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.hidden = true;
    });
    host.hidden = false;
    window.scrollTo(0, 0);
    var rows = FAVS.map(function (f, i) {
      var a = String(f.key).split(':');
      return '<div class="fav-row" data-i="' + i + '">' +
        '<button class="fav-open" data-key="' + f.key + '">' +
          '<span class="fav-h">سورة ' + suraName(+a[0]) + ' · آية ' + arNum(+a[1]) + ' · الجزء ' + arNum(juzOfAyah(f.key)) + '</span>' +
          '<span class="fav-b" data-text="' + f.key + '">…</span>' +
        '</button>' +
        '<button class="fav-del" data-del="' + f.key + '" aria-label="شيل من المفضلة">×</button>' +
      '</div>';
    }).join('');
    host.innerHTML = '<div class="fav-wrap">' +
      '<div class="fav-top"><a class="fav-back" href="#/home">→</a><h2 class="fav-t">⭐ المفضلة</h2><span class="fav-n">' + arNum(FAVS.length) + '</span></div>' +
      (FAVS.length ? '<div class="fav-list">' + rows + '</div>' : '<div class="search-hint">مفيش آيات محفوظة لسه — افتح القارئ ودوس النجمة على أي آية.</div>') +
      '</div>';
    $$('.fav-open', host).forEach(function (b) {
      b.onclick = function () { openAtAyah(b.getAttribute('data-key')); };
    });
    $$('.fav-del', host).forEach(function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-del');
        FAVS = FAVS.filter(function (f) { return f.key !== k; });
        saveFavs(); openFavsView();
      };
    });
    /* نص الآية */
    var juzs = {};
    FAVS.forEach(function (f) { juzs[juzOfAyah(f.key)] = 1; });
    Object.keys(juzs).forEach(function (j) {
      loadTanzil(+j).then(function (map) {
        FAVS.forEach(function (f) {
          var el = host.querySelector('[data-text="' + f.key + '"]');
          if (el && map[f.key]) el.textContent = String(map[f.key]).replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').slice(0, 90) + '…';
        });
      }).catch(function () {});
    });
  }

  function openSearchView(q) {
    var host = document.getElementById('view-search');
    if (!host) {
      host = document.createElement('section');
      host.id = 'view-search'; host.className = 'view';
      document.body.appendChild(host);
    }
    ['view-home', 'view-adhkar', 'view-stats', 'view-dhikr', 'view-day'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.hidden = true;
    });
    host.hidden = false;
    window.scrollTo(0, 0);
    host.innerHTML = '<div class="search-wrap">' +
      '<div class="search-box"><input id="searchInput" type="search" inputmode="search" autocomplete="off" placeholder="ابحث عن آية أو سورة…" aria-label="بحث"></div>' +
      '<div id="searchResults" class="search-results"></div></div>';
    var inp = document.getElementById('searchInput');
    inp.value = q || '';
    inp.addEventListener('input', function () {
      clearTimeout(inp._t);
      inp._t = setTimeout(function () { renderSearch(inp.value); }, 160);
    });
    renderSearch(inp.value);
    setTimeout(function () { try { inp.focus(); } catch (e) {} }, 60);
  }

  function suraName(n) { var s2 = (INDEX.surahs[n - 1] || {}).name || String(n); return String(s2).replace(/^\s*\u0633\u064f\u0648\u0631\u064e\u0629\u064f\s*/,'').trim(); }
  function searchDateForJuz(j) { return dayKeyOf(addDays(START_DAY, j - 1)); }

  function renderSearch(q) {
    var box = document.getElementById('searchResults');
    if (!box) return;
    var raw = String(q || '').trim();
    if (raw.length < 2) { box.innerHTML = '<div class="search-hint">اكتب حرفين على الأقل — من غير تشكيل، البحث بيتجاهل الحركات.</div>'; return; }
    var nq = normAr(raw);
    var html = '';
    /* السور */
    var suras = [];
    INDEX.surahs.forEach(function (s) {
      if (normAr(suraName(s.n)).indexOf(nq) === 0) suras.push(s);
    });
    suras.slice(0, 5).forEach(function (s) {
      var j = juzOfAyah(s.n + ':1');
      var d = searchDateForJuz(j);
      html += '<a class="sr go" href="?d=' + d + '#/day/' + d + '"><span class="sr-h">سورة ' + suraName(s.n) + ' · الجزء ' + JUZ_NAMES[j - 1] + '</span>' +
        '<span class="sr-b">افتح السورة من أولها</span></a>';
    });
    box.innerHTML = html || '<div class="search-hint">بيدوّر…</div>';
    loadSearchIndex().then(function (idx) {
      var hits = [];
      for (var i = 0; i < idx.text.length && hits.length < 60; i++) {
        if (idx.text[i].indexOf(nq) !== -1) hits.push(idx.keys[i]);
      }
      var count = 0;
      for (var t = 0; t < idx.text.length; t++) if (idx.text[t].indexOf(nq) !== -1) count++;
      var juzs = {};
      hits.forEach(function (k) { juzs[juzOfAyah(k)] = 1; });
      return Promise.all(Object.keys(juzs).map(function (j) { return loadTanzil(+j).catch(function () { return null; }); }))
        .then(function (maps) {
          var all = {};
          maps.forEach(function (m) { if (m) Object.keys(m).forEach(function (k) { all[k] = m[k]; }); });
          var out = suras.length ? html : '';
          out += '<div class="search-count">' + arNum(count) + ' آية فيها «' + raw + '»' + (count > hits.length ? ' — أول ' + arNum(hits.length) : '') + '</div>';
          hits.forEach(function (k) {
            var p = k.split(':');
            var sn = suraName(+p[0]);
            var j = juzOfAyah(k), d = searchDateForJuz(j);
            out += '<a class="sr" href="?d=' + d + '#/day/' + d + '" data-k="' + k + '">' +
              '<span class="sr-h">سورة ' + sn + ' · آية ' + arNum(+p[1]) + '</span>' +
              '<span class="sr-b">' + (all[k] || '') + '</span></a>';
          });
          if (!hits.length) out += '<div class="search-hint">مفيش نتايج للكلمة دي.</div>';
          box.innerHTML = out;
          Array.prototype.forEach.call(box.querySelectorAll('.sr[data-k]'), function (a) {
            a.onclick = function (ev) { ev.preventDefault(); var kk = a.getAttribute('data-k'); var p2 = kk.split(':'); var jj = juzOfAyah(kk); var dd = searchDateForJuz(jj); location.href = '?d=' + dd + '&a=' + encodeURIComponent(kk) + '#/day/' + dd; };
          });
        });
    }).catch(function () { box.innerHTML = '<div class="search-hint">البحث مش متاح دلوقتي.</div>'; });
  }

  function route() {
    var h = (location.hash || '#/home').split('?')[0];
    var parts = h.replace(/^#\/?/, '').split('/');
    /* القارئ طبقة fixed بتغطي الشاشة — لازم تتقفل في أي شاشة تانية، وإلا بتبلع كل الدوسات */
    if (parts[0] !== 'ward') {
      var rd0 = document.getElementById('reader');
      if (rd0) { rd0.hidden = true; rd0.style.pointerEvents = 'none'; document.body.style.overflow = ''; }
      /* بعد ما كود الإقلاع يخلص: لو لسه على شاشة مش القارئ، اقفل طبقة القارئ نهائي */
      setTimeout(function () {
        var rd1 = document.getElementById('reader');
        if (!rd1) return;
        if ((location.hash || '').indexOf('#/ward') === 0) return;
        rd1.hidden = true; rd1.style.pointerEvents = 'none';
        document.body.classList.remove('reader-open');
        document.body.style.overflow = '';
      }, 0);
    }
    if (parts[0] === 'sources') { openSourcesView(); setNavActive('#/home'); return; }
    if (parts[0] === 'adhkar-day') { openAdhkarDay(parts[1] || ''); setNavActive('#/adhkar'); return; }
    if (parts[0] === 'favs') { openFavsView(); return; }
    if (parts[0] === 'ward' && parts[1]) {
      var pi = PRAYERS.map(function (p) { return p.key; }).indexOf(parts[1]);
      var d = parts[2] ? keyToDate(parts[2]) : new Date();
      if (pi >= 0) {
        var jj = juzForDate(d);
        var tms = timesFor(d);
        if (!portionUnlocked(pi, tms, d)) { location.hash = '#/home'; showLockedInfo(PRAYERS[pi], tms[PRAYERS[pi].key], pi, jj); return; }
        openReader(jj, pi, d);
        setNavActive('#/home');
        return;
      }
    }
    if (parts[0] === 'plan') { openPlanView(); setNavActive('#/home'); return; }
    if (parts[0] === 'search') { openSearchView(''); setNavActive('#/home'); return; }
    if (parts[0] === 'khatma') { openKhatmaView(); setNavActive('#/home'); return; }
    if (parts[0] === 'quick') { openQuickView(); setNavActive('#/home'); return; }
    if (parts[0] === 'day' && parts[1]) {
      var dd = keyToDate(parts[1]);
      if (!isNaN(dd.getTime())) { openDayView(dd); setNavActive('#/home'); return; }
      VIEW_DAY = null; h = '#/home';
    } else if (parts[0] === 'home') {
      VIEW_DAY = null;
    }
    if (parts[0] === 'dhikr' && parts[1]) {
      $('#view-home').hidden = true;
      $('#view-adhkar').hidden = true;
      $('#view-stats').hidden = true;
      $('#view-dhikr').hidden = false;
      setNavActive('#/adhkar');
      openDhikr(parts[1]);
      window.scrollTo(0, 0);
      return;
    }
    var dv = document.getElementById('view-day'); if (dv) dv.hidden = true;
    var pv = document.getElementById('view-plan'); if (pv) pv.hidden = true;
    if (!R.locked && !$('#lock').hidden) $('#lock').hidden = true;
    if (parts[0] !== 'ward' && !$('#reader').hidden && !R.locked) closeReader();
    $('#view-dhikr').hidden = true;
    $('#view-home').hidden = h !== '#/home';
    $('#view-adhkar').hidden = h !== '#/adhkar';
    $('#view-stats').hidden = h !== '#/stats';
    setNavActive(h);
    if (h === '#/home') renderHome();
    if (h === '#/adhkar') renderAdhkar();
    if (h === '#/stats') { renderStats(); renderAccount(); renderLeaderboard(); }
    window.scrollTo(0, 0);
  }

  /* ---------------- backup: export / import ---------------- */
  function mergeLog(a, b) {
    var out = {};
    [a, b].forEach(function (src) {
      if (!src || typeof src !== 'object') return;
      Object.keys(src).forEach(function (k) {
        var d = src[k] || {};
        var t = out[k] || (out[k] = { adhkar: {}, ayahs: 0, done: [] });
        var ad = d.adhkar || {};
        Object.keys(ad).forEach(function (id) {
          var v = +ad[id] || 0;
          t.adhkar[id] = Math.max(t.adhkar[id] || 0, v);
        });
        if (typeof d.ayahs === 'number') t.ayahs = Math.max(t.ayahs, d.ayahs);
        (Array.isArray(d.done) ? d.done : []).forEach(function (p) {
          if (t.done.indexOf(p) < 0) t.done.push(p);
        });
      });
    });
    return out;
  }

  function wireBackup() {
    var be = $('#btnExport');
    if (be) be.onclick = function () {
      var payload = { app: 'daily-ward', version: 1, exportedAt: new Date().toISOString(), settings: settings, log: log };
      var txt = JSON.stringify(payload, null, 2);
      var name = 'ward-backup-' + dayKeyOf(new Date()) + '.json';
      try {
        var blob = new Blob([txt], { type: 'application/json' });
        var file = new File([blob], name, { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: 'نسخة الورد' }).catch(function () {});
          return;
        }
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
        toast('اتحفظت نسخة على جهازك');
      } catch (err) { toast('مش عارف أصدّر النسخة'); }
    };
    var bi = $('#btnImport'), fi = $('#fileImport');
    if (bi && fi) {
      bi.onclick = function () { fi.click(); };
      fi.onchange = function () {
        var f = fi.files && fi.files[0];
        if (!f) return;
        var rd = new FileReader();
        rd.onload = function () {
          try {
            var data = JSON.parse(String(rd.result));
            if (!data || data.app !== 'daily-ward' || !data.log) { toast('الملف ده مش نسخة من الورد'); return; }
            log = mergeLog(log, data.log);
            saveLog();
            if (data.settings && typeof data.settings === 'object') {
              settings = Object.assign(settings, data.settings);
              saveSettings(); applyTheme();
              if ($('#selCity')) $('#selCity').value = settings.city;
              if ($('#selMethod')) $('#selMethod').value = settings.method;
              if ($('#chkOverride')) $('#chkOverride').checked = !!settings.override;
            }
            toast('اتضافت نسختك');
            renderHome();
            if (!$('#view-stats').hidden) renderStats();
          } catch (e) { toast('الملف فيه مشكلة'); }
        };
        rd.readAsText(f);
        fi.value = '';
      };
    }
  }

  /* ---------------- wire up ---------------- */
  function bind() {
    buildNav();
    document.addEventListener('click', function (e) {
      var nav = e.target.closest ? e.target.closest('[data-nav]') : null;
      if (nav) { location.hash = nav.getAttribute('data-nav'); }
    });
    applyTheme();
    loadPageMap().then(function () { try { renderHome(); } catch (e) {} });
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (mq.addEventListener) mq.addEventListener('change', applyTheme);
    }
    $('#btnTheme').onclick = toggleTheme;
    $$('#themeSeg button').forEach(function (b) {
      b.onclick = function () {
        settings.theme = b.getAttribute('data-theme-set');
        saveSettings(); applyTheme();
      };
    });
    $('#btnShare').onclick = function () {
      var url = location.origin + location.pathname + '#/ward/' + PRAYERS[R.portion].key + '/' + dayKeyOf(R.day || new Date());
      var txt = 'ورد ' + PRAYERS[R.portion].name + ' — الجزء ' + JUZ_NAMES[R.juz - 1];
      if (navigator.share) { navigator.share({ title: 'الورد اليومي', text: txt, url: url }).catch(function () {}); }
      else if (navigator.clipboard) { navigator.clipboard.writeText(url).then(function () { toast('اتنسخ لينك الورد على جهازك'); }); }
      else { toast(url, 4000); }
    };
    var deferredPrompt = null;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault(); deferredPrompt = e;
      var c = $('#installCard'); if (c) c.hidden = false;
    });
    var standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
    if (!standalone && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      setTimeout(function () { var c = $('#installCard'); if (c && !deferredPrompt) c.hidden = false; }, 6000);
    }
    var bi = $('#btnInstall');
    if (bi) bi.onclick = function () {
      if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt = null; $('#installCard').hidden = true; }
      else toast('من قائمة المتصفح اختار «إضافة إلى الشاشة الرئيسية»', 4200);
    };
    var FSTEPS = [0.85, 1, 1.15, 1.3, 1.45];
    function bumpFont(d) {
      var i = FSTEPS.indexOf(settings.fontScale);
      if (i < 0) i = 1;
      i = Math.max(0, Math.min(FSTEPS.length - 1, i + d));
      settings.fontScale = FSTEPS[i];
      saveSettings();
      var pg = $('#mushafStage .page');
      if (pg) fitPage(pg);
      toast('حجم الخط: ' + arNum(Math.round(FSTEPS[i] * 100)) + '٪', 1200);
    }
    if ($('#btnFontPlus')) $('#btnFontPlus').onclick = function () { bumpFont(1); };
    if ($('#btnFontMinus')) $('#btnFontMinus').onclick = function () { bumpFont(-1); };
    var tb = $('#tasbihBtn');
    if (tb) tb.addEventListener('pointerdown', function () { tapDhikr(); });
    var bs = $('#btnDhikrSound');
    if (bs) bs.onclick = function () {
      settings.sound = settings.sound === false;
      saveSettings(); paintDhikr();
      if (settings.sound !== false) playClick();
    };
    var br2 = $('#btnDhikrReset');
    if (br2) br2.onclick = function () {
      if (!dhikrCur) return;
      var d = dayLog(dayKeyOf(new Date()));
      d.adhkar[dhikrCur.id] = 0; saveLog(); paintDhikr(); toast('اتصفّر');
    };
    document.addEventListener('keydown', function (e) {
      if (e.code === 'Space' && !$('#view-dhikr').hidden) { e.preventDefault(); tapDhikr(); }
    });
    $('#btnSettings').onclick = openSheet;
    $('#btnCloseSheet').onclick = function () { $('#sheet').hidden = true; };
    wireBackup();
    $('#sheet').addEventListener('click', function (e) { if (e.target === $('#sheet')) $('#sheet').hidden = true; });
    $('#selCity').onchange = function () { settings.city = this.value; saveSettings(); renderTimesPreview(); renderHome(); };
    $('#selMethod').onchange = function () { settings.method = this.value; saveSettings(); renderTimesPreview(); renderHome(); };
    $('#chkOverride').onchange = function () { settings.override = this.checked; saveSettings(); renderHome(); };
    var cbRemind = $('#chkRemind');
    if (cbRemind) cbRemind.onchange = function () {
      var on = this.checked;
      if (on && notifySupported() && Notification.permission === 'default') {
        Notification.requestPermission().then(function (perm) {
          if (perm !== 'granted') { toast('الإشعارات مقفولة من إعدادات المتصفح'); settings.remind = false; saveSettings(); paintStreak(); return; }
          settings.remind = true; saveSettings(); paintStreak(); toast('هنفكّرك كل يوم لو لسه ما قرأتش');
          tickNotifs(activeWard());
        });
        return;
      }
      if (on && !notifySupported()) { toast('المتصفح ده مش بيدعم الإشعارات'); this.checked = false; return; }
      settings.remind = on; saveSettings(); paintStreak();
      if (on) { toast('هنفكّرك كل يوم لو لسه ما قرأتش'); tickNotifs(activeWard()); }
    };

    $('#btnCloseReader').onclick = closeReader;
    var toolsToggle = $('#btnToolsToggle'); if (toolsToggle) toolsToggle.onclick = toggleReaderTools;
    $('#btnFull').onclick = function () {
      if (R.locked) return;
      applyImmersive(!$('#reader').classList.contains('immersive'));
    };
    $('#floatPlay').onclick = function () { toggleAudio(); floatSync(); floatShow(); };
    $('#floatPrev').onclick = function () { goPage(-1); floatShow(); };
    $('#floatNext').onclick = function () { goPage(1); floatShow(); };
    var floatClip = $('#floatClip'), btnClip = $('#btnClip');
    if (floatClip) floatClip.onclick = function () { openClip(); };
    if (btnClip) btnClip.onclick = function () { openClip(); };
    var btnCard = $('#btnCard');
    if (btnCard) btnCard.onclick = function () { openCard(); };
    var bfav = $('#btnFav'); if (bfav) bfav.onclick = toggleFav;
    var cc = $('#continueCard'); if (cc) cc.onclick = function () { if (settings.lastPos) openAtAyah(settings.lastPos.ayahKey, settings.lastPos.page); };
    var fc = $('#favsCard'); if (fc) fc.onclick = function () { location.hash = '#/favs'; };
    var al = $('#adhkarTeaser'); if (al) al.onclick = function () { location.hash = '#/adhkar-day'; };
    var bc = $('#btnCardClose'); if (bc) bc.onclick = function () { $('#cardSheet').hidden = true; };
    var bs = $('#btnCardShare'); if (bs) bs.onclick = shareCard;
    $$('#cardThemeSeg button').forEach(function (b) {
      b.onclick = function () {
        settings.cardTheme = b.getAttribute('data-card-theme'); saveSettings();
        $$('#cardThemeSeg button').forEach(function (x) { x.classList.toggle('active', x === b); });
        renderCardPreview();
      };
    });
    /* رقم الآية في المصحف = اختصار صانع المقاطع */
    if ($('#mushafStage')) $('#mushafStage').addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('.end') : null;
      if (!el) return;
      e.stopPropagation();
      openClip(el.getAttribute('data-a'));
    });
    $('#floatExit').onclick = function () { applyImmersive(false); };
    $('#btnPrevPage').onclick = function () { goPage(-1); };
    $('#btnNextPage').onclick = function () { goPage(1); };
    $('#btnPlay').onclick = toggleAudio;
    var jp = $('#juzPickCard'); if (jp) jp.onclick = openJuzSheet;
    $('#btnJuzToday').onclick = function () {
      settings.manualJuz = null;
      saveSettings();
      $('#juzSheet').hidden = true;
      renderHome();
      toast('رجعت لورد النهاردة');
    };
    $('#juzSheet').addEventListener('click', function (e) { if (e.target === $('#juzSheet')) $('#juzSheet').hidden = true; });
    var spB = $('#btnSpeed'); if (spB) spB.onclick = function () { renderSpeedGrid(); $('#speedSheet').hidden = false; };
    /* ---- ورقة الصوت: القارئ / السرعة / التكرار / أوفلاين ---- */
    function renderAudioSheet() {
      var list = $('#reciterList');
      if (list) {
        list.innerHTML = '';
        RECITERS.forEach(function (r) {
          var b = document.createElement('button');
          b.className = 'opt-row' + (r.folder === reciterFolder() ? ' on' : '');
          b.setAttribute('data-folder', r.folder);
          b.innerHTML = '<span>' + r.name
            + (r.folder64 ? '' : ' <small style="opacity:.6;font-size:11px">· أوفلاين ١٢٨ (أغلى في المساحة)</small>')
            + (r.qc ? '' : ' <small style="opacity:.6;font-size:11px">· بدون توقيت كلمات (مفيش تظليل كلمة بكلمة)</small>')
            + '</span><span class="tick">\u2713</span>';
          b.onclick = function () {
            settings.reciter = r.folder; settings.reciterPicked = true; saveSettings();
            var lbl = $('#playerReciter'); if (lbl) lbl.textContent = r.name;
            renderAudioSheet();
            if (R.playing) playCurrent();
            toast('القارئ: ' + r.name);
          };
          list.appendChild(b);
        });
      }
      $$('#rateSeg button').forEach(function (b) {
        b.classList.toggle('active', +b.getAttribute('data-rate') === (+settings.playRate || 1));
        b.onclick = function () {
          settings.playRate = +b.getAttribute('data-rate'); saveSettings();
          try { audio.playbackRate = settings.playRate; } catch (e) {}
          renderAudioSheet();
        };
      });
      $$('#repSeg button').forEach(function (b) {
        b.classList.toggle('active', +b.getAttribute('data-rep') === (+settings.repeat || 1));
        b.onclick = function () {
          settings.repeat = +b.getAttribute('data-rep'); saveSettings();
          R.repLeft = settings.repeat || 1;
          renderAudioSheet();
        };
      });
      var sug = $('#dlSuggest');
      if (sug) sug.hidden = !(settings.reciterPicked && !reciterObj().folder64);
      var msg = $('#offlineMsg');
      if (msg) msg.textContent = navigator.onLine
        ? 'النت شغال — الصوت بيتحمّل عند الطلب آية آية، واللي اتسمع بيتخزن لوحده.'
        : 'النت مقطوع — الصوت متاح أوفلاين للآيات اللي اتخزنت بس. نزّل الجزء وانت على النت.';
    }
    var AUDIO_IDX_KEY = 'ward.audioIdx.v1';
    function audioIdx() { return readJSON(AUDIO_IDX_KEY, {}) || {}; }
    function saveAudioIdx(ix) { writeJSON(AUDIO_IDX_KEY, ix); }
    function audioCapMB() { return +settings.audioCapMB || 200; }
    function idxMB(ix) { return (window.WardLogic ? WardLogic.sumBytes(Object.keys(ix).map(function (k) { return ix[k]; })) : 0) / 1048576; }
    function mediaCaches() {
      return caches.keys().then(function (ks) {
        return Promise.all(ks.filter(function (k) { return /-media$/.test(k); }).map(function (k) { return caches.open(k); }));
      });
    }
    function deleteUrls(urls) {
      return mediaCaches().then(function (cs) {
        return Promise.all(urls.map(function (u) {
          return Promise.all(cs.map(function (c) { return c.delete(u); }));
        }));
      });
    }
    function storageNote(extra) {
      var el = $('#dlNote');
      if (!el) return;
      var ix = audioIdx();
      el.textContent = (extra ? extra + ' · ' : '') + 'التخزين: ' + arNum(idxMB(ix).toFixed(1)) + ' من ' + arNum(audioCapMB()) + ' ميجا';
    }
    function openAudioSheet() {
      renderAudioSheet();
      var sh = $('#audioSheet'); if (sh) sh.hidden = false;
      storageNote();
    }
    function clearAudio() {
      var ix = audioIdx();
      caches.keys().then(function (ks) {
        return Promise.all(ks.filter(function (k) { return /-media$/.test(k); }).map(function (k) { return caches.delete(k); }));
      }).then(function () {
        saveAudioIdx({});
        if ($('#dlBar')) $('#dlBar').style.width = '0%';
        storageNote('اتمسح الصوت المحمّل كله');
        toast('اتمسح الصوت المحمّل');
      });
    }
    function downloadJuz(forceKey) {
      if (!R.ayahs || !R.ayahs.length) { toast('افتح نصيب الأول'); return; }
      if (!navigator.onLine) { toast('محتاج نت عشان التنزيل'); return; }
      var btn = $('#btnDlJuz'), bar = $('#dlBar');
      if (btn && btn.disabled) return;
      var urls = R.ayahs.map(offlineUrl);
      var conn = navigator.connection || {};
      var slow = conn.saveData || /(^|-)2g$|(^|-)3g$/.test(conn.effectiveType || '');
      var estMB = Math.round(urls.length * (offlineFolder().indexOf('64') >= 0 ? 0.28 : 0.45));
      if (slow) {
        var okGo = window.confirm('ده هينزّل حوالي ' + arNum(estMB) + ' ميجا على بياناتك (' + (conn.effectiveType || 'شبكة بطيئة') + '). تكمل؟');
        if (!okGo) { toast('اتلغى التنزيل'); return; }
      }
      var i = 0, ok = 0, fail = 0, bytes = 0;
      btn.disabled = true;
      function step() {
        if (i >= urls.length) {
          var ix = audioIdx();
          var key = forceKey || ('j' + (R.juz || juzForDate(activeWard().date)));
          ix[key] = { at: Date.now(), bytes: bytes, urls: urls };
          var plan = WardLogic.evictPlan(Object.keys(ix).map(function (k) { return { key: k, bytes: ix[k].bytes, at: ix[k].at }; }), audioCapMB() * 1048576, 0);
          var gone = plan.filter(function (k) { return k !== key; });
          var chain = Promise.resolve();
          gone.forEach(function (k) {
            var rec = ix[k];
            chain = chain.then(function () { return rec ? deleteUrls(rec.urls || []) : null; });
            delete ix[k];
          });
          chain.then(function () {
            saveAudioIdx(ix);
            btn.disabled = false;
            if (bar) bar.style.width = '100%';
            var over = (bytes / 1048576) > audioCapMB();
            var msg = 'خلص: ' + arNum(ok) + ' آية · ' + arNum((bytes / 1048576).toFixed(1)) + ' ميجا' + (fail ? ' · ' + arNum(fail) + ' فشلت' : '') + (gone.length ? ' · اتمسح ' + arNum(gone.length) + ' جزء قديم' : '') + (over ? ' · الجزء ده لوحده أكبر من السقف' : '');
            storageNote(msg);
          });
          return;
        }
        var url = urls[i];
        fetch(url).then(function (r) {
          if (r.ok) { ok++; var cl = +r.headers.get('content-length'); if (cl > 0) bytes += cl; }
          else fail++;
        }).catch(function () { fail++; }).then(function () {
          i++;
          if (bar) bar.style.width = Math.round(i / urls.length * 100) + '%';
          var note = $('#dlNote');
          if (note) note.textContent = 'بيحمّل ' + arNum(i) + ' من ' + arNum(urls.length);
          step();
        });
      }
      step();
    }
    var prEl = $('#playerReciter');
    if (prEl) { prEl.textContent = reciterName(); prEl.style.cursor = 'pointer'; prEl.onclick = openAudioSheet; }
    var dlBtn = $('#btnDlJuz'); if (dlBtn) dlBtn.onclick = downloadJuz;
    var clrBtn = $('#btnClearAudio'); if (clrBtn) clrBtn.onclick = clearAudio;
    window.__wardSetAudioCap = function (mb) { settings.audioCapMB = +mb; storageNote(); return settings.audioCapMB; };
    window.__wardPaintAyah = function (k) { paintAyah(k); };
    window.__wardAudioIdx = function () { return audioIdx(); };
    window.__wardDownloadJuz = function (k) { return downloadJuz(k); };
    var ob = $('#openBackup'); if (ob) ob.onclick = function () { $('#backupSheet').hidden = false; };
    var ot = $('#openTimes'); if (ot) ot.onclick = function () { $('#timesSheet').hidden = false; };
    document.querySelectorAll('[data-close-sub]').forEach(function (b) {
      b.onclick = function () { var sh = b.closest('.sheet'); if (sh) sh.hidden = true; };
    });
    document.querySelectorAll('#backupSheet,#timesSheet').forEach(function (sh) {
      sh.addEventListener('click', function (e) { if (e.target === sh) sh.hidden = true; });
    });
    var bandResizeT = null;
    window.addEventListener('resize', function () {
      clearTimeout(bandResizeT);
      bandResizeT = setTimeout(function () {
        if (R.ayahs && R.ayahs.length && R.qi != null && R.qi >= 0) paintAyah(R.ayahs[R.qi]);
      }, 180);
    });
    var micBtn = $('#btnMic'); if (micBtn) micBtn.onclick = toggleMic;
    window.__wardAudioState = function () { return { t: +(audio.currentTime || 0).toFixed(2), paused: audio.paused, dur: +(audio.duration || 0).toFixed(1), src: (audio.currentSrc || '').slice(-38) }; };
    window.__wardSegs = function (k) { var v = SEG[segKey(k)]; return v ? v.length : (v === null ? 'none' : 'pending'); };
    window.__wardSegAt = function (k, ms) { var v = SEG[segKey(k)]; if (!v) return null; var idx = 0; for (var i = 0; i < v.length; i++) { if (ms >= v[i][2]) idx = v[i][0]; else break; } return idx; };
    window.__wardAsrTest = function (startSec, durSec) {
      ASR.on = true;
      if (!ASR.session) ASR.session = 'qa' + Date.now().toString(36);
      var url = 'https://everyayah.com/data/Minshawy_Murattal_128kbps/004024.mp3';
      return fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (ab) {
        var C = window.AudioContext || window.webkitAudioContext;
        var ctx = new C({ sampleRate: 16000 });
        return ctx.decodeAudioData(ab).then(function (buf) {
          var sr = buf.sampleRate, off = Math.floor(startSec * sr), n = Math.floor(durSec * sr);
          var data = buf.getChannelData(0).slice(off, off + n);
          ASR.buf.push(data);
          asrSend();
          return { pushed: data.length };
        });
      });
    };
    window.__wardMicFeed = function (t) { micFeed(t); };
    window.__wardMicSupported = function () { return !!micSR(); };
    var navBtn = $('#btnNav'); if (navBtn) navBtn.onclick = openNavSheet;
    $$('#navTabs .nav-tab').forEach(function (b) {
      b.onclick = function () { paintNavTab(b.getAttribute('data-nt')); };
    });
    var navCloseBtn = $('#navClose'); if (navCloseBtn) navCloseBtn.onclick = function () { $('#navSheet').hidden = true; };
    var navSheetEl = $('#navSheet');
    if (navSheetEl) navSheetEl.onclick = function (e) { if (e.target === navSheetEl) navSheetEl.hidden = true; };
    var navQ = $('#navSurahQ'); if (navQ) navQ.oninput = function () { renderNavSurah(this.value); };
    var navPageGoBtn = $('#navPageGo'); if (navPageGoBtn) navPageGoBtn.onclick = function () { navGoPage($('#navPageNum').value); };
    var navPageNumEl = $('#navPageNum');
    if (navPageNumEl) navPageNumEl.onkeydown = function (e) { if (e.key === 'Enter') navGoPage(this.value); };
    var moreBtn = $('#btnMore');
    if (moreBtn) moreBtn.onclick = function () {
      var sh = $('#readerMoreSheet'); if (sh) sh.hidden = false;
      var st = $('#moreTransState'); if (st) st.textContent = settings.translate ? 'شغالة' : 'مقفولة';
    };
    var moreClose = $('#moreClose'); if (moreClose) moreClose.onclick = function () { $('#readerMoreSheet').hidden = true; };
    var moreSheet = $('#readerMoreSheet');
    if (moreSheet) moreSheet.onclick = function (e) { if (e.target === moreSheet) moreSheet.hidden = true; };
    var mfm = $('#moreFontMinus'); if (mfm) mfm.onclick = function (e) { e.stopPropagation(); var b = $('#btnFontMinus'); if (b) b.click(); };
    var mfp = $('#moreFontPlus'); if (mfp) mfp.onclick = function (e) { e.stopPropagation(); var b = $('#btnFontPlus'); if (b) b.click(); };
    document.querySelectorAll('#moreList .opt-row').forEach(function (row) {
      row.onclick = function () {
        var k = row.getAttribute('data-more');
        var sh = $('#readerMoreSheet'); if (sh) sh.hidden = true;
        if (k === 'audio') openAudioSheet();
        else if (k === 'trans') toggleTranslate();
        else if (k === 'modes') { var b = $('#btnModes'); if (b) b.click(); }
        else if (k === 'export') { var b2 = $('#btnExport'); if (b2) b2.click(); }
        else if (k === 'juz') openJuzSheet();
        else if (k === 'quick') { location.hash = '#/quick'; }
        else if (k === 'lock') { var bl = $('#btnLock'); if (bl) bl.click(); }
        else if (k === 'full') { var bf = $('#btnFull'); if (bf) bf.click(); }
      };
    });
    var trBtn = $('#btnTrans');
    if (trBtn) { trBtn.setAttribute('aria-pressed', settings.translate ? 'true' : 'false'); trBtn.onclick = toggleTranslate; }
    var srcEl = $('#trSrc');
    if (srcEl) { srcEl.style.cursor = 'pointer'; srcEl.onclick = function () { location.hash = '#/sources'; }; }
    var fnT = $('#trFnToggle');
    if (fnT) fnT.onclick = function () { var f = $('#trFn'); if (!f) return; f.hidden = !f.hidden; fnT.textContent = f.hidden ? 'الحواشي' : 'اقفل الحواشي'; };
    window.__wardTrans = function (key) { settings.translate = true; return new Promise(function (res) { renderTranslation(key); setTimeout(function () { res({ text: ($('#trText')||{}).textContent, fn: ($('#trFn')||{}).textContent, src: ($('#trSrc')||{}).textContent }); }, 1200); }); };
    var closeBtn = $('#audioClose'); if (closeBtn) closeBtn.onclick = function () { $('#audioSheet').hidden = true; };
    var sugBtn = $('#btnSuggest64');
    if (sugBtn) sugBtn.onclick = function () {
      settings.reciter = 'Husary_128kbps'; settings.reciterPicked = true; saveSettings();
      var lbl = $('#playerReciter'); if (lbl) lbl.textContent = reciterName();
      renderAudioSheet(); storageNote('اتغير القارئ للحصري — أوفلاين ٦٤');
      toast('القارئ: الحصري');
    };
    var shEl = $('#audioSheet'); if (shEl) shEl.onclick = function (e) { if (e.target === shEl) shEl.hidden = true; };

    $('#btnCloseSpeed').onclick = function () { $('#speedSheet').hidden = true; };
    $('#speedSheet').addEventListener('click', function (e) { if (e.target === $('#speedSheet')) $('#speedSheet').hidden = true; });
    paintSpeedLabel();
    $('#btnExport').onclick = exportPage;
    $('#btnModes').onclick = openModeSheet;
    $('#btnCloseModeSheet').onclick = function () { $('#modeSheet').hidden = true; };
    $('#modeSheet').addEventListener('click', function (e) { if (e.target === $('#modeSheet')) $('#modeSheet').hidden = true; });
    $$('#modeList button').forEach(function (b) {
      b.onclick = function () { applyReadMode(b.getAttribute('data-mode')); $('#modeSheet').hidden = true; };
    });
    var rdr = $('#reader');
    if (rdr) rdr.addEventListener('pointerdown', function (e) {
      if (!rdr.classList.contains('immersive')) return;
      if (e.target && e.target.closest && e.target.closest('#readerFloat')) return;
      floatShow(3000);
    }, true);
    $('#mushafStage').addEventListener('click', onWordTap);
    $('#btnLock').onclick = function () {
      if (suppressLockClick || R.locked) return;
      enterLock();
    };
    $('#btnDone').onclick = function () {
      var key = dayKeyOf(R.day || new Date());
      var d = dayLog(key);
      var id = R.juz + ':' + R.portion;
      if (d.done.indexOf(id) < 0) d.done.push(id);
      saveLog();
      exitLock();
      closeReader();
      toast('تمّ نصيب ' + PRAYERS[R.portion].name + ' — تقبّل الله', 2800);
    };

    $$('#statsTabs button').forEach(function (b) {
      b.onclick = function () {
        statsTab = b.getAttribute('data-tab');
        $$('#statsTabs button').forEach(function (x) { x.classList.toggle('active', x === b); });
        renderStats();
      };
    });
    $$('#statsRanges button').forEach(function (b) {
      b.onclick = function () {
        statsRange = +b.getAttribute('data-range');
        $$('#statsRanges button').forEach(function (x) { x.classList.toggle('active', x === b); });
        renderStats();
      };
    });

    /* swipe + keyboard on the mushaf */
    var wrap = $('#mushafWrap'), sx = 0, sy = 0, tracking = false;
    var returnBtn = $('#returnToAyah');
    if (returnBtn) returnBtn.onclick = function () {
      lastManualScrollAt = 0;
      showReturnToAyah(false);
      scrollAyahIntoView(R.ayahs && R.ayahs[R.qi]);
    };
    var observedScrollTop = wrap.scrollTop;
    function markScrollIntent() { manualScrollIntentUntil = Date.now() + 1200; }
    wrap.addEventListener('wheel', markScrollIntent, { passive: true });
    wrap.addEventListener('touchmove', markScrollIntent, { passive: true });
    wrap.addEventListener('pointerdown', function (e) {
      var r = wrap.getBoundingClientRect();
      if (e.clientX <= r.left + 18 || e.clientX >= r.right - 18) markScrollIntent();
    }, { passive: true });
    wrap.addEventListener('scroll', function () {
      var nowTop = wrap.scrollTop;
      if (Math.abs(nowTop - observedScrollTop) > 1 && Date.now() <= manualScrollIntentUntil) {
        lastManualScrollAt = Date.now();
        if ((R.playing || WM.running) && !isAyahVisible(R.ayahs && R.ayahs[R.qi])) showReturnToAyah(true);
      }
      observedScrollTop = nowTop;
    }, { passive: true });
    wrap.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; tracking = true;
    }, { passive: true });
    var lastTouchTs = 0;
    wrap.addEventListener('touchend', function (e) {
      if (!tracking) return;
      tracking = false;
      lastTouchTs = Date.now();
      if (e.target && e.target.closest && e.target.closest('.end')) return; /* رقم الآية: كليب */
      var dx = e.changedTouches[0].clientX - sx;
      var dy = e.changedTouches[0].clientY - sy;
      var adx = Math.abs(dx), ady = Math.abs(dy);
      if (isScrollLayout()) return; /* تمرير حر: السحب ملك للمتصفح، مفيش تقليب صفحات */
      if (adx > 45 && adx > ady * 1.4) {
        if (dx < 0) goPage(1); else goPage(-1);
        return;
      }
      var imm = $('#reader').classList.contains('immersive');
      if (imm && ady > 70 && ady > adx * 1.4 && readMode() !== 'follow') {
        applyImmersive(false);
        return;
      }
      if (imm && adx < 16 && ady < 16) floatToggle();
    }, { passive: true });
    wrap.addEventListener('click', function () {
      if (Date.now() - lastTouchTs < 600) return;
      if (!$('#reader').classList.contains('immersive')) return;
      floatToggle();
    });
    document.addEventListener('keydown', function (e) {
      if ($('#reader').hidden) return;
      if (e.key === 'ArrowLeft') goPage(1);
      if (e.key === 'ArrowRight') goPage(-1);
      if (e.key === ' ') { e.preventDefault(); toggleAudio(); }
    });

    window.addEventListener('popstate', function () {
      if (R.locked) {
        history.pushState({ wardLock: 1 }, '');
        toast('كمّل وردك الأول 🤍');
      }
    });
    window.addEventListener('hashchange', route);
  }


  /* ---------------- save the current page as an image ---------------- */
  function currentPageEl() {
    var pages = $$('#mushafStage .page:not(.gone)');
    if (!pages.length) return null;
    var k = R.ayahs[R.qi];
    if (k) {
      for (var i = 0; i < pages.length; i++) {
        if ($('.w[data-a="' + k + '"]', pages[i])) return pages[i];
      }
    }
    return pages[0];
  }

  var CSS_CACHE = null;
  function getCssText() {
    if (CSS_CACHE) return Promise.resolve(CSS_CACHE);
    return fetch('assets/app.css').then(function (r) { return r.text(); }).then(function (t) {
      CSS_CACHE = t;
      return t;
    }).catch(function () { return ''; });
  }

  function pageToSvgUrl(pageEl, cssText, w, h) {
    var clone = pageEl.cloneNode(true);
    clone.style.position = 'absolute';
    clone.style.inset = '0';
    clone.style.width = w + 'px';
    clone.style.height = h + 'px';
    clone.style.margin = '0';
    var inner = new XMLSerializer().serializeToString(clone);
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">' +
        '<foreignObject width="100%" height="100%">' +
          '<div xmlns="http://www.w3.org/1999/xhtml" style="width:' + w + 'px;height:' + h + 'px;position:relative;direction:rtl;background:#FFFDF6">' +
            '<style>' + cssText + '</style>' +
            inner +
          '</div>' +
        '</foreignObject>' +
      '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function drawPageToCanvas(pageEl) {
    var r = pageEl.getBoundingClientRect();
    var w = Math.round(r.width), h = Math.round(r.height), scale = 2;
    var cv = document.createElement('canvas');
    cv.width = w * scale;
    cv.height = h * scale;
    var ctx = cv.getContext('2d');
    return getCssText().then(function (css) {
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () {
          try {
            ctx.fillStyle = '#FFFDF6';
            ctx.fillRect(0, 0, cv.width, cv.height);
            ctx.drawImage(img, 0, 0, cv.width, cv.height);
            resolve(cv);
          } catch (e) { reject(e); }
        };
        img.onerror = function () { reject(new Error('svg load')); };
        img.src = pageToSvgUrl(pageEl, css, w, h);
      });
    });
  }

  function downloadBlob(blob, name, msg) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
    toast(msg || 'الصفحة اتحفظت في التنزيلات');
  }

  function exportPage() {
    var pageEl = currentPageEl();
    var pg = R.pages[R.idx];
    if (!pageEl || !pg) { toast('مفيش صفحة مفتوحة'); return; }
    var name = 'ward-juz' + pad(R.juz, 2) + '-page' + pg.p + '.png';
    var finish = function (blob) {
      if (!blob) { toast('تعذّر تجهيز الصورة'); return; }
      var file = null;
      try { file = new File([blob], name, { type: 'image/png' }); } catch (e) {}
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'صفحة ' + arNum(pg.p) }).catch(function () { downloadBlob(blob, name); });
        return;
      }
      downloadBlob(blob, name);
    };
    drawPageToCanvas(pageEl).then(function (cv) {
      if (cv.toBlob) cv.toBlob(finish, 'image/png');
      else finish(null);
    }).catch(function () { toast('تعذّر تجهيز الصورة'); });
  }

  /* ---------------- entry pages (/ward, /adhkar) ---------------- */
  function applyEntry() {
    var entry = document.body.getAttribute('data-entry');
    if (!entry) return;
    var h = location.hash || '';
    if (entry === 'adhkar') {
      if (!h || h === '#/home') location.hash = '#/adhkar';
      return;
    }
    if (entry === 'ward') {
      if (h && h !== '#/home') return;
      var w = activeWard();
      var j = juzForDate(w.date);
      var key = dayKeyOf(w.date);
      var idx = nextUnfinished(j, w.times, key, w.date);
      if (idx < 0) {
        var openIdx = -1;
        for (var i = 0; i < 5; i++) if (portionUnlocked(i, w.times, w.date)) openIdx = i;
        idx = openIdx >= 0 ? openIdx : -1;
      }
      if (idx >= 0) openReader(j, idx, w.date, { autoEntry: true });
      else renderHome();
    }
  }

  /* ---------------- boot ---------------- */
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
      setTimeout(function () { try { reg.update(); } catch (e) {} }, 5000);
      var w = activeWard();
      var j = juzForDate(w.date);
      var urls = ['data/juz/' + pad(j, 2) + '.json'];
      urls.push('img/ward-' + pad(((j - 1) % 10) + 1, 2) + '.jpg');
      var send = function () {
        var sw = navigator.serviceWorker.controller || (reg && reg.active);
        if (sw) sw.postMessage({ type: 'prefetch-juz', urls: urls });
      };
      if (navigator.serviceWorker.controller) send();
      else navigator.serviceWorker.addEventListener('controllerchange', send, { once: true });
    }).catch(function () {});
  }

  function watchGsi() {
    var fire = function () {
      if (!$('#view-stats') || $('#view-stats').hidden) return;
      renderAccount(); renderLeaderboard();
    };
    var tries = 0;
    var tick = setInterval(function () {
      tries++;
      if (window.google && google.accounts && google.accounts.id) { clearInterval(tick); fire(); return; }
      if (tries > 20) clearInterval(tick);
    }, 400);
  }

  function boot() {
    bind();
    watchGsi();
    registerSW();
    loadIndex().then(function () {
      /* خريطة آية→صفحة لازم تكون جاهزة قبل أول رسم — وإلا الأرقام بتظهر غلط لحظة وتتصحح بعدها */
      return Promise.all([loadAdhkar(), loadQuarters(), loadPageMap()]);
    }).then(function () {
      /* لينك يوم متشارك: ?d=YYYY-MM-DD أو ?day=15 */
      var pd = dayParamDate();
      if (pd) { location.hash = '#/day/' + dayKeyOf(pd); }
      route();
      applyEntry();
      try { tickNotifs(activeWard()); } catch (e) {}
      setInterval(function () { try { tickNotifs(activeWard()); } catch (e) {} }, 60000);
      if (urlParam('qa')) {
        window.__wardNotifyTick = function () { return tickNotifs(activeWard()); };
        window.__wardSetNow = function (m) { Prayer.nowMinutes = function () { return m; }; };
        window.__wardResetNotified = function () { settings.notified = { day: dayKeyOf(new Date()), ids: [] }; saveSettings(); };
        window.__wardNotified = function () { return settings.notified; };
        window.__wardOpenAt = function (k, pg) { openAtAyah(k, pg); };
        window.__wardJuzOf = function (k) { return juzOfAyah(k); };
        window.__wardPortionOf = function (k) { return portionOfAyah(k); };
        window.__wardReaderState = function () { return { idx: R.idx, juz: R.juz, portion: R.portion, pages: (R.pages || []).map(function (x) { return x.p; }), range: R.range }; };
      }
    }).catch(function (err) {
      console.error(err);
      toast('تعذّر تحميل بيانات المصحف — راجع النت');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
/* ===== owner fix 2026-12-16: font size, pace timer, tap-to-ayah ===== */
(function () {
  function fsVal() { var v = parseFloat(localStorage.getItem('wardFont') || '1'); return (v && v > 0.5) ? v : 1; }
  function applyFs(v) {
    v = Math.max(0.85, Math.min(1.6, Math.round(v * 100) / 100));
    try { localStorage.setItem('wardFont', String(v)); } catch (e) {}
    document.documentElement.style.setProperty('--ward-fs', v);
  }
  try { document.documentElement.style.setProperty('--ward-fs', fsVal()); } catch (e) {}
  // Wire the TWO existing font buttons (#btnFontMinus / #btnFontPlus) directly — no duplicate buttons.
  var d = document.getElementById('btnFontMinus'), u = document.getElementById('btnFontPlus');
  if (d) d.addEventListener('click', function () { applyFs(fsVal() - 0.1); });
  if (u) u.addEventListener('click', function () { applyFs(fsVal() + 0.1); });
  var timer = null;
  function paceSec() { var v = parseInt(localStorage.getItem('paceSec') || '40', 10); return (v && v >= 10) ? v : 40; }
  function paceStop() {
    if (timer) { clearInterval(timer); timer = null; }
    var b = document.getElementById('btnPace'); if (b) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); }
  }
  function paceStart() {
    if (timer) return;
    timer = setInterval(function () {
      if (!R || !R.ayahs) return;
      if (R.qi + 1 < R.ayahs.length) { R.qi = R.qi + 1; highlightCurrent(); }
      else paceStop();
    }, paceSec() * 1000);
    var b = document.getElementById('btnPace'); if (b) { b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); }
  }
  var pb = document.getElementById('btnPace');
  if (pb) pb.addEventListener('click', function () { if (timer) paceStop(); else paceStart(); });
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var w = t.closest('.w[data-a], .end[data-a]');
    if (!w) return;
    var k = w.getAttribute('data-a');
    if (!k || !R || !R.ayahs) return;
    var j = R.ayahs.indexOf(k);
    if (j >= 0 && j !== R.qi) { R.qi = j; highlightCurrent(); }
  }, true);
})();

})();
