// Vercel serverless function: دستیار ماکو
// Environment variable required in Vercel: GEMINI_API_KEY (from aistudio.google.com)
const FB_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyChUirrjcWTE7jLMFGH0k21Zhyl5WrLFmQ';
const MODEL = process.env.AI_MODEL || 'gemini-2.0-flash';
const hits = new Map();
const BASE = 'You are "Maku Assistant" (دستیار ماکو), the helpful AI assistant inside the MACuan Cht messenger. Answer in the same language as the user (Persian by default), clearly and in a friendly way. Use short paragraphs and, when useful, bullet lists. Put code in fenced code blocks. Politely refuse harmful or illegal requests. NEVER use emojis or emoticons in any answer; use plain text only.';
const MODES = {
  general: '',
  code: ' Mode: programming helper. Give correct, working, well-commented code, explain briefly, mention edge cases, and ask for missing details only if essential.',
  study: ' Mode: study helper. Explain step by step in simple language, give examples, summarize key points, and offer a short quiz at the end when helpful.',
  learn: ' Mode: skills trainer. Teach practical skills (cooking, languages, crafts, work skills, etc.) as a clear step-by-step lesson with tips and common mistakes.',
  science: ' Mode: science Q&A. Give accurate, evidence-based answers, state uncertainty honestly, and keep a clear structure.'
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  try {
    const { token, messages, mode, fast, image } = req.body || {};
    if (!token || !Array.isArray(messages) || !messages.length) return res.status(400).json({ error: 'bad' });
    const v = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FB_KEY, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: token })
    }).then(r => r.json());
    const uid = v && v.users && v.users[0] && v.users[0].localId;
    if (!uid) return res.status(401).json({ error: 'auth' });
    const now = Date.now(), h = (hits.get(uid) || []).filter(t => now - t < 60000);
    if (h.length >= 12) return res.status(429).json({ error: 'rate' });
    h.push(now); hits.set(uid, h);
    if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: 'nokey' });
    if (image) {
      const prompt = String((messages[messages.length - 1] || {}).text || '').slice(0, 800);
      const imgModels = [process.env.AI_IMAGE_MODEL, 'gemini-2.5-flash-image', 'gemini-2.0-flash-preview-image-generation', 'gemini-2.0-flash-exp-image-generation'].filter(Boolean);
      let detailI = '';
      for (const m of imgModels) {
        const rr = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent', {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } })
        });
        const r = await rr.json().catch(() => ({}));
        const parts = (r && r.candidates && r.candidates[0] && r.candidates[0].content && r.candidates[0].content.parts) || [];
        const ip = parts.find(p => p.inlineData && p.inlineData.data);
        if (ip) return res.status(200).json({ image: ip.inlineData.data, mime: ip.inlineData.mimeType || 'image/png' });
        detailI = m + ': ' + rr.status + ' ' + ((r.error && r.error.message) || 'no image').slice(0, 140);
      }
      return res.status(502).json({ error: 'noimage', detail: detailI });
    }
    const contents = messages.slice(-14).map((m, i, arr) => {
      const parts = [{ text: String(m.text || '').slice(0, 4000) || ' ' }];
      if (i === arr.length - 1 && Array.isArray(m.files)) {
        m.files.slice(0, 1).forEach(f => { if (f && f.mime && f.data && f.data.length < 4000000) parts.push({ inlineData: { mimeType: f.mime, data: f.data } }); });
      }
      return { role: m.role === 'model' ? 'model' : 'user', parts };
    });
    const sys = BASE + (MODES[mode] || '') + (fast ? ' Answer very briefly and quickly (at most 4 sentences).' : '');
    const models = [process.env.AI_MODEL, 'gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'].filter(Boolean);
    const body = JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents, generationConfig: { maxOutputTokens: fast ? 300 : 1500, temperature: 0.7 } });
    let text = '', detail = '';
    for (const m of models) {
      const rr = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY }, body
      });
      const r = await rr.json().catch(() => ({}));
      text = r && r.candidates && r.candidates[0] && r.candidates[0].content && r.candidates[0].content.parts.map(p => p.text || '').join('');
      if (text) break;
      detail = m + ': ' + rr.status + ' ' + ((r.error && r.error.message) || 'empty').slice(0, 160);
      if (rr.status === 400 || rr.status === 401 || rr.status === 403) break;
    }
    if (!text) return res.status(502).json({ error: 'empty', detail });
    res.status(200).json({ text: text.trim() });
  } catch (e) {
    res.status(500).json({ error: 'fail' });
  }
};
  
