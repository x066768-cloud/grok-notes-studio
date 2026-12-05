import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
await loadEnv(path.join(ROOT, '.env'));

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);
const MODEL = process.env.GROK_MODEL || 'grok-4.7';
const MAX_NOTE_LENGTH = 15_000;
const MAX_BODY_BYTES = 1_000_000;

function loadEnv(filePath) {
  return readFile(filePath, 'utf8').then((contents) => {
    for (const line of contents.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!match || match[1].startsWith('#') || process.env[match[1]] !== undefined) continue;
      let value = match[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      process.env[match[1]] = value;
    }
  }).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(data));
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error('请求内容过大。'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('请求格式无效。'), { status: 400 });
  }
}

function extractText(response) {
  if (typeof response.output_text === 'string' && response.output_text.trim()) return response.output_text.trim();
  const pieces = [];
  for (const item of response.output || []) {
    if (item.type !== 'message') continue;
    for (const part of item.content || []) {
      if (part.type === 'output_text' && typeof part.text === 'string') pieces.push(part.text);
    }
  }
  return pieces.join('\n').trim();
}

async function organizeNote(req, res) {
  const body = await readJson(req);
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const mode = typeof body.mode === 'string' ? body.mode : 'meeting';
  const modeLabels = {
    meeting: '会议纪要',
    idea: '想法草稿',
    project: '项目更新',
  };

  if (!text) return sendJson(res, 400, { error: '先粘贴一段笔记再试试。' });
  if (text.length > MAX_NOTE_LENGTH) return sendJson(res, 413, { error: `内容不能超过 ${MAX_NOTE_LENGTH.toLocaleString('zh-CN')} 个字符。` });
  if (!modeLabels[mode]) return sendJson(res, 400, { error: '请选择有效的整理方式。' });

  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey || /^(your_api_key_here|paste_.*)$/i.test(apiKey.trim())) {
    return sendJson(res, 503, { error: '还没有配置 XAI_API_KEY。请按 README 在本地 .env 文件里添加 API 密钥。' });
  }

  const systemPrompt = [
    '你是一个严谨、友善的中文笔记整理助手。',
    '请用简体中文整理用户提供的内容；保留原意，不添加原文没有的事实。',
    '对缺失的信息明确写“原文未说明”，不要猜测。',
    '输出清晰、精炼的 Markdown，按内容使用以下部分：',
    '## 一句话摘要',
    '## 重点信息',
    '## 行动项（如有）',
    '## 待确认问题（如有）',
    '没有内容的部分可以省略。行动项尽量写明负责人或时间；原文没有时标为“未指定”。',
  ].join('\n');

  const userPrompt = `整理类型：${modeLabels[mode]}\n\n请整理下面的原始笔记：\n\n${text}`;

  let upstream;
  try {
    upstream = await fetch('https://api.x.ai/v1/responses', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        input: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        store: false,
        max_output_tokens: 1400,
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (error) {
    const message = error.name === 'TimeoutError'
      ? 'Grok 响应超时，请稍后重试。'
      : '无法连接 xAI API，请检查网络后重试。';
    return sendJson(res, 502, { error: message });
  }

  const raw = await upstream.text();
  let data = {};
  try { data = JSON.parse(raw); } catch { /* use generic provider error below */ }

  if (!upstream.ok) {
    const message = upstream.status === 401 || upstream.status === 403
      ? 'xAI API 未接受此密钥，请检查 .env 中的 XAI_API_KEY。'
      : upstream.status === 429
        ? 'API 暂时达到速率或额度限制，请稍后检查账户状态再试。'
        : `xAI API 请求失败（HTTP ${upstream.status}）。`;
    return sendJson(res, 502, { error: message });
  }

  const result = extractText(data);
  if (!result) return sendJson(res, 502, { error: 'Grok 返回了空结果，请再试一次。' });
  return sendJson(res, 200, { result, model: data.model || MODEL });
}

const publicFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
]);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  if (url.pathname === '/api/status' && req.method === 'GET') {
    const key = process.env.XAI_API_KEY || '';
    const configured = Boolean(key.trim()) && !/^(your_api_key_here|paste_.*)$/i.test(key.trim());
    return sendJson(res, 200, { configured, model: MODEL });
  }

  if (url.pathname === '/api/organize' && req.method === 'POST') {
    try {
      return await organizeNote(req, res);
    } catch (error) {
      return sendJson(res, error.status || 500, { error: error.status ? error.message : '整理失败，请稍后重试。' });
    }
  }

  if (req.method !== 'GET' || !publicFiles.has(url.pathname)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    return res.end('Not found');
  }

  const [filename, contentType] = publicFiles.get(url.pathname);
  try {
    const content = await readFile(path.join(ROOT, filename));
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    });
    res.end(content);
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Could not load the app.');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Grok 速记整理器已启动：http://${HOST}:${PORT}`);
  console.log(`模型：${MODEL} · API 密钥：${process.env.XAI_API_KEY ? '已配置' : '未配置'}`);
  console.log('按 Ctrl+C 停止服务。');
});
