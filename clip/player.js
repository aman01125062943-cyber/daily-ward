/* مفتاح الجنة — Quran video renderer
   Canvas 1080x1920 (9:16). Real reciter audio per ayah (everyayah.com),
   text synced ayah by ayah. Original code, no third-party assets. */

const VQ_W = 1080;
const VQ_H = 1920;

function toArDigits(n) {
  return String(n).replace(/\d/g, d => "٠١٢٣٤٥٦٧٨٩"[d]);
}

/* ---------- Themes: all painted procedurally ---------- */
const VQ_THEMES = [
  {
    id: "laylat-alqadr",
    name: "ليلة القدر",
    swatch: "linear-gradient(160deg,#0b1030 0%,#1b2350 60%,#3a2f63 100%)",
    stars: true,
    base: (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w * 0.3, h);
      g.addColorStop(0, "#0b1030");
      g.addColorStop(0.55, "#1b2350");
      g.addColorStop(1, "#3a2f63");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    accent: "#e8c97e"
  },
  {
    id: "fajr",
    name: "الفجر",
    swatch: "linear-gradient(180deg,#2b1a3d 0%,#7a3b54 55%,#d98e4a 100%)",
    stars: false,
    base: (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#2b1a3d");
      g.addColorStop(0.5, "#7a3b54");
      g.addColorStop(1, "#d98e4a");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    accent: "#ffe3b3"
  },
  {
    id: "rawdah",
    name: "الروضة",
    swatch: "linear-gradient(160deg,#06281f 0%,#0d4a35 60%,#1a6b4a 100%)",
    stars: false,
    base: (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w * 0.4, h);
      g.addColorStop(0, "#06281f");
      g.addColorStop(0.6, "#0d4a35");
      g.addColorStop(1, "#1a6b4a");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    accent: "#cfe8b8"
  },
  {
    id: "sama",
    name: "السماء",
    swatch: "linear-gradient(180deg,#0e2a4a 0%,#1c5a8a 60%,#5fa8c9 100%)",
    stars: false,
    base: (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#0e2a4a");
      g.addColorStop(0.55, "#1c5a8a");
      g.addColorStop(1, "#5fa8c9");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    accent: "#d8ecff"
  }
];

/* deterministic pseudo-random for star field */
function vqRand(seed) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

/* ---------- Text helpers ---------- */
function vqWrap(ctx, text, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width <= maxWidth || !line) {
      line = test;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/* ---------- Player ---------- */
class VQPlayer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.audioCtx = null;
    this.masterGain = null;
    this.state = "idle"; // idle | loading | playing | exporting
    this._stopFlag = false;
    this._sources = [];
    this._raf = null;
    this.onProgress = null;
    this.onState = null;
    this._stars = null;
  }

  setContent({ surahName, ayahs, reciterFolder, reciterName, theme }) {
    // ayahs: [{a, basmala (nullable), text}]
    this.surahName = surahName;
    this.ayahs = ayahs;
    this.reciterFolder = reciterFolder;
    this.reciterName = reciterName;
    this.theme = theme;
  }

  _rangeLabel() {
    const a = this.ayahs;
    if (!a || !a.length) return "";
    return a.length === 1
      ? "الآية " + toArDigits(a[0].a)
      : "الآيات " + toArDigits(a[0].a) + " - " + toArDigits(a[a.length - 1].a);
  }

  /* يرسم أول إطار على الكانفس من غير صوت — معاينة سريعة أول ما الصفحة تفتح */
  still() {
    if (!this.ayahs || !this.ayahs.length || !this.theme) return;
    const accent = this.theme.accent;
    const rangeLabel = this._rangeLabel();
    this.ctx.clearRect(0, 0, VQ_W, VQ_H);
    this._drawBackground(0);
    this._drawBrand(accent);
    this._drawHeader(accent, rangeLabel);
    this._drawAyah(this.ayahs[0], 1, accent);
    this._drawProgress(1 / this.ayahs.length,
      "الآية " + toArDigits(this.ayahs[0].a) + " من " + toArDigits(this.ayahs.length), accent);
  }

  _ensureAudio() {
    if (!this.audioCtx) {
      this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      this.masterGain = this.audioCtx.createGain();
      this.masterGain.gain.value = 1;
      this.masterGain.connect(this.audioCtx.destination);
    }
    if (this.audioCtx.state === "suspended") return this.audioCtx.resume();
    return Promise.resolve();
  }

  _audioUrl(ayah) {
    const s = String(ayah.surah).padStart(3, "0");
    const a = String(ayah.a).padStart(3, "0");
    return `https://everyayah.com/data/${this.reciterFolder}/${s}${a}.mp3`;
  }

  async prepare() {
    const key = this.reciterFolder + ":" + this.ayahs.map(a => a.surah + "/" + a.a).join(",");
    if (this._preparedFor === key && this.buffers && this.buffers.every(Boolean)) return;
    this.buffers = new Array(this.ayahs.length).fill(null);
    for (let i = 0; i < this.ayahs.length; i++) {
      if (this._stopFlag) throw new Error("stopped");
      const res = await fetch(this._audioUrl(this.ayahs[i]));
      if (!res.ok) throw new Error("تعذر تحميل التلاوة للآية " + this.ayahs[i].a);
      const buf = await res.arrayBuffer();
      this.buffers[i] = await this.audioCtx.decodeAudioData(buf);
      if (this.onProgress) this.onProgress(i + 1, this.ayahs.length);
    }
    this._preparedFor = key;
  }

  _drawBackground(t) {
    const { ctx } = this;
    const theme = this.theme;
    theme.base(ctx, VQ_W, VQ_H);

    if (!this._stars) {
      const rnd = vqRand(42);
      this._stars = Array.from({ length: 90 }, () => ({
        x: rnd() * VQ_W, y: rnd() * VQ_H * 0.75, r: 0.8 + rnd() * 2.2, p: rnd() * Math.PI * 2
      }));
    }
    if (theme.stars) {
      for (const s of this._stars) {
        const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * 0.7 + s.p));
        ctx.globalAlpha = tw * 0.85;
        ctx.fillStyle = "#fff8e6";
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // soft drifting glow
    const gx = VQ_W * (0.5 + 0.28 * Math.sin(t * 0.11));
    const gy = VQ_H * (0.32 + 0.06 * Math.cos(t * 0.09));
    const rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, VQ_W * 0.75);
    rg.addColorStop(0, "rgba(232,201,126,0.14)");
    rg.addColorStop(1, "rgba(232,201,126,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, VQ_W, VQ_H);

    // crescent, top-left
    ctx.save();
    ctx.translate(VQ_W * 0.14, VQ_H * 0.1);
    ctx.fillStyle = "rgba(232,201,126,0.85)";
    ctx.beginPath(); ctx.arc(0, 0, 46, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath(); ctx.arc(18, -10, 40, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // arabesque frame lines
    ctx.strokeStyle = "rgba(232,201,126,0.35)";
    ctx.lineWidth = 3;
    ctx.strokeRect(46, 46, VQ_W - 92, VQ_H - 92);
    ctx.strokeStyle = "rgba(232,201,126,0.15)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(60, 60, VQ_W - 120, VQ_H - 120);
  }

  _drawBrand(accent) {
    const { ctx } = this;
    ctx.textAlign = "center";
    ctx.direction = "rtl";
    ctx.fillStyle = accent;
    ctx.font = "600 40px Tajawal, sans-serif";
    ctx.fillText("🗝 مفتاح الجنة", VQ_W / 2, 132);
    ctx.fillStyle = "rgba(243,234,211,0.75)";
    ctx.font = "400 34px Tajawal, sans-serif";
    ctx.fillText("صفحة مفتاح الجنة", VQ_W / 2, VQ_H - 120);
  }

  _drawHeader(accent, rangeLabel) {
    const { ctx } = this;
    ctx.textAlign = "center";
    ctx.direction = "rtl";
    ctx.fillStyle = accent;
    ctx.font = "700 64px Tajawal, sans-serif";
    ctx.fillText(this.surahName, VQ_W / 2, 300);
    ctx.fillStyle = "rgba(243,234,211,0.85)";
    ctx.font = "400 38px Tajawal, sans-serif";
    ctx.fillText(rangeLabel, VQ_W / 2, 362);
    // divider ornament
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(VQ_W / 2 - 180, 400);
    ctx.lineTo(VQ_W / 2 + 180, 400);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(VQ_W / 2, 400, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawAyah(ayah, alpha, accent) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.textAlign = "center";
    ctx.direction = "rtl";

    const maxWidth = VQ_W - 220;
    const ornamented = ayah.text + " ﴿" + toArDigits(ayah.a) + "﴾";
    let fontSize = 80;
    let lines, lineH, totalH;
    for (; fontSize >= 42; fontSize -= 4) {
      ctx.font = `400 ${fontSize}px "Amiri Quran", serif`;
      lines = vqWrap(ctx, ornamented, maxWidth);
      lineH = fontSize * 1.9;
      totalH = lines.length * lineH + (ayah.basmala ? 110 : 0);
      if (totalH <= 980) break;
    }
    ctx.font = `400 ${fontSize}px "Amiri Quran", serif`;

    let y = VQ_H * 0.52 - totalH / 2;
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;

    if (ayah.basmala) {
      ctx.fillStyle = accent;
      ctx.font = `400 ${Math.round(fontSize * 0.62)}px "Amiri Quran", serif`;
      ctx.fillText(ayah.basmala, VQ_W / 2, y + fontSize * 0.62);
      y += 110;
      ctx.font = `400 ${fontSize}px "Amiri Quran", serif`;
    }

    ctx.fillStyle = "#fffdf6";
    for (const line of lines) {
      ctx.fillText(line, VQ_W / 2, y + fontSize);
      y += lineH;
    }
    ctx.restore();
  }

  _drawProgress(frac, label, accent) {
    const { ctx } = this;
    const barW = VQ_W - 220;
    const x = 110, y = VQ_H - 230;
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.roundRect(x, y, barW, 10, 5);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(x, y, barW * Math.max(0, Math.min(1, frac)), 10, 5);
    ctx.fill();
    ctx.fillStyle = "rgba(243,234,211,0.8)";
    ctx.font = "400 32px Tajawal, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, VQ_W / 2, y - 24);
  }

  _drawIntro(alpha, accent, rangeLabel) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.direction = "rtl";
    ctx.fillStyle = accent;
    ctx.font = "700 96px Tajawal, sans-serif";
    ctx.fillText("مفتاح الجنة", VQ_W / 2, VQ_H * 0.46);
    ctx.fillStyle = "#fffdf6";
    ctx.font = "700 60px Tajawal, sans-serif";
    ctx.fillText(this.surahName, VQ_W / 2, VQ_H * 0.46 + 130);
    ctx.fillStyle = "rgba(243,234,211,0.85)";
    ctx.font = "400 40px Tajawal, sans-serif";
    ctx.fillText(rangeLabel + " · " + this.reciterName, VQ_W / 2, VQ_H * 0.46 + 205);
    ctx.restore();
  }

  _renderFrame(now, plan, totalDur, rangeLabel) {
    const t = now / 1000;
    this.ctx.clearRect(0, 0, VQ_W, VQ_H);
    this._drawBackground(t);
    const accent = this.theme.accent;
    this._drawBrand(accent);
    this._drawHeader(accent, rangeLabel);

    const INTRO = 1.8;
    if (now < INTRO * 1000) {
      const a = Math.min(1, now / 500);
      this._drawIntro(a, accent, rangeLabel);
    } else {
      const at = now / 1000 - INTRO; // audio timeline seconds
      let idx = plan.findIndex((p, i) => {
        const next = plan[i + 1];
        return at >= p.start && (!next || at < next.start);
      });
      if (idx === -1) idx = plan.length - 1;
      const p = plan[idx];
      const dur = p.dur;
      const elapsed = at - p.start;
      const fadeIn = Math.min(1, elapsed / 0.4);
      const fadeOut = Math.min(1, Math.max(0, (dur - elapsed) / 0.35));
      this._drawAyah(this.ayahs[idx], Math.min(fadeIn, fadeOut), accent);
      const frac = (idx + Math.min(1, Math.max(0, elapsed / dur))) / plan.length;
      this._drawProgress(frac, "الآية " + toArDigits(this.ayahs[idx].a) + " من " + toArDigits(plan.length), accent);
    }
  }

  /* plan: [{start, dur}] in audio seconds, offset after intro */
  _schedule(INTRO) {
    const t0 = this.audioCtx.currentTime + 0.05;
    let t = INTRO;
    const plan = [];
    for (let i = 0; i < this.buffers.length; i++) {
      const src = this.audioCtx.createBufferSource();
      src.buffer = this.buffers[i];
      src.connect(this.masterGain);
      src.start(t0 + t);
      this._sources.push(src);
      /* الخطة منسوبة لبداية الصوت مش لبداية الفيديو: _renderFrame بيطرح INTRO من الزمن،
         فلو الخطة اتحسبت بالـ INTRO برضه النص بيتأخر عن التلاوة بـ ١.٨ ثانية */
      plan.push({ start: t - INTRO, dur: this.buffers[i].duration });
      t += this.buffers[i].duration;
    }
    return { plan, totalDur: t, wallStart: performance.now(), ctxStart: t0 };
  }

  async _run(record) {
    const INTRO = 1.8;
    await this._ensureAudio();
    const rangeLabel = this._rangeLabel();

    let recorder = null, chunks = [], mediaDest = null, mime = "";
    if (record) {
      const stream = this.canvas.captureStream(30);
      mediaDest = this.audioCtx.createMediaStreamDestination();
      this.masterGain.connect(mediaDest);
      const audioTrack = mediaDest.stream.getAudioTracks()[0];
      if (audioTrack) stream.addTrack(audioTrack);
      const candidates = ["video/webm;codecs=vp9,opus", "video/webm", "video/mp4"];
      mime = candidates.find(m => {
        try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; }
      }) || "";
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 9000000 } : undefined);
      recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    }

    this._stopFlag = false;
    this._sources = [];
    const { plan, totalDur } = this._schedule(INTRO);

    if (recorder) recorder.start(500);

    const startWall = performance.now();
    const totalMs = (totalDur + 0.6) * 1000;

    await new Promise(resolve => {
      const loop = () => {
        if (this._stopFlag) return resolve();
        const now = performance.now() - startWall;
        this._renderFrame(now, plan, totalDur, rangeLabel);
        if (now >= totalMs) return resolve();
        this._raf = requestAnimationFrame(loop);
      };
      loop();
    });

    // stop audio
    for (const s of this._sources) { try { s.stop(); } catch (e) {} }
    this._sources = [];

    if (recorder) {
      const blob = await new Promise(resolve => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
        try { recorder.stop(); } catch (e) { resolve(null); }
      });
      try { this.masterGain.disconnect(mediaDest); } catch (e) {}
      return { blob, mime: (recorder && recorder.mimeType) || mime };
    }
    return null;
  }

  async play() {
    if (this.state !== "idle") return;
    this.state = "loading";
    this._state();
    try {
      await this._ensureAudio();
      await this.prepare();
      this.state = "playing";
      this._state();
      await this._run(false);
    } finally {
      this.state = "idle";
      this._state();
    }
  }

  async export() {
    if (this.state !== "idle") return null;
    this.state = "loading";
    this._state();
    try {
      await this._ensureAudio();
      await this.prepare();
      if (this._stopFlag) return null;
      this.state = "exporting";
      this._state();
      return await this._run(true);
    } finally {
      this.state = "idle";
      this._state();
    }
  }

  stop() {
    this._stopFlag = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    for (const s of this._sources) { try { s.stop(); } catch (e) {} }
    this._sources = [];
  }

  _state() { if (this.onState) this.onState(this.state); }
}
