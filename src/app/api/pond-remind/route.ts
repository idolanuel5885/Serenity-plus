import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '../../../lib/supabase';

// Turns a pond's reminder on and off (public/demo). The rules and the sending are in Supabase: supabase/pond-reminders.sql.
export const dynamic = 'force-dynamic';

const POND = /^[pt][a-z0-9]{10}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const refuse = (status: number) => NextResponse.json({ error: status === 400 ? 'bad request' : 'not saved' }, { status });

// the public key a phone needs before it can subscribe
export async function GET() {
  const { data, error } = await getSupabase().rpc('pond_remind_public_key');
  return error || !data ? refuse(503) : NextResponse.json({ key: data });
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) ?? {};
  } catch {
    return refuse(400);
  }
  const { pond, off, test, time, tz } = body;
  if (typeof pond !== 'string' || !POND.test(pond)) return refuse(400);
  const db = getSupabase();

  if (off === true) {
    const { error } = await db.rpc('pond_remind_off', { p_pond: pond });
    return error ? refuse(503) : NextResponse.json({ ok: true });
  }
  if (test === true) {
    const { data, error } = await db.rpc('pond_remind_test', { p_pond: pond });
    return error ? refuse(503) : NextResponse.json({ ok: data === true });
  }

  const sub = (body.sub ?? {}) as Record<string, unknown>;
  const at = typeof time === 'string' ? TIME.exec(time) : null;
  if (!at || typeof tz !== 'string' || typeof sub.endpoint !== 'string' || typeof sub.p256dh !== 'string' || typeof sub.auth !== 'string') return refuse(400);
  const { error } = await db.rpc('pond_remind_on', {
    p_pond: pond, p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_minute: Number(at[1]) * 60 + Number(at[2]), p_tz: tz,
  });
  if (error) {
    // 22…, 23…: the database's own checks (an address that isn't a push service, a time zone that doesn't exist)
    console.error('pond-remind: not saved', error.code);
    return refuse(/^2[23]/.test(error.code ?? '') ? 400 : 503);
  }
  return NextResponse.json({ ok: true });
}
