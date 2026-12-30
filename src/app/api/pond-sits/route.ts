import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '../../../lib/supabase';

// Records finished sits from the pond (public/demo). The table and its rules are in supabase/pond-sits.sql.
// Only a random pond id, the day, the time, the length and the code of a tester's link are kept. Nothing here may log a sit.

type Row = { id: string; pond: string; day: string; started_at: string; seconds: number; link?: string };

const POND = /^[pt][a-z0-9]{10}$/;
const LINK = /^[a-z0-9]{4}$/;
const LENGTHS = [10, 60, 180, 300, 600, 1200, 1800, 3600];
const DAY_MS = 864e5;

function toRow(value: unknown): Row | null {
  if (!value || typeof value !== 'object') return null;
  const { pond, day, at, seconds, link } = value as Record<string, unknown>;
  if (typeof pond !== 'string' || !POND.test(pond)) return null;
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return null;
  if (typeof at !== 'number' || !Number.isInteger(at)) return null;
  if (at > Date.now() + 2 * DAY_MS || at < Date.now() - 400 * DAY_MS) return null;
  if (typeof seconds !== 'number' || !LENGTHS.includes(seconds)) return null;
  const row: Row = { id: `${pond}-${at.toString(36)}`, pond, day, started_at: new Date(at).toISOString(), seconds };
  // a broken code loses the code, not the sit
  if (typeof link === 'string' && LINK.test(link)) row.link = link;
  return row;
}

export async function POST(request: NextRequest) {
  let sits: unknown;
  try {
    sits = (await request.json())?.sits;
  } catch {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }
  if (!Array.isArray(sits) || sits.length > 50) {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }

  // a sit that makes no sense is dropped, so it can't hold up the others
  const rows = sits.map(toRow).filter((row): row is Row => row !== null);

  try {
    const table = getSupabase().from('pond_sits');
    // one at a time: a sit that is already there (sent twice) is fine, and must not undo the rest
    for (const row of rows) {
      const { error } = await table.insert(row);
      if (error && error.code !== '23505') {
        console.error('pond-sits: not saved', error.code, error.message);
        return NextResponse.json({ error: 'not saved' }, { status: 503 });
      }
    }
  } catch (error) {
    console.error('pond-sits: not saved', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json({ error: 'not saved' }, { status: 503 });
  }
  return NextResponse.json({ saved: rows.length });
}
