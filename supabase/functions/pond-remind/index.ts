// Sends the pond's reminders. Woken by pond.tick() in the database, only when someone is due. The rules live in supabase/pond-reminders.sql.
import { encrypt, makeKeys, sign } from './push.ts';

const DB = Deno.env.get('SUPABASE_URL')!, SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SITE = 'https://www.serenitypond.app';
// the whole message is the title: the phone writes the app's name by itself (words chosen by Ido, 27 Dec 2026)
const WORDS: Record<string, string> = { daily: 'Your pond is quiet. Come sit.', weekly: 'Your pond is still here. Come sit when you like.', test: 'Your pond is quiet. Come sit.' };

async function call(name: string, args: Record<string, unknown> = {}) {
  const r = await fetch(`${DB}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.status === 204 ? null : await r.json();
}

Deno.serve(async (request: Request) => {
  let [keys] = await call('pond_remind_keys');
  if (request.headers.get('x-pond') !== keys.secret) return new Response('no', { status: 401 });
  if (!keys.public_key) {
    const made = await makeKeys();
    [keys] = await call('pond_remind_keys', { p_public: made.publicKey, p_private: made.privateKey });
  }

  const due = await call('pond_remind_claim');
  const results = await Promise.all(due.map(async (d: Record<string, string>) => {
    let status = 0;
    try {
      const url = `${SITE}${d.pond.startsWith('t') ? '/pondtest' : '/'}`;
      // "web_push: 8030" lets a newer iPhone show it by itself, without waking the page's code; everything else reads the same message in pond-sw.js
      const message = JSON.stringify({ web_push: 8030, notification: { title: WORDS[d.kind], lang: 'en', dir: 'ltr', navigate: url, silent: false } });
      const r = await fetch(d.endpoint, {
        method: 'POST',
        headers: { Authorization: await sign(d.endpoint, keys.public_key, keys.private_key, SITE), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '7200', Urgency: 'high', Topic: 'pond' },
        body: await encrypt(message, d.p256dh, d.auth),
        signal: AbortSignal.timeout(10000),
      });
      status = r.status;
      if (!r.ok) console.error('push refused', status, (await r.text()).slice(0, 200)); else await r.body?.cancel();
    } catch (e) {
      console.error('push failed', e instanceof Error ? e.name : 'unknown');
    }
    await call('pond_remind_result', { p_pond: d.pond, p_day: d.day, p_kind: d.kind, p_status: status, p_endpoint: d.endpoint });
    return status;
  }));
  return Response.json({ sent: results.filter((s) => s >= 200 && s < 300).length, of: results.length });
});
