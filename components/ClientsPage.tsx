'use client';
import { useEffect, useMemo, useState } from 'react';
import type { Client, ClientProfile, Meeting } from '@/lib/types';
import { STAGES } from '@/lib/types';
import EmailEditor from './EmailEditor';
import { daysFromToday, emailOf, fmtDate, latestMeeting, patch, type Data } from './shared';

type Filter = 'all' | 'today' | 'overdue' | 'week';
export type Panel = { kind: 'client' | 'mail'; id: string } | null;

export default function ClientsPage({ data, setData, view, setView, panel, setPanel, onToast, openMeeting }: {
  data: Data; setData: (f: (d: Data) => Data) => void; view: 'list' | 'board'; setView: (v: 'list' | 'board') => void;
  panel: Panel; setPanel: (p: Panel) => void; onToast: (t: string, undo?: () => void) => void; openMeeting: (clientId: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [done, setDone] = useState<string[]>([]);
  const [showDone, setShowDone] = useState(false);
  const [tr, setTr] = useState<Meeting | null>(null);
  const key = 'followup-done-' + (process.env.NEXT_PUBLIC_DEMO_TODAY || '2026-12-18');
  useEffect(() => { try { setDone(JSON.parse(localStorage.getItem(key) || '[]')); } catch {} }, [key]);
  const saveDone = (v: string[]) => { setDone(v); localStorage.setItem(key, JSON.stringify(v)); };

  const clients = data.clients;
  const isToday = (c: Client) => daysFromToday(c.due_date) <= 0;
  const isOverdue = (c: Client) => daysFromToday(c.due_date) < 0;
  const isWeek = (c: Client) => c.stage === 3 || (c.stage === 2 && daysFromToday(c.due_date) <= 3);
  const todayList = clients.filter(isToday).sort((a, b) => daysFromToday(a.due_date) - daysFromToday(b.due_date));
  const open = todayList.filter((c) => !done.includes(c.id));
  const finished = todayList.filter((c) => done.includes(c.id));
  const shown = useMemo(() => clients.filter((c) => filter === 'all' || (filter === 'today' ? isToday(c) : filter === 'overdue' ? isOverdue(c) : isWeek(c)))
    .sort((a, b) => daysFromToday(a.due_date) - daysFromToday(b.due_date)), [clients, filter]); // eslint-disable-line

  async function moveStage(c: Client, stage: number) {
    if (stage < 0 || stage > 4 || stage === c.stage) return;
    const old = c.stage;
    setData((d) => ({ ...d, clients: d.clients.map((x) => (x.id === c.id ? { ...x, stage } : x)) }));
    try {
      await patch(`/api/clients/${c.id}`, { stage });
      onToast(`${c.name} 移到「${STAGES[stage]}」`, () => moveStage({ ...c, stage }, old));
    } catch (e) { onToast((e as Error).message); setData((d) => ({ ...d, clients: d.clients.map((x) => (x.id === c.id ? { ...x, stage: old } : x)) })); }
  }
  function check(c: Client) {
    const next = [...done, c.id];
    saveDone(next);
    onToast(`${c.name} 已完成`, () => saveDone(next.filter((x) => x !== c.id)));
  }

  const stat = (f: Filter, n: number, k: string, go: string, color?: string) => (
    <button className={'stat' + (filter === f ? ' on' : '')} onClick={() => setFilter(filter === f && f !== 'all' ? 'all' : f)}>
      <div className="k">{k}</div><div className="n" style={{ color }}>{n}</div><div className="go">{go} ›</div>
    </button>
  );

  const due = (c: Client) => {
    const d = daysFromToday(c.due_date);
    return <span>{fmtDate(c.due_date)} {d < 0 ? <span className="tag red">逾期 {-d} 天</span> : d === 0 ? <span className="tag orange">今天</span> : null}</span>;
  };

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div><h1>客戶管理</h1><div className="small muted">今天是 {fmtDate(process.env.NEXT_PUBLIC_DEMO_TODAY || '2026-12-18')}（示範日期）</div></div>
      </div>
      <div className="stats">
        {stat('today', todayList.length, '今天要跟進', '看是誰（含逾期）', 'var(--orange)')}
        {stat('overdue', clients.filter(isOverdue).length, '逾期未跟進', '看是誰', 'var(--red)')}
        {stat('week', clients.filter(isWeek).length, '本週可能成交', '看是誰', 'var(--green)')}
        {stat('all', clients.length, '全部客戶', '顯示全部')}
      </div>

      <div className="card today" id="tour-today">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div><h2>今日待辦清單 <span className="tag orange" style={{ marginLeft: 4 }}>{open.length}</span></h2><div className="small muted">點客戶名稱看詳情，或直接寫跟進信。做完打勾，勾錯可以復原。</div></div>
        </div>
        {open.length === 0 && <div className="small muted" style={{ marginTop: 10 }}>🎉 今天的跟進都完成了！</div>}
        {open.map((c, i) => (
          <div key={c.id} className="trow">
            <button className="cb" aria-label="完成" onClick={() => check(c)} />
            <div className="grow">
              <button className="name" onClick={() => setPanel({ kind: 'client', id: c.id })}>{c.name}</button>
              <span className="small muted">　{c.contact}</span>
              <div className="small tx">{c.next_step}　{due(c)}</div>
            </div>
            <button className="btn sm" id={i === 0 ? 'tour-mailbtn' : undefined} onClick={() => setPanel({ kind: 'mail', id: c.id })}>✉ 寫跟進信</button>
          </div>
        ))}
        {finished.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <button className="btn ghost sm" onClick={() => setShowDone((v) => !v)}>已完成 {finished.length} {showDone ? '▴' : '▾'}</button>
            {showDone && finished.map((c) => (
              <div key={c.id} className="trow done">
                <button className="cb on" aria-label="取消完成" onClick={() => saveDone(done.filter((x) => x !== c.id))}>✓</button>
                <div className="grow"><b className="tx">{c.name}</b><div className="small tx">{c.next_step}</div></div>
                <button className="btn ghost sm" onClick={() => saveDone(done.filter((x) => x !== c.id))}>復原</button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card" style={{ marginTop: 18, padding: '16px 18px' }} id="tour-overview">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap' }}>
          <div><h2>客戶跟進總覽{filter !== 'all' && <span className="tag" style={{ marginLeft: 8 }}>篩選中・<button className="btn ghost sm" style={{ padding: 0 }} onClick={() => setFilter('all')}>顯示全部</button></span>}</h2>
            <div className="small muted">所有客戶目前在哪個成交階段、下一步要做什麼。點任一客戶查看詳細資料。</div></div>
          <div className="seg" id="tour-seg">
            <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>清單</button>
            <button className={view === 'board' ? 'on' : ''} onClick={() => setView('board')}>看板</button>
          </div>
        </div>
        {view === 'list' ? (
          <table className="list" id="tour-list">
            <thead><tr><th>客戶</th><th>窗口</th><th>階段</th><th>金額</th><th>下一步</th><th>期限</th><th /></tr></thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} className="click" onClick={() => setPanel({ kind: 'client', id: c.id })}>
                  <td><b>{c.name}</b></td><td className="small">{c.contact}</td><td><span className={`tag s${c.stage}`}>{STAGES[c.stage]}</span></td>
                  <td className="small">{c.amount_label}</td><td className="small">{c.next_step}</td><td className="small">{due(c)}</td><td><span className="view">查看 ›</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Board clients={shown} onOpen={(id) => setPanel({ kind: 'client', id })} onMove={moveStage} />
        )}
      </div>

      {panel && (() => {
        const c = clients.find((x) => x.id === panel.id);
        if (!c) return null;
        return panel.kind === 'client'
          ? <ClientPanel c={c} data={data} onClose={() => setPanel(null)} onMail={() => setPanel({ kind: 'mail', id: c.id })} onTr={setTr} openMeeting={openMeeting} onProfile={(p) => { setData((d) => ({ ...d, clients: d.clients.map((x) => (x.id === c.id ? { ...x, profile: p } : x)) })); onToast('已儲存客戶資料'); }} />
          : <MailPanel c={c} data={data} onClose={() => setPanel(null)} onClient={() => setPanel({ kind: 'client', id: c.id })} onToast={onToast} openMeeting={openMeeting} />;
      })()}
      {tr && <TranscriptModal m={tr} c={clients.find((x) => x.id === tr.client_id)!} onClose={() => setTr(null)} />}
    </div>
  );
}

function Board({ clients, onOpen, onMove }: { clients: Client[]; onOpen: (id: string) => void; onMove: (c: Client, s: number) => void }) {
  const [over, setOver] = useState(-1);
  const [drag, setDrag] = useState<string | null>(null);
  return (
    <div className="board" id="tour-board">
      {STAGES.map((s, i) => {
        const list = clients.filter((c) => c.stage === i);
        const sum = list.reduce((n, c) => n + (c.amount || 0), 0);
        return (
          <div key={s} className={'col' + (over === i ? ' over' : '')}
            onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragLeave={() => setOver(-1)}
            onDrop={(e) => { e.preventDefault(); setOver(-1); const c = clients.find((x) => x.id === (drag || e.dataTransfer.getData('text/plain'))); if (c) onMove(c, i); setDrag(null); }}>
            <div className="col-h"><span>{s}</span><span className="muted">{list.length} 筆・{sum ? `約 ${sum} 萬` : '—'}</span></div>
            {list.map((c) => (
              <div key={c.id} className="kcard" draggable onDragStart={(e) => { setDrag(c.id); e.dataTransfer.setData('text/plain', c.id); }} onClick={() => onOpen(c.id)}>
                <b>{c.name}</b>
                <div className="small muted">{c.amount_label}</div>
                <div className="small" style={{ marginTop: 4 }}>{c.next_step}</div>
                <div className="row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
                  <button className="arr" disabled={i === 0} aria-label="往前一階段" onClick={(e) => { e.stopPropagation(); onMove(c, i - 1); }}>←</button>
                  <span className="small muted">{fmtDate(c.due_date)}</span>
                  <button className="arr" disabled={i === 4} aria-label="往下一階段" onClick={(e) => { e.stopPropagation(); onMove(c, i + 1); }}>→</button>
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

const PROFILE_FIELDS: [keyof ClientProfile, string][] = [
  ['company', '公司'], ['contact_name', '窗口'], ['title', '職稱'], ['phone', '電話'],
  ['email', 'Email'], ['type', '客戶類型'], ['owner', '負責業務'], ['note', '備註'],
];
const EMPTY_PROFILE: ClientProfile = { company: '', contact_name: '', title: '', phone: '', email: '', type: '', owner: '', note: '' };

// 客戶基本資料：可編輯，存進資料庫
function ProfileCard({ c, onSaved }: { c: Client; onSaved: (p: ClientProfile) => void }) {
  const p = { ...EMPTY_PROFILE, company: c.name, ...(c.profile || {}) };
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState<ClientProfile>(p);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { setEdit(false); setErr(''); }, [c.id]);
  const save = async () => {
    setSaving(true); setErr('');
    try { await patch(`/api/clients/${c.id}`, { profile: form }); onSaved(form); setEdit(false); }
    catch (e) { setErr((e as Error).message || '儲存失敗，請再試一次'); }
    finally { setSaving(false); }
  };
  return (
    <div className="box profile">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <div className="small" style={{ fontWeight: 700 }}>客戶基本資料</div>
        {!edit
          ? <button className="btn ghost sm" onClick={() => { setForm(p); setEdit(true); }}>✎ 編輯</button>
          : <div className="row" style={{ gap: 6 }}>
              <button className="btn ghost sm" disabled={saving} onClick={() => setEdit(false)}>取消</button>
              <button className="btn primary sm" disabled={saving} onClick={save}>{saving ? '儲存中…' : '儲存'}</button>
            </div>}
      </div>
      <div className="pgrid">
        {PROFILE_FIELDS.map(([k, l]) => (
          <div key={k} className={k === 'note' || k === 'company' ? 'full' : ''}>
            <div className="l">{l}</div>
            {edit
              ? (k === 'note'
                ? <textarea className="field" rows={2} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
                : <input className="field" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />)
              : <div className="v">{k === 'email' && p[k] ? <a href={`mailto:${p[k]}`}>{p[k]}</a> : k === 'phone' && p[k] ? <a href={`tel:${p[k]}`}>{p[k]}</a> : (p[k] || '—')}</div>}
          </div>
        ))}
      </div>
      {err && <div className="small" style={{ color: 'var(--red)', marginTop: 6 }}>⚠ {err}</div>}
    </div>
  );
}

function ClientPanel({ c, data, onClose, onMail, onTr, openMeeting, onProfile }: { c: Client; data: Data; onClose: () => void; onMail: () => void; onTr: (m: Meeting) => void; openMeeting: (id: string) => void; onProfile: (p: ClientProfile) => void }) {
  const meetings = data.meetings.filter((m) => m.client_id === c.id).sort((a, b) => a.sort - b.sort);
  const [openIdx, setOpenIdx] = useState<number[]>([0]);
  const latest = meetings[0];
  return (
    <>
      <div className="shade" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={`${c.name} 客戶資料`}>
        <div className="drawer-h">
          <div className="grow"><h2 style={{ fontSize: 19 }}>{c.name}</h2><div className="small muted">{c.contact}・<span className={`tag s${c.stage}`}>{STAGES[c.stage]}</span>・{c.amount_label}</div></div>
          <button className="x" onClick={onClose} aria-label="關閉">×</button>
        </div>
        <div className="drawer-b">
          <ProfileCard c={c} onSaved={onProfile} />
          <div className="box" style={{ marginTop: 10 }}><div className="small" style={{ fontWeight: 700 }}>目前進度總結</div><div>{c.summary || '—'}</div>
            <div className="small" style={{ marginTop: 6 }}><b>下一步：</b>{c.next_step}（{fmtDate(c.due_date)}）</div></div>
          <div className="row" style={{ margin: '12px 0' }}>
            <button className="btn primary sm" onClick={onMail}>✉ 寫跟進信</button>
            <button className="btn sm" onClick={() => openMeeting(c.id)}>到會議整理頁</button>
          </div>
          <h2 style={{ margin: '14px 0 10px' }}>會議紀錄</h2>
          <div className="tl">
            {meetings.map((m, i) => {
              const pts = m.analysis?.points?.map((p) => (p.who ? `${p.who}：${p.text}` : p.text)) || m.past_points || [];
              const isOpen = openIdx.includes(i);
              return (
                <div key={m.id} className="tl-item">
                  <button className="tl-head" onClick={() => setOpenIdx(isOpen ? openIdx.filter((x) => x !== i) : [...openIdx, i])}>
                    <span>{m.date_label} {m.title}{i === 0 && <span className="tag" style={{ marginLeft: 6 }}>最新</span>}</span><span className="muted">{isOpen ? '▴' : '▾'}</span>
                  </button>
                  {isOpen && (
                    <div style={{ marginTop: 6 }}>
                      <ul style={{ margin: 0, paddingLeft: 18 }}>{pts.map((p, j) => <li key={j} className="small">{p}</li>)}</ul>
                      <button className="btn ghost sm" style={{ paddingLeft: 0 }} onClick={() => onTr(m)}>📄 查看完整逐字稿（{m.transcript.length} 句）›</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {latest?.analysis && (
            <>
              <h2 style={{ margin: '14px 0 6px' }}>客戶需求</h2>
              {latest.analysis.needs.map((n, i) => <div key={i} className="need"><span className="l">{n.label}</span><span>{n.value} {n.pending && <span className="tag pending">待確認</span>}</span></div>)}
            </>
          )}
        </div>
      </aside>
    </>
  );
}

function MailPanel({ c, data, onClose, onClient, onToast, openMeeting }: { c: Client; data: Data; onClose: () => void; onClient: () => void; onToast: (t: string) => void; openMeeting: (id: string) => void }) {
  const m = latestMeeting(data.meetings, c.id);
  return (
    <>
      <div className="shade" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={`寫信給 ${c.name}`}>
        <div className="drawer-h">
          <div className="grow"><h2 style={{ fontSize: 18 }}>寫跟進信</h2><div className="small muted">{c.name}・下一步：{c.next_step}　<button className="btn ghost sm" style={{ padding: 0 }} onClick={onClient}>查看客戶資料 ›</button></div></div>
          <button className="x" onClick={onClose} aria-label="關閉">×</button>
        </div>
        <div className="drawer-b">
          {m?.analysis ? <EmailEditor meetingId={m.id} initial={emailOf(m.analysis)} onToast={onToast} /> : (
            <div className="box">最新一場會議還沒用 AI 整理，先到會議整理頁按「用 AI 整理這場會議」，跟進信就會自動寫好。
              <div style={{ marginTop: 8 }}><button className="btn primary sm" onClick={() => openMeeting(c.id)}>去整理</button></div></div>
          )}
        </div>
      </aside>
    </>
  );
}

function TranscriptModal({ m, c, onClose }: { m: Meeting; c: Client; onClose: () => void }) {
  return (
    <>
      <div className="modal-shade" style={{ zIndex: 72 }} onClick={onClose} />
      <div className="modal" style={{ zIndex: 73 }} role="dialog" aria-label="完整逐字稿">
        <div className="drawer-h">
          <div className="grow"><h2>{c.name}・{m.title}</h2><div className="small muted">{m.date_label}・{m.source === 'upload' ? '自行上傳' : 'Google Meet'}・{m.transcript.length} 句</div></div>
          <button className="btn sm" onClick={onClose}>‹ 返回</button>
        </div>
        <div className="drawer-b">
          {m.transcript.map((l, i) => (
            <div key={i} className="tr-line"><span className="t">{l.t}</span><div><span className={'w' + (/alice/i.test(l.who) ? ' me' : '')}>{l.who}</span>{l.text}</div></div>
          ))}
        </div>
      </div>
    </>
  );
}
