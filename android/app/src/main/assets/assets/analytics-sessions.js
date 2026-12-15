/* قياس مجهول للجلسات والشاشات — الورد اليومي / عالم حمزة
   ------------------------------------------------
   - مفيش كوكيز، مفيش localStorage، مفيش أسماء ولا إيميلات ولا حسابات.
   - معرّف الجلسة رقم عشوائي بيتولد في التاب وبيتمسح لما التاب يتقفل (sessionStorage).
   - بيتبعت: نوع الجهاز والمتصفح والنظام (تصنيف عام)، اسم الشاشة، مدة البقاء عليها.
   - لو الخدمة وقعت أو الشبكة قطعت: كل حاجة بتفشل في صمت ومفيش أي تأثير على التطبيق.
   - السكربت مش بيلمس الـDOM ومش بيوقف أي حاجة، ومش بيرمي أخطاء للصفحة.

   الاستخدام (سطرين قبل </body>):
     <script>window.APP_ANALYTICS={app:"ward",url:"https://xxxx.supabase.co",key:"sb_publishable_..."};</script>
     <script src="assets/analytics-sessions.js?v=1" defer></script>

   اختياري: window.Analytics.screen('اسم-شاشة') لتسجيل شاشة مش موجودة في الـhash،
   وwindow.Analytics.content('surah','2') لتسجيل محتوى اتفتح (سورة/حلقة/درس).
*/
(function () {
  'use strict';

  var CFG = window.APP_ANALYTICS || {};
  var APP = CFG.app;
  var BASE = CFG.url;
  var KEY = CFG.key;
  if (!APP || !BASE || !KEY) return;
  if (window.__anSessions) return;
  window.__anSessions = true;

  var TABLE = BASE.replace(/\/+$/, '') + '/rest/v1/app_events';
  /* وسم المنشور اللي جاب الزيارة (اختياري): ?src=fb_page_2026-12-13_1 — وسم بس، مفيش أي بيانات شخصية */
  /* وسم المصدر: src هو العقد، و ref مقبول كاسم بديل (نفس المعنى) */
  var SRC = (function () {
    try {
      var q = location.search || '';
      var m = /[?&]src=([A-Za-z0-9_.:-]{1,64})/.exec(q) || /[?&]ref=([A-Za-z0-9_.:-]{1,64})/.exec(q);
      return m ? m[1] : null;
    } catch (e) { return null; }
  })();
  var SID_KEY = 'an_sid';
  var IDLE_MS = 30 * 60 * 1000;   /* جلسة جديدة لو التاب قعد ساكت نص ساعة */
  var BEAT_MS = 60 * 1000;        /* نبضة كل دقيقة عشان نعرف الجلسة لسه مفتوحة */
  var TICK_MS = 2000;             /* متابعة تغيير الشاشة */
  var MAX_DWELL = 24 * 60 * 60 * 1000;

  /* ---------- جهاز ومتصفح ونظام (تصنيف عام، مش بصمة) ---------- */
  var UA = String(navigator.userAgent || '');
  var DEVICE = /iPad|Tablet|PlayBook|Silk/i.test(UA) || (/Android/i.test(UA) && !/Mobile/i.test(UA))
    ? 'tablet'
    : (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(UA) ? 'mobile' : 'desktop');
  var OS = /iPhone|iPad|iPod/i.test(UA) ? 'ios'
    : (/Android/i.test(UA) ? 'android'
      : (/Windows/i.test(UA) ? 'windows'
        : (/Mac OS X|Macintosh/i.test(UA) ? 'macos'
          : (/CrOS/i.test(UA) ? 'chromeos' : (/Linux/i.test(UA) ? 'linux' : 'other')))));
  var BROWSER = /Edg\//i.test(UA) ? 'edge'
    : (/OPR\/|Opera/i.test(UA) ? 'opera'
      : (/SamsungBrowser/i.test(UA) ? 'samsung'
        : (/Firefox\/|FxiOS/i.test(UA) ? 'firefox'
          : (/CriOS|Chrome\//i.test(UA) ? 'chrome'
            : (/Safari\//i.test(UA) ? 'safari' : 'other')))));

  /* ---------- الجلسة ---------- */
  function uuid() {
    try {
      if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    } catch (e) {}
    var b = new Uint8Array(16);
    try {
      (window.crypto || window.msCrypto).getRandomValues(b);
    } catch (e) {
      for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    }
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = [];
    for (var j = 0; j < 16; j++) h.push((b[j] + 0x100).toString(16).slice(1));
    return h.slice(0, 4).join('') + '-' + h.slice(4, 6).join('') + '-' + h.slice(6, 8).join('') +
      '-' + h.slice(8, 10).join('') + '-' + h.slice(10).join('');
  }

  var SID = null;
  function readSid() {
    try {
      var raw = sessionStorage.getItem(SID_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.id || !o.t) return null;
      if (Date.now() - o.t > IDLE_MS) return null;
      return o.id;
    } catch (e) { return null; }
  }
  function writeSid(id) {
    try { sessionStorage.setItem(SID_KEY, JSON.stringify({ id: id, t: Date.now() })); } catch (e) {}
  }
  function touchSid() {
    if (!SID) return;
    try { sessionStorage.setItem(SID_KEY, JSON.stringify({ id: SID, t: Date.now() })); } catch (e) {}
  }

  /* ---------- إرسال ---------- */
  var QA = false;
  try {
    QA = /[?&]qa=1\b/.test(location.search) || sessionStorage.getItem('an_qa') === '1';
    if (/[?&]qa=1\b/.test(location.search)) sessionStorage.setItem('an_qa', '1');
  } catch (e) {}

  function payload(o) {
    var row = { sid: SID, app: APP, kind: o.kind, at: new Date().toISOString() };
    if (o.screen) row.screen = String(o.screen).slice(0, 64);
    if (typeof o.dwell_ms === 'number') row.dwell_ms = Math.max(0, Math.min(MAX_DWELL, Math.round(o.dwell_ms)));
    if (o.kind === 'start') {
      row.device = DEVICE; row.browser = BROWSER; row.os = OS;
      if (QA) row.qa = true;
    }
    if (QA) row.qa = true;
    if (SRC) row.src = SRC;
    return JSON.stringify([row]);
  }

  function send(o, urgent) {
    try {
      if (!SID) return;
      var data = payload(o);
      /* مفيش sendBeacon هنا بقصد: بترجع "تم" والسيرفر بيرفض الطلب في صمت،
         فآخر شاشة قبل ما الزائر يمشي كانت بتضيع. fetch + keepalive بيوصل. */
      var ctl = null, tmo = null;
      try {
        if (window.AbortController) { ctl = new AbortController(); tmo = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 6000); }
      } catch (e) {}
      fetch(TABLE, {
        method: 'POST',
        headers: {
          'apikey': KEY,
          'Authorization': 'Bearer ' + KEY,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        },
        body: data,
        mode: 'cors',
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        keepalive: true,
        signal: ctl ? ctl.signal : undefined
      }).then(function () { if (tmo) clearTimeout(tmo); }, function () { if (tmo) clearTimeout(tmo); });
    } catch (e) {}
  }

  /* ---------- اسم الشاشة من الـhash ---------- */
  function looksLikeDate(s) { return /^\d{4}-\d{2}-\d{2}/.test(s) || /^\d{1,2}-\d{1,2}-\d{4}$/.test(s); }
  function screenName() {
    var h = String(location.hash || '').replace(/^#\/?/, '').split('?')[0];
    var parts = h.split('/').filter(Boolean);
    if (!parts.length) return 'home';
    var out = [parts[0].slice(0, 24)];
    for (var i = 1; i < parts.length && out.length < 2; i++) {
      if (looksLikeDate(parts[i])) continue;
      out.push(parts[i].slice(0, 24));
    }
    return out.join('/');
  }

  /* ---------- تتبع الشاشة والمدة ---------- */
  var current = null;
  /* الشاشة بتتسجل لحظة فتحها في صف لوحده، والمدة بتتبعت في صف تاني عند الخروج.
     كده لو آخر إرسال ضاع (قفل التاب)، الشاشة نفسها مش بتضيع — أسوأ حالة إن مدة آخر شاشة تبقى ناقصة. */
  function flushPending(urgent) {
    if (!current) return;
    var ms = Date.now() - current.t;
    var s = current.screen;
    current = null;
    if (ms < 0) ms = 0;
    send({ kind: 'screen_end', screen: s, dwell_ms: ms }, !!urgent);
  }
  function enter(force) {
    var s = screenName();
    if (current && current.screen === s) return;
    flushPending(false);
    current = { screen: s, t: Date.now() };
    send({ kind: 'screen', screen: s });
  }

  /* ---------- بدء ---------- */
  function start() {
    var existing = readSid();
    SID = existing || uuid();
    writeSid(SID);
    if (!existing) send({ kind: 'start', screen: screenName() });
    enter(true);
    beat();
  }

  var beatTimer = null;
  function beat() {
    if (beatTimer) return;
    beatTimer = setInterval(function () {
      try {
        if (document.visibilityState === 'hidden') return;
        touchSid();
        send({ kind: 'beat' });
      } catch (e) {}
    }, BEAT_MS);
  }
  function stopBeat() {
    if (beatTimer) { clearInterval(beatTimer); beatTimer = null; }
  }

  /* ---------- أحداث الصفحة ---------- */
  function onHidden() {
    try { flushPending(true); } catch (e) {}
    stopBeat();
  }
  function onVisible() {
    try {
      touchSid();
      enter(true);
      beat();
      send({ kind: 'beat' });
    } catch (e) {}
  }
  var ended = false;
  function onExit() {
    try {
      flushPending(true);
      if (!ended) { ended = true; send({ kind: 'end' }, true); }
    } catch (e) {}
  }

  /* ---------- API للتطبيق (اختياري) ---------- */
  window.Analytics = {
    screen: function (name) {
      try {
        if (!name) return;
        flushPending(false);
        current = { screen: String(name).slice(0, 64), t: Date.now() };
        send({ kind: 'screen', screen: current.screen });
      } catch (e) {}
    },
    content: function (type, id) {
      try {
        if (!type) return;
        var label = String(type) + (id ? ':' + String(id).slice(0, 40) : '');
        flushPending(false);
        current = { screen: label.slice(0, 64), t: Date.now() };
        send({ kind: 'screen', screen: current.screen });
      } catch (e) {}
    },
    session: function () { return SID; }
  };

  /* ---------- تشغيل ---------- */
  try {
    start();
    window.addEventListener('hashchange', function () { try { enter(false); } catch (e) {} });
    setInterval(function () { try { enter(false); } catch (e) {} }, TICK_MS);
    document.addEventListener('visibilitychange', function () {
      try { (document.visibilityState === 'hidden' ? onHidden : onVisible)(); } catch (e) {}
    });
    window.addEventListener('pagehide', onExit);
    window.addEventListener('beforeunload', onExit);
    window.addEventListener('pageshow', function (ev) {
      try { if (ev && ev.persisted) { ended = false; onVisible(); } } catch (e) {}
    });
  } catch (e) {}
})();
