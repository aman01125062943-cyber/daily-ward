/* Prayer times — solar calculation, timezone-safe (returns minutes since local midnight).
   Methods: egyptian (19.5/17.5), mwl (18/17), umm (18.5 / isha 90 min after maghrib). */
(function (global) {
  'use strict';

  var CITIES = {
    cairo:      { name: 'القاهرة',         lat: 30.0444, lng: 31.2357, tz: 'Africa/Cairo' },
    alexandria: { name: 'الإسكندرية',      lat: 31.2001, lng: 29.9187, tz: 'Africa/Cairo' },
    giza:       { name: 'الجيزة',          lat: 30.0131, lng: 31.2089, tz: 'Africa/Cairo' },
    aswan:      { name: 'أسوان',           lat: 24.0889, lng: 32.8998, tz: 'Africa/Cairo' },
    mecca:      { name: 'مكة المكرمة',     lat: 21.4225, lng: 39.8262, tz: 'Asia/Riyadh' },
    medina:     { name: 'المدينة المنورة', lat: 24.4672, lng: 39.6111, tz: 'Asia/Riyadh' },
    riyadh:     { name: 'الرياض',          lat: 24.7136, lng: 46.6753, tz: 'Asia/Riyadh' },
    amman:      { name: 'عمّان',           lat: 31.9539, lng: 35.9106, tz: 'Asia/Amman' },
    dubai:      { name: 'دبي',             lat: 25.2048, lng: 55.2708, tz: 'Asia/Dubai' },
    kuwait:     { name: 'الكويت',          lat: 29.3759, lng: 47.9774, tz: 'Asia/Kuwait' },
    doha:       { name: 'الدوحة',          lat: 25.2854, lng: 51.5310, tz: 'Asia/Qatar' },
    istanbul:   { name: 'إستانبول',        lat: 41.0082, lng: 28.9784, tz: 'Europe/Istanbul' }
  };

  var METHODS = {
    egyptian: { fajr: 19.5, isha: 17.5, ishaMinutes: 0 },
    mwl:      { fajr: 18.0, isha: 17.0, ishaMinutes: 0 },
    umm:      { fajr: 18.5, isha: 0,    ishaMinutes: 90 }
  };

  var D2R = Math.PI / 180, R2D = 180 / Math.PI;

  function julianDay(y, m, d) {
    if (m <= 2) { y -= 1; m += 12; }
    var A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  }

  function sunPosition(jd) {
    var D = jd - 2451545.0;
    var g = (357.529 + 0.98560028 * D) % 360;
    var q = (280.459 + 0.98564736 * D) % 360;
    var L = (q + 1.915 * Math.sin(g * D2R) + 0.020 * Math.sin(2 * g * D2R)) % 360;
    var e = 23.439 - 0.00000036 * D;
    var dec = Math.asin(Math.sin(e * D2R) * Math.sin(L * D2R)) * R2D;
    var RA = Math.atan2(Math.cos(e * D2R) * Math.sin(L * D2R), Math.cos(L * D2R)) * R2D / 15;
    RA = (RA + 24) % 24;
    return { dec: dec, eq: q / 15 - RA };
  }

  function tzOffsetMinutes(utcDate, timeZone) {
    try {
      var dtf = new Intl.DateTimeFormat('en-US', {
        timeZone: timeZone, hour12: false,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      });
      var p = {};
      dtf.formatToParts(utcDate).forEach(function (x) { if (x.type !== 'literal') p[x.type] = x.value; });
      var asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, (+p.hour) % 24, +p.minute, +p.second);
      return Math.round((asUTC - utcDate.getTime()) / 60000);
    } catch (e) { return 0; }
  }

  /** hoursUTC on the local date (y,m,d) -> minutes since that date's local midnight */
  function localMinutes(y, m, d, hoursUTC, tz) {
    var utc = new Date(Date.UTC(y, m - 1, d) + hoursUTC * 3600000);
    var off = tzOffsetMinutes(utc, tz);
    var mins = Math.round(hoursUTC * 60 + off);
    return ((mins % 1440) + 1440) % 1440;
  }

  /** times for a local calendar date; each value is minutes since local midnight */
  function times(opts) {
    var y = opts.y, m = opts.m, d = opts.d;
    var lat = opts.lat, lng = opts.lng, tz = opts.tz;
    var method = METHODS[opts.method] || METHODS.egyptian;
    var sp = sunPosition(julianDay(y, m, d));
    var noonUTC = 12 - lng / 15 - sp.eq;
    function angleHours(alt) {
      var cosH = (Math.sin(alt * D2R) - Math.sin(lat * D2R) * Math.sin(sp.dec * D2R)) /
                 (Math.cos(lat * D2R) * Math.cos(sp.dec * D2R));
      if (cosH > 1 || cosH < -1) return null;
      return Math.acos(cosH) * R2D / 15;
    }
    var sunriseH = angleHours(-0.833);
    var asrAlt = Math.atan(1 / (1 + Math.tan(Math.abs(lat - sp.dec) * D2R))) * R2D;
    var asrH = angleHours(asrAlt);
    var fajrH = angleHours(-method.fajr);
    var ishaH = method.ishaMinutes ? null : angleHours(-method.isha);
    var out = {};
    if (fajrH != null) out.fajr = localMinutes(y, m, d, noonUTC - fajrH, tz);
    if (sunriseH != null) out.sunrise = localMinutes(y, m, d, noonUTC - sunriseH, tz);
    out.dhuhr = localMinutes(y, m, d, noonUTC, tz);
    if (asrH != null) out.asr = localMinutes(y, m, d, noonUTC + asrH, tz);
    if (sunriseH != null) out.maghrib = localMinutes(y, m, d, noonUTC + sunriseH, tz);
    out.isha = method.ishaMinutes
      ? (out.maghrib + method.ishaMinutes) % 1440
      : localMinutes(y, m, d, noonUTC + ishaH, tz);
    return out;
  }

  /** current clock time in a timezone, as minutes since local midnight */
  function nowMinutes(tz) {
    try {
      var dtf = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, hour: '2-digit', minute: '2-digit' });
      var p = {};
      dtf.formatToParts(new Date()).forEach(function (x) { if (x.type !== 'literal') p[x.type] = x.value; });
      return ((+p.hour) % 24) * 60 + (+p.minute);
    } catch (e) {
      var n = new Date();
      return n.getHours() * 60 + n.getMinutes();
    }
  }

  function fmt(mins) {
    if (mins == null || isNaN(mins)) return '—';
    mins = ((Math.round(mins) % 1440) + 1440) % 1440;
    var h = Math.floor(mins / 60), m = mins % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  global.Prayer = { CITIES: CITIES, METHODS: METHODS, times: times, nowMinutes: nowMinutes, fmt: fmt };
})(window);
