const site = 'https://kiruxaae.github.io';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const sources = {
  telegram: 'Telegram', threads: 'Threads', instagram: 'Instagram',
  youtube: 'YouTube', search: 'Поиск', direct: 'Прямой заход', other: 'Другие сайты'
};
const sections = {
  cases: 'Избранные кейсы', about: 'Обо мне', gallery: 'Все работы',
  pricing: 'Тарифы', contact: 'Контакты', approach: 'Подход',
  cyberzone: 'CYBERZONE.LV', 'kidala-series': 'Кидала на полтора ляма',
  'creator-reels': 'Reels для блогеров', 'cadet-film': 'Видеовизитка ППКУ'
};
const actions = { discuss: 'Обсудить проект', pricing: 'Написать по тарифу', telegram: 'Telegram в контактах',
  instagram: 'Instagram', email: 'Почта' };
const videos = {
  Vvia1_GFVOA: 'CYBERZONE.LV · Приглашение', UAllf46uX8A: 'CYBERZONE.LV · После турнира',
  r_xL0MLVOrA: 'Кидала на полтора ляма · Серия 1', UAfWpus3M1c: 'Кидала на полтора ляма · Серия 2',
  '7FqWDmHaOx4': 'Квартира SIX SEVEN', '0_jiiW8jitY': 'Тизер Алексея Guvmen',
  l4LlnvJoIA4: 'Видеовизитка команды ППКУ', Xxyw_5ydXYw: 'Видеовизитка участника ППКУ'
};
const cors = { 'Access-Control-Allow-Origin': site, 'Cache-Control': 'no-store' };

function permDay(daysAgo = 0) {
  return new Date(Date.now() + 5 * 3600000 - daysAgo * 86400000).toISOString().slice(0, 10);
}

function validEvent(e) {
  if (!e || ![e.id, e.visitor, e.session].every(id => typeof id === 'string' && uuid.test(id))) return false;
  if (!Object.hasOwn(sources, e.source) || typeof e.target !== 'string') return false;
  switch (e.kind) {
    case 'session': return e.target === '';
    case 'view': return Object.hasOwn(sections, e.target);
    case 'play': return /^[A-Za-z0-9_-]{11}$/.test(e.target);
    case 'contact': return Object.hasOwn(actions, e.target);
    default: return false;
  }
}

async function bodyText(request) {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let length = 0;
  let body = '';
  for (;;) {
    const {value, done} = await reader.read();
    if (done) return body + decoder.decode();
    length += value.byteLength;
    if (length > 4096) {
      await reader.cancel();
      return '';
    }
    body += decoder.decode(value, {stream: true});
  }
}

async function collect(request, db) {
  if (request.headers.get('Origin') !== site) return new Response(null, {status: 403});
  if (request.method !== 'POST') return new Response(null, {status: 405, headers: cors});
  let events;
  try { events = JSON.parse(await bodyText(request)); } catch { return new Response(null, {status: 400, headers: cors}); }
  if (!Array.isArray(events) || !events.length || events.length > 12 || !events.every(validEvent)) {
    return new Response(null, {status: 400, headers: cors});
  }
  const day = permDay();
  const insert = db.prepare('INSERT OR IGNORE INTO analytics_events (id, day, visitor, session, source, kind, target) VALUES (?, ?, ?, ?, ?, ?, ?)');
  await db.batch(events.map(e => insert.bind(e.id, day, e.visitor, e.session, e.source, e.kind, e.target)));
  return new Response(null, {status: 204, headers: cors});
}

async function canRead(request, password) {
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Basic ') || header.length > 1024) return false;
  let credentials;
  try { credentials = atob(header.slice(6)); } catch { return false; }
  const utf8 = new TextEncoder();
  const digest = async value => new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(value)));
  const [submitted, expected] = await Promise.all([digest(credentials), digest('kiruxa:' + password)]);
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= submitted[i] ^ expected[i];
  return difference === 0;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
}

function table(title, rows) {
  if (!rows.length) return '<section><h2>' + title + '</h2><p>Пока нет данных.</p></section>';
  return '<section><h2>' + title + '</h2><table><thead><tr><th scope="col">Название</th><th scope="col">Количество</th></tr></thead><tbody>'
    + rows.map(row => '<tr><th scope="row">' + escapeHtml(row.label) + '</th><td>' + row.total + '</td></tr>').join('')
    + '</tbody></table></section>';
}

async function dashboard(request, db) {
  const selected = Number(new URL(request.url).searchParams.get('days'));
  const days = [7, 30, 90].includes(selected) ? selected : 30;
  const start = permDay(days - 1);
  const [overview, grouped] = await db.batch([
    db.prepare(`SELECT
      COUNT(DISTINCT visitor) AS visitors,
      COUNT(DISTINCT session) AS sessions,
      COUNT(CASE WHEN kind = 'contact' THEN 1 END) AS contacts
      FROM analytics_events WHERE day >= ?`).bind(start),
    db.prepare(`SELECT 'source' AS kind, source AS target, COUNT(DISTINCT session) AS total
      FROM analytics_events WHERE day >= ? GROUP BY source
      UNION ALL
      SELECT kind, target, COUNT(*) AS total FROM analytics_events
      WHERE day >= ? AND kind != 'session' GROUP BY kind, target ORDER BY total DESC`).bind(start, start)
  ]);
  const {visitors, sessions, contacts} = overview.results[0];
  const counts = (kind, labels) => grouped.results.filter(row => row.kind === kind)
    .map(row => ({label: Object.hasOwn(labels, row.target) ? labels[row.target] : row.target, total: row.total}));
  const range = [7, 30, 90].map(n => '<a href="?days=' + n + '"' + (n === days ? ' aria-current="page"' : '') + '>' + n + ' дней</a>').join('');
  const headers = {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
  };
  return new Response(`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Статистика портфолио KIRUXA</title><style>
:root{color-scheme:dark;font:16px/1.5 system-ui;background:#0b0b0d;color:#f0ede8}
body{max-width:70rem;margin:auto;padding:clamp(1rem,5vw,4rem)}
h1{font-size:clamp(1.7rem,5vw,3rem);line-height:1.15;margin:0 0 .5rem}
h2{font-size:1.05rem;margin:0 0 .65rem}
p{color:#c3b9bc} a{color:#f090a0;text-underline-offset:.2em}
nav{display:flex;flex-wrap:wrap;gap:.8rem;margin:1.25rem 0}nav a[aria-current]{color:#fff;font-weight:700}
.totals,.tables{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:1rem}
.totals>div,.tables>section{border:1px solid #392e33;border-radius:.5rem;padding:1rem}
dt{color:#c3b9bc}dd{margin:0;font-size:2rem;font-weight:700;color:#f090a0}
.tables{margin-top:1.5rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr))}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{border-bottom:1px solid #392e33;padding:.35rem 0;text-align:left}td,thead th:last-child{text-align:right}tbody th{font-weight:400}
</style></head>
<body><main><h1>Статистика портфолио</h1>
<p>Период с ${start} по ${permDay()}, время Перми.</p>
<nav aria-label="Период">${range}</nav>
<dl class="totals"><div><dt>Уникальные вкладки</dt><dd>${visitors}</dd></div>
<div><dt>Сессии</dt><dd>${sessions}</dd></div><div><dt>Клики по контактам</dt><dd>${contacts}</dd></div></dl>
<p>Уникальные вкладки приблизительно показывают число посетителей. Сессия начинается заново после 30 минут бездействия.</p>
<div class="tables">${table('Источники сессий', counts('source', sources))}${table('Открытия разделов и кейсов', counts('view', sections))}
${table('Нажатия на запуск видео', counts('play', videos))}${table('Клики по контактам', counts('contact', actions))}</div></main></body></html>`, {headers});
}

export default {
  async fetch(request, env) {
    const {pathname} = new URL(request.url);
    try {
      if (pathname === '/health' && request.method === 'GET') {
        if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 24) return new Response('Not configured', {status: 503});
        await env.DB.prepare('SELECT id FROM analytics_events LIMIT 1').first();
        return new Response('OK', {headers: {'Cache-Control': 'no-store'}});
      }
      if (pathname === '/collect') return await collect(request, env.DB);
      if (pathname !== '/' || request.method !== 'GET') return new Response('Not found', {status: 404});
      if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 24) {
        return new Response('Dashboard not configured', {status: 503, headers: {'Cache-Control': 'no-store'}});
      }
      if (!await canRead(request, env.ADMIN_PASSWORD)) {
        return new Response('Authentication required', {status: 401, headers: {
          'WWW-Authenticate': 'Basic realm="KIRUXA portfolio analytics", charset="UTF-8"', 'Cache-Control': 'no-store'
        }});
      }
      return await dashboard(request, env.DB);
    } catch {
      return new Response('Analytics unavailable', {status: 503, headers: pathname === '/collect' ? cors : {'Cache-Control': 'no-store'}});
    }
  }
};
