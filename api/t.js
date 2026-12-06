// First-party analytics ingest for 7summitscamera.com (Vercel serverless function).
//
// /track.js posts events here (fetch keepalive or sendBeacon). This function:
//   - drops bots / link-preview crawlers,
//   - adds geo (country / region / city) from Vercel's edge headers,
//   - adds a salted daily hash of the IP for rate limiting (raw IP never stored),
//   - forwards to LENS Supabase RPC track_web_event.
//
// Env (optional, defaults below): LENS_SUPABASE_URL, LENS_SUPABASE_ANON_KEY, ANALYTICS_SALT
import { createHash } from 'node:crypto';

const SB_URL = process.env.LENS_SUPABASE_URL || 'https://qcaslqhmdsiaotixkvsm.supabase.co';
const SB_KEY = process.env.LENS_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFjYXNscWhtZHNpYW90aXhrdnNtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU4MTc3NDksImV4cCI6MjA5MTM5Mzc0OX0.xfhTCAqVby_9kYa04ZllMXzCjhKRqdajl9zKjGsJxEs';
const SALT = process.env.ANALYTICS_SALT || '7summits-analytics';

const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|facebot|embedly|whatsapp\/|telegrambot|discordbot|headless|phantom|puppeteer|playwright|selenium|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|curl|wget|python-requests|axios|node-fetch|go-http/i;
const ALLOWED_ORIGIN = /^https?:\/\/((www\.)?7summitscamera\.com|[a-z0-9-]+\.vercel\.app|localhost(:\d+)?|127\.0\.0\.1(:\d+)?)$/i;

const FIELDS = [
  'site', 'event', 'page_path', 'page_title', 'product_slug',
  'cta_type', 'cta_key', 'cta_label', 'cta_url', 'cabang',
  'visitor_id', 'session_id', 'is_new_visitor', 'engaged_ms',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
  'referrer', 'device', 'os', 'browser', 'in_app',
];

function header(req, name) {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v || '';
}

function parseBody(req) {
  let b = req.body;
  if (typeof b === 'string') {
    try { b = JSON.parse(b); } catch { return []; }
  } else if (Buffer.isBuffer(b)) {
    try { b = JSON.parse(b.toString('utf8')); } catch { return []; }
  }
  if (!b) return [];
  return (Array.isArray(b) ? b : [b]).slice(0, 10);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  res.setHeader('Cache-Control', 'no-store');

  const origin = header(req, 'origin');
  if (origin && !ALLOWED_ORIGIN.test(origin)) return res.status(403).end();

  const ua = header(req, 'user-agent');
  if (!ua || BOT_RE.test(ua)) return res.status(204).end();

  const events = parseBody(req);
  if (!events.length) return res.status(204).end();

  const ip = header(req, 'x-forwarded-for').split(',')[0].trim() || header(req, 'x-real-ip');
  const day = new Date().toISOString().slice(0, 10);
  const ipHash = ip ? createHash('sha256').update(`${ip}|${day}|${SALT}`).digest('hex').slice(0, 32) : null;
  let city = header(req, 'x-vercel-ip-city');
  try { city = decodeURIComponent(city); } catch { /* keep raw */ }
  const geo = {
    country: header(req, 'x-vercel-ip-country') || null,
    region: header(req, 'x-vercel-ip-country-region') || null,
    city: city || null,
  };

  await Promise.all(events.map((e) => {
    if (!e || typeof e !== 'object') return null;
    const p = {};
    for (const k of FIELDS) if (e[k] !== undefined && e[k] !== null && e[k] !== '') p[k] = e[k];
    Object.assign(p, geo, { ip_hash: ipHash });
    return fetch(`${SB_URL}/rest/v1/rpc/track_web_event`, {
      method: 'POST',
      headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p }),
    }).catch(() => null);
  }));

  return res.status(204).end();
}
