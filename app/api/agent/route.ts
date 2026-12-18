import { getClient, getMeeting, listMeetings, listTodos, saveAnalysis } from '@/lib/store';
import { runAgent, type AgentEvent } from '@/lib/runAgent';
import { todayTaipei } from '@/lib/today';

export const maxDuration = 300;

// 回傳 NDJSON 串流：一行一個事件（進度 step、結果 result、錯誤 error）
export async function POST(req: Request) {
  const body = await req.json();
  const mode = body.mode;
  if (!['analyze', 'ask', 'polish', 'help'].includes(mode)) return Response.json({ error: '不支援的模式' }, { status: 400 });
  if (mode === 'help') {
    const q = typeof body.question === 'string' ? body.question.trim().slice(0, 300) : '';
    if (!q) return Response.json({ error: '請輸入問題' }, { status: 400 });
    return streamEvents(runAgent({ mode: 'help', client: {}, meeting: {}, history: [], today: todayTaipei().label, question: q } as any));
  }
  const meeting = await getMeeting(String(body.meetingId || ''));
  if (!meeting) return Response.json({ error: '找不到會議' }, { status: 404 });
  const client = await getClient(meeting.client_id);
  const past = (await listMeetings(meeting.client_id)).filter((m) => m.id !== meeting.id);
  const history = past.map((m) => ({
    date_label: m.date_label, title: m.title,
    points: m.analysis?.points?.map((p) => (p.who ? `${p.who}：${p.text}` : p.text)) || m.past_points || [],
    transcript: m.transcript,
  }));
  const job = {
    mode, client, history, today: todayTaipei().label,
    meeting: { title: meeting.title, date_label: meeting.date_label, transcript: meeting.transcript, analysis: meeting.analysis },
    question: typeof body.question === 'string' ? body.question.slice(0, 500) : undefined,
    tone: typeof body.tone === 'string' ? body.tone : undefined,
    custom: typeof body.custom === 'string' && body.custom.trim() ? body.custom.slice(0, 200) : undefined,
    email: body.email && typeof body.email.body === 'string' ? { subject: String(body.email.subject || ''), body: body.email.body.slice(0, 8000) } : undefined,
    mockTodos: mode === 'analyze' ? (await listTodos({ meetingId: meeting.id })).map(({ due_label, owner, text, reminder }) => ({ due_label, owner, text, reminder })) : undefined,
  };

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (ev: AgentEvent | Record<string, unknown>) => ctrl.enqueue(enc.encode(JSON.stringify(ev) + '\n'));
      try {
        for await (const ev of runAgent(job as any)) {
          if (ev.type === 'result' && mode === 'analyze') {
            const { todos = [], email, ...rest } = ev.data || {};
            const analysis = { ...rest, email: { to: client?.contact || '', subject: email?.subject || '', body: email?.body || '' } };
            await saveAnalysis(meeting.id, analysis, todos.map((t: any) => ({ due_label: t.due_label, owner: t.owner === 'client' ? 'client' : 'me', text: t.text, reminder: t.reminder || null, in_calendar: false })));
            send({ type: 'result', data: analysis, cost_usd: ev.cost_usd });
          } else {
            if (ev.type === 'error') console.error(`[agent] ${mode} error:`, ev.message);
            send(ev);
          }
        }
      } catch (e) {
        send({ type: 'error', message: String((e as Error)?.message || e) });
      } finally {
        ctrl.close();
      }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
}

function streamEvents(events: AsyncGenerator<AgentEvent>) {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      try {
        for await (const ev of events) {
          if (ev.type === 'error') console.error('[agent] help error:', ev.message);
          ctrl.enqueue(enc.encode(JSON.stringify(ev) + '\n'));
        }
      }
      catch (e) { ctrl.enqueue(enc.encode(JSON.stringify({ type: 'error', message: String((e as Error)?.message || e) }) + '\n')); }
      finally { ctrl.close(); }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
}
