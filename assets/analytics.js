/* عدّاد زيارات عام — من غير كوكيز ومن غير أي بيانات شخصية.
   بيتبعت طلب واحد بس لكل تحميل صفحة، والرقم مش بيتعرض في الواجهة.
   لو الخدمة وقعت أو الشبكة قطعت، الحاجة بتفشل في صمت ومفيش أي تأثير على التطبيق. */
(function () {
  'use strict';
  var NS = 'dailyward';
  var ENDPOINT = 'https://abacus.jasoncameron.dev/hit/' + NS + '/';
  var BY_PATH = {
    '/daily-ward/': 'home',
    '/daily-ward/ward/': 'ward',
    '/daily-ward/adhkar/': 'adhkar'
  };

  function key() {
    var p = location.pathname.replace(/index\.html$/, '');
    if (p.charAt(p.length - 1) !== '/') p += '/';
    if (BY_PATH[p]) return BY_PATH[p];
    var entry = document.body && document.body.getAttribute('data-entry');
    if (entry === 'ward' || entry === 'adhkar') return entry;
    return 'home';
  }

  /* ?qa=1 = فحص من عندنا، مايتحسبش ولا يتعدّ */
  function isQA() {
    try { if (/(?:^|[?&])qa=1(?:&|$)/.test(location.search || '')) return true; } catch (e) {}
    return false;
  }

  function hit(k) {
    try {
      fetch(ENDPOINT + k, {
        method: 'GET',
        mode: 'cors',
        cache: 'no-store',
        credentials: 'omit',
        keepalive: true,
        referrerPolicy: 'no-referrer'
      }).catch(function () {});
    } catch (e) {}
  }

  if (!isQA()) hit(key());
})();
