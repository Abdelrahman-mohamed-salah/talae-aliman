/* ============================================================================
   حضانة طلائع الإيمان — دالة إرسال الإشعارات (Supabase Edge Function)
   ----------------------------------------------------------------------------
   اسمها لازم يكون: send-push   (الرابط بيبقى /functions/v1/send-push)

   GET  → بترجع المفتاح العام بس (المتصفح بياخده وقت الاشتراك)
   POST → الإدارة بتبعت {title, body}، والدالة بتوزع على كل الأجهزة المشتركة

   المفتاح الخاص (VAPID_PRIVATE_KEY) عايش في إعدادات الدالة على السيرفر
   ومش بيتبعت للمتصفح ولا بيتحط في الموقع.
   ============================================================================ */
import webpush from 'npm:web-push@3.6.7';

const SUPA_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const PUB = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const PRIV = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:noreply@talae-aliman.local';

if (PUB && PRIV) webpush.setVapidDetails(SUBJECT, PUB, PRIV);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function rpc(name: string, body: unknown, token: string, anonKey: string) {
  const r = await fetch(`${SUPA_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const text = await r.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: r.ok, status: r.status, data };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  /* المفتاح العام: مش سر، والمتصفح محتاجه وقت الاشتراك */
  if (req.method === 'GET') return json({ publicKey: PUB || null });

  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!PUB || !PRIV) return json({ error: 'مفاتيح الإشعارات مش متظبطة على السيرفر' }, 500);

  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401);

  /* مفتاح المشروع العام: بنجيبه من إعدادات الدالة، ولو مش موجود
     بناخده من الطلب نفسه (المتصفح بيبعته مع كل نداء) */
  const anonKey = ANON || (req.headers.get('apikey') || '');

  let payload: Record<string, unknown> = {};
  try { payload = await req.json(); } catch { payload = {}; }
  const title = String(payload.title ?? 'حضانة طلائع الإيمان').slice(0, 120);
  const body = String(payload.body ?? '').slice(0, 500);
  if (!body.trim()) return json({ error: 'الرسالة فاضية' }, 400);

  /* مين اللي بيبعت؟ بنسأل قاعدة البيانات بنفس توكن المستخدم،
     وقاعدة البيانات هي اللي بتقرر لو ده أدمن أو مديرة */
  const targets = await rpc('nursery_push_targets', {}, auth, anonKey);
  if (!targets.ok) return json({ error: 'الحساب ده مش مسموح له يبعت إشعارات', detail: targets.data }, 403);
  const list = Array.isArray(targets.data) ? targets.data as Array<Record<string, string>> : [];
  if (!list.length) return json({ sent: 0, failed: 0, dropped: 0, total: 0 });

  const data = JSON.stringify({ title, body, url: 'parent.html' });
  const dead: string[] = [];
  let sent = 0;
  let failed = 0;

  await Promise.all(list.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        data,
        { TTL: 86400 },
      );
      sent++;
    } catch (err) {
      failed++;
      const code = (err as { statusCode?: number })?.statusCode;
      if (code === 404 || code === 410) dead.push(s.endpoint);
    }
  }));

  let dropped = 0;
  if (dead.length) {
    const d = await rpc('nursery_push_drop', { p_endpoints: dead }, auth, anonKey);
    if (d.ok && typeof d.data === 'number') dropped = d.data;
  }

  return json({ sent, failed, dropped, total: list.length });
});
