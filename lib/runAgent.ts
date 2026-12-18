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
  mode: 'analyze' | 'ask' | 'polish' | 'help';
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
// 加速：第一次把 Agent SDK 裝好後存成「快照」，之後每次直接從快照開機，不用再 npm install。
// 快照找不到或建立失敗時，退回舊做法（每次現裝），確保一定能跑。
const BASE_NAME = `followup-agent-base-${SDK_VERSION.replace(/\./g, '-')}`;
const SNAPSHOT_TTL = 30 * 24 * 60 * 60 * 1000; // 30 天後自動過期，下次用到時重建
let cachedSnapshot: string | null = null;

async function installSdk(sandbox: any): Promise<string | null> {
  await sandbox.runCommand({ cmd: 'mkdir', args: ['-p', SANDBOX_DIR] });
  await sandbox.writeFiles([{ path: `${SANDBOX_DIR}/package.json`, content: Buffer.from(JSON.stringify({ type: 'module', private: true })) }]);
  const install = await sandbox.runCommand({
    cmd: 'npm', args: ['install', '--no-audit', '--no-fund', `@anthropic-ai/claude-agent-sdk@${SDK_VERSION}`, 'zod'],
    cwd: SANDBOX_DIR,
  });
  return install.exitCode === 0 ? null : (await install.stderr()).slice(-300);
}

async function findBaseSnapshot(): Promise<string | null> {
  if (process.env.AGENT_SNAPSHOT_ID) return process.env.AGENT_SNAPSHOT_ID;
  if (cachedSnapshot) return cachedSnapshot;
  try {
    const { Snapshot } = await import('@vercel/sandbox');
    const page: any = await Snapshot.list({ name: BASE_NAME, limit: 10 } as any);
    const list: any[] = page?.snapshots || (await page.toArray?.()) || [];
    const ok = list
      .filter((x) => x.status === 'created' && (!x.expiresAt || x.expiresAt > Date.now() + 60_000))
      .sort((x, y) => y.createdAt - x.createdAt)[0];
    if (ok) cachedSnapshot = ok.id;
  } catch (e) {
    console.warn('[agent] 查快照失敗', (e as Error)?.message);
  }
  return cachedSnapshot;
}

async function buildBaseSnapshot(): Promise<string | null> {
  try {
    const { Sandbox } = await import('@vercel/sandbox');
    // 只保留最新 1 份快照，舊的自動刪掉，避免吃光免費方案的快照空間
    const base: any = await Sandbox.getOrCreate({ name: BASE_NAME, timeout: 10 * 60 * 1000, resources: { vcpus: 2 }, keepLastSnapshots: { count: 1, expiration: SNAPSHOT_TTL, deleteEvicted: true } } as any);
    const err = await installSdk(base);
    if (err) { await base.stop().catch(() => {}); return null; }
    const snap = await base.snapshot({ expiration: SNAPSHOT_TTL }); // 建快照時會自動停掉這台
    cachedSnapshot = snap.snapshotId;
    return cachedSnapshot;
  } catch (e) {
    console.warn('[agent] 建快照失敗，改用現裝', (e as Error)?.message);
    return null;
  }
}

async function* runInSandbox(job: AgentJob): AsyncGenerator<AgentEvent> {
  const { Sandbox } = await import('@vercel/sandbox');
  const t0 = Date.now();
  yield { type: 'step', text: '啟動安全的執行環境' };
  let snapshotId = await findBaseSnapshot();
  if (!snapshotId) {
    yield { type: 'step', text: '第一次使用，準備 AI 執行環境（之後會變快）' };
    snapshotId = await buildBaseSnapshot();
  }
  let sandbox: any;
  try {
    sandbox = await Sandbox.create({
      ...(snapshotId ? { source: { type: 'snapshot', snapshotId } } : {}),
      timeout: 5 * 60 * 1000,
      resources: { vcpus: 2 },
      persistent: false, // 用完即丟，關機時不要自動存快照（之前每跑一次就多一份，把空間用光）
    } as any);
  } catch (e) {
    // 快照可能剛好過期或被刪：清掉快取，改用空白環境現裝
    console.warn('[agent] 從快照開機失敗', (e as Error)?.message);
    cachedSnapshot = null;
    snapshotId = null;
    sandbox = await Sandbox.create({ timeout: 5 * 60 * 1000, resources: { vcpus: 2 }, persistent: false } as any);
  }
  try {
    if (!snapshotId) {
      const err = await installSdk(sandbox);
      if (err) { yield { type: 'error', message: '安裝 Agent SDK 失敗：' + err }; return; }
    } else {
      await sandbox.runCommand({ cmd: 'mkdir', args: ['-p', SANDBOX_DIR] });
    }
    const tReady = Date.now();
    const agentCode = await readFile(AGENT_FILE);
    await sandbox.writeFiles([
      { path: `${SANDBOX_DIR}/meeting-agent.mjs`, content: agentCode },
      { path: `${SANDBOX_DIR}/job.json`, content: Buffer.from(JSON.stringify(job)) },
    ]);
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
    console.log(`[agent] mode=${job.mode} snapshot=${snapshotId ? 'yes' : 'no'} env_ready=${((tReady - t0) / 1000).toFixed(1)}s total=${((Date.now() - t0) / 1000).toFixed(1)}s`);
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
  } else if (job.mode === 'help') {
    yield { type: 'result', data: { answer: ['示範模式：大利目前只會回答快捷按鈕的問題。', '設定 ANTHROPIC_API_KEY 後，就能自由提問。'] } };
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
