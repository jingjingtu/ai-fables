# 一则 / OneFable

每天一则故事，读懂一个 AI 概念。**寓言故事 → 悬念揭晓 → 隐喻映射 → PM 面试话术**。

- 在线访问：https://jingjingtu.github.io/ai-fables/
- 纯静态：`index.html` + `style.css` + `app.js` + `data/stories.json`，零服务器、零运维
- 打卡、已读、收藏、日夜主题全部存在浏览器 localStorage，无需登录

## ☁️ 每日全自动云端更新（GitHub Actions，无需开机）

仓库已内置云端自动更新工作流（[`.github/workflows/daily-fable.yml`](.github/workflows/daily-fable.yml) + [`scripts/cloud-publish.mjs`](scripts/cloud-publish.mjs)）：

- **自动运行时间**：每天 **北京时间早上 08:00**（UTC `00:00`），完全运行在 GitHub 服务器上，电脑关机也会准时更新。
- **内置机制**：自动去重已有概念 → 均衡轮转三大知识库 → 失败自动重试 3 次 → 校验写入 `data/stories.json` → 自动提交并触发 GitHub Pages 上线。
- **一键启用（只需配 1 个 Secret）**：
  打开仓库 **Settings → Secrets and variables → Actions → New repository secret**，以下两种方式任选其一：
  - **方式 A（推荐，有免费额度）：Google Gemini API**
    - `GEMINI_API_KEY`：填你的 Gemini API Key（可在 https://aistudio.google.com/apikey 免费申请）
    - `GEMINI_MODEL`（可选）：默认 `gemini-2.5-flash`
  - **方式 B：DeepSeek / OpenAI / OpenRouter 等 OpenAI 兼容接口**
    - `LLM_API_KEY`：填你的 API Key
    - `LLM_BASE_URL`（可选）：默认 `https://api.openai.com/v1`（用 DeepSeek 填 `https://api.deepseek.com/v1`）
    - `LLM_MODEL`（可选）：默认 `gpt-4o-mini`（DeepSeek 默认 `deepseek-chat`）
- **手动触发 / 批量囤稿**：在仓库 **Actions → Daily OneFable Auto-Publish → Run workflow**，可随时点击立即生成 1 篇，或在 `days` 里填 `7` 一次性囤好未来一周（自动按日期定时解锁）。

> 本机也保留了 `scripts/daily-publish.mjs`（调用本机 Codex CLI），需要本地生成时仍可手动运行 `node scripts/daily-publish.mjs --days 7`。

## ✍️ 手动编辑更新（约 1 分钟）

1. 打开 GitHub 仓库里的 [`data/stories.json`](data/stories.json)，点右上角 ✏️（Edit this file）
2. 在最后一个 `}` 后面加一个英文逗号 `,`，然后粘贴下面的模板并改内容
3. 点 **Commit changes** 保存 —— 约 30–60 秒后网站自动更新

```json
{
  "id": "007",
  "date": "2026-12-18",
  "track": "llm-core",
  "title": "故事标题",
  "readTime": "2 min",
  "coverTheme": "minimal-geometric-jade",
  "storyParagraphs": [
    "第一段……",
    "第二段……"
  ],
  "conceptName": "概念中文名 (English Name)",
  "conceptSummary": "一句话通俗定义。",
  "metaphors": [
    { "storyElement": "故事里的角色/物件", "techTerm": "对应技术术语", "desc": "一句话解释" }
  ],
  "pmInterviewScript": "AI 产品经理面试/实战话术。"
}
```

### 字段小贴士

| 字段 | 说明 |
| --- | --- |
| `id` | 期号，建议三位数字递增：`007`、`008`… |
| `date` | `YYYY-MM-DD`。**晚于今天的日期不会显示**，可以提前写好、到日子自动“定时发布” |
| `track` | 所属知识库，内置 `llm-core`（大模型核心原理）、`ai-pm`（AI 产品与落地）、`agent-workflow`（Agent 与智能体），也可填任意新专题名自动归类 |
| `coverTheme` | 封面配色，包含以下任一关键词即可：`amber` 琥珀 / `vermilion` 朱砂 / `ink` 水墨 / `jade` 青玉 / `indigo` 靛蓝 / `rose` 胭脂。封面几何图形由期号自动生成 |
| `coverImage` | 可选。填图片地址（如 `images/004.jpg`）则用图片替代生成封面 |
| `conceptName` | 括号里的英文会自动排成副标题 |

> ⚠️ 常见错误：漏了条目之间的逗号、最后一条后面多了逗号、用了中文引号 `“ ”` 包字段。保存前可以把内容粘到 https://jsonlint.com 校验。

## 本地预览

```bash
python3 -m http.server 8000
# 打开 http://localhost:8000
```

## 部署

- **GitHub Pages（当前）**：推送到 `main` 分支即自动发布。
- **Vercel / Cloudflare Pages（可选）**：在控制台 “Import Git Repository” 选择本仓库，Framework 选 *Other*，Build Command 留空，Output Directory 填 `.` 即可。仓库已附带 `vercel.json` 与 `_headers`，保证 `stories.json` 不被缓存。
