import { listClients, listMeetings, listTodos, storeMode } from '@/lib/store';
import { agentMode } from '@/lib/runAgent';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [clients, meetings, todos] = await Promise.all([listClients(), listMeetings(), listTodos()]);
    return Response.json({ clients, meetings, todos, mode: { store: storeMode(), agent: agentMode() } });
  } catch (e) {
    return Response.json({ error: String((e as Error).message || e) }, { status: 500 });
  }
}
