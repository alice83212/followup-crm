'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Meeting, Todo } from '@/lib/types';
import { STAGES } from '@/lib/types';
import { MEET_SAMPLES } from '@/lib/samples';
import EmailEditor from './EmailEditor';
import { callAgent, downloadIcs, emailOf, labelToIso, patch, Steps, type AgentRun, type Data } from './shared';

export type MeetTab = 'points' | 'needs' | 'todos' | 'email';
const TABS: { k: MeetTab; l: string }[] = [
  { k: 'points', l: '會議重點' },
  { k: 'needs', l: '客戶需求' },
  { k: 'todos', l: '待辦事項' },
  { k: 'email', l: '寫給客戶的信' },
];
const QUICK = ['整理成三句話的會議摘要', '客戶講了哪些我要特別注意的？', '這位客戶跟上次比有什麼改變？'];

export default function MeetingsPage({ data, reload, setData, clientId, setClientId, tab, setTab, onToast }: {
  data: Data; reload: () => Promise<void>; setData: (f: (d: Data) => Data) => void;
  clientId: string; setClientId: (id: string) => void; tab: MeetTab; setTab: (t: MeetTab) => void; onToast: (t: string) => void;
}) {
  const client = data.clients.find((c) => c.id === clientId) || data.clients[0];
  const meetings = useMemo(() => data.meetings.filter((m) => m.client_id === client?.id).sort((a, b) => a.sort - b.sort), [data.meetings, client?.id]);
  const [meetingId, setMeetingId] = useState<string>('');
  const meeting: Meeting | undefined = meetings.find((m) => m.id === meetingId) || meetings[0];
  const todos = data.todos.filter((t) => t.meeting_id === meeting?.id).sort((a, b) => a.sort - b.sort);
  const [run, setRun] = useState<AgentRun | null>(null);
  const [askRun, setAskRun] = useState<AgentRun | null>(null);
  const [q, setQ] = useState('');
  const [answers, setAnswers] = useState<{ q: string; a: string[] }[]>([]);
  const [modal, setModal] = useState<'meet' | 'upload' | null>(null);

  useEffect(() => { setMeetingId(''); }, [clientId]);
  useEffect(() => { setAnswers([]); setRun(null); setAskRun(null); }, [meeting?.id]);

  async function analyze(id = meeting?.id) {
    if (!id) return;
    setRun({ steps: [], running: true });
    try {
      await callAgent({ mode: 'analyze', meetingId: id }, (s) => setRun((p) => ({ steps: [...(p?.steps || []), s], running: true })));
      await reload();
      setRun((p) => ({ steps: p?.steps || [], running: false }));
      onToast('AI 整理完成');
    } catch (e) {
      setRun((p) => ({ steps: p?.steps || [], running: false, error: (e as Error).message }));
    }
  }
  async function ask(question: string) {
    if (!question.trim() || !meeting) return;
    setAskRun({ steps: [], running: true });
    try {
      const r = await callAgent({ mode: 'ask', meetingId: meeting.id, question }, (s) => setAskRun((p) => ({ steps: [...(p?.steps || []), s], running: true })));
      setAnswers((a) => [{ q: question, a: r.answer || [] }, ...a]);
      setAskRun(null);
      setQ('');
    } catch (e) {
      setAskRun((p) => ({ steps: p?.steps || [], running: false, error: (e as Error).message }));
    }
  }
  async function toggleTodo(t: Todo, k: 'done' | 'in_calendar', v: boolean) {
    setData((d) => ({ ...d, todos: d.todos.map((x) => (x.id === t.id ? { ...x, [k]: v } : x)) }));
    try { await patch(`/api/todos/${encodeURIComponent(t.id)}`, { [k]: v }); } catch (e) { onToast((e as Error).message); }
  }
  async function setReminder(t: Todo, v: string) {
    setData((d) => ({ ...d, todos: d.todos.map((x) => (x.id === t.id ? { ...x, reminder: v } : x)) }));
    try { await patch(`/api/todos/${encodeURIComponent(t.id)}`, { reminder: v }); } catch (e) { onToast((e as Error).message); }
  }
  async function created(m: Meeting) {
    setModal(null);
    await reload();
    setClientId(m.client_id);
    setMeetingId(m.id);
    setTab('points');
    analyze(m.id);
  }

  if (!client) return <div className="card" style={{ padding: 30 }}>還沒有客戶資料。</div>;
  const a = meeting?.analysis;
  const meLike = (who: string) => /alice|我/i.test(who);

  return (
    <div className="mt-grid">
      <aside className="card clist" id="tour-clients-left">
        <div className="clist-h"><span>客戶名稱</span><span>最近會議</span></div>
        {data.clients.map((c) => {
          const lm = data.meetings.filter((m) => m.client_id === c.id).sort((x, y) => x.sort - y.sort)[0];
          return (
            <button key={c.id} className={'citem' + (c.id === client.id ? ' on' : '')} onClick={() => setClientId(c.id)}>
              <div className="row" style={{ justifyContent: 'space-between' }}><b>{c.name}</b><span>{lm?.date_label?.replace(/（.*/, '')}</span></div>
              <div className="row" style={{ justifyContent: 'space-between' }}><span>{lm?.title || '尚無會議'}</span><span className={`tag s${c.stage}`}>{STAGES[c.stage]}</span></div>
            </button>
          );
        })}
      </aside>

      <section style={{ minWidth: 0 }}>
        <div className="card mhead" id="tour-import">
          <div className="grow">
            <div className="small muted">目前客戶與會議</div>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: 19 }}>{client.name}・{meeting?.date_label?.replace(/（.*/, '')} {meeting?.title}</h1>
              {meetings.length > 1 && (
                <select value={meeting?.id} onChange={(e) => setMeetingId(e.target.value)} aria-label="切換會議">
                  {meetings.map((m) => <option key={m.id} value={m.id}>{m.date_label} {m.title}</option>)}
                </select>
              )}
            </div>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button className="btn primary" onClick={() => setModal('meet')}>從 Google Meet 匯入</button>
            <button className="btn" onClick={() => setModal('upload')}>自行上傳逐字稿</button>
            <button className="btn sm" disabled>Zoom <span className="soon">即將支援</span></button>
            <button className="btn sm" disabled>Teams <span className="soon">即將支援</span></button>
          </div>
        </div>

        <div className="two">
          <div className="card tr" id="tour-transcript">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
              <h2>會議逐字稿</h2>
              <span className="small muted">{meeting?.source === 'upload' ? '自行上傳' : 'Google Meet'}・{meeting?.transcript.length} 句</span>
            </div>
            {meeting?.transcript.map((l, i) => (
              <div key={i} className="tr-line"><span className="t">{l.t}</span><div><span className={'w' + (meLike(l.who) ? ' me' : '')}>{l.who}</span>{l.text}</div></div>
            ))}
          </div>

          <div className="card ai" id="tour-ai">
            <div className="tabs" id="tour-tabs">
              {TABS.map((t) => <button key={t.k} id={`tab-${t.k}`} className={tab === t.k ? 'on' : ''} onClick={() => setTab(t.k)}>{t.l}</button>)}
            </div>
            <div className="tabbody">
              {!a ? (
                <div style={{ textAlign: 'center', padding: '30px 10px' }}>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>這場會議還沒整理</div>
                  <div className="small muted" style={{ margin: '6px 0 14px' }}>AI 會讀逐字稿、對照這位客戶過去的會議，整理出重點、需求、待辦和跟進信。</div>
                  <button className="btn primary" disabled={run?.running} onClick={() => analyze()}>✨ 用 AI 整理這場會議</button>
                  <div style={{ textAlign: 'left', maxWidth: 360, margin: '0 auto' }}><Steps run={run} label="AI 整理中" /></div>
                </div>
              ) : (
                <>
                  {run && <div className="box" style={{ marginBottom: 12 }}><Steps run={run} label="AI 整理中" /></div>}
                  {tab === 'points' && (
                    <div>
                      <div className="row" style={{ justifyContent: 'space-between' }}>
                        <h2>AI 整理的會議重點</h2>
                        <button className="btn ghost sm" disabled={run?.running} onClick={() => analyze()}>↻ 重新整理</button>
                      </div>
                      {a.points.map((p, i) => <div key={i} className="pt"><span className="who">{p.who}</span><span>{p.text}</span></div>)}
                      <div className="box" style={{ marginTop: 12 }}>
                        <div className="small"><b>我答應客戶的事：</b>{a.promise}</div>
                        <div className="small" style={{ marginTop: 4 }}><b>建議階段：</b>{a.stage_text} <span className="muted">{a.stage_note}</span></div>
                      </div>
                      <div style={{ marginTop: 16 }} id="tour-ask">
                        <div className="small" style={{ fontWeight: 700, marginBottom: 6 }}>💬 問 AI 這場會議</div>
                        <div className="chips">{QUICK.map((s) => <button key={s} className="chip" disabled={askRun?.running} onClick={() => ask(s)}>{s}</button>)}</div>
                        <div className="ask">
                          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`例如：${client.who}對預算怎麼說？`} onKeyDown={(e) => { if (e.key === 'Enter') ask(q); }} />
                          <button className="btn primary sm" disabled={!q.trim() || askRun?.running} onClick={() => ask(q)}>送出</button>
                        </div>
                        <Steps run={askRun} label="AI 回答中" />
                        {answers.map((x, i) => (
                          <div key={i} className="box" style={{ marginTop: 10, background: '#fff', border: '1px solid var(--line)' }}>
                            <div className="small muted">問：{x.q}</div>
                            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{x.a.map((s, j) => <li key={j}>{s}</li>)}</ul>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {tab === 'needs' && (
                    <div>
                      <h2>客戶需求</h2>
                      <div className="small muted" style={{ marginBottom: 8 }}>{a.need_summary}</div>
                      {a.needs.map((n, i) => (
                        <div key={i} className="need"><span className="l">{n.label}</span><span>{n.value} {n.pending && <span className="tag pending">待確認</span>}</span></div>
                      ))}
                      <div className="small muted" style={{ marginTop: 10 }}>會議中沒講清楚的，AI 會標「待確認」，不會自己補數字。</div>
                    </div>
                  )}
                  {tab === 'todos' && (
                    <div>
                      <h2>接下來要做的事</h2>
                      {todos.length === 0 && <div className="muted small" style={{ marginTop: 8 }}>沒有待辦。</div>}
                      {todos.map((t) => {
                        const iso = labelToIso(t.due_label);
                        return (
                          <div key={t.id} className={'todo' + (t.done ? ' done' : '')}>
                            <button className={'cb' + (t.done ? ' on' : '')} aria-label="完成" onClick={() => toggleTodo(t, 'done', !t.done)}>{t.done ? '✓' : ''}</button>
                            <div className="grow">
                              <div className="tx"><span className="due">{t.due_label}</span>　{t.owner === 'me' ? '我' : client.who}：{t.text}</div>
                              <div className="row small" style={{ marginTop: 4, flexWrap: 'wrap' }}>
                                <span className="muted">🔔 提醒</span>
                                <select className="mini" value={t.reminder || ''} onChange={(e) => setReminder(t, e.target.value)}>
                                  {[t.reminder || '', '前一天 9:00', '當天 9:00', '前一天 9:00＋當天 9:00', '不提醒'].filter((v, i, arr) => v && arr.indexOf(v) === i).map((v) => <option key={v}>{v}</option>)}
                                </select>
                                {iso && t.owner === 'me' && (
                                  <button className={'mini' + (t.in_calendar ? ' on' : '')} onClick={() => { downloadIcs(`${client.name}：${t.text}`, iso, `${client.contact}\n${meeting?.title}`); toggleTodo(t, 'in_calendar', true); }}>
                                    {t.in_calendar ? '✓ 已加到 Google 日曆' : '📅 加到 Google 日曆'}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      <div className="small muted" style={{ marginTop: 10 }}>「加到 Google 日曆」會下載 .ics 檔，打開就能匯入日曆。</div>
                    </div>
                  )}
                  {tab === 'email' && meeting && <EmailEditor meetingId={meeting.id} initial={emailOf(a)} onToast={onToast} />}
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {modal === 'meet' && <MeetModal clientId={client.id} data={data} onClose={() => setModal(null)} onCreated={created} />}
      {modal === 'upload' && <UploadModal clientId={client.id} data={data} onClose={() => setModal(null)} onCreated={created} />}
    </div>
  );
}

async function createMeeting(body: Record<string, unknown>): Promise<Meeting> {
  const r = await fetch('/api/meetings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || '建立失敗');
  return j;
}

function MeetModal({ data, onClose, onCreated }: { clientId: string; data: Data; onClose: () => void; onCreated: (m: Meeting) => void }) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  return (
    <>
      <div className="modal-shade" onClick={onClose} />
      <div className="modal" role="dialog" aria-label="從 Google Meet 匯入">
        <div className="drawer-h"><div className="grow"><h2>從 Google Meet 匯入</h2><div className="small muted">選一場有錄影和逐字稿的會議，AI 會自動整理。示範版使用範例錄影。</div></div><button className="x" onClick={onClose}>×</button></div>
        <div className="drawer-b">
          {MEET_SAMPLES.map((s) => {
            const c = data.clients.find((x) => x.id === s.client_id);
            return (
              <button key={s.id} className="meetpick" disabled={!!busy} onClick={async () => {
                setBusy(s.id); setErr('');
                try { onCreated(await createMeeting({ client_id: s.client_id, title: s.title, text: s.text, source: 'google_meet' })); }
                catch (e) { setErr((e as Error).message); setBusy(''); }
              }}>
                <span style={{ fontSize: 22 }}>🎥</span>
                <div className="grow"><b>{c?.name}・{s.title}</b><div className="small muted">{s.when}・{s.minutes} 分鐘・有逐字稿</div></div>
                <span className="btn primary sm">{busy === s.id ? '匯入中…' : '匯入並整理'}</span>
              </button>
            );
          })}
          {err && <div style={{ color: 'var(--red)' }}>{err}</div>}
        </div>
      </div>
    </>
  );
}

function UploadModal({ clientId, data, onClose, onCreated }: { clientId: string; data: Data; onClose: () => void; onCreated: (m: Meeting) => void }) {
  const [cid, setCid] = useState(clientId);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="modal-shade" onClick={onClose} />
      <div className="modal" role="dialog" aria-label="自行上傳逐字稿">
        <div className="drawer-h"><div className="grow"><h2>自行上傳逐字稿</h2><div className="small muted">上傳 .txt 檔或直接貼上。格式像「[00:12] 林課長：……」或「林課長：……」都可以。</div></div><button className="x" onClick={onClose}>×</button></div>
        <div className="drawer-b">
          <label className="lbl">客戶</label>
          <select className="field" value={cid} onChange={(e) => setCid(e.target.value)}>{data.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <label className="lbl">會議名稱</label>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：三節禮券需求訪談" />
          <label className="lbl">逐字稿</label>
          <div className="row" style={{ marginBottom: 6 }}>
            <button className="btn sm" onClick={() => fileRef.current?.click()}>選擇 .txt 檔</button>
            <button className="btn ghost sm" onClick={async () => setText(await (await fetch('/sample-transcript.txt')).text())}>放入範例逐字稿</button>
            <input ref={fileRef} type="file" accept=".txt,text/plain" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
          </div>
          <textarea className="field" style={{ minHeight: 200 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="把逐字稿貼在這裡" />
          {err && <div style={{ color: 'var(--red)', marginTop: 6 }}>{err}</div>}
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button className="btn" onClick={onClose}>取消</button>
            <button className="btn primary" disabled={busy || !text.trim()} onClick={async () => {
              setBusy(true); setErr('');
              try { onCreated(await createMeeting({ client_id: cid, title: title || '新會議', text, source: 'upload' })); }
              catch (e) { setErr((e as Error).message); setBusy(false); }
            }}>{busy ? '上傳中…' : '上傳並用 AI 整理'}</button>
          </div>
        </div>
      </div>
    </>
  );
}
