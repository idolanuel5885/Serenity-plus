/** @jest-environment node */
const insert = jest.fn();
jest.mock('../../src/lib/supabase', () => ({ getSupabase: () => ({ from: () => ({ insert }) }) }));

import { POST } from '../../src/app/api/pond-sits/route';

const call = async (body: unknown, broken = false) => {
  const json = async () => {
    if (broken) throw new Error('not json');
    return body;
  };
  const response = await POST({ json } as never);
  return { status: response.status, body: await response.json() };
};
const at = Date.now() - 60_000;
const sit = { pond: 'pabcdefghij', day: '2026-12-24', at, seconds: 300 };

describe('pond-sits', () => {
  beforeEach(() => {
    insert.mockReset().mockResolvedValue({ error: null });
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('saves a sit', async () => {
    expect(await call({ sits: [sit] })).toEqual({ status: 200, body: { saved: 1 } });
    expect(insert).toHaveBeenCalledWith({
      id: `pabcdefghij-${at.toString(36)}`,
      pond: 'pabcdefghij',
      day: '2026-12-24',
      started_at: new Date(at).toISOString(),
      seconds: 300,
    });
  });

  it('drops nonsense and keeps only the four facts', async () => {
    const sits = [null, { ...sit, pond: 'x' }, { ...sit, seconds: 7 }, { ...sit, at: 5 }, { ...sit, day: '2026-13-99' }, { ...sit, name: 'someone' }];
    expect(await call({ sits })).toEqual({ status: 200, body: { saved: 1 } });
    expect(Object.keys(insert.mock.calls[0][0])).not.toContain('name');
  });

  it('keeps the code of a tester\'s link, and the sit even if the code is broken', async () => {
    expect((await call({ sits: [{ ...sit, link: 'k7m2' }, { ...sit, link: 'x; drop' }, { ...sit, link: 7 }] })).body).toEqual({ saved: 3 });
    expect(insert.mock.calls.map(([row]) => row.link)).toEqual(['k7m2', undefined, undefined]);
  });

  it('is fine with a sit sent twice', async () => {
    insert.mockResolvedValue({ error: { code: '23505' } });
    expect((await call({ sits: [sit] })).status).toBe(200);
  });

  it('says so when it could not save, so the phone keeps the sit', async () => {
    insert.mockResolvedValue({ error: { code: 'PGRST205', message: 'no table' } });
    expect((await call({ sits: [sit] })).status).toBe(503);
  });

  it('refuses broken requests', async () => {
    expect((await call({})).status).toBe(400);
    expect((await call(null)).status).toBe(400);
    expect((await call(null, true)).status).toBe(400);
  });
});
