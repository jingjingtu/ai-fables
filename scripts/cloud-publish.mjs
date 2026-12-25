#!/usr/bin/env node
/**
 * 一则 OneFable — GitHub Actions 云端每日自动生成脚本（零外部依赖，Node 20+）
 *
 * 环境变量（二选一，配置在 GitHub Repository Secrets）：
 *   方式 A（推荐，支持 DeepSeek / OpenAI / OpenRouter / 硅基流动等 OpenAI 兼容接口）：
 *     LLM_API_KEY   必填
 *     LLM_BASE_URL  可选，默认 https://api.openai.com/v1（如 https://api.deepseek.com/v1）
 *     LLM_MODEL     可选，默认 gpt-4o-mini（若 BASE_URL 含 deepseek 则默认 deepseek-chat）
 *
 *   方式 B（Google Gemini API，有免费额度）：
 *     GEMINI_API_KEY 必填
 *     GEMINI_MODEL   可选，默认 gemini-2.5-flash
 *
 * 可选参数：
 *   --days N     一次生成 N 天（默认 1）
 *   --date YYYY-MM-DD  指定起始日期（默认北京时间今天）
 *   --force      即使当天已有也强制生成
 *   --dry-run    仅打印，不写入文件
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT, 'data', 'stories.json');

const TRACKS = [
  { id: 'llm-core', name: '大模型核心原理', topics: 'Tokenization、Embedding 向量嵌入、位置编码、MoE 混合专家、KV Cache、上下文窗口、涌现能力、量化 Quantization、LoRA 微调、Beam Search、Speculative Decoding 投机解码' },
  { id: 'ai-pm', name: 'AI 产品与落地', topics: 'Prompt Engineering、Eval 评测集、护栏 Guardrails、延迟与首字时间 TTFT、幻觉治理、人机协同 HITL、多模态交互、数据飞轮、成本优化、语义缓存 Semantic Cache、A/B 评测' },
  { id: 'agent-workflow', name: 'Agent 与智能体', topics: 'ReAct 推理与行动、短期与长期记忆 Memory、Multi-Agent 多智能体协作、MCP 模型上下文协议、反思 Reflection、规划 Planning、沙箱执行 Sandbox、工作流编排、Computer Use' }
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
  const opts = { days: 1, date: '', force: false, dryRun: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force') opts.force = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--days' && argv[i + 1]) opts.days = Math.max(1, Math.min(14, parseInt(argv[++i], 10) || 1));
    else if (a === '--date' && argv[i + 1]) opts.date = argv[++i];
  }
  return opts;
}

function beijingYMD(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function addDays(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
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
  const existing = stories.map((s) => `- ${s.id}《${s.title}》：${s.conceptName}`).join('\n');
  return [
    '你是顶级独立杂志《一则 / OneFable》的主编兼资深 AI 产品经理。',
    '请创作一篇全新的「AI 概念微寓言」，只输出严格合法的 JSON 对象，不要包含 Markdown 代码块或任何多余说明。',
    '',
    `本次指定知识库专题：${track.name}（track: ${track.id}）`,
    `可选方向参考（也可自选该专题下其他高频核心 AI 概念）：${track.topics}`,
    `建议 coverTheme：${preferredTheme}`,
    '',
    '【已发布内容，绝对不要重复概念或相似故事】：',
    existing,
    '',
    '【必须严格遵守的 JSON 结构】：',
    JSON.stringify({
      title: '4-10字有画面感的中文寓言标题，不剧透AI概念',
      readTime: '2 min',
      coverTheme: preferredTheme,
      storyParagraphs: ['第1段(65-110字)', '第2段(65-110字)', '第3段(65-110字)', '第4段(65-110字)'],
      conceptName: '中文概念名 (English Name)',
      conceptSummary: '一句话讲透本质(45-80字)',
      metaphors: [
        { storyElement: '直接出自寓言正文的词句', techTerm: '对应技术术语', desc: '一句话点睛' },
        { storyElement: '...', techTerm: '...', desc: '...' },
        { storyElement: '...', techTerm: '...', desc: '...' },
        { storyElement: '...', techTerm: '...', desc: '...' }
      ],
      pmInterviewScript: '100-150字AI产品经理假设性面试话术，必须以“我会”开头，描述决策取舍、拟采用的验证方法和指标名称，不宣称已做过项目或已取得结果，不写未经验证的数值'
    }, null, 2),
    '',
    '【创作红线】：',
    '1. storyParagraphs 必须恰好 4 段，文风克制优雅像纸书短篇，全文绝对不出现任何英文或 AI 技术名词。',
    '2. metaphors 恰好 4 条，每条的 storyElement 必须能在 storyParagraphs 中找到对应原词。',
    '3. coverTheme 必须是以下之一：' + THEMES.join(' / '),
    '4. pmInterviewScript 只写假设性方案，必须以“我会”开头；用未来/条件语气，描述如何验证正确率、误改率、延迟、成本等。不虚构个人工作经历、上线成果、实验数据或量化改善；仅写指标名称，不填具体数字、百分比或倍数。'
  ].join('\n');
}

function extractJSON(text) {
  const trimmed = String(text || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1].trim() : trimmed;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('模型未返回有效 JSON');
  return JSON.parse(body.slice(start, end + 1));
}

async function callOpenAICompatible(prompt) {
  const apiKey = process.env.LLM_API_KEY;
  const baseUrl = (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const defaultModel = baseUrl.includes('deepseek') ? 'deepseek-chat' : 'gpt-4o-mini';
  const model = process.env.LLM_MODEL || defaultModel;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.85,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: '你只输出严格合法的 JSON 对象，不输出任何额外文字。' },
        { role: 'user', content: prompt }
      ]
    }),
    signal: AbortSignal.timeout(90_000)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenAI-compatible API HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  return extractJSON(content);
}

async function callGemini(prompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.85,
        responseMimeType: 'application/json'
      }
    }),
    signal: AbortSignal.timeout(90_000)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  return extractJSON(text);
}

async function generateWithRetry(prompt, existing) {
  const useOpenAI = Boolean(process.env.LLM_API_KEY);
  const useGemini = Boolean(process.env.GEMINI_API_KEY);
  if (!useOpenAI && !useGemini) {
    throw new Error('未配置 API Key：请在 GitHub Secrets 中设置 LLM_API_KEY 或 GEMINI_API_KEY');
  }

  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const story = useOpenAI ? await callOpenAICompatible(prompt) : await callGemini(prompt);
      validateStory(story, existing);
      return story;
    } catch (err) {
      lastErr = err;
      console.warn(`[OneFable] 第 ${attempt} 次尝试失败：${err.message}`);
      if (attempt < 3) await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
  throw lastErr;
}

// Generated stories have no supplied project evidence. Keep interview examples prospective.
// This is a conservative lexical gate, not a fact-checker or a guarantee of truth.
function validateInterviewScript(value) {
  const text = value.trim();
  if (!text.startsWith('我会')) {
    throw new Error('pmInterviewScript 必须以“我会”开头，明确是假设性方案');
  }
  if (!/(验证|评测|对照|比较|记录|观察|指标|测试|校验)/.test(text)) {
    throw new Error('pmInterviewScript 必须写明可验证的评估方法或指标');
  }
  const historicalClaims = /(在实际产品中|在我负责的|我们(?:曾|已经|已|做过|上线了|采用了|实现了|设计了)|我(?:曾|已经|已|做过|上线了|通过设计|主导了|参与了)|(?:上线|试点|实验|评测|测试|盲评|对照)后[^。；;]*(?:发现|结果显示|取得|实现|从[^。；;]{0,24}到)|(?:实测|数据显示|结果表明|实际结果|统计结果)[^。；;]*(?:提升|降低|下降|减少|提高|缩短|增加|达到))/;
  const numericClaims = /[0-9０-９]|[%％]|百分之|千分之|[一二两三四五六七八九十百千万零〇]+(?:点[一二两三四五六七八九十百千万零〇]+)?(?:成|倍|个百分点)|一半/;
  if (historicalClaims.test(text) || numericClaims.test(text)) {
    throw new Error('pmInterviewScript 不得声称真实项目成果或写入未经证实的量化数值');
  }
}

function validateStory(story, existing) {
  if (!story || typeof story !== 'object') throw new Error('生成结果不是对象');
  for (const key of ['title', 'conceptName', 'conceptSummary', 'pmInterviewScript']) {
    if (typeof story[key] !== 'string' || !story[key].trim()) {
      throw new Error(`缺少必填字段：${key}`);
    }
  }
  validateInterviewScript(story.pmInterviewScript);
  if (!Array.isArray(story.storyParagraphs) || story.storyParagraphs.length !== 4) {
    throw new Error('storyParagraphs 必须恰好为 4 段');
  }
  if (!Array.isArray(story.metaphors) || story.metaphors.length < 3) {
    throw new Error('metaphors 至少需要 3 条');
  }
  const dup = existing.some(
    (s) => s.title === story.title || s.conceptName.toLowerCase() === story.conceptName.toLowerCase()
  );
  if (dup) throw new Error(`概念或标题与已有内容重复：${story.title} / ${story.conceptName}`);
}

async function main() {
  const opts = parseArgs(process.argv);
  const stories = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const today = beijingYMD();
  const startDate = opts.date || today;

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

    console.log(`[OneFable] 正在云端生成第 ${id} 则（${cursorDate} · ${track.name}）...`);
    const generated = await generateWithRetry(buildPrompt(stories, track, preferredTheme), stories);

    const record = {
      id,
      date: cursorDate,
      track: track.id,
      title: generated.title.trim(),
      readTime: (generated.readTime || '2 min').trim(),
      coverTheme: THEMES.includes(generated.coverTheme) ? generated.coverTheme : preferredTheme,
      storyParagraphs: generated.storyParagraphs.map((p) => String(p).trim()),
      conceptName: generated.conceptName.trim(),
      conceptSummary: generated.conceptSummary.trim(),
      metaphors: generated.metaphors.map((m) => ({
        storyElement: String(m.storyElement || '').trim(),
        techTerm: String(m.techTerm || '').trim(),
        desc: String(m.desc || '').trim()
      })),
      pmInterviewScript: generated.pmInterviewScript.trim()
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
}

main().catch((err) => {
  console.error('[OneFable] 执行失败：', err.message || err);
  process.exit(1);
});
