import 'dotenv/config';
import express from 'express';
import http from 'http';
import { WebSocketServer } from 'ws';

const app = express();
app.use(express.json({ limit: '10mb' }));

const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${GEMINI_API_KEY}`;

// In-memory state for Pet & Alarms (persisted during server uptime)
const state = {
  pet: { name: 'น้องบีบี', energy: 85, hunger: 80, mood: 'happy', sleeping: false },
  alarms: [
    { id: 1, time: '08:00', label: 'ตื่นนอน', enabled: true },
    { id: 2, time: '22:00', label: 'พักผ่อน', enabled: true }
  ]
};

app.get('/jarvis', (_req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>JARVIS AI Mobile</title>
<style>
  body{margin:0;font-family:sans-serif;background:#090d16;color:#fff;padding:14px}
  .hdr{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
  .badge{background:#0a3b2c;color:#00e676;padding:4px 10px;border-radius:12px;font-size:12px;font-weight:bold}
  .card{background:#131b2e;border:1px solid #243049;border-radius:14px;padding:14px;margin-bottom:12px}
  .btn-main{width:100%;padding:16px;border:none;border-radius:12px;background:linear-gradient(90deg,#ff6d00,#ffab00);color:#fff;font-size:18px;font-weight:bold;cursor:pointer}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
  .tcard{background:#0b0f19;border:1px solid #243049;border-radius:10px;padding:10px;cursor:pointer}
  .up{color:#00e676}.dn{color:#ff5252}
  .row{display:flex;gap:8px;margin-top:8px}
  input{flex:1;padding:12px;border-radius:10px;border:1px solid #334155;background:#0b0f19;color:#fff}
  .btn-sm{background:#1e293b;color:#fff;border:1px solid #334155;border-radius:10px;padding:10px 14px;cursor:pointer}
  #reply{margin-top:10px;padding:12px;background:#0b0f19;border-radius:10px;min-height:48px;line-height:1.5}
</style>
</head>
<body>
  <div class="hdr">
    <h2 style="margin:0;color:#ffab00">🤖 JARVIS Mobile AI</h2>
    <span class="badge">LIVE</span>
  </div>
  <div class="card" style="text-align:center;padding:12px">
    <svg id="bot" width="130" height="110" viewBox="0 0 130 110">
      <rect x="20" y="18" width="90" height="74" rx="22" fill="#1e293b" stroke="#ffab00" stroke-width="3"/>
      <line x1="65" y1="4" x2="65" y2="18" stroke="#ffab00" stroke-width="3"/>
      <circle id="ant" cx="65" cy="4" r="4" fill="#00e676"/>
      <circle id="eyeL" cx="46" cy="46" r="8" fill="#00e676"/>
      <circle id="eyeR" cx="84" cy="46" r="8" fill="#00e676"/>
      <rect id="mouth" x="48" y="68" width="34" height="6" rx="3" fill="#ffab00"/>
    </svg>
  </div>
  <div class="card">
    <button class="btn-main" id="micBtn" onclick="startVoice()">🎙️ แตะเพื่อพูดคุย (ภาษาไทย)</button>
    <div class="row">
      <input id="txt" placeholder="หรือพิมพ์ถาม Gemini..." />
      <button class="btn-sm" onclick="askText()">ส่ง</button>
      <button class="btn-sm" onclick="document.getElementById('cam').click()">📷 กล้อง</button>
      <input type="file" id="cam" accept="image/*" capture="environment" style="display:none" onchange="sendPhoto(this)" />
    </div>
    <div id="reply">สวัสดีครับ! พร้อมรับคำสั่งแล้วครับ</div>
  </div>
  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <b>📊 ตลาดเรียลไทม์ (แตะเพื่อวิเคราะห์)</b>
      <small style="color:#8c9bb0" onclick="loadMarket()">รีเฟรช</small>
    </div>
    <div class="grid" id="mkt">กำลังโหลด...</div>
  </div>
<script>
  const replyEl = document.getElementById('reply');
  const mouth = document.getElementById('mouth');
  const eyeL = document.getElementById('eyeL');
  const eyeR = document.getElementById('eyeR');
  let talkTimer = null;
  setInterval(() => {
    eyeL.setAttribute('ry', '1'); eyeR.setAttribute('ry', '1');
    eyeL.setAttribute('r', '2'); eyeR.setAttribute('r', '2');
    setTimeout(() => { eyeL.setAttribute('r', '8'); eyeR.setAttribute('r', '8'); }, 150);
  }, 3200);
  function setTalk(on) {
    clearInterval(talkTimer);
    if (!on) { mouth.setAttribute('height', '6'); mouth.setAttribute('y', '68'); return; }
    talkTimer = setInterval(() => {
      const h = 4 + Math.floor(Math.random() * 14);
      mouth.setAttribute('height', h);
      mouth.setAttribute('y', 71 - h / 2);
    }, 110);
  }
  function speak(text) {
    if ('speechSynthesis' in window) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'th-TH';
      u.onstart = () => setTalk(true);
      u.onend = () => setTalk(false);
      speechSynthesis.speak(u);
    }
  }
  async function askGemini(payload) {
    replyEl.textContent = '⏳ กำลังถาม Gemini...';
    try {
      const r = await fetch('/api/chat', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
      const d = await r.json();
      replyEl.textContent = d.reply || 'ไม่มีคำตอบ';
      speak(d.reply || '');
    } catch { replyEl.textContent = '❌ เชื่อมต่อไม่ได้'; }
  }
  function askText() {
    const el = document.getElementById('txt');
    if (!el.value.trim()) return;
    askGemini({ text: el.value.trim() });
    el.value = '';
  }
  function startVoice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return alert('เบราว์เซอร์นี้ไม่รองรับการฟังเสียง');
    const rec = new SR();
    rec.lang = 'th-TH';
    document.getElementById('micBtn').textContent = '🔴 กำลังฟัง...';
    rec.onresult = e => {
      const t = e.results[0][0].transcript;
      document.getElementById('micBtn').textContent = '🎙️ แตะเพื่อพูดคุย (ภาษาไทย)';
      askGemini({ text: t });
    };
    rec.onerror = () => { document.getElementById('micBtn').textContent = '🎙️ แตะเพื่อพูดคุย (ภาษาไทย)'; };
    rec.start();
  }
  function sendPhoto(inp) {
    const f = inp.files[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = reader.result.split(',')[1];
      askGemini({ audioBase64: b64, mimeType: f.type });
    };
    reader.readAsDataURL(f);
  }
  async function loadMarket() {
    try {
      const r = await fetch('/api/market');
      const d = await r.json();
      document.getElementById('mkt').innerHTML = (d.tickers || []).map(t => {
        const up = t.changePct >= 0;
        return '<div class="tcard" onclick="askGemini({text:\\'วิเคราะห์ ' + t.symbol + ' ราคา ' + t.price.toFixed(2) + ' สั้นๆ\\'})">' +
          '<b>' + t.symbol + '</b><br><span style="font-size:18px">$' + t.price.toFixed(2) + '</span> ' +
          '<span class="' + (up?'up':'dn') + '">' + (up?'+':'') + t.changePct.toFixed(2) + '%</span></div>';
      }).join('');
    } catch {}
  }
  loadMarket();
  setInterval(loadMarket, 10000);
</script>
</body></html>`);
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', backend: 'BiBi-AI', model: 'gemini-3.8-flash' });
});

app.get('/api/market', async (_req, res) => {
  const symbols = [
    { label: 'XAU/USD', yf: 'GC=F' },
    { label: 'QQQI',    yf: 'QQQI' },
    { label: 'NVDA',    yf: 'NVDA' },
    { label: 'SPCX',    yf: 'SPCX' },
    { label: 'VOO',     yf: 'VOO' }
  ];
  try {
    const results = await Promise.all(symbols.map(async (s) => {
      try {
        const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s.yf)}?interval=1d&range=10d`, {
          headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        const j = await r.json();
        const meta = j?.chart?.result?.[0]?.meta;
        const closes = j?.chart?.result?.[0]?.indicators?.quote?.[0]?.close?.filter(v => v != null) || [];
        const price = meta?.regularMarketPrice ?? closes[closes.length - 1] ?? 0;
        const prev = meta?.chartPreviousClose ?? price;
        const changePct = prev ? ((price - prev) / prev) * 100 : 0;
        const high = meta?.regularMarketDayHigh ?? price;
        const low = meta?.regularMarketDayLow ?? price;
        return { symbol: s.label, price, changePct, high, low, history: closes.slice(-10) };
      } catch {
        return { symbol: s.label, price: 0, changePct: 0, high: 0, low: 0, history: [] };
      }
    }));
    res.json({ tickers: results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/weather', async (req, res) => {
  try {
    const city = req.query.city || 'Bangkok';
    // Fast free weather from Open-Meteo (Bangkok default: 13.7563, 100.5018)
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=13.7563&longitude=100.5018&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=Asia%2FBangkok';
    const r = await fetch(url);
    const data = await r.json();
    res.json({
      city,
      temp: Math.round(data.current?.temperature_2m ?? 30),
      humidity: Math.round(data.current?.relative_humidity_2m ?? 65),
      wind: Math.round(data.current?.wind_speed_10m ?? 10),
      code: data.current?.weather_code ?? 0
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/pet', (_req, res) => res.json(state.pet));

app.post('/api/pet', (req, res) => {
  const { action } = req.body;
  if (action === 'feed') {
    state.pet.hunger = Math.min(100, state.pet.hunger + 20);
    state.pet.mood = 'happy';
  } else if (action === 'sleep') {
    state.pet.sleeping = !state.pet.sleeping;
    if (!state.pet.sleeping) state.pet.energy = Math.min(100, state.pet.energy + 15);
  } else if (action === 'play') {
    state.pet.energy = Math.max(0, state.pet.energy - 10);
    state.pet.mood = 'excited';
  }
  res.json(state.pet);
});

app.get('/api/alarms', (_req, res) => res.json(state.alarms));

app.post('/api/alarms', (req, res) => {
  const { time, label } = req.body;
  if (time) {
    state.alarms.push({ id: Date.now(), time, label: label || 'แจ้งเตือน', enabled: true });
  }
  res.json(state.alarms);
});

app.post('/api/chat', async (req, res) => {
  try {
    const { text, audioBase64, mimeType } = req.body;
    const parts = [];
    if (audioBase64) {
      parts.push({
        inlineData: {
          mimeType: mimeType || 'audio/wav',
          data: audioBase64
        }
      });
      parts.push({ text: 'ฟังเสียงผู้ใช้แล้วตอบเป็นภาษาไทยสั้นๆ กระชับ น่ารัก เหมือนผู้ช่วยส่วนตัวชื่อน้องบีบี' });
    } else {
      parts.push({ text: text || 'สวัสดี' });
    }

    const payload = {
      systemInstruction: {
        parts: [{
          text: 'You are BiBi AI on a small 320x240 ESP32-S3 TFT screen. Reply in clear, concise English (max 2 short sentences, no emojis) so the ASCII TFT font renders cleanly.'
        }]
      },
      contents: [{ role: 'user', parts }]
    };

    const r = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await r.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'ขออภัยครับ น้องบีบีไม่เข้าใจ ลองพูดใหม่อีกครั้งนะครับ';
    res.json({ reply });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.on('message', (msg, isBinary) => {
    // Relay Walkie-Talkie audio/messages to all other connected clients
    for (const client of wss.clients) {
      if (client !== ws && client.readyState === 1) {
        client.send(msg, { binary: isBinary });
      }
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`BiBi-AI Backend running on http://0.0.0.0:${PORT}`);
});
