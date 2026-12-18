import { addMeeting, getClient } from '@/lib/store';
import { todayTaipei } from '@/lib/today';
import type { Line } from '@/lib/types';

// 把貼上的逐字稿轉成一行一句。支援「[00:12] 林課長：……」「林課長: ……」或 Google Meet 匯出的格式
function parseTranscript(text: string): Line[] {
  const out: Line[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const s = raw.trim();
    if (!s) continue;
    const m = s.match(/^(?:\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*)?([^:：]{1,20})[:：]\s*(.+)$/);
    if (m) out.push({ t: m[1] || '', who: m[2].trim(), text: m[3].trim() });
    else if (out.length) out[out.length - 1].text += ' ' + s;
    else out.push({ t: '', who: '未標示', text: s });
  }
  return out.slice(0, 600);
}

export async function POST(req: Request) {
  const body = await req.json();
  const client = await getClient(String(body.client_id || ''));
  if (!client) return Response.json({ error: '請先選擇客戶' }, { status: 400 });
  const transcript = parseTranscript(String(body.text || '').slice(0, 200_000));
  if (transcript.length < 2) return Response.json({ error: '逐字稿內容太少，至少要兩句對話' }, { status: 400 });
  const today = todayTaipei();
  const m = await addMeeting({
    id: `${client.id}-u${Date.now().toString(36)}`,
    client_id: client.id,
    date_label: today.short,
    title: String(body.title || '新會議').slice(0, 60),
    started_at: new Date().toISOString(),
    duration_min: null,
    source: body.source === 'google_meet' ? 'google_meet' : 'upload',
    transcript,
    analysis: null,
    past_points: null,
  });
  return Response.json(m);
}
