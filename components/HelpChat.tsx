'use client';
import { useEffect, useRef, useState } from 'react';
import { Cat } from './Cat';
import { callAgent } from './shared';

type Msg = { from: 'bot' | 'me'; lines: string[] };

// 常見問題直接回答（不用等 AI）；其他問題交給 Claude Agent SDK（Haiku）
const FAQ: Record<string, string[]> = {
  '怎麼上傳會議資料？': [
    '到「會議整理」頁，在逐字稿上方按「從 Google Meet 匯入」選錄影，或按「自行上傳逐字稿」貼上文字。',
    '放進來後按「用 AI 整理這場會議」，約十幾秒就會整理好重點、需求、待辦和跟進信。',
  ],
  '我想找真人': [
    '已幫妳通知真人客服，會在上班時間（週一到週五 9:00～18:00）盡快回覆。',
    '急件也可以寫信到 support@example.com（示範）。',
  ],
};

export default function HelpChat({ onTour, onClose }: { onTour: () => void; onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([{ from: 'bot', lines: ['你好，我是大利！有什麼需要幫忙的嗎？'] }]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, busy]);

  const ask = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setQ('');
    setMsgs((m) => [...m, { from: 'me', lines: [t] }]);
    if (FAQ[t]) { setMsgs((m) => [...m, { from: 'bot', lines: FAQ[t] }]); return; }
    setBusy(true);
    try {
      const r = await callAgent({ mode: 'help', question: t }, () => {});
      setMsgs((m) => [...m, { from: 'bot', lines: r.answer?.length ? r.answer : ['這題我還不會，可以按「我想找真人」喔。'] }]);
    } catch {
      setMsgs((m) => [...m, { from: 'bot', lines: ['抱歉，我現在連不上，請稍後再試，或按「我想找真人」。'] }]);
    } finally { setBusy(false); }
  };

  return (
    <div className="chat" role="dialog" aria-label="大利客服">
      <div className="chat-h">
        <div className="chat-av"><Cat size={34} /></div>
        <div className="grow"><b>大利客服</b><div className="small muted">AI 助理・回答怎麼使用這個系統</div></div>
        <button className="x" onClick={onClose} aria-label="關閉">×</button>
      </div>
      <div className="chat-b">
        {msgs.map((m, i) => (
          <div key={i} className={'bubble ' + m.from}>
            {m.lines.length > 1 ? <ul>{m.lines.map((l, j) => <li key={j}>{l}</li>)}</ul> : m.lines[0]}
          </div>
        ))}
        {busy && <div className="bubble bot"><span className="spin" />大利想一下…</div>}
        <div ref={end} />
      </div>
      <div className="chat-quick">
        <button className="chip" onClick={() => { onClose(); onTour(); }}>請帶我導覽</button>
        <button className="chip" disabled={busy} onClick={() => ask('怎麼上傳會議資料？')}>怎麼上傳會議資料？</button>
        <button className="chip" disabled={busy} onClick={() => ask('我想找真人')}>我想找真人</button>
      </div>
      <div className="ask chat-in">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="輸入問題，例如：怎麼把待辦加到日曆？" onKeyDown={(e) => { if (e.key === 'Enter') ask(q); }} />
        <button className="btn primary sm" disabled={!q.trim() || busy} onClick={() => ask(q)}>送出</button>
      </div>
    </div>
  );
}
