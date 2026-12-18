import 'server-only';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

// agent 的每一行輸出
export type AgentEvent =
  | { type: 'step'; text: string }
  | { type: 'result'; data: any; cost_usd?: number }
  | { type: 'error'; message: string };

export type AgentJob = {
  mode: 'analyze' | 'ask' | 'polish';
  client: unknown;
  meeting: unknown;
  history?: unknown[];
  today: string;
  question?: string;
  tone?: string;
  custom?: string;
  email?: { subject: string; body: string };
};

const SDK_VERSION = '0.3.352';
const AGENT_FILE = path.join(process.cwd(), 'agent', 'meeting-agent.mjs');
// Sandbox 裡的工作資料夾：用絕對路徑並自己建立，不依賴映像檔預設的工作目錄（有些映像檔沒有 /vercel/sandbox）
const SANDBOX_DIR = '/tmp/agent';

// 執行方式：
// - mock：沒有 ANTHROPIC_API_KEY，或 AGENT_MOCK=1 → 用示範結果（沒金鑰也能 demo 介面）
// - sandbox：在 Vercel 上（或 AGENT_RUNTIME=sandbox）→ 在 Vercel Sandbox 裡跑 Agent SDK
// - local：本機直接用 node 跑 agent/meeting-agent.mjs
export function agentMode(): 'mock' | 'sandbox' | 'local' {
  if (process.env.AGENT_MOCK === '1' || !process.env.ANTHROPIC_API_KEY) return 'mock';
  if (process.env.AGENT_RUNTIME === 'sandbox' || (process.env.VERCEL && process.env.AGENT_RUNTIME !== 'local')) return 'sandbox';
  return 'local';
}

function agentEnv(): Record<string, string> {
  const env: Record<string, string> = { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '' };
  if (process.env.CLAUDE_MODEL) env.CLAUDE_MODEL = process.env.CLAUDE_MODEL;
  if (process.env.AGENT_MAX_BUDGET_USD) env.AGENT_MAX_BUDGET_USD = process.env.AGENT_MAX_BUDGET_USD;
  return env;
}

function parseLine(line: string): AgentEvent | null {
  const s = line.trim();
  if (!s.startsWith('{')) return null;
  try { return JSON.parse(s); } catch { return null; }
}

export async function* runAgent(job: AgentJob): AsyncGenerator<AgentEvent> {
  const mode = agentMode();
  if (mode === 'mock') yield* runMock(job);
  else if (mode === 'sandbox') yield* runInSandbox(job);
  else yield* runLocal(job);
}

// ---------- 本機 ----------
async function* runLocal(job: AgentJob): AsyncGenerator<AgentEvent> {
  const dir = await mkdtemp(path.join(tmpdir(), 'agent-'));
  const jobFile = path.join(dir, 'job.json');
  await writeFile(jobFile, JSON.stringify(job));
  const child = spawn(process.execPath, [AGENT_FILE, jobFile], {
    env: { PATH: process.env.PATH || '', HOME: process.env.HOME || dir, ...agentEnv() } as unknown as NodeJS.ProcessEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; if (stderr.length > 4000) stderr = stderr.slice(-4000); });
  const exited = new Promise<number>((r) => child.on('close', (c) => r(c ?? 1)));
  let sawEnd = false;
  for await (const line of readline.createInterface({ input: child.stdout })) {
    const ev = parseLine(line);
    if (!ev) continue;
    if (ev.type !== 'step') sawEnd = true;
    yield ev;
  }
  const code = await exited;
  if (!sawEnd) yield { type: 'error', message: `AI 程式結束（代碼 ${code}）${stderr ? '：' + stderr.slice(-300) : ''}` };
}

// ---------- Vercel Sandbox ----------
async function* runInSandbox(job: AgentJob): AsyncGenerator<AgentEvent> {
  const { Sandbox } = await import('@vercel/sandbox');
  yield { type: 'step', text: '啟動安全的執行環境' };
  const snapshotId = process.env.AGENT_SNAPSHOT_ID;
  const sandbox = await Sandbox.create({
    ...(snapshotId ? { source: { type: 'snapshot', snapshotId } } : {}),
    timeout: 5 * 60 * 1000,
    resources: { vcpus: 2 },
  } as any);
  try {
    const agentCode = await readFile(AGENT_FILE);
    const mk = await sandbox.runCommand({ cmd: 'mkdir', args: ['-p', SANDBOX_DIR] });
    if (mk.exitCode !== 0) {
      yield { type: 'error', message: '建立工作資料夾失敗：' + (await mk.stderr()).slice(-300) };
      return;
    }
    await sandbox.writeFiles([
      { path: `${SANDBOX_DIR}/meeting-agent.mjs`, content: agentCode },
      { path: `${SANDBOX_DIR}/job.json`, content: Buffer.from(JSON.stringify(job)) },
      { path: `${SANDBOX_DIR}/package.json`, content: Buffer.from(JSON.stringify({ type: 'module', private: true })) },
    ]);
    if (!snapshotId) {
      yield { type: 'step', text: '安裝 Claude Agent SDK（第一次比較久）' };
      const install = await sandbox.runCommand({
        cmd: 'npm', args: ['install', '--no-audit', '--no-fund', `@anthropic-ai/claude-agent-sdk@${SDK_VERSION}`, 'zod'],
        cwd: SANDBOX_DIR,
      });
      if (install.exitCode !== 0) {
        yield { type: 'error', message: '安裝 Agent SDK 失敗：' + (await install.stderr()).slice(-300) };
        return;
      }
    }
    const cmd = await sandbox.runCommand({
      cmd: 'node', args: ['meeting-agent.mjs', 'job.json'],
      cwd: SANDBOX_DIR,
      env: agentEnv(),
      detached: true,
    });
    let buf = '';
    let sawEnd = false;
    for await (const log of cmd.logs()) {
      if (log.stream !== 'stdout') continue;
      buf += log.data;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const ev = parseLine(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (!ev) continue;
        if (ev.type !== 'step') sawEnd = true;
        yield ev;
      }
    }
    const done = await cmd.wait();
    const last = parseLine(buf);
    if (last) { if (last.type !== 'step') sawEnd = true; yield last; }
    if (!sawEnd) yield { type: 'error', message: `AI 程式結束（代碼 ${done.exitCode}）` };
  } finally {
    await sandbox.stop().catch(() => {});
  }
}

// ---------- 示範模式 ----------
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function* runMock(job: AgentJob): AsyncGenerator<AgentEvent> {
  const m = job.meeting as any;
  const c = job.client as any;
  yield { type: 'step', text: '示範模式（還沒設定 ANTHROPIC_API_KEY）' };
  await wait(400);
  yield { type: 'step', text: '讀取客戶資料' }; await wait(400);
  yield { type: 'step', text: '讀取逐字稿' }; await wait(500);
  if (job.mode === 'analyze') {
    const lines: any[] = m.transcript || [];
    const a = m.analysis;
    if (a) {
      yield { type: 'step', text: '查這位客戶過去的會議' }; await wait(400);
      yield { type: 'step', text: '整理完成' };
      yield { type: 'result', data: { ...a, todos: (job as any).mockTodos || [] } };
      return;
    }
    // 上傳的新逐字稿：挑出含數字的句子當重點
    const pick = lines.filter((l) => /\d/.test(l.text)).slice(0, 4);
    const points = (pick.length ? pick : lines.slice(0, 3)).map((l) => ({ who: l.who, text: l.text }));
    yield { type: 'step', text: '整理完成' };
    yield {
      type: 'result', data: {
        points,
        promise: '待確認（示範模式只做簡單擷取，設定 API key 後由 Claude 整理）',
        stage_text: '資格確認', stage_note: '（示範模式）',
        needs: [
          { label: '客戶', value: c?.name || '待確認', pending: !c?.name },
          { label: '預算', value: '會議中沒提到', pending: true },
          { label: '決策者', value: '會議中沒提到', pending: true },
        ],
        need_summary: '示範模式：設定 ANTHROPIC_API_KEY 後會由 Claude Agent SDK 實際整理',
        todos: [{ due_label: '待確認', owner: 'me', text: '寄會議摘要給客戶', reminder: '前一天 9:00' }],
        email: { subject: `${c?.name || ''} 會議摘要與下一步`, body: `${c?.contact || '您好'}：\n\n謝謝今天撥空開會，以下是會議重點：\n${points.map((p, i) => `${i + 1}. ${p.text}`).join('\n')}\n\n有任何問題都歡迎跟我說。` },
      },
    };
  } else if (job.mode === 'ask') {
    yield { type: 'step', text: '整理完成' };
    const q = job.question || '';
    const clean = q.replace(/[\s，。？?！!、「」]/g, '');
    const keys = Array.from({ length: Math.max(0, clean.length - 1) }, (_, i) => clean.slice(i, i + 2)).filter((k) => !/[的了嗎呢麼什怎哪有是在我要]/.test(k));
    const hits = ((m.transcript || []) as any[]).map((l) => ({ l, n: keys.filter((k) => l.text.includes(k)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3).map((x) => x.l);
    yield { type: 'result', data: { answer: hits.length ? hits.map((l) => `${l.t} ${l.who}：「${l.text}」`) : ['示範模式找不到相關句子。設定 API key 後，Claude 會讀完整逐字稿和過去的會議來回答。'] } };
  } else {
    yield { type: 'step', text: '整理完成' };
    const e = job.email || { subject: '', body: '' };
    const tag = job.custom ? '自訂' : ({ pro: '專業版', warm: '有溫度版', short: '精簡版' } as any)[job.tone || 'pro'];
    yield { type: 'result', data: { subject: e.subject, body: `【示範模式・${tag}】\n` + e.body } };
  }
}
