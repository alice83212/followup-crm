import 'server-only';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import seed from './seed.json';
import type { Client, Meeting, Todo } from './types';

// 有設定 Supabase 就用資料庫；沒有就用記憶體裡的示範資料（本機零設定也能跑）
type Mem = { clients: Client[]; meetings: Meeting[]; todos: Todo[] };
const g = globalThis as unknown as { __mem?: Mem; __sb?: SupabaseClient };

function sb(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  if (!g.__sb) g.__sb = createClient(url, key, { auth: { persistSession: false } });
  return g.__sb;
}
// 資料庫是空的就自動放入示範資料
let seeded: Promise<void> | null = null;
async function ensureSeed(db: SupabaseClient) {
  if (!seeded) seeded = (async () => {
    const { count, error } = await db.from('clients').select('id', { count: 'exact', head: true });
    if (error) throw new Error(error.message);
    if (count) return;
    const S = seed as unknown as Mem;
    must(await db.from('clients').insert(S.clients).select('id'));
    must(await db.from('meetings').insert(S.meetings).select('id'));
    must(await db.from('todos').insert(S.todos).select('id'));
  })().catch((e) => { seeded = null; throw e; });
  return seeded;
}
function mem(): Mem {
  if (!g.__mem) g.__mem = structuredClone(seed) as unknown as Mem;
  return g.__mem;
}
// 重置示範資料：只清 clients / meetings / todos 三張示範表，再放回初始資料
export async function resetDemo() {
  const db = sb();
  if (!db) { g.__mem = structuredClone(seed) as unknown as Mem; return; }
  for (const t of ['todos', 'meetings', 'clients']) must(await db.from(t).delete().not('id', 'is', null).select('id'));
  const S = seed as unknown as Mem;
  must(await db.from('clients').insert(S.clients).select('id'));
  must(await db.from('meetings').insert(S.meetings).select('id'));
  must(await db.from('todos').insert(S.todos).select('id'));
  seeded = Promise.resolve();
}
export const storeMode = () => (sb() ? 'supabase' : 'memory');
async function dbReady(): Promise<SupabaseClient | null> {
  const db = sb();
  if (db) await ensureSeed(db);
  return db;
}

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

export async function listClients(): Promise<Client[]> {
  const db = await dbReady();
  if (db) return must(await db.from('clients').select('*').order('sort'));
  return [...mem().clients].sort((a, b) => a.sort - b.sort);
}
export async function getClient(id: string): Promise<Client | null> {
  return (await listClients()).find((c) => c.id === id) ?? null;
}
export async function updateClient(id: string, patch: Partial<Client>) {
  const db = await dbReady();
  if (db) return must(await db.from('clients').update(patch).eq('id', id).select().single());
  const c = mem().clients.find((x) => x.id === id);
  if (c) Object.assign(c, patch);
  return c;
}
export async function listMeetings(clientId?: string): Promise<Meeting[]> {
  const db = await dbReady();
  if (db) {
    let q = db.from('meetings').select('*').order('sort');
    if (clientId) q = q.eq('client_id', clientId);
    return must(await q);
  }
  return mem().meetings.filter((m) => !clientId || m.client_id === clientId).sort((a, b) => a.sort - b.sort);
}
export async function getMeeting(id: string): Promise<Meeting | null> {
  const db = await dbReady();
  if (db) return must(await db.from('meetings').select('*').eq('id', id).maybeSingle());
  return mem().meetings.find((m) => m.id === id) ?? null;
}
export async function addMeeting(m: Omit<Meeting, 'sort'>): Promise<Meeting> {
  // 新會議放在最前面：其他會議往後挪
  const others = await listMeetings(m.client_id);
  const row = { ...m, sort: 0 } as Meeting;
  const db = await dbReady();
  if (db) {
    for (const o of others) must(await db.from('meetings').update({ sort: o.sort + 1 }).eq('id', o.id).select());
    return must(await db.from('meetings').insert(row).select().single());
  }
  others.forEach((o) => (o.sort += 1));
  mem().meetings.push(row);
  return row;
}
export async function saveAnalysis(meetingId: string, analysis: Meeting['analysis'], todos: Omit<Todo, 'id' | 'meeting_id' | 'client_id' | 'sort' | 'done'>[]) {
  const m = await getMeeting(meetingId);
  if (!m) throw new Error('找不到會議');
  const rows: Todo[] = todos.map((t, i) => ({ ...t, id: `${meetingId}-t${i}-${Date.now().toString(36)}`, meeting_id: meetingId, client_id: m.client_id, done: false, sort: i }));
  const db = await dbReady();
  if (db) {
    must(await db.from('meetings').update({ analysis }).eq('id', meetingId).select());
    must(await db.from('todos').delete().eq('meeting_id', meetingId).select());
    if (rows.length) must(await db.from('todos').insert(rows).select());
    return;
  }
  m.analysis = analysis;
  mem().todos = mem().todos.filter((t) => t.meeting_id !== meetingId).concat(rows);
}
export async function listTodos(filter: { meetingId?: string; clientId?: string } = {}): Promise<Todo[]> {
  const db = await dbReady();
  if (db) {
    let q = db.from('todos').select('*').order('sort');
    if (filter.meetingId) q = q.eq('meeting_id', filter.meetingId);
    if (filter.clientId) q = q.eq('client_id', filter.clientId);
    return must(await q);
  }
  return mem().todos.filter((t) => (!filter.meetingId || t.meeting_id === filter.meetingId) && (!filter.clientId || t.client_id === filter.clientId)).sort((a, b) => a.sort - b.sort);
}
export async function updateTodo(id: string, patch: Partial<Todo>) {
  const db = await dbReady();
  if (db) return must(await db.from('todos').update(patch).eq('id', id).select().single());
  const t = mem().todos.find((x) => x.id === id);
  if (t) Object.assign(t, patch);
  return t;
}
