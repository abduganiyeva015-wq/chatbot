require('dotenv').config();
const path = require('path');
const express = require('express');
const OpenAI = require('openai');
const crypto = require('crypto');
const multer = require('multer');
const { connectMongo, loadMessages, saveMessage, clearSession } = require('./mongo');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
});

const TEXT_EXT = new Set([
  'txt', 'md', 'js', 'ts', 'jsx', 'tsx', 'py', 'java', 'c', 'cpp', 'h', 'cs',
  'go', 'rb', 'php', 'html', 'css', 'json', 'xml', 'yaml', 'yml', 'sql',
  'sh', 'bat', 'cmd', 'ps1', 'log', 'csv', 'ini', 'toml', 'vue', 'svelte',
  'dockerfile', 'env', 'gitignore', 'svg',
]);

const IMG_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
};
function buildUserContent(message, files) {
  const parts = [];
  if (message && message.trim()) parts.push({ type: 'text', text: message.trim() });
  const skipped = [];

  for (const f of files) {
    const ext = path.extname(f.originalname).slice(1).toLowerCase();
    if (IMG_MIME[ext]) {
      parts.push({ type: 'image_url', image_url: {
        url: `data:${IMG_MIME[ext]};base64,${f.buffer.toString('base64')}`
      }});
    } else if (TEXT_EXT.has(ext)) {
      const text = f.buffer.toString('utf8').slice(0, 30000);
      parts.push({ type: 'text', text: `\n\n[Fayl: ${f.originalname}]\n${text}` });
    } else {
      skipped.push(f.originalname);
    }
  }

  if (skipped.length) {
    parts.push({ type: 'text', text:
      `\n\n(Qo'llab-quvvatlanmaydigan fayllar o'tkazib yuborildi: ${skipped.join(', ')})` });
  }
  return { parts, skipped };
}

const API_KEY = process.env.OPENAI_API_KEY;
let baseURL = process.env.OPENAI_BASE_URL;
if (!baseURL && API_KEY?.startsWith('sk-or-')) baseURL = 'https://openrouter.ai/api/v1';

const openai = new OpenAI({ apiKey: API_KEY, baseURL });

async function resolveModel() {
  if (process.env.OPENAI_MODEL) return process.env.OPENAI_MODEL;
  if (baseURL?.includes('openrouter')) return 'openai/gpt-4o-mini';
  return 'gpt-4o-mini';
}
const sessions = new Map();

async function getSession(sessionId) {
  let id = sessionId || crypto.randomUUID();
  if (!sessions.has(id)) {
    const saved = await loadMessages(id);
    const messages = saved && saved.length ? saved : [
      { role: 'system', content: 'Siz professional yordamchi botsiz. Foydalanuvchiga aniq, foydali va tushunarli javob bering. Sizni kim yaratgani haqida so\'ralsa, albatta "Meni Abbos yaratgan" deb javob bering. Boshqa hech kimni yaratuvchi deb aytmang.' },
    ];
    sessions.set(id, messages);
    if (!saved || !saved.length) await saveMessage(id, messages[0].role, messages[0].content);
  }
  return { id, messages: sessions.get(id) };
}

app.post('/api/chat', upload.array('files', 5), async (req, res) => {
  const message = (req.body && req.body.message) || '';
  const sessionId = (req.body && req.body.sessionId) || null;
  const files = req.files || [];

  if (!message.trim() && files.length === 0) {
    return res.status(400).json({ error: 'Xabar yoki fayl bo\'sh bo\'lishi mumkin emas' });
  }
  if (!API_KEY || API_KEY.startsWith('sk-your')) {
    return res.status(500).json({ error: 'API kalit sozlanmagan. .env faylida OPENAI_API_KEY ni kiriting.' });
  }

  try {
    const { id, messages } = await getSession(sessionId);
    const { parts } = buildUserContent(message, files);
    const apiMessages = messages.map((m) => ({ ...m }));
    apiMessages.push({ role: 'user', content: parts.length ? parts : message.trim() });

    const fileNote = files.length
      ? '\n\n📎 Fayllar: ' + files.map((f) => f.originalname).join(', ')
      : '';
    const userContent = message.trim() + fileNote;
    messages.push({ role: 'user', content: userContent });
    await saveMessage(id, 'user', userContent);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);
    const stream = await openai.chat.completions.create({
      model: await resolveModel(),
      messages: apiMessages,
      stream: true,
      temperature: 0.7,
    });

    let full = '';
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content || '';
      if (delta) {
        full += delta;
        send({ type: 'delta', content: delta });
      }
    }

    messages.push({ role: 'assistant', content: full });
    await saveMessage(id, 'assistant', full);
    send({ type: 'done', sessionId: id });
    res.end();
  } catch (err) {
    console.error('Chat/MongoDB xatosi:', err.message);
    if (!res.headersSent) return res.status(500).json({ error: err.message });
    send({ type: 'error', message: 'Xatolik yuz berdi: ' + err.message });
    res.end();
  }
});

app.post('/api/reset', (req, res) => {
  const { sessionId } = req.body;
  if (sessionId) {
    sessions.delete(sessionId);
    clearSession(sessionId).catch((err) => console.error('MongoDB reset xatosi:', err.message));
  }
  res.json({ ok: true });
});
app.get('/api/status', (req, res) => {
  const hasKey = API_KEY && !API_KEY.startsWith('sk-your');
  res.json({
    ok: true,
    apiKeyConfigured: hasKey,
    model: process.env.OPENAI_MODEL || (API_KEY?.startsWith('sk-or-') ? 'openai/gpt-4o-mini' : 'gpt-4o-mini'),
  });
});

async function startServer() {
  try {
    await connectMongo();
  } catch (err) {
    console.error('MongoDB ulanish xatosi:', err.message);
  }

  app.listen(PORT, () => {
    console.log(`\n  Nebula AI Chat ishga tushdi`);
    console.log(`  http://localhost:${PORT}\n`);
  });
}

startServer();