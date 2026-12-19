#!/usr/bin/env node
/**
 * 一则 OneFable — 每日自动生成与发布脚本
 *
 * 用法：
 *   node scripts/daily-publish.mjs              # 为今天生成 1 篇（若今天已有则跳过）并自动推送
 *   node scripts/daily-publish.mjs --days 3     # 从今天（或最新日期次日）起连写 3 篇并推送
 *   node scripts/daily-publish.mjs --date 2026-12-20 --no-push  # 仅生成到指定日期，不推送
 *   node scripts/daily-publish.mjs --dry-run    # 仅打印生成结果，不写文件不推送
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT, 'data', 'stories.json');
const SCHEMA_PATH = path.join(__dirname, 'story.schema.json');

const TRACKS = [
  { id: 'llm-core', name: '大模型核心原理', topics: 'Tokenization、Embedding 向量嵌入、位置编码、Temperature 采样温度、MoE 混合专家、KV Cache、上下文窗口、涌现能力、量化 Quantization、LoRA 微调' },
  { id: 'ai-pm', name: 'AI 产品与落地', topics: 'Prompt Engineering、Eval 评测集、护栏 Guardrails、延迟与首字时间 TTFT、模型路由 Routing、幻觉治理、人机协同 HITL、多模态交互、数据飞轮、成本优化' },
  { id: 'agent-workflow', name: 'Agent 与智能体', topics: 'ReAct 推理与行动、短期与长期记忆 Memory、Multi-Agent 多智能体协作、MCP 模型上下文协议、反思 Reflection、规划 Planning、沙箱执行 Sandbox、工作流编排' }
];

const THEMES = [
  'minimal-geometric-amber',
  'minimal-geometric-vermilion',
  'minimal-geometric-ink',
  'minimal-geometric-rose',
  'minimal-geometric-jade',
  'minimal-geometric-indigo'
];

function parseArgs(argv) {
  const opts = { days: 1, date: '', noPush: false, dryRun: false, force: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-push') opts.noPush = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--days' && argv[i + 1]) opts.days = Math.max(1, parseInt(argv[++i], 10) || 1);
    else if (a === '--date' && argv[i + 1]) opts.date = argv[++i];
  }
  return opts;
}

function localYMD(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDays(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return localYMD(dt);
}

function nextTrack(stories) {
  const counts = Object.fromEntries(TRACKS.map((t) => [t.id, 0]));
  for (const s of stories) {
    if (s.track && s.track in counts) counts[s.track]++;
  }
  return TRACKS.slice().sort((a, b) => counts[a.id] - counts[b.id])[0];
}

function nextId(stories) {
  const maxNum = stories.reduce((m, s) => Math.max(m, parseInt(s.id, 10) || 0), 0);
  return String(maxNum + 1).padStart(3, '0');
}

function buildPrompt(stories, track, preferredTheme) {
  const existingConcepts = stories.map((s) => `- ${s.id}《${s.title}》：${s.conceptName}`).join('\n');
  return [
    '你是顶级独立杂志《一则 / OneFable》的主编兼资深 AI 产品经理。',
    '请创作一篇全新的「AI 概念微寓言」，严格按照 JSON Schema 输出纯 JSON。',
    '',
    `本次指定知识库专题：${track.name}（track: ${track.id}）`,
    `可选方向参考（也可自选该专题下其他高频核心 AI 概念）：${track.topics}`,
    `建议封面色系：${preferredTheme}`,
    '',
    '【已发布内容，绝对不要重复概念或相似故事】：',
    existingConcepts,
    '',
    '【创作标准】：',
    '1. title：4-10字，具象有画面感（如《老裁缝的碎布头》《宴席上的耳朵》），绝对不能剧透技术名词。',
    '2. storyParagraphs：恰好 4 段，每段 65-110 字。文风克制优雅、通俗有余味，像纸书短篇寓言；全文绝对不能出现任何英文或 AI 技术术语。',
    '3. conceptName：格式严格为「中文概念名 (English Name)」。',
    '4. conceptSummary：一句话讲透本质，45-80 字。',
    '5. metaphors：恰好 4 条，storyElement 必须直接出自你的寓言正文（方便点击回溯高亮），techTerm 精准，desc 一句话点睛。',
    '6. pmInterviewScript：100-150 字，第一人称 AI 产品经理面试实战话术，体现真实业务取舍、架构/策略落地与量化指标，拒绝空泛套话。'
  ].join('\n');
}

function generateWithCodex(prompt) {
  const tmpFile = path.join(os.tmpdir(), `onefable-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  try {
    execFileSync(
      'codex',
      [
        'exec',
        '--ephemeral',
        '-s', 'read-only',
        '--output-schema', SCHEMA_PATH,
        '-o', tmpFile,
        '-'
      ],
      {
        cwd: ROOT,
        input: prompt,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 180_000
      }
    );
    const raw = fs.readFileSync(tmpFile, 'utf8').trim();
    return JSON.parse(raw);
  } finally {
    try { fs.unlinkSync(tmpFile); } catch {}
  }
}

function validateStory(story, existing) {
  if (!story || typeof story !== 'object') throw new Error('生成结果不是对象');
  if (!Array.isArray(story.storyParagraphs) || story.storyParagraphs.length !== 4) {
    throw new Error('storyParagraphs 必须为 4 段');
  }
  if (!Array.isArray(story.metaphors) || story.metaphors.length < 3) {
    throw new Error('metaphors 至少需要 3 条');
  }
  const dup = existing.some(
    (s) => s.title === story.title || s.conceptName.toLowerCase() === story.conceptName.toLowerCase()
  );
  if (dup) throw new Error(`概念或标题与已有内容重复：${story.title} / ${story.conceptName}`);
}

function gitSync(added) {
  const runGit = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });
  runGit(['pull', '--rebase', '--autostash', 'origin', 'main']);
  runGit(['add', 'data/stories.json']);
  const titles = added.map((s) => `${s.id}《${s.title}》`).join('、');
  runGit(['commit', '-m', `content: 自动发布 ${titles}`]);
  runGit(['-c', 'http.postBuffer=524288000', '-c', 'http.version=HTTP/1.1', 'push', 'origin', 'main']);
}

function main() {
  const opts = parseArgs(process.argv);
  const stories = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const today = localYMD();
  const startDate = opts.date || today;

  // 单日模式幂等检查：如果目标日期已有故事且未传 --force，直接跳过
  if (opts.days === 1 && !opts.force && stories.some((s) => s.date === startDate)) {
    console.log(`[OneFable] ${startDate} 已有内容，跳过生成。`);
    return;
  }

  const added = [];
  let cursorDate = startDate;

  for (let i = 0; i < opts.days; i++) {
    while (stories.some((s) => s.date === cursorDate)) {
      cursorDate = addDays(cursorDate, 1);
    }
    const id = nextId(stories);
    const track = nextTrack(stories);
    const preferredTheme = THEMES[stories.length % THEMES.length];

    console.log(`[OneFable] 正在调用 Codex 生成第 ${id} 则（${cursorDate} · ${track.name}）...`);
    const generated = generateWithCodex(buildPrompt(stories, track, preferredTheme));
    validateStory(generated, stories);

    const record = {
      id,
      date: cursorDate,
      track: track.id,
      title: generated.title,
      readTime: generated.readTime,
      coverTheme: generated.coverTheme || preferredTheme,
      storyParagraphs: generated.storyParagraphs,
      conceptName: generated.conceptName,
      conceptSummary: generated.conceptSummary,
      metaphors: generated.metaphors,
      pmInterviewScript: generated.pmInterviewScript
    };

    if (opts.dryRun) {
      console.log(JSON.stringify(record, null, 2));
    } else {
      stories.push(record);
      added.push(record);
      console.log(`[OneFable] 已生成：${record.id}《${record.title}》→ ${record.conceptName}`);
    }
    cursorDate = addDays(cursorDate, 1);
  }

  if (opts.dryRun || !added.length) return;

  fs.writeFileSync(DATA_PATH, JSON.stringify(stories, null, 2) + '\n', 'utf8');
  console.log(`[OneFable] 已写入 data/stories.json（共 ${stories.length} 篇）。`);

  if (!opts.noPush) {
    console.log('[OneFable] 正在提交并推送到 GitHub...');
    gitSync(added);
    console.log('[OneFable] 推送完成！GitHub Pages 约 1 分钟内自动更新。');
  } else {
    console.log('[OneFable] 已指定 --no-push，未推送到远端。');
  }
}

try {
  main();
} catch (err) {
  console.error('[OneFable] 执行失败：', err.message || err);
  process.exit(1);
}
