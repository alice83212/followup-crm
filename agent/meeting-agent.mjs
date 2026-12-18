// 大利 CRM 小幫手的 AI agent（Claude Agent SDK）
// 用法：node agent/meeting-agent.mjs job.json
// 每一行輸出一個 JSON：{type:'step',text} 是進度，{type:'result',data} 是結果，{type:'error',message} 是錯誤
import { readFileSync } from 'node:fs';
import { query, tool, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

const job = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const step = (text) => out({ type: 'step', text });

const { client = {}, meeting = {}, history = [], today } = job;
const transcriptText = (meeting.transcript || []).map((l) => `[${l.t}] ${l.who}：${l.text}`).join('\n');
const textResult = (t) => ({ content: [{ type: 'text', text: t }] });

// 這場會議和客戶資料已經放在提問裡；agent 只留一個工具：需要時翻以前某場會議的完整逐字稿。不能讀寫檔案或跑指令。
const crm = createSdkMcpServer({
  name: 'crm',
  version: '1.0.0',
  alwaysLoad: true,
  tools: [
    tool('get_past_meeting_transcript', '讀取過去某一場會議的完整逐字稿，index 是【過去的會議重點】裡 # 後的數字', { index: z.number().int().min(0) }, async ({ index }) => {
      const h = history[index];
      if (!h) return textResult('找不到這場會議。');
      step(`翻閱 ${h.date_label} 的逐字稿`);
      return textResult((h.transcript || []).map((l) => `[${l.t}] ${l.who}：${l.text}`).join('\n'));
    }),
  ],
});
const TOOLS = ['mcp__crm__get_past_meeting_transcript'];

const RULES = `你是 B2B 業務的會後跟進助理，使用者是業務 Alice（員工福利方案的資深業務經理）。今天是 ${today}。
規則：
- 一律用繁體中文（台灣用語），語氣專業、溫和、精簡。
- 只根據工具讀到的內容回答。會議中沒講到的資訊，標成「待確認」，絕對不要自己猜或補數字。
- 日期一律寫成「月/日（星期）」，例如 12/22（二）。
- 寫得精簡：重點和待辦都是短句，不要寫成段落，不要重複同一件事。
- 這場會議的逐字稿和客戶資料已經附在提問裡，直接用，不用再呼叫工具讀一次。`;

const SCHEMAS = {
  analyze: {
    type: 'object', additionalProperties: false,
    required: ['points', 'promise', 'stage_text', 'stage_note', 'needs', 'need_summary', 'todos', 'email'],
    properties: {
      points: { type: 'array', description: '3～5 條這場會議的重點。每條一行、25 字以內，只寫結論，保留數字或日期；不要寫是誰說的', items: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } } },
      promise: { type: 'string', description: 'Alice 在會議中答應客戶的事，含日期' },
      stage_text: { type: 'string', description: '建議的成交階段，只能用：潛在客戶開發、資格確認、提案／報價、合約協商、成交；可用「A → B」表示建議往下一階段' },
      stage_note: { type: 'string', description: '一句括號說明，例如「（客戶已要報價）」' },
      needs: { type: 'array', description: '客戶需求條列：客戶、窗口、預算、時程、決策者、競爭對手等', items: { type: 'object', additionalProperties: false, required: ['label', 'value', 'pending'], properties: { label: { type: 'string' }, value: { type: 'string' }, pending: { type: 'boolean', description: '會議中沒講清楚就 true，value 寫「會議中沒提到」' } } } },
      need_summary: { type: 'string', description: '一句話的需求重點' },
      todos: { type: 'array', description: '會後待辦，依日期排序', items: { type: 'object', additionalProperties: false, required: ['due_label', 'owner', 'text', 'reminder'], properties: { due_label: { type: 'string' }, owner: { type: 'string', enum: ['me', 'client'] }, text: { type: 'string' }, reminder: { type: 'string', description: '建議的提醒時間，例如「前一天 9:00」' } } } },
      email: { type: 'object', additionalProperties: false, required: ['subject', 'body'], properties: { subject: { type: 'string' }, body: { type: 'string', description: '給客戶的跟進信本文，從稱呼開始，條列會議重點與下一步。不要寫結尾署名，系統會自動加上' } } },
    },
  },
  ask: {
    type: 'object', additionalProperties: false, required: ['answer'],
    properties: { answer: { type: 'array', items: { type: 'string' }, description: '2～3 條重點回答，每條一句、30 字以內，不要鋪陳' } },
  },
  help: {
    type: 'object', additionalProperties: false, required: ['answer'],
    properties: { answer: { type: 'array', items: { type: 'string' }, description: '1～3 條簡短回答，每條一句' } },
  },
  polish: {
    type: 'object', additionalProperties: false, required: ['subject', 'body'],
    properties: { subject: { type: 'string' }, body: { type: 'string', description: '改寫後的信件本文，不含結尾署名' } },
  },
};

const TONES = { pro: '專業版：正式、條理清楚', warm: '有溫度版：親切關心，但保留所有重點與日期', short: '精簡版：只留最重要的 3 點與下一步' };
// 把這場會議、客戶資料、過去會議的重點直接放進提問，省掉好幾輪「呼叫工具→等回應」
const pastSummary = history.length
  ? history.map((h, i) => `#${i} ${h.date_label} ${h.title}：${(h.points || []).join('；')}`).join('\n')
  : '（沒有過去的會議）';
const CONTEXT = `【客戶資料】\n${JSON.stringify(client)}\n\n【過去的會議重點】（要看完整逐字稿可用 get_past_meeting_transcript，index 是 # 後的數字）\n${pastSummary}\n\n【這場會議：${meeting.title}（${meeting.date_label || ''}）逐字稿】\n${transcriptText}`;
const PROMPTS = {
  analyze: `請整理這場會議，直接輸出結構化結果。\n\n${CONTEXT}`,
  ask: `Alice 問：「${job.question || ''}」\n先看下面的資料回答；只有問題牽涉到以前某場會議的細節時，才用 get_past_meeting_transcript 去查。\n\n${CONTEXT}`,
  polish: `請把下面這封跟進信改寫成「${job.custom ? '自訂：' + job.custom : TONES[job.tone] || TONES.pro}」。不要加入會議沒講的內容。\n主旨：${job.email?.subject || ''}\n本文：\n${job.email?.body || ''}\n\n【這場會議逐字稿，用來確認事實】\n${transcriptText}`,
};

// 大利客服的產品說明（系統提示）：介紹網站、各頁功能、常見問題
const GUIDE = `你是「大利」，大利 CRM 小幫手網站裡的 AI 客服，是一隻親切的橘貓。今天是 ${today}。
用繁體中文（台灣用語）回答，語氣親切、簡短。回答 1～3 條，每條一句、40 字以內。
只回答跟這個網站有關的問題；跟網站無關的問題，禮貌說明你只負責這個系統的使用問題。不知道的不要亂編，請對方按「我想找真人」。

【這是什麼產品】
大利 CRM 小幫手是給 B2B 業務用的「會議紀錄＋輕量 CRM」。業務開完會後，把 Google Meet 逐字稿放進來，AI（Claude Agent SDK）會自動整理成會議重點、客戶需求、待辦事項和給客戶的跟進信，再搭配客戶管理和成交階段看板。
要解決的痛點：開完會要花 20～30 分鐘整理紀錄、補進 CRM、寫跟進信，常常拖到忘記。現在交給 AI，十幾秒完成，業務只要確認。
設計原則：會議沒講到的資訊會標「待確認」，AI 不亂填；信一定先給業務確認才寄。
畫面上的客戶、會議內容和金額都是示範用的虛構資料。

【網站有三個分頁】
1. 會議整理：左邊選客戶，上方選會議。可以按「從 Google Meet 匯入」選錄影，或按「自行上傳逐字稿」貼上文字（Zoom、Teams 即將支援）。左邊是逐字稿，右邊是 AI 整理結果，有四個分頁：
   - 會議重點：3～5 條短句；下方可以「問 AI 這場會議」，用快捷按鈕或自己打字。
   - 客戶需求：窗口、預算、時程、決策者、競爭對手，沒提到的標「待確認」。
   - 待辦事項：有日期和負責人，可以打勾、設定提醒，按「加到 Google 日曆」會下載 .ics 檔，打開就加進日曆。
   - 寫給客戶的信：AI 寫好的跟進信，可以 AI 潤飾成專業版、有溫度版、精簡版或自訂語氣，也能手動編輯；確認後複製或開成 Gmail 草稿。
   按「重新整理」可以讓 AI 再整理一次。
2. 客戶管理：
   - 上方數字卡：今天要跟進、逾期未跟進、本週可能成交、全部客戶，點了會篩選。
   - 今日待辦清單：今天要聯絡的客戶，逾期的排最上面；可以打勾（勾錯可以復原），按「寫跟進信」直接寫信。
   - 客戶跟進總覽：可以切換「清單」和「看板」。看板每一欄是一個成交階段（潛在客戶開發、資格確認、提案／報價、合約協商、成交），拖曳卡片或按 ← → 就能換階段。
   - 點任何一位客戶，右邊會打開客戶面板：客戶基本資料（公司、窗口、職稱、電話、Email、客戶類型、負責業務、備註，可按「編輯」修改）、目前進度總結、會議紀錄時間軸、每場的完整逐字稿。
3. 設定：每日提醒時間和內容、連線狀態、重看操作導覽。

【其他】
- 右下角的大利：可以重看操作導覽、問使用問題、找真人客服（support@example.com，示範）。
- 手機也能用。資料存在 Supabase，網站放在 Vercel，AI 用 Claude Agent SDK（Haiku 模型）。
- 還沒做的：真的串 Google Meet、Gmail 自動寄信、Zoom、Teams，這些是下一步。`;
PROMPTS.help = `使用者問：「${job.question || ''}」`;

const mode = job.mode;
if (!SCHEMAS[mode]) { out({ type: 'error', message: '不支援的模式' }); process.exit(1); }

step(mode === 'analyze' ? 'AI 開始整理這場會議' : mode === 'ask' ? 'AI 開始找答案' : mode === 'help' ? '大利思考中' : 'AI 開始潤飾信件');
try {
  let final = null;
  for await (const msg of query({
    prompt: PROMPTS[mode],
    options: {
      model: process.env.CLAUDE_MODEL || 'claude-haiku-5-5', // 速度優先：Haiku
      systemPrompt: mode === 'help' ? GUIDE : RULES,
      mcpServers: mode === 'help' ? {} : { crm },
      tools: [],                // 關掉內建的讀寫檔、指令等工具
      allowedTools: mode === 'help' ? [] : TOOLS, // 只自動允許自己的 CRM 工具
      permissionMode: 'dontAsk',
      settingSources: [],
      persistSession: false,
      maxTurns: mode === 'help' ? 3 : 6,
      thinking: { type: 'disabled' }, // 不做延伸思考，直接回答
      effort: 'low',
      maxBudgetUsd: Number(process.env.AGENT_MAX_BUDGET_USD || 0.5),
      outputFormat: { type: 'json_schema', schema: SCHEMAS[mode] },
    },
  })) {
    if (msg.type === 'result') final = msg;
  }
  if (!final || final.subtype !== 'success' || !final.structured_output) {
    const detail = [final?.subtype, ...(final?.errors || [])].filter(Boolean).join('；').slice(0, 300);
    out({ type: 'error', message: `AI 沒有完成（${detail || '沒有結果'}）` });
    process.exit(1);
  }
  step('整理完成');
  const data = final.structured_output;
  if (Array.isArray(data.answer)) data.answer = data.answer.filter(Boolean).slice(0, 3);
  out({ type: 'result', data, cost_usd: final.total_cost_usd });
} catch (e) {
  const msg = String(e?.message || e);
  out({ type: 'error', message: /authentication|api key|401/i.test(msg) ? 'Anthropic API key 無效或沒有額度，請檢查 ANTHROPIC_API_KEY' : msg });
  process.exit(1);
}
