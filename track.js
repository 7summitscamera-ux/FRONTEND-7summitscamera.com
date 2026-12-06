/* 7summits Camera — first-party analytics (no cookies, no third parties).
 * Sends page views, CTA clicks (WhatsApp / Booking / Maps / phone / socials) and
 * engagement time to /api/t, which forwards them to LENS.
 *
 * Usage: <script src="/track.js" defer></script>
 *        <script src="/track.js" data-site="bio" defer></script>   (Link-in-Bio page)
 * Optional on any link: data-cta="hero-booking" (stable name shown in LENS).
 */
(function () {
  if (window.__sc7track) return;
  // ---- bot filter: automation / headless / crawlers never send anything ----
  var nav = navigator;
  var UA0 = nav.userAgent || '';
  if (nav.webdriver || /bot|crawl|spider|slurp|headless|phantom|puppeteer|playwright|selenium|lighthouse|pagespeed|preview|python|curl|wget/i.test(UA0)
    || (nav.languages && nav.languages.length === 0) || !window.screen || !screen.width || !screen.height
    || location.protocol === 'file:' || document.prerendering) return;
  var script = document.currentScript;
  var SITE = (script && script.getAttribute('data-site')) || 'web';
  var ENDPOINT = '/api/t';
  // Fallback when /api/t is unavailable: LENS RPC directly (no geo).
  var SB_URL = 'https://qcaslqhmdsiaotixkvsm.supabase.co';
  var SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFjYXNscWhtZHNpYW90aXhrdnNtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU4MTc3NDksImV4cCI6MjA5MTM5Mzc0OX0.xfhTCAqVby_9kYa04ZllMXzCjhKRqdajl9zKjGsJxEs';
  var WA_CABANG = { '6281121114410': 'cisaranten', '6281111120977': 'sriwijaya' };
  var SESSION_MS = 30 * 60 * 1000;
  var confirmed = false; // set by the human gate at the bottom

  // ---- storage helpers (private mode safe) ----
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  function rid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }

  var visitorId = lsGet('sc7_vid');
  var isNew = false;
  if (!visitorId) { visitorId = rid(); lsSet('sc7_vid', visitorId); isNew = true; }

  function sessionId() {
    var now = Date.now();
    var sid = lsGet('sc7_sid');
    var ts = Number(lsGet('sc7_sid_ts') || 0);
    if (!sid || now - ts > SESSION_MS) { sid = rid(); lsSet('sc7_sid', sid); }
    lsSet('sc7_sid_ts', String(now));
    return sid;
  }

  // ---- context ----
  var ua = navigator.userAgent || '';
  var device = /iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua) ? 'tablet'
    : /Mobi|iPhone|iPod|Android/i.test(ua) ? 'mobile' : 'desktop';
  var os = /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Android/i.test(ua) ? 'Android' : /Windows/i.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/i.test(ua) ? 'macOS' : /CrOS/i.test(ua) ? 'ChromeOS' : /Linux/i.test(ua) ? 'Linux' : 'Other';
  var inApp = /Instagram/i.test(ua) ? 'instagram' : /FBAN|FBAV|FB_IAB/i.test(ua) ? 'facebook'
    : /musical_ly|TikTok|Bytedance/i.test(ua) ? 'tiktok' : null;
  var browser = inApp ? (inApp.charAt(0).toUpperCase() + inApp.slice(1) + ' App')
    : /Edg\//i.test(ua) ? 'Edge' : /OPR\/|Opera/i.test(ua) ? 'Opera' : /SamsungBrowser/i.test(ua) ? 'Samsung Internet'
    : /CriOS|Chrome\//i.test(ua) ? 'Chrome' : /FxiOS|Firefox\//i.test(ua) ? 'Firefox' : /Safari\//i.test(ua) ? 'Safari' : 'Other';

  var qs = new URLSearchParams(location.search);
  var utm = {
    // short aliases keep shared links short: ?s=wa  ?c=promo-desember
    utm_source: qs.get('utm_source') || qs.get('s'),
    utm_medium: qs.get('utm_medium') || qs.get('m'),
    utm_campaign: qs.get('utm_campaign') || qs.get('c'),
    utm_content: qs.get('utm_content'),
    utm_term: qs.get('utm_term')
  };
  var path = location.pathname.replace(/\.html$/, '').replace(/\/index$/, '/') || '/';
  var productMatch = path.match(/^\/product\/([^/?#]+)/);
  var productSlug = productMatch ? decodeURIComponent(productMatch[1]) : (path === '/pdp' ? qs.get('slug') : null);
  var pageCabang = /sriwijaya/i.test(path) ? 'sriwijaya' : /cisaranten/i.test(path) ? 'cisaranten' : null;

  function base(event) {
    var e = {
      site: SITE, event: event, page_path: path, page_title: (document.title || '').slice(0, 200),
      product_slug: productSlug, visitor_id: visitorId, session_id: sessionId(),
      referrer: document.referrer || null, device: device, os: os, browser: browser, in_app: inApp
    };
    for (var k in utm) if (utm[k]) e[k] = utm[k];
    if (isNew) { e.is_new_visitor = true; isNew = false; }
    return e;
  }

  function direct(e) {
    try {
      fetch(SB_URL + '/rest/v1/rpc/track_web_event', {
        method: 'POST', keepalive: true,
        headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p: e })
      }).catch(function () {});
    } catch (err) { /* ignore */ }
  }

  function send(e, beacon) {
    var body = JSON.stringify(e);
    if (beacon && navigator.sendBeacon) {
      try { if (navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain' }))) return; } catch (err) { /* fall through */ }
    }
    try {
      fetch(ENDPOINT, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain' }, body: body })
        .then(function (r) { if (!r.ok) direct(e); })
        .catch(function () { direct(e); });
    } catch (err) { direct(e); }
  }

  // ---- CTA classification ----
  function classify(href) {
    if (!href) return null;
    var h = String(href);
    var m = h.match(/(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=|whatsapp:\/\/send\?phone=)(\d{8,15})/i);
    if (m || /wa\.me\/|whatsapp\.com\/|^whatsapp:/i.test(h)) return { type: 'whatsapp', cabang: (m && WA_CABANG[m[1]]) || null };
    if (/^https?:\/\/app\.7summitscamera\.com/i.test(h)) return { type: 'booking' };
    if (/maps\.google\.|google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(h)) return { type: 'maps' };
    if (/^tel:/i.test(h)) return { type: 'phone' };
    if (/instagram\.com/i.test(h)) return { type: 'instagram' };
    if (/tiktok\.com/i.test(h)) return { type: 'tiktok' };
    if (/youtube\.com|youtu\.be/i.test(h)) return { type: 'youtube' };
    return null;
  }

  // Button title only: data-label / aria-label / title / .lb child, else visible text
  // without subtitles' arrows ("Chat WA Cisaranten", not "Chat WA Cisaranten Admin … ›").
  function labelOf(el) {
    if (!el) return null;
    var attr = el.getAttribute && (el.getAttribute('data-label') || el.getAttribute('aria-label') || el.getAttribute('title'));
    var lb = !attr && el.querySelector && el.querySelector('.lb, [data-label-text]');
    var t = attr || (lb && (lb.innerText || lb.textContent)) || el.innerText || el.textContent || '';
    t = t.replace(/[\u203A\u00BB\u2192\u279C\u276F>]+/g, ' ').replace(/\s+/g, ' ').trim();
    return t.slice(0, 120) || null;
  }

  var lastCta = { href: '', at: 0 };
  function trackCta(href, el, key) {
    var c = classify(href) || (key ? { type: 'other' } : null); // keyed links (bio) are always tracked
    if (!c) return;
    if (!confirmed) human(); // a click is a human signal; count the view first
    var now = Date.now();
    if (lastCta.href === href && now - lastCta.at < 800) return; // click + window.open double-fire
    lastCta = { href: href, at: now };
    var e = base('cta_click');
    e.cta_type = c.type;
    e.cta_url = String(href).slice(0, 500);
    e.cta_key = key || null;
    e.cta_label = labelOf(el);
    e.cabang = c.cabang || (el && el.getAttribute && el.getAttribute('data-cabang')) || pageCabang;
    send(e, true);
  }

  function onClick(ev) {
    var a = ev.target && ev.target.closest && ev.target.closest('a[href]');
    if (!a) return;
    trackCta(a.href, a, a.getAttribute('data-key') || a.getAttribute('data-cta'));
  }
  document.addEventListener('click', onClick, true);
  document.addEventListener('auxclick', onClick, true);

  // Buttons that open WhatsApp / booking via window.open (e.g. inquiry cart).
  var origOpen = window.open;
  window.open = function (url) {
    try { trackCta(url, document.activeElement, null); } catch (err) { /* ignore */ }
    return origOpen.apply(window, arguments);
  };

  // ---- engagement time (visible time, sent when the page is hidden) ----
  var visibleSince = document.visibilityState === 'visible' ? Date.now() : 0;
  var pending = 0;
  function flushEngagement() {
    if (visibleSince) { pending += Date.now() - visibleSince; visibleSince = 0; }
    if (pending >= 500 && confirmed) {
      var e = base('page_leave');
      e.engaged_ms = Math.round(pending);
      pending = 0;
      send(e, true);
    }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushEngagement();
    else visibleSince = Date.now();
  });
  window.addEventListener('pagehide', flushEngagement);

  window.__sc7track = {
    cta: function (href, label, key) { trackCta(href, { getAttribute: function () { return null; }, innerText: label || '' }, key); },
    site: SITE
  };

  // ---- human gate: the page view is counted only after a real-person signal
  // (touch / mouse / scroll / key) or 8 s of visible time. Datacenter crawlers that
  // run a full Chrome load the page and leave without any of these, so they are
  // never counted. Clicks always pass (pointerdown fires first).
  var HUMAN_EVENTS = ['pointerdown', 'pointermove', 'touchstart', 'wheel', 'scroll', 'keydown'];
  var visibleMs = 0, visTimer = 0;
  function human() {
    if (confirmed) return;
    confirmed = true;
    for (var i = 0; i < HUMAN_EVENTS.length; i++) window.removeEventListener(HUMAN_EVENTS[i], human, true);
    if (visTimer) clearInterval(visTimer);
    send(base('page_view'), false);
  }
  for (var i = 0; i < HUMAN_EVENTS.length; i++) window.addEventListener(HUMAN_EVENTS[i], human, { capture: true, passive: true });
  visTimer = setInterval(function () {
    if (document.visibilityState === 'visible') visibleMs += 1000;
    if (visibleMs >= 8000) human();
  }, 1000);
})();
