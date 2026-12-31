// Battle Rush game server for Deno Deploy.
// Speaks a small JSON protocol over one WebSocket per client, and serves the built client.
type P = { id: string; name: string; x: number; y: number; vx: number; vy: number; score: number; color: number };
type O = { id: string; x: number; y: number };
type Room = {
  id: string; private: boolean; players: Map<string, P>; orbs: Map<string, O>;
  sockets: Map<string, WebSocket>; roundEndsAt: number; timeLeft: number; lastState: number;
};

const colors = [0x4de3c0, 0xff6b8a, 0xffc857, 0x7c8cff, 0xc17cff, 0x65c9ff, 0xff965d, 0xa3e66d];
const rooms = new Map<string, Room>();
const rid = () => Math.random().toString(36).slice(2, 10);

function newRoom(isPrivate: boolean): Room {
  const room: Room = { id: rid(), private: isPrivate, players: new Map(), orbs: new Map(),
    sockets: new Map(), roundEndsAt: Date.now() + 90000, timeLeft: 90, lastState: 0 };
  for (let i = 0; i < 22; i++) {
    const id = `orb-${i}-${rid().slice(0, 5)}`;
    room.orbs.set(id, { id, x: 35 + Math.random() * 730, y: 50 + Math.random() * 400 });
  }
  rooms.set(room.id, room);
  return room;
}

function send(ws: WebSocket, msg: unknown) {
  try { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg)); } catch { /* ignore */ }
}

function snapshot(room: Room) {
  const players: Record<string, unknown> = {};
  room.players.forEach((p, id) => { players[id] = { name: p.name, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, score: p.score, color: p.color }; });
  const orbs: Record<string, unknown> = {};
  room.orbs.forEach((o, id) => { orbs[id] = { x: Math.round(o.x), y: Math.round(o.y) }; });
  return { t: 'state', players, orbs, timeLeft: room.timeLeft };
}

function broadcast(room: Room) {
  const msg = JSON.stringify(snapshot(room));
  room.sockets.forEach((ws) => { try { if (ws.readyState === WebSocket.OPEN) ws.send(msg); } catch { /* ignore */ } });
}

function tick() {
  const now = Date.now();
  rooms.forEach((room, roomId) => {
    if (room.players.size === 0 && now - room.roundEndsAt > 120000) { rooms.delete(roomId); return; }
    if (room.timeLeft > 0) {
      room.timeLeft = Math.max(0, Math.ceil((room.roundEndsAt - now) / 1000));
      room.players.forEach((p) => {
        p.x = Math.max(25, Math.min(775, p.x + p.vx));
        p.y = Math.max(40, Math.min(475, p.y + p.vy));
        p.vx *= 0.78; p.vy *= 0.78;
        for (const [orbId, orb] of room.orbs) {
          if (Math.hypot(p.x - orb.x, p.y - orb.y) < 23) {
            p.score += 1;
            room.orbs.set(orbId, { id: orbId, x: 35 + Math.random() * 730, y: 50 + Math.random() * 400 });
          }
        }
      });
      if (room.timeLeft === 0) {
        const winner = [...room.players.values()].sort((a, b) => b.score - a.score)[0];
        room.sockets.forEach((ws) => send(ws, { t: 'roundEnd', winner: winner?.name || 'No winner', score: winner?.score || 0 }));
        setTimeout(() => {
          room.players.forEach((p) => { p.score = 0; });
          room.timeLeft = 90; room.roundEndsAt = Date.now() + 90000;
        }, 5000);
      }
    }
    if (now - room.lastState >= 100) { room.lastState = now; broadcast(room); }
  });
}
setInterval(tick, 50);

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json',
};

async function serveStatic(pathname: string): Promise<Response> {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  if (rel.includes('..')) return new Response('Not found', { status: 404 });
  try {
    const body = await Deno.readFile(new URL(`../dist/${rel}`, import.meta.url));
    const ext = rel.slice(rel.lastIndexOf('.'));
    return new Response(body, { headers: { 'content-type': TYPES[ext] ?? 'application/octet-stream' } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

Deno.serve((req) => {
  const url = new URL(req.url);
  if (url.pathname !== '/ws') return serveStatic(url.pathname);
  if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected websocket', { status: 400 });

  const { socket, response } = Deno.upgradeWebSocket(req);
  const wantPrivate = url.searchParams.get('private') === '1';
  const wantRoom = url.searchParams.get('room');
  let room: Room | null = null;
  let sessionId = '';

  socket.onmessage = (ev) => {
    let msg: any;
    try { msg = JSON.parse(String(ev.data)); } catch { return; }
    if (msg.t === 'join') {
      if (room) return;
      room = wantRoom ? rooms.get(wantRoom) ?? null : null;
      if (!room) {
        room = [...rooms.values()].find((r) => !r.private && r.players.size < 8) ?? newRoom(wantPrivate);
      }
      if (room.players.size >= 8) { send(socket, { t: 'error', message: 'That room is full or has closed.' }); socket.close(); return; }
      sessionId = rid();
      const name = String(msg.name || 'Player').replace(/[<>]/g, '').slice(0, 16) || 'Player';
      room.players.set(sessionId, { id: sessionId, name, x: 80 + Math.random() * 640, y: 80 + Math.random() * 340,
        vx: 0, vy: 0, score: 0, color: colors[room.players.size % colors.length] });
      room.sockets.set(sessionId, socket);
      send(socket, { t: 'welcome', roomId: room.id, sessionId });
      broadcast(room);
      return;
    }
    if (!room) return;
    if (msg.t === 'move') {
      const p = room.players.get(sessionId);
      if (!p || room.timeLeft <= 0) return;
      const x = Number.isFinite(msg.x) ? Math.max(-1, Math.min(1, msg.x)) : 0;
      const y = Number.isFinite(msg.y) ? Math.max(-1, Math.min(1, msg.y)) : 0;
      const mag = Math.hypot(x, y) || 1;
      p.vx = (x / Math.max(1, mag)) * 3.1;
      p.vy = (y / Math.max(1, mag)) * 3.1;
    }
  };
  const cleanup = () => {
    if (room && sessionId) { room.players.delete(sessionId); room.sockets.delete(sessionId); }
  };
  socket.onclose = cleanup;
  socket.onerror = cleanup;
  return response;
});
