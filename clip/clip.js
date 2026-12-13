/* الورد اليومي — صانع مقاطع القرآن: توصيل الواجهة بمحرّك الرسم (clip/player.js).
   النص القرآني من ملفات الأجزاء بتاعة التطبيق نفسه (data/juz/NN.json) — نفس النص اللي في القارئ،
   والتلاوة من everyayah.com بصوت القارئ الحقيقي، والخط Amiri Quran. */
(function () {
  var MAX_AYAHS = 10;
  var DEFAULT_RECITER = 'Minshawy_Murattal_128kbps'; /* نفس قارئ الورد اليومي */

  var els = {
    surah: document.getElementById('surahSelect'),
    from: document.getElementById('ayahFrom'),
    to: document.getElementById('ayahTo'),
    reciter: document.getElementById('reciterSelect'),
    themes: document.getElementById('themePicker'),
    preview: document.getElementById('previewBtn'),
    exportBtn: document.getElementById('exportBtn'),
    stop: document.getElementById('stopBtn'),
    status: document.getElementById('statusLine'),
    canvas: document.getElementById('stage'),
    resultVideo: document.getElementById('resultVideo'),
    resultBar: document.getElementById('resultBar'),
    download: document.getElementById('downloadLink'),
    newVideo: document.getElementById('newVideoBtn')
  };

  var params = new URLSearchParams(location.search);
  var INDEX = null, AYAH_JUZ = null, reciters = [];
  var juzCache = {}, textCache = {};
  var selectedTheme = VQ_THEMES[0];
  var player = null;
  var stillTimer = null;

  function setStatus(msg, cls) {
    els.status.textContent = msg;
    els.status.className = 'status' + (cls ? ' ' + cls : '');
  }

  function toAr(n) {
    return String(n).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; });
  }

  function pad(n, w) {
    var s = String(n);
    while (s.length < w) s = '0' + s;
    return s;
  }

  function getJSON(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(url + ' (' + r.status + ')');
      return r.json();
    });
  }

  /* ---------- نص الآيات من ملفات الأجزاء ---------- */

  function juzForAyah(s, a) {
    var segs = (AYAH_JUZ.surahs[String(s)] || []);
    var j = segs.length ? segs[0][1] : 1;
    for (var i = 0; i < segs.length; i++) if (a >= segs[i][0]) j = segs[i][1];
    return j;
  }

  function loadJuz(n) {
    if (!juzCache[n]) {
      juzCache[n] = getJSON('data/juz/' + pad(n, 2) + '.json').catch(function (e) {
        delete juzCache[n];
        throw e;
      });
    }
    return juzCache[n];
  }

  /* يجمع كلمات الآيات المطلوبة من صفحات الجزء (نفس التوكنز اللي القارئ بيعرضها) */
  function collect(data, want, out, seen) {
    var pages = (data.pages || []).slice().sort(function (a, b) { return a.p - b.p; });
    pages.forEach(function (pg) {
      if (seen[pg.p]) return; /* صفحة مشتركة بين جزئين تتحسب مرة واحدة */
      seen[pg.p] = 1;
      (pg.lines || []).forEach(function (l) {
        if (l.kind !== 'text') return;
        (l.tokens || []).forEach(function (t) {
          if (!t || t.e || !t.v || !want[t.v]) return;
          /* ۞ علامة ربع الحزب في المصحف — مش من نص الآية، بنشيلها من الكليب */
          var w = String(t.t).replace(/\u06DE/g, '').trim();
          if (w) (out[t.v] = out[t.v] || []).push(w);
        });
      });
    });
  }

  function ensureText(s, from, to) {
    var need = [], want = {}, k, a;
    for (a = from; a <= to; a++) {
      k = s + ':' + a;
      if (!textCache[k]) { need.push(a); want[k] = 1; }
    }
    if (!need.length) return Promise.resolve();
    var juzs = {};
    need.forEach(function (a) { juzs[juzForAyah(s, a)] = 1; });
    var list = Object.keys(juzs).map(Number).sort(function (x, y) { return x - y; });
    var out = {}, seen = {};
    var chain = Promise.resolve();
    list.forEach(function (j) {
      chain = chain.then(function () {
        return loadJuz(j).then(function (data) { collect(data, want, out, seen); });
      });
    });
    return chain.then(function () {
      need.forEach(function (a) {
        var key = s + ':' + a;
        var words = out[key];
        if (!words || !words.length) throw new Error('مفيش نص للآية ' + toAr(a));
        textCache[key] = words.join(' ');
      });
    });
  }

  /* ---------- الاختيار ---------- */

  function currentSurah() {
    var n = Number(els.surah.value);
    for (var i = 0; i < INDEX.surahs.length; i++) if (INDEX.surahs[i].n === n) return INDEX.surahs[i];
    return INDEX.surahs[0];
  }

  function syncAyahBounds(sN, from, to) {
    var s = sN ? INDEX.surahs.filter(function (x) { return x.n === sN; })[0] : currentSurah();
    if (!s) s = currentSurah();
    els.from.max = s.count;
    els.to.max = s.count;
    var f = (from >= 1 && from <= s.count) ? from : 1;
    var t = (to >= f && to <= s.count) ? to : Math.min(s.count, f + 3);
    if (t - f + 1 > MAX_AYAHS) t = f + MAX_AYAHS - 1;
    els.from.value = f;
    els.to.value = t;
  }

  function readSelection() {
    var s = currentSurah();
    var from = Math.max(1, Math.min(s.count, Number(els.from.value) || 1));
    var to = Math.max(1, Math.min(s.count, Number(els.to.value) || from));
    if (to < from) { var t = from; from = to; to = t; }
    if (to - from + 1 > MAX_AYAHS) {
      to = from + MAX_AYAHS - 1;
      setStatus('الحد الأقصى ' + toAr(MAX_AYAHS) + ' آيات للفيديو الواحد، تم ضبط النطاق تلقائياً.');
    }
    els.from.value = from;
    els.to.value = to;

    var ayahs = [];
    for (var a = from; a <= to; a++) {
      ayahs.push({
        surah: s.n,
        a: a,
        basmala: (a === 1 && s.n !== 1 && s.n !== 9) ? INDEX.basmala : null,
        text: textCache[s.n + ':' + a] || ''
      });
    }
    return { surah: s, ayahs: ayahs };
  }

  /* ---------- اللاعب ---------- */

  function buildPlayer() {
    if (!player) {
      player = new VQPlayer(els.canvas);
      player.onProgress = function (done, total) {
        setStatus('جاري تحميل التلاوة… ' + toAr(done) + '/' + toAr(total), 'busy');
      };
      player.onState = function (st) {
        var busy = st !== 'idle';
        els.preview.disabled = busy;
        els.exportBtn.disabled = busy;
        els.stop.disabled = !busy;
        els.surah.disabled = busy;
        els.from.disabled = busy;
        els.to.disabled = busy;
        els.reciter.disabled = busy;
        if (st === 'playing') setStatus('تُعرض المعاينة الآن…', 'busy');
        if (st === 'exporting') setStatus('جاري تصدير الفيديو… ما تقفلش الصفحة.', 'busy');
        if (st === 'loading') setStatus('جاري التجهيز…', 'busy');
      };
    }
    return player;
  }

  /* يجهّز النص + اللاعب ويرجع المحتوى جاهز للتشغيل */
  function prepare() {
    var pre = readSelection();
    var last = pre.ayahs[pre.ayahs.length - 1].a;
    return ensureText(pre.surah.n, pre.ayahs[0].a, last).then(function () {
      var sel = readSelection();
      var folder = els.reciter.value;
      var rName = '';
      reciters.forEach(function (r) { if (r.folder === folder) rName = r.name; });
      buildPlayer().setContent({
        surahName: sel.surah.name,
        ayahs: sel.ayahs,
        reciterFolder: folder,
        reciterName: rName,
        theme: selectedTheme
      });
      return sel;
    });
  }

  /* رسم أول إطار على الكانفس عشان يبان الكليب من أول ما الصفحة تفتح */
  function refreshStill(quiet) {
    if (!INDEX) return;
    if (player && player.state !== 'idle') return;
    prepare().then(function () {
      player.still();
      if (!quiet) setStatus('جاهز. عدّل النطاق أو القارئ، وبعدين معاينة أو تصدير.');
    }).catch(function (e) {
      setStatus('تعذر تجهيز الآية: ' + e.message, 'error');
    });
  }

  function queueStill() {
    if (stillTimer) clearTimeout(stillTimer);
    stillTimer = setTimeout(function () { refreshStill(true); }, 350);
  }

  /* ---------- التشغيل ---------- */

  function boot() {
    Promise.all([
      getJSON('data/index.json'),
      getJSON('data/ayah-juz.json'),
      getJSON('clip/reciters.json')
    ]).then(function (res) {
      INDEX = res[0];
      AYAH_JUZ = res[1];
      reciters = res[2].reciters || [];

      return Promise.all([
        document.fonts.load('80px "Amiri Quran"', 'بِسْمِ ٱللَّهِ').catch(function () {}),
        document.fonts.load('700 60px Tajawal', 'مفتاح الجنة').catch(function () {}),
        document.fonts.load('400 40px Tajawal', 'الآية').catch(function () {})
      ]);
    }).then(function () {
      INDEX.surahs.forEach(function (s) {
        var opt = document.createElement('option');
        opt.value = s.n;
        opt.textContent = s.n + '. ' + s.name;
        els.surah.appendChild(opt);
      });
      reciters.forEach(function (r) {
        var opt = document.createElement('option');
        opt.value = r.folder;
        opt.textContent = r.name;
        els.reciter.appendChild(opt);
      });

      /* اللي جاي من القارئ: ?s=2&a=255&to=255&r=Minshawy_Murattal_128kbps */
      var sN = parseInt(params.get('s'), 10);
      var known = INDEX.surahs.some(function (s) { return s.n === sN; });
      if (!known) sN = 112;
      els.surah.value = String(sN);
      syncAyahBounds(sN, parseInt(params.get('a'), 10), parseInt(params.get('to'), 10));
      var r = params.get('r');
      var hasR = reciters.some(function (x) { return x.folder === r; });
      els.reciter.value = hasR ? r : DEFAULT_RECITER;

      VQ_THEMES.forEach(function (theme) {
        var d = document.createElement('div');
        d.className = 'theme-swatch' + (theme === selectedTheme ? ' selected' : '');
        d.style.background = theme.swatch;
        var label = document.createElement('span');
        label.textContent = theme.name;
        d.appendChild(label);
        d.addEventListener('click', function () {
          selectedTheme = theme;
          els.themes.querySelectorAll('.theme-swatch').forEach(function (x) { x.classList.remove('selected'); });
          d.classList.add('selected');
          queueStill();
        });
        els.themes.appendChild(d);
      });

      [els.surah, els.from, els.to, els.reciter, els.preview, els.exportBtn].forEach(function (el) {
        el.disabled = false;
      });

      setStatus('جاري تجهيز الآية…', 'busy');
      refreshStill();
    }).catch(function (e) {
      setStatus('تعذر تحميل البيانات: ' + e.message, 'error');
    });
  }

  els.surah.addEventListener('change', function () {
    syncAyahBounds(Number(els.surah.value));
    queueStill();
  });
  els.from.addEventListener('input', queueStill);
  els.to.addEventListener('input', queueStill);
  els.reciter.addEventListener('change', queueStill);

  els.preview.addEventListener('click', function () {
    els.resultVideo.hidden = true;
    els.resultBar.hidden = true;
    els.canvas.style.display = 'block';
    prepare().then(function () {
      return player.play();
    }).then(function () {
      setStatus('انتهت المعاينة.');
    }).catch(function (e) {
      setStatus('خطأ: ' + e.message, 'error');
    });
  });

  els.exportBtn.addEventListener('click', function () {
    els.resultVideo.hidden = true;
    els.resultBar.hidden = true;
    els.canvas.style.display = 'block';
    var sel = null;
    prepare().then(function (s) {
      sel = s;
      return player.export();
    }).then(function (res) {
      if (!res || !res.blob || !res.blob.size) {
        setStatus('أُلغي التصدير.');
        return;
      }
      var isMp4 = (res.mime || '').indexOf('mp4') !== -1;
      var ext = isMp4 ? 'mp4' : 'webm';
      var url = URL.createObjectURL(res.blob);
      var fname = 'miftah-aljannah-s' + pad(sel.surah.n, 3) + '-a' +
        sel.ayahs[0].a + '-' + sel.ayahs[sel.ayahs.length - 1].a + '.' + ext;
      els.resultVideo.src = url;
      els.resultVideo.hidden = false;
      els.canvas.style.display = 'none';
      els.download.href = url;
      els.download.download = fname;
      els.resultBar.hidden = false;
      setStatus('تم إنشاء الفيديو: ' + fname);
    }).catch(function (e) {
      setStatus('خطأ أثناء التصدير: ' + e.message, 'error');
    });
  });

  els.stop.addEventListener('click', function () {
    if (player) player.stop();
  });

  els.newVideo.addEventListener('click', function () {
    els.resultVideo.hidden = true;
    els.resultBar.hidden = true;
    els.canvas.style.display = 'block';
    refreshStill();
    setStatus('جاهز لفيديو جديد.');
  });

  boot();
})();
