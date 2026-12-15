// meowz skatepark - server
// run: npm install && npm start   (render: build = npm install, start = npm start)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 40;
const WORLD = { w: 3200, h: 2200 };
const FAST = process.env.MERCHANT_FAST === '1'; // testing: merchants show up within seconds

const HATS = ['none', 'cap', 'beanie', 'bow', 'party', 'flower', 'cone', 'sunglasses', 'headphones', 'chef', 'tophat', 'cowboy', 'viking', 'crown', 'wizard', 'halo', 'pirate', 'horns'];
const ANIMALS = ['cat', 'dog', 'bunny', 'fox', 'bear', 'frog', 'panda', 'protogen', 'dragon'];
const BOARDS = ['classic', 'checker', 'flame', 'neon', 'rainbow', 'galaxy', 'golden', 'lava', 'ice'];
const SPECIAL_COLORS = ['rainbow', 'gold', 'ghost', 'shadow'];
const validColor = (c) => typeof c === 'string' && (/^#[0-9a-f]{6}$/i.test(c) || SPECIAL_COLORS.includes(c));
const EXCLUSIVE = ['hat:wizard', 'hat:halo', 'hat:pirate', 'hat:horns', 'color:rainbow', 'color:gold', 'color:ghost', 'color:shadow', 'board:lava', 'board:ice'];
const SPOTS = [[1300, 600], [2150, 450], [1550, 1250], [2800, 900], [900, 1280], [1900, 1950], [2300, 1850], [500, 800]];
const STAY_MS = FAST ? 20000 : 150000;
const INDEX = path.join(__dirname, 'public', 'index.html');

const server = http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }); return res.end('ok'); }
  fs.readFile(INDEX, (err, data) => {
    if (err) { res.writeHead(500); return res.end('index.html missing'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 4096 });
const players = new Map();
let nextId = 1;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const r1 = (v) => Math.round(v * 10) / 10;

function sendTo(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function broadcast(obj) {
  const s = JSON.stringify(obj);
  for (const p of players.values()) if (p.ws.readyState === 1) p.ws.send(s);
}
function info(p) { return { id: p.id, name: p.name, color: p.color, hat: p.hat, animal: p.animal, board: p.board }; }

// ---------- traveling merchant ----------
let merchant = null, lastSpot = -1;
function merchantPublic() {
  if (!merchant) return null;
  return { x: merchant.x, y: merchant.y, left: Math.max(0, Math.round((merchant.until - Date.now()) / 1000)), stock: merchant.stock };
}
function scheduleMerchant() {
  const delay = FAST ? 4000 : 90000 + Math.random() * 150000;
  setTimeout(() => { if (players.size) spawnMerchant(); else scheduleMerchant(); }, delay);
}
function spawnMerchant() {
  let i; do { i = Math.floor(Math.random() * SPOTS.length); } while (i === lastSpot && SPOTS.length > 1);
  lastSpot = i;
  const stock = EXCLUSIVE.slice().sort(() => Math.random() - .5).slice(0, 4);
  merchant = { x: SPOTS[i][0], y: SPOTS[i][1], until: Date.now() + STAY_MS, stock };
  broadcast({ t: 'merchant', m: merchantPublic() });
  broadcast({ t: 'sys', text: '★ a traveling merchant just arrived with exclusive stuff! follow the arrow' });
  setTimeout(() => {
    merchant = null;
    broadcast({ t: 'merchant', m: null });
    broadcast({ t: 'sys', text: 'the traveling merchant packed up and left' });
    scheduleMerchant();
  }, STAY_MS);
}
if (FAST) setTimeout(scheduleMerchant, 0); else setTimeout(scheduleMerchant, 30000);

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', () => {});
  let me = null;

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;

    if (!me) {
      if (m.t !== 'join') return;
      if (players.size >= MAX_PLAYERS) { sendTo(ws, { t: 'full' }); return ws.close(); }
      me = {
        id: nextId++, ws,
        name: clean(m.name, 16) || 'skater' + Math.floor(Math.random() * 900 + 100),
        color: validColor(m.color) ? m.color : '#f4a259',
        hat: HATS.includes(m.hat) ? m.hat : 'none',
        animal: ANIMALS.includes(m.animal) ? m.animal : 'cat',
        board: BOARDS.includes(m.board) ? m.board : 'classic',
        x: 1600, y: 1100, z: 0, h: 0, tr: 0, tp: 0, g: 0, sc: 0,
        lastChat: 0, chatCount: 0
      };
      players.set(me.id, me);
      sendTo(ws, { t: 'welcome', id: me.id, players: [...players.values()].map(info), merchant: merchantPublic() });
      for (const p of players.values()) if (p !== me) sendTo(p.ws, { t: 'join', p: info(me) });
      broadcast({ t: 'sys', text: me.name + ' joined the park' });
      return;
    }

    if (m.t === 's') {
      me.x = clamp(num(m.x, me.x), 0, WORLD.w);
      me.y = clamp(num(m.y, me.y), 0, WORLD.h);
      me.z = clamp(num(m.z), 0, 600);
      me.h = num(m.h);
      me.tr = clamp(Math.floor(num(m.tr)), 0, 9);
      me.tp = clamp(num(m.tp), 0, 1);
      me.g = m.g ? 1 : 0;
      me.sc = clamp(Math.floor(num(m.sc)), 0, 99999999);
    } else if (m.t === 'c') {
      const text = clean(m.text, 120);
      const now = Date.now();
      if (!text || now - me.lastChat < 600) return;
      me.lastChat = now;
      broadcast({ t: 'c', id: me.id, name: me.name, text });
    } else if (m.t === 'look') {
      if (ANIMALS.includes(m.animal)) me.animal = m.animal;
      if (BOARDS.includes(m.board)) me.board = m.board;
      if (validColor(m.color)) me.color = m.color;
      if (HATS.includes(m.hat)) me.hat = m.hat;
      broadcast({ t: 'look', id: me.id, animal: me.animal, board: me.board, color: me.color, hat: me.hat });
    } else if (m.t === 'e') {
      const e = Math.floor(num(m.e, -1));
      if (e >= 0 && e < 12) broadcast({ t: 'e', id: me.id, e });
    }
  });

  ws.on('close', () => {
    if (!me) return;
    players.delete(me.id);
    broadcast({ t: 'leave', id: me.id });
    broadcast({ t: 'sys', text: me.name + ' left the park' });
  });
});

// snapshots ~15/s
setInterval(() => {
  if (!players.size) return;
  const arr = [];
  for (const p of players.values()) arr.push([p.id, r1(p.x), r1(p.y), r1(p.z), Math.round(p.h * 100) / 100, p.tr, Math.round(p.tp * 100) / 100, p.g, p.sc]);
  broadcast({ t: 'snap', p: arr });
}, 66);

// drop dead connections
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (e) {}
  }
}, 30000);

server.listen(PORT, () => console.log('skatepark running on :' + PORT));
