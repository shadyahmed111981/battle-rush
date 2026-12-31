import { Server, Room } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { createServer, type IncomingMessage, type ServerResponse } from 'http';
import { readFile } from 'fs/promises';
import { extname, join, resolve, sep } from 'path';
import { fileURLToPath } from 'url';
import { ArenaState, Player, Orb } from './schema.js';

const port = Number(process.env.PORT || 2567);
// The built game (dist/) is served by this same process, so one URL is enough.
const webRoot = resolve(fileURLToPath(new URL('../../dist', import.meta.url)));
const types: Record<string,string> = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.png':'image/png' };
async function serveGame(req: IncomingMessage, res: ServerResponse) {
  try {
    const path = decodeURIComponent((req.url || '/').split('?')[0]);
    const file = join(webRoot, path === '/' ? 'index.html' : path);
    if (!file.startsWith(webRoot + sep)) throw new Error('outside web root');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
}
const httpServer = createServer(serveGame);
const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer }) });

class ArenaRoom extends Room<ArenaState> {
  maxClients = 8;
  private tick?: NodeJS.Timeout;
  private roundEndsAt = 0;

  onCreate(options: any) {
    this.setState(new ArenaState());
    this.setMetadata({ mode: options.private ? 'private' : 'public' });
    if (options.private) this.setPrivate(); // hidden from quick match, still joinable by room ID
    this.onMessage('move', (client, input: {x:number,y:number}) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || this.state.timeLeft <= 0) return;
      const x = Number.isFinite(input?.x) ? Math.max(-1, Math.min(1, input.x)) : 0;
      const y = Number.isFinite(input?.y) ? Math.max(-1, Math.min(1, input.y)) : 0;
      const mag = Math.hypot(x,y) || 1;
      p.vx = x / Math.max(1,mag) * 3.1;
      p.vy = y / Math.max(1,mag) * 3.1;
    });
    this.spawnOrbs(22);
    this.roundEndsAt = Date.now() + 90000;
    this.tick = setInterval(() => this.updateWorld(), 50);
  }

  onJoin(client: any, options: any) {
    const colors = [0x4de3c0,0xff6b8a,0xffc857,0x7c8cff,0xc17cff,0x65c9ff,0xff965d,0xa3e66d];
    const p = new Player();
    p.name = String(options?.name || 'Player').replace(/[<>]/g,'').slice(0,16) || 'Player';
    p.x = 80 + Math.random()*640; p.y = 80 + Math.random()*340;
    p.color = colors[this.state.players.size % colors.length];
    this.state.players.set(client.sessionId,p);
  }
  onLeave(client: any) { this.state.players.delete(client.sessionId); }
  onDispose() { if (this.tick) clearInterval(this.tick); }

  private spawnOrbs(count: number) {
    for (let i=0;i<count;i++) {
      const orb = new Orb(); orb.x=35+Math.random()*730; orb.y=50+Math.random()*400;
      this.state.orbs.set(`orb-${i}-${Math.random().toString(36).slice(2,7)}`,orb);
    }
  }
  private updateWorld() {
    if (this.state.timeLeft <= 0) return;
    this.state.timeLeft = Math.max(0, Math.ceil((this.roundEndsAt-Date.now())/1000));
    this.state.players.forEach((p, id) => {
      p.x = Math.max(25, Math.min(775,p.x+p.vx));
      p.y = Math.max(40, Math.min(475,p.y+p.vy));
      p.vx *= .78; p.vy *= .78;
      for (const [orbId, orb] of this.state.orbs) {
        if (Math.hypot(p.x-orb.x,p.y-orb.y) < 23) {
          p.score += 1; this.state.orbs.delete(orbId);
          const replacement = new Orb(); replacement.x=35+Math.random()*730; replacement.y=50+Math.random()*400;
          this.state.orbs.set(`orb-${Date.now()}-${Math.random().toString(36).slice(2,6)}`,replacement);
        }
      }
    });
    if (this.state.timeLeft === 0) {
      const winner = [...this.state.players.values()].sort((a,b) => b.score-a.score)[0];
      this.broadcast('roundEnd',{ winner: winner?.name || 'No winner', score: winner?.score || 0 });
      // A short cooldown then restart the round and scores.
      setTimeout(() => {
        this.state.players.forEach(p => p.score=0);
        this.state.timeLeft=90; this.roundEndsAt=Date.now()+90000;
      },5000);
    }
  }
}
gameServer.define('arena', ArenaRoom);
httpServer.listen(port, () => console.log(`Battle Rush server listening on ${port}`));
