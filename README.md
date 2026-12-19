# 一则 / OneFable

每天一则故事，读懂一个 AI 概念。**寓言故事 → 悬念揭晓 → 隐喻映射 → PM 面试话术**。

- 在线访问：https://jingjingtu.github.io/ai-fables/
- 纯静态：`index.html` + `style.css` + `app.js` + `data/stories.json`，零服务器、零运维
- 打卡、已读、收藏、日夜主题全部存在浏览器 localStorage，无需登录

## 🤖 每日全自动更新工作流（已接入本机 Codex）

本机已配好每日自动生成与发布流水线（`scripts/daily-publish.mjs` + macOS `launchd` 定时任务 `com.onefable.daily-publish`）：

- **自动运行时间**：每天早上 **08:00**（若电脑休眠，唤醒后会自动补跑；若当天已有内容会自动跳过，不会重复发）。
- **执行链路**：读取已有 `stories.json` 去重 → 均衡轮转 3 大知识库 → 调用本机 `codex exec` 按严格 JSON Schema 创作新寓言 → 校验写入 → 自动 `git commit & push` → GitHub Pages 约 1 分钟自动上线。
- **查看运行日志**：`tail -n 50 ~/Library/Logs/onefable-daily.log`

常用手动命令：

```bash
# 立即为今天生成 1 篇并推送（当天已有会自动跳过）
node scripts/daily-publish.mjs

# 一次性批量囤未来 7 篇（自动排好未来 7 天日期，每天到点自动解锁）
node scripts/daily-publish.mjs --days 7

# 只生成到本地预览，暂不推送
node scripts/daily-publish.mjs --no-push --force

# 暂停 / 重新开启每天 08:00 自动任务
launchctl bootout gui/$(id -u)/com.onefable.daily-publish
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.onefable.daily-publish.plist
```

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
