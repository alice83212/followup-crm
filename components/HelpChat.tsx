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

// AI 暫時連不上時的備援：用關鍵字回答常見問題，不讓使用者看到「連不上」
const LOCAL: { keys: string[]; lines: string[] }[] = [
  { keys: ['介紹', '是什麼', '做什麼', '網站', '產品', '功能', '這個系統'], lines: [
    '大利 CRM 小幫手是給業務用的會後跟進工具：開完 Google Meet，AI 把逐字稿整理成會議重點、客戶需求、待辦和跟進信。',
    '「客戶管理」把所有客戶的階段、下一步和今日待辦放在一起，可切換清單或看板拖曳。',
    '「設定」可以調每日提醒時間和信件語氣。',
  ] },
  { keys: ['會議整理', '逐字稿', '重點', '摘要', '整理'], lines: [
    '到「會議整理」頁選一場會議，左邊是逐字稿，右邊按「用 AI 整理這場會議」。',
    '整理好後有四個分頁：會議重點、客戶需求、待辦事項、寫給客戶的信。',
    '下方「問 AI 這場會議」可以追問，例如「課長在意什麼？」。',
  ] },
  { keys: ['客戶', '看板', '拖', '階段', '清單', '資料'], lines: [
    '到「客戶管理」頁，上方數字卡可以篩選，下方可切換清單或看板。',
    '看板上把客戶卡片拖到別的階段就會更新。',
    '點任一客戶會打開側邊面板，看基本資料、會議時間軸和完整逐字稿。',
  ] },
  { keys: ['信', 'email', 'Email', '潤飾', '寄'], lines: [
    '在「寫給客戶的信」分頁，AI 已幫你寫好跟進信，可以選專業版、有溫度版或精簡版潤飾。',
    '今日待辦每一列也有「✉ 寫跟進信」，點了直接開這位客戶的信。',
  ] },
  { keys: ['待辦', '日曆', '提醒', '打勾'], lines: [
    '「待辦事項」可以打勾、設提醒，或加到 Google 日曆。',
    '「客戶管理」最上方是今日待辦清單，勾錯了可以在「已完成」裡復原。',
  ] },
];
function localAnswer(t: string): string[] {
  const hit = LOCAL.find((x) => x.keys.some((k) => t.includes(k)));
  return hit ? hit.lines : LOCAL[0].lines;
}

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
      setMsgs((m) => [...m, { from: 'bot', lines: r.answer?.length ? r.answer : localAnswer(t) }]);
    } catch {
      setMsgs((m) => [...m, { from: 'bot', lines: localAnswer(t) }]);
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
