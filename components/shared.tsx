'use client';
import { useEffect, useState } from 'react';
import type { Analysis, Client, Meeting, Todo } from '@/lib/types';

export type Data = { clients: Client[]; meetings: Meeting[]; todos: Todo[]; mode: { store: 'supabase' | 'memory'; agent: 'mock' | 'sandbox' | 'local' } };

// 客戶頁的「今天」：示範資料以 12/18（五）為準，面試時日期才會對得上
export const DEMO_TODAY = process.env.NEXT_PUBLIC_DEMO_TODAY || '2026-12-18';
export const SIGNATURE = '\n\nBest Regards,\n\nAlice Yang｜資深業務經理\n員工福利方案部\n電話：0912-345-678（示意）';
export const withSignature = (body: string) => (/Best Regards/i.test(body) ? body : body.trimEnd() + SIGNATURE);

export function fmtDate(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00');
  return `${d.getMonth() + 1}/${d.getDate()}（${'日一二三四五六'[d.getDay()]}）`;
}
export function daysFromToday(iso: string | null) {
  if (!iso) return 99;
  return Math.round((new Date(iso + 'T00:00:00').getTime() - new Date(DEMO_TODAY + 'T00:00:00').getTime()) / 86400000);
}

export async function patch(url: string, body: unknown) {
  const r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || '儲存失敗');
  return r.json();
}

export type AgentRun = { steps: string[]; running: boolean; error?: string };

// 把技術性的錯誤換成看得懂的提示
function friendly(msg: string): string {
  if (/api key|authentication|401|額度/i.test(msg)) return 'AI 金鑰有問題或額度用完了，請聯絡管理員檢查 ANTHROPIC_API_KEY。';
  if (/rate|429|overloaded|529/i.test(msg)) return 'AI 現在比較忙，請等一下再試一次。';
  if (/timeout|逾時|aborted/i.test(msg)) return 'AI 回應太久了，請再試一次。';
  if (/failed to fetch|network|load failed/i.test(msg)) return '連不上伺服器，請檢查網路後再試一次。';
  return msg.length > 80 ? 'AI 這次沒有完成，請再試一次。' : msg;
}

// 呼叫 /api/agent，一行一行讀進度；最多等 150 秒
export async function callAgent(body: Record<string, unknown>, onStep: (s: string) => void): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 150_000);
  try {
    let r: Response;
    try {
      r = await fetch('/api/agent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    } catch (e) { throw new Error(friendly(String((e as Error)?.message || e))); }
    if (!r.ok || !r.body) throw new Error(friendly((await r.json().catch(() => ({}))).error || `AI 呼叫失敗（${r.status}）`));
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '', result: any = null, err: string | null = null;
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try { chunk = await reader.read(); } catch (e) { throw new Error(friendly(String((e as Error)?.message || e))); }
      if (chunk.done) break;
      buf += dec.decode(chunk.value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let ev: any;
        try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === 'step') onStep(ev.text);
        else if (ev.type === 'result') result = ev.data;
        else if (ev.type === 'error') err = ev.message;
      }
    }
    if (err) throw new Error(friendly(err));
    if (!result) throw new Error('AI 沒有回傳結果，請再試一次。');
    return result;
  } finally {
    clearTimeout(timer);
  }
}

// AI 執行中只顯示一行「AI 整理中…」＋已經過幾秒，不列出中間步驟
export function Steps({ run, label = 'AI 處理中' }: { run: AgentRun | null; label?: string }) {
  const [sec, setSec] = useState(0);
  const running = !!run?.running;
  useEffect(() => {
    if (!running) return;
    setSec(0);
    const t0 = Date.now();
    const id = setInterval(() => setSec(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [running]);
  if (!run) return null;
  return (
    <div className="steps">
      {run.running && <div><span className="spin" />{label}…{sec > 0 ? `（${sec} 秒）` : ''}</div>}
      {!run.running && !run.error && <div><span style={{ color: 'var(--teal)' }}>✓</span>完成</div>}
      {run.error && <div style={{ color: 'var(--red)' }}>⚠ {run.error}</div>}
    </div>
  );
}

// 下載 .ics 檔，匯入 Google 日曆
export function downloadIcs(title: string, dateIso: string, note: string) {
  const d = dateIso.replace(/-/g, '');
  const next = new Date(dateIso + 'T00:00:00'); next.setDate(next.getDate() + 1);
  const d2 = `${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}${String(next.getDate()).padStart(2, '0')}`;
  const esc = (s: string) => s.replace(/[\\,;]/g, (m) => '\\' + m).replace(/\n/g, '\\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//followup-crm//TW', 'BEGIN:VEVENT', `UID:${Date.now()}@followup-crm`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${d2}`, `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(note)}`, 'BEGIN:VALARM', 'TRIGGER:-PT15H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `${title.slice(0, 20)}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// 「12/22（二）」→ 2026-12-22（找不到日期就回傳 null）
export function labelToIso(label: string | null): string | null {
  const m = label?.match(/(\d{1,2})\/(\d{1,2})/);
  if (!m) return null;
  const month = +m[1], day = +m[2];
  const year = month < 6 && +DEMO_TODAY.slice(5, 7) > 6 ? +DEMO_TODAY.slice(0, 4) + 1 : +DEMO_TODAY.slice(0, 4);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function latestMeeting(meetings: Meeting[], clientId: string) {
  return meetings.filter((m) => m.client_id === clientId).sort((a, b) => a.sort - b.sort)[0] || null;
}

export function emailOf(a: Analysis | null | undefined) {
  return a?.email || { to: '', subject: '', body: '' };
}

export async function copyText(t: string) {
  try { await navigator.clipboard.writeText(t); return true; } catch { return false; }
}
