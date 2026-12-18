'use client';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import MeetingsPage, { type MeetTab } from './MeetingsPage';
import ClientsPage, { type Panel } from './ClientsPage';
import { Cat } from './Cat';
import HelpChat from './HelpChat';
import type { Data } from './shared';

type Page = 'meet' | 'clients' | 'settings';
type Step = { t: string; d: string; page: Page; tab?: MeetTab; view?: 'list' | 'board'; targets: string[] };

const STEPS: Step[] = [
  { page: 'meet', targets: ['tour-import'], t: '先把會議逐字稿放進來', d: '開完會後，按「從 Google Meet 匯入」選錄影，或按「自行上傳逐字稿」上傳檔案。Zoom 和 Teams 即將支援。' },
  { page: 'meet', tab: 'points', targets: ['tour-transcript', 'tour-ai'], t: '會議重點：逐字稿自動變重點', d: '左邊是 Google Meet 的會議逐字稿，AI 會自動整理成右邊的重點，一條一句、一眼看完。' },
  { page: 'meet', tab: 'points', targets: ['tour-ask'], t: '有問題，直接問 AI', d: '點快捷按鈕，或在下面打字問，例如「課長講了哪些我要注意的？」，AI 會讀逐字稿和過去的會議來回答。' },
  { page: 'meet', tab: 'needs', targets: ['tour-ai'], t: '客戶需求', d: 'AI 從會議裡整理出這位客戶要什麼：窗口、預算、時程、決策者。沒提到的會標「待確認」，不會亂填。' },
  { page: 'meet', tab: 'todos', targets: ['tour-ai'], t: '待辦事項', d: '會後該做的事都列在這裡，有日期和負責人。可以打勾、設定提醒，也能加到 Google 日曆。' },
  { page: 'meet', tab: 'email', targets: ['tour-ai'], t: '寫給客戶的信', d: 'AI 已經依會議內容寫好跟進信。可以用 AI 潤飾成專業版或有溫度版，確認後再寄出。' },
  { page: 'clients', targets: ['tour-today'], t: '今天要趕快聯繫的客戶', d: '這裡是妳今天需要趕快聯繫的客戶，逾期的排最上面。每天打開，先看這裡就好。' },
  { page: 'clients', targets: ['tour-mailbtn'], t: '一鍵寫跟進信', d: '需要寫信時，按這裡就能立即寫跟進信聯繫客戶。草稿已經寫好，妳確認後再寄。' },
  { page: 'clients', view: 'list', targets: ['tour-list'], t: '點任何一位客戶看詳情', d: '這是所有客戶的清單。點任何一列，右邊會打開這位客戶的基本資料、會議紀錄和完整逐字稿。' },
  { page: 'clients', view: 'board', targets: ['tour-board'], t: '拖曳客戶，直接換階段', d: '這是看板，每一欄是一個成交階段。按住客戶卡片拖到別的欄位，或按卡片上的 ← →，筆數和金額會自動更新。' },
];

export default function App() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [page, setPage] = useState<Page>('meet');
  const [clientId, setClientId] = useState('mich');
  const [tab, setTab] = useState<MeetTab>('points');
  const [view, setView] = useState<'list' | 'board'>('list');
  const [panel, setPanel] = useState<Panel>(null);
  const [toast, setToast] = useState<{ t: string; undo?: () => void } | null>(null);
  const [tour, setTour] = useState(-1);
  const [party, setParty] = useState(false);
  const [chat, setChat] = useState(false);

  const reload = useCallback(async () => {
    try {
      const r = await fetch('/api/data', { cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || '讀取資料失敗，請重新整理頁面。'); return; }
      setErr('');
      setData(j);
    } catch {
      setErr('連不上伺服器，請檢查網路後重新整理頁面。');
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  // 網址記住目前在哪一頁：?page=clients&view=board、?page=meet&client=mich&tab=email，重新整理後停在原處
  const [urlReady, setUrlReady] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const pg = q.get('page');
    if (pg === 'meet' || pg === 'clients' || pg === 'settings') setPage(pg);
    const c = q.get('client'); if (c) setClientId(c);
    const t = q.get('tab'); if (t === 'points' || t === 'needs' || t === 'todos' || t === 'email') setTab(t);
    const v = q.get('view'); if (v === 'list' || v === 'board') setView(v);
    setUrlReady(true);
  }, []);
  useEffect(() => {
    if (!urlReady) return;
    const q = new URLSearchParams();
    q.set('page', page);
    if (page === 'meet') { q.set('client', clientId); q.set('tab', tab); }
    if (page === 'clients') q.set('view', view);
    const url = `${window.location.pathname}?${q.toString()}`;
    if (url !== window.location.pathname + window.location.search) window.history.replaceState(null, '', url);
  }, [urlReady, page, clientId, tab, view]);
  useEffect(() => { if (data && !localStorage.getItem('followup-toured')) startTour(); }, [!!data]); // eslint-disable-line
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 5000); return () => clearTimeout(id); }, [toast]);

  const onToast = (t: string, undo?: () => void) => setToast({ t, undo });
  const setDataFn = (f: (d: Data) => Data) => setData((d) => (d ? f(d) : d));

  function startTour() { setPanel(null); setClientId('mich'); go(0); }
  function go(i: number) {
    if (i >= STEPS.length) { setTour(-1); localStorage.setItem('followup-toured', '1'); setParty(true); setTimeout(() => setParty(false), 4200); return; }
    if (i < 0) return;
    const s = STEPS[i];
    setPage(s.page);
    if (s.tab) setTab(s.tab);
    if (s.view) setView(s.view);
    setTour(i);
  }
  function skip() { setTour(-1); localStorage.setItem('followup-toured', '1'); }

  if (err) return <div className="page"><div className="card" style={{ padding: 24 }}>⚠ {err} <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => { setErr(''); reload(); }}>重試</button></div></div>;
  if (!data) return <div className="page"><div className="steps"><div><span className="spin" />載入中…</div></div></div>;

  const agentLabel = { mock: '示範模式（未設定 API key）', local: 'Claude Agent SDK・本機', sandbox: 'Claude Agent SDK・Vercel Sandbox' }[data.mode.agent];
  return (
    <>
      <header className="top">
        <div className="brand"><img src="/logo.svg" alt="" width={32} height={32} style={{ borderRadius: 8 }} />大利 CRM 小幫手</div>
        <nav className="nav">
          {([['meet', '會議整理'], ['clients', '客戶管理'], ['settings', '設定']] as [Page, string][]).map(([k, l]) => (
            <button key={k} className={page === k ? 'on' : ''} onClick={() => { setPage(k); setPanel(null); }}>{l}</button>
          ))}
        </nav>
        <div className="top-right">
          <span className={'pill ' + (data.mode.agent === 'mock' ? 'warn' : 'ok')}><span className="dot" />{agentLabel}</span>
          <span className="pill">{data.mode.store === 'supabase' ? 'Supabase' : '示範資料'}</span>
        </div>
      </header>
      <main className="page">
        {page === 'meet' && <MeetingsPage data={data} reload={reload} setData={setDataFn} clientId={clientId} setClientId={setClientId} tab={tab} setTab={setTab} onToast={onToast} />}
        {page === 'clients' && <ClientsPage data={data} setData={setDataFn} view={view} setView={setView} panel={panel} setPanel={setPanel} onToast={onToast} openMeeting={(id) => { setPanel(null); setClientId(id); setPage('meet'); }} />}
        {page === 'settings' && <Settings data={data} onTour={startTour} reload={reload} onToast={onToast} />}
      </main>
      <div className="foot">會議內容和金額是虛構的</div>

      {toast && <div className="toast"><span>{toast.t}</span>{toast.undo && <button className="btn ghost sm" onClick={() => { toast.undo?.(); setToast(null); }}>復原</button>}</div>}
      {tour >= 0 && <Tour i={tour} onNext={() => go(tour + 1)} onPrev={() => go(tour - 1)} onSkip={skip} />}
      {tour < 0 && chat && <HelpChat onTour={startTour} onClose={() => setChat(false)} />}
      {tour < 0 && !chat && <button className="helpbtn catbtn" title="有問題問大利" aria-label="開啟大利客服" onClick={() => setChat(true)}><Cat size={44} /><span className="catbtn-tip">有問題問我</span></button>}
      {party && <Party />}
    </>
  );
}

function Tour({ i, onNext, onPrev, onSkip }: { i: number; onNext: () => void; onPrev: () => void; onSkip: () => void }) {
  const s = STEPS[i];
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    let tries = 0, id = 0;
    const measure = () => {
      const els = s.targets.map((t) => document.getElementById(t)).filter(Boolean) as HTMLElement[];
      if (!els.length) { if (tries++ < 20) id = window.setTimeout(measure, 100); else setRect(null); return; }
      if (tries === 0 || tries === 1) els[0].scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
      const rs = els.map((e) => e.getBoundingClientRect());
      const top = Math.min(...rs.map((r) => r.top)), left = Math.min(...rs.map((r) => r.left));
      const bottom = Math.max(...rs.map((r) => r.bottom)), right = Math.max(...rs.map((r) => r.right));
      setRect({ top: top - 6, left: left - 6, width: right - left + 12, height: bottom - top + 12 });
    };
    id = window.setTimeout(measure, 60);
    const onR = () => measure();
    window.addEventListener('resize', onR); window.addEventListener('scroll', onR, true);
    return () => { clearTimeout(id); window.removeEventListener('resize', onR); window.removeEventListener('scroll', onR, true); };
  }, [i]); // eslint-disable-line

  const W = 360, vw = typeof window !== 'undefined' ? window.innerWidth : 1200, vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  let top = vh / 2 - 90, left = vw / 2 - W / 2;
  if (rect) {
    const below = rect.top + rect.height + 14;
    if (below + 200 < vh) { top = below; left = rect.left; }
    else if (rect.top - 214 > 0) { top = rect.top - 214; left = rect.left; }
    else if (rect.left + rect.width + W + 20 < vw) { top = Math.max(16, rect.top); left = rect.left + rect.width + 14; }
    else { top = vh - 230; left = rect.left + rect.width - W - 24; }
    left = Math.max(16, Math.min(vw - W - 16, left));
  }
  return (
    <>
      {rect ? <div className="tour-hole" style={rect} /> : <div className="modal-shade" style={{ zIndex: 80 }} />}
      <div className="tour-card" style={{ top, left }} role="dialog" aria-label="操作導覽">
        <div className="tour-avatar"><Cat size={52} step={i + 1} /></div>
        <div className="grow">
          <div className="small" style={{ color: 'var(--orange)', fontWeight: 700 }}>大利小幫手・步驟 {i + 1}/{STEPS.length}</div>
          <div style={{ fontWeight: 800, fontSize: 16, margin: '2px 0 4px' }}>{s.t}</div>
          <div className="small" style={{ color: 'var(--sub)' }}>{s.d}</div>
          <div className="row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
            <button className="btn ghost sm" style={{ paddingLeft: 0, color: 'var(--mute)' }} onClick={onSkip}>略過</button>
            <div className="row">
              {i > 0 && <button className="btn sm" onClick={onPrev}>上一步</button>}
              <button className="btn orange sm" onClick={onNext}>{i === STEPS.length - 1 ? '完成！' : '下一步'}</button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function Party() {
  const colors = ['#F29B45', '#0F5E5A', '#F0B43C', '#E86F6F', '#7BC4B8', '#B4470F'];
  const [bits] = useState(() => Array.from({ length: 90 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.8, dur: 2.2 + Math.random() * 1.6, dx: (Math.random() - 0.5) * 200, rot: Math.random() * 720, c: colors[i % colors.length],
  })));
  return (
    <>
      <div className="confetti">
        {bits.map((b, i) => <i key={i} style={{ left: b.left + '%', background: b.c, animationDuration: b.dur + 's', animationDelay: b.delay + 's', ['--dx' as string]: b.dx + 'px', ['--rot' as string]: b.rot + 'deg' }} />)}
      </div>
      <div className="celebrate">
        <div style={{ display: 'grid', placeItems: 'center' }}><Cat size={96} party /></div>
        <div style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>恭喜妳完成導覽！</div>
        <div className="small muted">之後想再看一次，按右下角的大利就好。</div>
      </div>
    </>
  );
}

function Settings({ data, onTour, reload, onToast }: { data: Data; onTour: () => void; reload: () => Promise<void> | void; onToast: (t: string) => void }) {
  const [time, setTime] = useState('09:00');
  const [confirming, setConfirming] = useState(false);
  const [resetting, setResetting] = useState(false);
  const doReset = async () => {
    setResetting(true);
    try {
      const r = await fetch('/api/reset', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm: 'reset-demo' }) });
      if (!r.ok) throw new Error();
      Object.keys(localStorage).filter((k) => k.startsWith('followup-done-')).forEach((k) => localStorage.removeItem(k));
      await reload();
      setConfirming(false);
      onToast('示範資料已重置');
    } catch { onToast('重置失敗，請稍後再試'); }
    finally { setResetting(false); }
  };
  useEffect(() => { setTime(localStorage.getItem('followup-remind') || '09:00'); }, []);
  const row = (k: string, v: React.ReactNode, note?: string) => (
    <div className="need" style={{ gridTemplateColumns: '160px minmax(0,1fr)' }}><span className="l">{k}</span><div>{v}{note && <div className="small muted">{note}</div>}</div></div>
  );
  return (
    <div style={{ maxWidth: 760 }}>
      <h1 style={{ marginBottom: 14 }}>設定</h1>
      <div className="card" style={{ padding: '6px 20px 14px' }}>
        <h2 style={{ margin: '12px 0 4px' }}>每日提醒</h2>
        {row('提醒時間', <input type="time" className="field" style={{ width: 140 }} value={time} onChange={(e) => { setTime(e.target.value); localStorage.setItem('followup-remind', e.target.value); }} />, '每天這個時間提醒今天要跟進的客戶（示範版只存在這台電腦）')}
        {row('提醒內容', '逾期和今天到期的客戶、今天的待辦事項')}
      </div>
      <div className="card" style={{ padding: '6px 20px 14px', marginTop: 16 }}>
        <h2 style={{ margin: '12px 0 4px' }}>連線狀態</h2>
        {row('AI', data.mode.agent === 'mock' ? '示範模式' : data.mode.agent === 'local' ? 'Claude Agent SDK（本機執行）' : 'Claude Agent SDK（Vercel Sandbox 執行）', data.mode.agent === 'mock' ? '還沒設定 ANTHROPIC_API_KEY，AI 會回傳示範結果' : 'AI 只能用自訂的 CRM 工具讀這位客戶的會議，不能讀寫檔案或執行指令')}
        {row('資料庫', data.mode.store === 'supabase' ? 'Supabase' : '示範資料（重新啟動會還原）')}
        {row('Google Meet', '示範版使用範例錄影', '正式版會串 Google Meet API 讀逐字稿')}
        {row('Zoom、Teams', <span className="soon">即將支援</span>)}
      </div>
      <div className="card" style={{ padding: '6px 20px 16px', marginTop: 16 }}>
        <h2 style={{ margin: '12px 0 4px' }}>示範資料</h2>
        <div className="small muted" style={{ marginBottom: 10 }}>Demo 前可以一鍵把客戶、會議、待辦和客戶資料恢復成最初的 6 位示範客戶。你在這段時間做的修改都會被清掉。</div>
        {!confirming
          ? <button className="btn" onClick={() => setConfirming(true)}>↺ 重置示範資料</button>
          : <div className="reset-confirm">
              <span>確定要重置嗎？所有修改會恢復成初始示範資料。</span>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn ghost sm" disabled={resetting} onClick={() => setConfirming(false)}>取消</button>
                <button className="btn danger sm" disabled={resetting} onClick={doReset}>{resetting ? '重置中…' : '確定重置'}</button>
              </div>
            </div>}
      </div>
      <div className="row" style={{ marginTop: 16 }}><button className="btn orange" onClick={onTour}>重看操作導覽</button></div>
    </div>
  );
}
