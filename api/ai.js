const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 12;
const hits = new Map(); // Best-effort per-instance throttle; use shared Redis for strong global limits.

function send(res, status, body) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(JSON.stringify(body));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Method not allowed' });
  }

  const ip = (req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const record = hits.get(ip) || { start: now, count: 0 };
  if (now - record.start >= WINDOW_MS) { record.start = now; record.count = 0; }
  record.count += 1;
  hits.set(ip, record);
  if (record.count > MAX_REQUESTS) return send(res, 429, { error: 'Too many requests. Please wait a minute and try again.' });

  const body = req.body || {};
  const messages = body.messages;
  const maxTokens = Math.max(100, Math.min(Number(body.maxTokens) || 450, 3500));
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 10) {
    return send(res, 400, { error: 'Invalid message format.' });
  }
  const clean = [];
  for (const m of messages) {
    if (!m || !['system', 'user', 'assistant'].includes(m.role) || typeof m.content !== 'string' || m.content.length > 12000) {
      return send(res, 400, { error: 'Invalid message content.' });
    }
    clean.push({ role: m.role, content: m.content });
  }

  const errors = [];
  if (process.env.GROQ_API_KEY) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
        body: JSON.stringify({ model: 'openai/gpt-oss-20b', messages: clean, temperature: 0.5, max_completion_tokens: maxTokens, stream: false }),
        signal: AbortSignal.timeout(22000)
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error?.message || `Groq returned ${r.status}`);
      const answer = data.choices?.[0]?.message?.content;
      if (typeof answer === 'string' && answer.trim()) return send(res, 200, { answer: answer.trim(), provider: 'Groq' });
      throw new Error('Groq returned an empty response');
    } catch (e) { errors.push(`Groq: ${e.message}`); }
  }

  if (process.env.GEMINI_API_KEY) {
    try {
      const system = clean.filter(m => m.role === 'system').map(m => m.content).join('\n');
      const contents = clean.filter(m => m.role !== 'system').map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }]
      }));
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: maxTokens, temperature: 0.6 } }),
        signal: AbortSignal.timeout(22000)
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error?.message || `Gemini returned ${r.status}`);
      const answer = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
      if (typeof answer === 'string' && answer.trim()) return send(res, 200, { answer: answer.trim(), provider: 'Gemini' });
      throw new Error('Gemini returned an empty response');
    } catch (e) { errors.push(`Gemini: ${e.message}`); }
  }

  return send(res, 503, { error: errors.length ? errors.join(' | ') : 'AI providers are not configured. Add GROQ_API_KEY and/or GEMINI_API_KEY in Vercel Environment Variables.' });
};
