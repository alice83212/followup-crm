# 大利 CRM 小幫手（followup-crm）

B2B 業務開完會後，要把會議重點整理進 CRM、列待辦、寫跟進信，通常要花 20～30 分鐘，而且常常拖到忘記。
這個 POC 把 **Google Meet 逐字稿** 交給 **Claude Agent SDK**，自動整理成：

- 會議重點（3～5 條短句，一眼看完）
- 客戶需求（沒講到的標「待確認」，AI 不亂填）
- 待辦事項（有日期、負責人、提醒，可加到 Google 日曆）
- 給客戶的跟進信（可用 AI 潤飾成專業版、有溫度版、精簡版或自訂語氣，**確認後才寄**）

再加上輕量 CRM：今日待辦清單、成交階段看板（可拖曳）、客戶基本資料（可編輯）、每位客戶的會議時間軸與完整逐字稿。右下角的橘貓「大利」是操作導覽和 AI 客服。手機也能用。

> 會議內容和金額是虛構的。

## 架構

```
瀏覽器（Next.js 頁面）
   │  /api/agent（串流回傳進度）
   ▼
Next.js API（Vercel）──── Supabase（clients / meetings / todos）
   │
   ├─ 本機：直接用 node 執行 agent/meeting-agent.mjs
   └─ Vercel：在 Vercel Sandbox 裡執行同一支程式
          │
          ▼
   Claude Agent SDK（claude-haiku-5-5，關閉延伸思考，速度優先）
   這場會議、客戶資料、過去會議重點直接放進提問；只開放一個自訂工具：翻以前某場會議的完整逐字稿
   內建的讀寫檔案、執行指令等工具全部關閉
```

- `agent/meeting-agent.mjs`：Agent SDK 程式。四種任務：`analyze`（整理會議）、`ask`（問 AI 這場會議，回 2～3 點）、`polish`（潤飾信件）、`help`（大利客服，回答怎麼使用系統）。用 JSON Schema 規定輸出格式，並設定每次花費上限。
- `lib/runAgent.ts`：決定在本機、Vercel Sandbox 或示範模式執行。Vercel 上第一次會把 Agent SDK 裝好存成 Sandbox 快照（30 天），之後直接從快照開機。
- `lib/store.ts`：資料層。有設定 Supabase 就用資料庫（空的會自動放入示範資料），沒設定就用記憶體。
- `supabase/migrations/`：資料表（0001 建表、0002 客戶基本資料）。

## 在自己電腦上跑

需要 Node.js 20 以上。

```bash
npm install
cp .env.example .env.local   # 填入 ANTHROPIC_API_KEY（Supabase 可不填）
npm run dev
```

打開 http://localhost:3000 。沒填 `ANTHROPIC_API_KEY` 也能看介面，AI 會回傳示範結果（右上角會顯示「示範模式」）。

## 部署到 Vercel

1. 在 Vercel 匯入這個 repo。
2. 在 Settings → Environment Variables 填入 `ANTHROPIC_API_KEY`、`SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`。
3. 部署後，AI 會在 Vercel Sandbox 裡執行。部署後第一次用 AI 會建快照（約 35 秒），之後整理會議約 17～21 秒、問 AI 約 5～7 秒（2026/12/18 實測）。
4. 若用 Supabase，請依序在 SQL Editor 執行 `supabase/migrations/` 裡的檔案。

## 哪些是我做的

（請 Alice 自己填：例如需求是從哪個業務痛點來的、情境和測試逐字稿怎麼設計、哪些地方是自己調整的。）
