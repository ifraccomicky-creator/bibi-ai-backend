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
