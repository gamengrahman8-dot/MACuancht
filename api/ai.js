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
    const G = 'https://generativelanguage.googleapis.com/v1beta/models/';
    const tryModel = async m => {
      const rr = await fetch(G + m + ':generateContent', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY }, body
      });
      const r = await rr.json().catch(() => ({}));
      const t = r && r.candidates && r.candidates[0] && r.candidates[0].content && r.candidates[0].content.parts.map(p => p.text || '').join('');
      if (!t) detail += m + ' ' + rr.status + ' ' + ((r.error && r.error.message) || 'empty').slice(0, 70) + ' | ';
      return { t, st: rr.status };
    };
    if (req.body.stream) {
      for (const m of models) {
        let rr;
        try { rr = await fetch(G + m + ':streamGenerateContent?alt=sse', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY }, body }); } catch (e) { continue; }
        if (!rr.ok) { const r = await rr.json().catch(() => ({})); detail += m + ' ' + rr.status + ' ' + ((r.error && r.error.message) || '').slice(0, 70) + ' | '; if (rr.status === 401 || rr.status === 403) break; continue; }
        res.status(200);
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('X-Accel-Buffering', 'no');
        const rd = rr.body.getReader(), dec = new TextDecoder();
        let buf = '', sent = false;
        for (;;) {
          const { done, value } = await rd.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let k;
          while ((k = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1);
            if (line.indexOf('data:') !== 0) continue;
            try {
              const j = JSON.parse(line.slice(5));
              const t = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts ? j.candidates[0].content.parts.map(x => x.text || '').join('') : '';
              if (t) { res.write(t); sent = true; }
            } catch (e) {}
          }
        }
        if (!sent) res.write('\u200b');
        return res.end();
      }
      return res.status(502).json({ error: 'empty', detail: detail.slice(-420) });
    }
    const tried = new Set();
    for (const m of models) {
      tried.add(m);
      const x = await tryModel(m);
      if (x.t) { text = x.t; break; }
      if (x.st === 401 || x.st === 403) break;
    }
    if (!text && !/ 40[13] /.test(detail)) {
      try {
        const lr = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY } }).then(r => r.json());
        const list = ((lr && lr.models) || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace('models/', ''))
          .filter(n => /flash|pro/.test(n) && !/image|tts|live|audio|embed|thinking|exp|preview/.test(n) && !tried.has(n));
        for (const m of list.slice(0, 4)) { const x = await tryModel(m); if (x.t) { text = x.t; break; } }
        if (!text && !list.length) detail += 'models: ' + ((lr && lr.models && lr.models.map(m => m.name).slice(0, 6).join(',')) || JSON.stringify(lr).slice(0, 100));
      } catch (e) {}
    }
    if (!text) return res.status(502).json({ error: 'empty', detail: detail.slice(-420) });
    res.status(200).json({ text: text.trim() });
  } catch (e) {
    res.status(500).json({ error: 'fail' });
  }
};
          
