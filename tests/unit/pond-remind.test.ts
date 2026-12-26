/** @jest-environment node */
const rpc = jest.fn();
jest.mock('../../src/lib/supabase', () => ({ getSupabase: () => ({ rpc }) }));

import { GET, POST } from '../../src/app/api/pond-remind/route';
import { GET as manifest } from '../../src/app/api/pond-manifest/route';

const call = async (body: unknown) => {
  const response = await POST({ json: async () => body } as never);
  return { status: response.status, body: await response.json() };
};
const sub = { endpoint: 'https://web.push.apple.com/x', p256dh: 'k', auth: 'a' };
const on = { pond: 'pabcdefghij', time: '07:30', tz: 'Asia/Jerusalem', sub };

describe('pond-remind', () => {
  beforeEach(() => {
    rpc.mockReset().mockResolvedValue({ data: null, error: null });
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('gives the public key, or says it is not ready', async () => {
    rpc.mockResolvedValue({ data: 'KEY', error: null });
    expect(await (await GET()).json()).toEqual({ key: 'KEY' });
    rpc.mockResolvedValue({ data: null, error: null });
    expect((await GET()).status).toBe(503);
  });

  it('turns a reminder on, in minutes from midnight', async () => {
    expect((await call(on)).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('pond_remind_on', {
      p_pond: 'pabcdefghij', p_endpoint: sub.endpoint, p_p256dh: 'k', p_auth: 'a', p_minute: 450, p_tz: 'Asia/Jerusalem',
    });
  });

  it('turns it off, and sends a test', async () => {
    expect((await call({ pond: on.pond, off: true })).body).toEqual({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith('pond_remind_off', { p_pond: on.pond });
    rpc.mockResolvedValue({ data: false, error: null });
    expect((await call({ pond: on.pond, test: true })).body).toEqual({ ok: false });
  });

  it('refuses what makes no sense, before the database', async () => {
    for (const bad of [null, {}, { ...on, pond: 'x' }, { ...on, time: '25:00' }, { ...on, tz: 3 }, { ...on, sub: null }]) expect((await call(bad)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('tells a refused address from a database that is down', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '23514' } });
    expect((await call(on)).status).toBe(400);
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST000' } });
    expect((await call(on)).status).toBe(503);
  });
});

describe('pond-manifest', () => {
  const get = async (query: string) => (await manifest({ url: `https://x.test/api/pond-manifest${query}` } as never)).json();
  it('starts at the address that carries the pond', async () => {
    expect((await get('?t=0&pond=1-pabcdefghij-3-fk2-fk2-4-05-mo-1-300-0')).start_url).toBe('/?pond=1-pabcdefghij-3-fk2-fk2-4-05-mo-1-300-0');
    expect(await get('?t=1')).toMatchObject({ start_url: '/pondtest', scope: '/pondtest', display: 'standalone' });
  });
  it('ignores anything that is not a pond', async () => {
    expect((await get('?t=0&pond=https://evil.example/')).start_url).toBe('/');
  });
});
