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
    properties: { answer: { type: 'array', minItems: 2, maxItems: 3, items: { type: 'string' }, description: '2～3 條重點回答，每條一句、30 字以內，不要鋪陳' } },
  },
  help: {
    type: 'object', additionalProperties: false, required: ['answer'],
    properties: { answer: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string' }, description: '1～3 條簡短回答，每條一句、30 字以內' } },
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

const GUIDE = `【大利 CRM 小幫手 使用說明】
- 會議整理頁：左邊選客戶和會議，按「從 Google Meet 匯入」或「自行上傳逐字稿」放進逐字稿（Zoom、Teams 即將支援），按「用 AI 整理這場會議」。
- 整理結果有四個分頁：會議重點、客戶需求（沒提到的標待確認）、待辦事項（可打勾、設提醒、下載加到 Google 日曆）、寫給客戶的信（可 AI 潤飾成專業版、有溫度版、精簡版或自訂，確認後複製或開成 Gmail 草稿）。
- 會議重點下方可以「問 AI 這場會議」。
- 客戶管理頁：上面是今日待辦清單（逾期排最上面，可打勾、寫跟進信），下面是客戶清單或看板；看板可拖曳卡片換成交階段。點客戶會打開右側面板：基本資料（可編輯）、進度總結、會議紀錄、完整逐字稿。
- 設定頁：每日提醒時間、重看導覽。右下角的大利可以重看導覽或問問題。
- 真人客服：support@example.com（示範）。`;
PROMPTS.help = `使用者問：「${job.question || ''}」\n只根據下面的使用說明回答怎麼操作這個系統；說明沒有的就說目前不支援或請聯絡真人客服。\n\n${GUIDE}`;

const mode = job.mode;
if (!SCHEMAS[mode]) { out({ type: 'error', message: '不支援的模式' }); process.exit(1); }

step(mode === 'analyze' ? 'AI 開始整理這場會議' : mode === 'ask' ? 'AI 開始找答案' : mode === 'help' ? '大利思考中' : 'AI 開始潤飾信件');
try {
  let final = null;
  for await (const msg of query({
    prompt: PROMPTS[mode],
    options: {
      model: process.env.CLAUDE_MODEL || 'claude-haiku-5-5', // 速度優先：Haiku
      systemPrompt: RULES,
      mcpServers: { crm },
      tools: [],                // 關掉內建的讀寫檔、指令等工具
      allowedTools: TOOLS,      // 只自動允許自己的 CRM 工具
      permissionMode: 'dontAsk',
      settingSources: [],
      persistSession: false,
      maxTurns: 6,
      thinking: { type: 'disabled' }, // 不做延伸思考，直接回答
      effort: 'low',
      maxBudgetUsd: Number(process.env.AGENT_MAX_BUDGET_USD || 0.5),
      outputFormat: { type: 'json_schema', schema: SCHEMAS[mode] },
    },
  })) {
    if (msg.type === 'result') final = msg;
  }
  if (!final || final.subtype !== 'success' || !final.structured_output) {
    out({ type: 'error', message: `AI 沒有完成（${final?.subtype || '沒有結果'}）` });
    process.exit(1);
  }
  step('整理完成');
  out({ type: 'result', data: final.structured_output, cost_usd: final.total_cost_usd });
} catch (e) {
  const msg = String(e?.message || e);
  out({ type: 'error', message: /authentication|api key|401/i.test(msg) ? 'Anthropic API key 無效或沒有額度，請檢查 ANTHROPIC_API_KEY' : msg });
  process.exit(1);
}
