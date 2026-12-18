// 會後跟進小幫手的 AI agent（Claude Agent SDK）
// 用法：node agent/meeting-agent.mjs job.json
// 每一行輸出一個 JSON：{type:'step',text} 是進度，{type:'result',data} 是結果，{type:'error',message} 是錯誤
import { readFileSync } from 'node:fs';
import { query, tool, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

const job = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const step = (text) => out({ type: 'step', text });

const { client, meeting, history = [], today } = job;
const transcriptText = (meeting.transcript || []).map((l) => `[${l.t}] ${l.who}：${l.text}`).join('\n');
const textResult = (t) => ({ content: [{ type: 'text', text: t }] });

// agent 只能用這幾個工具：讀這場逐字稿、讀客戶資料、翻過去的會議。不能讀寫檔案或跑指令。
const crm = createSdkMcpServer({
  name: 'crm',
  version: '1.0.0',
  alwaysLoad: true,
  tools: [
    tool('get_transcript', '讀取這場會議的完整逐字稿（含時間與說話者）', {}, async () => {
      step('讀取逐字稿');
      return textResult(`會議：${meeting.title}（${meeting.date_label || ''}）\n${transcriptText}`);
    }),
    tool('get_client_profile', '讀取這位客戶的基本資料：窗口、目前成交階段、金額、下一步', {}, async () => {
      step('讀取客戶資料');
      return textResult(JSON.stringify(client, null, 1));
    }),
    tool('list_past_meetings', '列出這位客戶過去的會議（日期、標題、當時的重點）', {}, async () => {
      step('查這位客戶過去的會議');
      if (!history.length) return textResult('沒有過去的會議紀錄。');
      return textResult(history.map((h, i) => `#${i} ${h.date_label} ${h.title}\n重點：${(h.points || []).join('；')}`).join('\n\n'));
    }),
    tool('get_past_meeting_transcript', '讀取過去某一場會議的完整逐字稿，index 來自 list_past_meetings', { index: z.number().int().min(0) }, async ({ index }) => {
      const h = history[index];
      if (!h) return textResult('找不到這場會議。');
      step(`翻閱 ${h.date_label} 的逐字稿`);
      return textResult((h.transcript || []).map((l) => `[${l.t}] ${l.who}：${l.text}`).join('\n'));
    }),
  ],
});
const TOOLS = ['mcp__crm__get_transcript', 'mcp__crm__get_client_profile', 'mcp__crm__list_past_meetings', 'mcp__crm__get_past_meeting_transcript'];

const RULES = `你是 B2B 業務的會後跟進助理，使用者是業務 Alice（員工福利方案的資深業務經理）。今天是 ${today}。
規則：
- 一律用繁體中文（台灣用語），語氣專業、溫和、精簡。
- 只根據工具讀到的內容回答。會議中沒講到的資訊，標成「待確認」，絕對不要自己猜或補數字。
- 日期一律寫成「月/日（星期）」，例如 12/22（二）。`;

const SCHEMAS = {
  analyze: {
    type: 'object', additionalProperties: false,
    required: ['points', 'promise', 'stage_text', 'stage_note', 'needs', 'need_summary', 'todos', 'email'],
    properties: {
      points: { type: 'array', description: '3～6 條會議重點，每條標出是誰說的，盡量包含數字與日期', items: { type: 'object', additionalProperties: false, required: ['who', 'text'], properties: { who: { type: 'string' }, text: { type: 'string' } } } },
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
    properties: { answer: { type: 'array', items: { type: 'string' }, description: '2～5 條條列回答，每條一句，必要時註明出自哪一場會議' } },
  },
  polish: {
    type: 'object', additionalProperties: false, required: ['subject', 'body'],
    properties: { subject: { type: 'string' }, body: { type: 'string', description: '改寫後的信件本文，不含結尾署名' } },
  },
};

const TONES = { pro: '專業版：正式、條理清楚', warm: '有溫度版：親切關心，但保留所有重點與日期', short: '精簡版：只留最重要的 3 點與下一步' };
const PROMPTS = {
  analyze: `請整理這場會議。先用 get_client_profile 和 get_transcript 讀資料，需要時用 list_past_meetings 對照過去的會議，再輸出結構化結果。`,
  ask: `Alice 問：「${job.question || ''}」\n請先讀這場會議的逐字稿；如果問題牽涉到之前的往來，就用 list_past_meetings 和 get_past_meeting_transcript 去查，再回答。`,
  polish: `請把下面這封跟進信改寫成「${job.custom ? '自訂：' + job.custom : TONES[job.tone] || TONES.pro}」。可以用 get_transcript 確認事實，不要加入會議沒講的內容。\n主旨：${job.email?.subject || ''}\n本文：\n${job.email?.body || ''}`,
};

const mode = job.mode;
if (!SCHEMAS[mode]) { out({ type: 'error', message: '不支援的模式' }); process.exit(1); }

step(mode === 'analyze' ? 'AI 開始整理這場會議' : mode === 'ask' ? 'AI 開始找答案' : 'AI 開始潤飾信件');
try {
  let final = null;
  for await (const msg of query({
    prompt: PROMPTS[mode],
    options: {
      model: process.env.CLAUDE_MODEL || 'claude-opus-5-5',
      systemPrompt: RULES,
      mcpServers: { crm },
      tools: [],                // 關掉內建的讀寫檔、指令等工具
      allowedTools: TOOLS,      // 只自動允許自己的 CRM 工具
      permissionMode: 'dontAsk',
      settingSources: [],
      persistSession: false,
      maxTurns: 12,
      effort: mode === 'analyze' ? 'medium' : 'low',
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
