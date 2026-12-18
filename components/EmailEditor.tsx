'use client';
import { useEffect, useState } from 'react';
import { callAgent, copyText, withSignature, Steps, type AgentRun } from './shared';

const TONES = [
  { k: 'pro', l: '專業版' },
  { k: 'warm', l: '有溫度版' },
  { k: 'short', l: '精簡版' },
];

// 寫給客戶的信：主旨、內容、AI 潤飾、確認後再寄（這版不會自動寄出）
export default function EmailEditor({ meetingId, initial, onToast }: { meetingId: string; initial: { to: string; subject: string; body: string }; onToast: (t: string) => void }) {
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(withSignature(initial.body));
  const [editing, setEditing] = useState(false);
  const [custom, setCustom] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [run, setRun] = useState<AgentRun | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => { setSubject(initial.subject); setBody(withSignature(initial.body)); setRun(null); setConfirmed(false); }, [meetingId, initial.subject, initial.body]);

  async function polish(tone: string, customText?: string) {
    setRun({ steps: [], running: true });
    try {
      const plain = body.replace(/\n*Best Regards[\s\S]*$/i, '');
      const r = await callAgent({ mode: 'polish', meetingId, tone, custom: customText, email: { subject, body: plain } }, (s) => setRun((p) => ({ steps: [...(p?.steps || []), s], running: true })));
      setSubject(r.subject || subject);
      setBody(withSignature(r.body || plain));
      setRun((p) => ({ steps: p?.steps || [], running: false }));
      onToast('信件已潤飾，請確認內容');
    } catch (e) {
      setRun((p) => ({ steps: p?.steps || [], running: false, error: (e as Error).message }));
    }
  }

  const full = `主旨：${subject}\n\n${body}`;
  return (
    <div>
      <div className="small muted">收件人：{initial.to || '待確認'}</div>
      <label className="lbl">主旨</label>
      <input className="field" value={subject} onChange={(e) => setSubject(e.target.value)} />
      <label className="lbl">信件內容</label>
      {editing ? (
        <textarea className="field" value={body} onChange={(e) => setBody(e.target.value)} />
      ) : (
        <div className="box" style={{ whiteSpace: 'pre-wrap', background: '#fff', border: '1px solid var(--line)' }}>{body}</div>
      )}

      <div style={{ marginTop: 14 }} id="tour-polish">
        <div className="small" style={{ fontWeight: 700, marginBottom: 6 }}>✨ AI 潤飾文字</div>
        <div className="chips">
          {TONES.map((t) => <button key={t.k} className="chip" disabled={run?.running} onClick={() => polish(t.k)}>{t.l}</button>)}
          <button className="chip" disabled={run?.running} onClick={() => setShowCustom((v) => !v)}>自訂版…</button>
        </div>
        {showCustom && (
          <div className="ask">
            <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="輸入妳想要的語氣，例如「像跟熟客聊天，但保留報價重點」" onKeyDown={(e) => { if (e.key === 'Enter' && custom.trim()) polish('custom', custom); }} />
            <button className="btn primary sm" disabled={!custom.trim() || run?.running} onClick={() => polish('custom', custom)}>潤飾</button>
          </div>
        )}
        <Steps run={run} label="AI 潤飾中" />
      </div>

      <div className="box" style={{ marginTop: 14, background: 'var(--orange-l)' }}>
        <div className="small" style={{ fontWeight: 700 }}>先確認內容，再決定寄不寄</div>
        <div className="small muted">這封信不會自動寄出。確認後可以複製貼到 Gmail，或用預設郵件程式開成草稿。</div>
        <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
          <button className="btn sm" onClick={() => setEditing((v) => !v)}>{editing ? '完成編輯' : '手動編輯'}</button>
          <button className="btn primary sm" onClick={async () => { setConfirmed(true); onToast((await copyText(full)) ? '已確認，全文已複製，可以貼到 Gmail' : '已確認'); }}>{confirmed ? '✓ 已確認' : '確認內容並複製'}</button>
          <a className="btn sm" href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}>開成郵件草稿</a>
          <button className="btn sm" disabled title="下一版">排程寄出 <span className="soon">即將支援</span></button>
        </div>
      </div>
    </div>
  );
}
