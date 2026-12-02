/* LifeFlow service worker. Tăng VER mỗi khi đổi danh sách cache hoặc logic ở đây. */
const VER = 'lifeflow-v1';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
const LIBS = [
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js'
];
/* KHÔNG BAO GIỜ cache các dịch vụ này (AI, đồng bộ, nhắc nhở) */
const NEVER = ['openrouter.ai', 'supabase.co', 'ntfy.sh'];
/* Chỉ cache các nguồn tĩnh này (ngoài cùng nguồn gốc với app) */
const STATIC_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VER);
    await Promise.all([
      ...CORE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})),
      ...LIBS.map(u => fetch(u, { mode: 'no-cors' }).then(r => c.put(u, r)).catch(() => {}))
    ]);
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VER).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function tell(msg) {
  const cs = await self.clients.matchAll({ type: 'window' });
  cs.forEach(c => c.postMessage(msg));
}

/* stale-while-revalidate: trả bản đã lưu ngay, đồng thời tải bản mới về cho lần sau */
async function swr(e, req) {
  const c = await caches.open(VER);
  const nav = req.mode === 'navigate';
  const hit = await c.match(nav ? 'index.html' : req, nav ? {} : undefined);
  const net = fetch(req).then(async r => {
    if (r && (r.ok || r.type === 'opaque')) {
      if (nav && hit && r.ok) {
        const a = hit.headers.get('etag') || hit.headers.get('last-modified');
        const b = r.headers.get('etag') || r.headers.get('last-modified');
        if (a && b && a !== b) tell({ type: 'NEW_CONTENT' });
      }
      await c.put(nav ? 'index.html' : req, r.clone());
    }
    return r;
  }).catch(() => null);
  if (hit) { e.waitUntil(net); return hit; }
  const r = await net;
  if (r) return r;
  if (nav) { const fb = await c.match('index.html'); if (fb) return fb; }
  return Response.error();
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let u;
  try { u = new URL(req.url); } catch (_) { return; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return;
  if (NEVER.some(h => u.hostname === h || u.hostname.endsWith('.' + h))) return; // đi thẳng ra mạng, không đụng tới
  const same = u.origin === self.location.origin;
  if (!same && !STATIC_HOSTS.includes(u.hostname)) return;
  if (same && req.headers.has('range')) return; // file nhạc/âm thanh: để trình duyệt tự xử lý
  e.respondWith(swr(e, req));
});
