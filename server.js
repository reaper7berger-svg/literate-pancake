// BO1 movement demo - game server. Lobby + server browser + server-side hit detection.
const http = require('http'), { WebSocketServer } = require('ws');
const PORT = process.env.PORT || 8080;
const ORIGINS = (process.env.ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean); // e.g. https://you.github.io
// same world as the client: [x, z, w, d, h] in inches
const BOXES = [[150,-250,90,90,18],[260,-250,90,90,36],[370,-250,90,90,48],[480,-250,90,90,58],[590,-250,90,90,90],[-250,-300,300,24,90],[-300,150,110,110,40],[250,250,50,50,32],[0,-600,400,40,120],[-500,-100,60,200,24],[500,100,100,100,72],[-100,300,70,70,18]];
const SP = [[0,400],[-380,-120],[420,380],[0,-480],[-420,320],[330,-80]];
const http_ = http.createServer((q, r) => { r.writeHead(200); r.end('bo1 server ok'); });
const wss = new WebSocketServer({ server: http_, maxPayload: 2048, verifyClient: i => !ORIGINS.length || ORIGINS.includes(i.origin) });
const servers = new Map(); let nextId = 1;
const clean = (s, n, d) => (String(s || '').replace(/[^\x20-\x7e]/g, '').trim().slice(0, n)) || d;
const num = (v, lo, hi) => Math.max(lo, Math.min(hi, +v || 0));
const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
function broadcastList() {
  const list = [...servers.values()].map(s => ({ id: s.id, n: s.n, m: s.m, p: s.players.size }));
  const msg = JSON.stringify({ t: 'servers', list, online: wss.clients.size });
  for (const c of wss.clients) if (c.readyState === 1) c.send(msg);
}
function leave(ws) {
  const s = ws.srv; if (!s) return; s.players.delete(ws); ws.srv = null;
  if (!s.players.size) servers.delete(s.id); broadcastList();
}
function spawn(ws) { const p = SP[Math.random() * SP.length | 0]; return [p[0], p[1], Math.atan2(p[0], p[1])]; }
function join(ws, s) {
  leave(ws); s.players.add(ws); ws.srv = s; ws.hp = 100; ws.k = ws.d = 0; ws.dead = false; ws.last = 0;
  const sp = spawn(ws); ws.st = { x: sp[0], y: 0, z: sp[1], yw: sp[2], pt: 0, s: 0, fc: 0 };
  send(ws, { t: 'joined', id: s.id, n: s.n, m: s.m, sp }); broadcastList();
}
function rayBox(o, d, mn, mx) {
  let t0 = 0, t1 = 1e9;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return null; }
    else { let a = (mn[i] - o[i]) / d[i], b = (mx[i] - o[i]) / d[i]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return null; }
  }
  return t0;
}
function shot(ws, m) {
  const s = ws.srv; if (!s || ws.dead || !Array.isArray(m.o) || !Array.isArray(m.d) || m.o.length !== 3 || m.d.length !== 3) return;
  const now = Date.now(); if (now - ws.last < 50) return; ws.last = now;
  const o = m.o.map(Number), d = m.d.map(Number); if (o.concat(d).some(v => !isFinite(v))) return;
  const L = Math.hypot(d[0], d[1], d[2]); if (L < .5 || L > 1.5) return;
  const dn = d.map(v => v / L);
  if (Math.hypot(o[0] - ws.st.x, o[2] - ws.st.z) > 150) return; // origin must be near the player
  let best = 1e9, tgt = null, hy = 0;
  for (const b of BOXES) { const t = rayBox(o, dn, [b[0]-b[2]/2, 0, b[1]-b[3]/2], [b[0]+b[2]/2, b[4], b[1]+b[3]/2]); if (t !== null && t < best) best = t; }
  for (const p of s.players) {
    if (p === ws || p.dead) continue; const H = [72, 52, 20][p.st.s];
    const t = rayBox(o, dn, [p.st.x-14, p.st.y, p.st.z-14], [p.st.x+14, p.st.y+H, p.st.z+14]);
    if (t !== null && t < best) { best = t; tgt = p; hy = (o[1] + dn[1] * t - p.st.y) / H; }
  }
  if (tgt) hurt(tgt, ws, hy > .85 ? 60 : 30);
}
function hurt(v, k, dmg) {
  v.hp -= dmg; if (v.hp > 0) return;
  v.hp = 0; v.dead = true; v.d++; k.k++;
  const s = v.srv, msg = { t: 'kill', k: k.id, v: v.id, kn: k.nick, vn: v.nick };
  for (const p of s.players) send(p, msg);
  setTimeout(() => { if (v.srv !== s || !v.dead) return; v.dead = false; v.hp = 100; const sp = spawn(v); v.st.x = sp[0]; v.st.z = sp[1]; v.st.y = 0; send(v, { t: 'spawn', x: sp[0], z: sp[1], yw: sp[2] }); }, 3000);
}
wss.on('connection', ws => {
  ws.id = 'p' + (nextId++); ws.nick = 'Soldier'; ws.srv = null; ws.alive = true;
  ws.on('pong', () => ws.alive = true);
  send(ws, { t: 'hello', id: ws.id }); broadcastList();
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch (_) { return; }
    switch (m.t) {
      case 'hello': ws.nick = clean(m.nick, 14, 'Soldier'); break;
      case 'host': { if (servers.size >= 40) return send(ws, { t: 'err', m: 'Too many servers right now.' });
        let id; do id = Math.random().toString(36).slice(2, 7).padEnd(5, 'x'); while (servers.has(id));
        const s = { id, n: clean(m.name, 22, ws.nick + "'s server"), m: num(m.max, 2, 12) | 0 || 8, players: new Set() }; servers.set(id, s); join(ws, s); break; }
      case 'join': { const s = servers.get(String(m.id)); if (!s) return send(ws, { t: 'err', m: 'Server no longer exists.' });
        if (s.players.size >= s.m) return send(ws, { t: 'err', m: 'Server is full.' }); join(ws, s); break; }
      case 'leave': leave(ws); break;
      case 'st': if (ws.srv && !ws.dead) ws.st = { x: num(m.x, -5000, 5000), y: num(m.y, -100, 1000), z: num(m.z, -5000, 5000), yw: num(m.yw, -50, 50), pt: num(m.pt, -2, 2), s: num(m.s, 0, 2) | 0, fc: m.fc | 0 }; break;
      case 'shot': shot(ws, m); break;
    }
  });
  ws.on('close', () => { leave(ws); broadcastList(); });
});
setInterval(() => { // 15 Hz snapshots + slow health regen
  for (const s of servers.values()) {
    for (const p of s.players) if (!p.dead) p.hp = Math.min(100, p.hp + .132);
    const msg = JSON.stringify({ t: 'snap', ps: [...s.players].map(p => ({ id: p.id, n: p.nick, ...p.st, hp: p.dead ? 0 : Math.round(p.hp), k: p.k, d: p.d })) });
    for (const p of s.players) if (p.readyState === 1) p.send(msg);
  }
}, 66);
setInterval(() => { for (const c of wss.clients) { if (!c.alive) { c.terminate(); continue; } c.alive = false; c.ping(); } }, 30000);
http_.listen(PORT, () => console.log('bo1 server on ' + PORT));
