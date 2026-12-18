import { listClients, listMeetings, listTodos, storeMode } from '@/lib/store';
import { agentMode } from '@/lib/runAgent';
import { connection } from 'next/server';


export async function GET() {
  await connection(); // 每次都讀最新資料，不在 build 時預先產生
  try {
    const [clients, meetings, todos] = await Promise.all([listClients(), listMeetings(), listTodos()]);
    return Response.json({ clients, meetings, todos, mode: { store: storeMode(), agent: agentMode() } });
  } catch (e) {
    return Response.json({ error: String((e as Error).message || e) }, { status: 500 });
  }
}
