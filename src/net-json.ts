// Drop-in replacement for the small part of colyseus.js that main.ts uses.
// It speaks a JSON protocol over one WebSocket, so the game can run on a
// platform that cannot host a Colyseus server (Deno Deploy). Rendering is untouched.

type Listener = (...args: any[]) => void;

class JsonMap {
  private map = new Map<string, any>();
  private addCbs: Listener[] = [];
  private removeCbs: Listener[] = [];
  get size() { return this.map.size; }
  get(id: string) { return this.map.get(id); }
  forEach(cb: (v: any, k: string) => void) { this.map.forEach((v, k) => cb(v, k)); }
  values() { return this.map.values(); }
  onAdd(cb: Listener) { this.addCbs.push(cb); }
  onRemove(cb: Listener) { this.removeCbs.push(cb); }
  sync(entries: Record<string, any>) {
    const seen = new Set<string>();
    for (const id of Object.keys(entries)) {
      seen.add(id);
      const next = entries[id];
      const prev = this.map.get(id);
      if (prev) {
        const changed = Object.keys(next).some((k) => prev[k] !== next[k]);
        Object.assign(prev, next);
        if (changed) prev.__onChange.forEach((cb: Listener) => cb(prev, id));
      } else {
        const obj: any = { ...next, __onChange: [] as Listener[] };
        this.map.set(id, obj);
        this.addCbs.forEach((cb) => cb(obj, id));
      }
    }
    for (const id of [...this.map.keys()]) {
      if (!seen.has(id)) {
        const obj = this.map.get(id);
        this.map.delete(id);
        this.removeCbs.forEach((cb) => cb(obj, id));
      }
    }
  }
}

export class JsonRoom {
  roomId = '';
  sessionId = '';
  state: any = { players: new JsonMap(), orbs: new JsonMap(), timeLeft: 90, __listen: [] as [string, Listener][] };
  private ws: WebSocket;
  private messageCbs: Record<string, Listener[]> = {};
  private leaveCbs: Listener[] = [];

  constructor(private url: string, private query: string, private name: string) {
    this.ws = new WebSocket(`${url}/ws${this.query}`);
  }

  open(): Promise<this> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('server did not answer')), 15000);
      this.ws.onopen = () => this.ws.send(JSON.stringify({ t: 'join', name: this.name }));
      this.ws.onerror = () => { clearTimeout(timer); reject(new Error('could not reach the game server')); };
      this.ws.onclose = () => { clearTimeout(timer); this.leaveCbs.forEach((cb) => cb(0)); };
      this.ws.onmessage = (ev) => {
        let msg: any;
        try { msg = JSON.parse(String(ev.data)); } catch { return; }
        if (msg.t === 'welcome') {
          clearTimeout(timer);
          this.roomId = msg.roomId;
          this.sessionId = msg.sessionId;
          resolve(this);
        } else if (msg.t === 'state') {
          const before = this.state.timeLeft;
          this.state.players.sync(msg.players);
          this.state.orbs.sync(msg.orbs);
          this.state.timeLeft = msg.timeLeft;
          if (before !== msg.timeLeft) this.state.__listen.forEach(([k, cb]: [string, Listener]) => { if (k === 'timeLeft') cb(msg.timeLeft); });
        } else if (msg.t === 'roundEnd') {
          (this.messageCbs['roundEnd'] || []).forEach((cb) => cb({ winner: msg.winner, score: msg.score }));
        } else if (msg.t === 'error') {
          clearTimeout(timer);
          reject(new Error(msg.message));
          this.ws.close();
        }
      };
    });
  }

  send(type: string, payload: any) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: type, ...payload }));
  }
  onMessage(type: string, cb: Listener) { (this.messageCbs[type] = this.messageCbs[type] || []).push(cb); }
  onLeave(cb: Listener) { this.leaveCbs.push(cb); }
  async leave() { try { this.ws.close(); } catch { /* ignore */ } }
}

export type Room<T = any> = JsonRoom;

export class Client {
  constructor(private url: string) {}
  private base() { return this.url.replace(/\/+$/, ''); }
  joinOrCreate(_room: string, options: any) { return new JsonRoom(this.base(), '', options?.name || 'Player').open(); }
  create(_room: string, options: any) { return new JsonRoom(this.base(), '?private=1', options?.name || 'Player').open(); }
  joinById(roomId: string, options: any) { return new JsonRoom(this.base(), `?room=${encodeURIComponent(roomId)}`, options?.name || 'Player').open(); }
}

export function getStateCallbacks(_room: any) {
  return (obj: any) => {
    if (obj && obj.players && obj.orbs) {
      return {
        listen: (key: string, cb: Listener) => obj.__listen.push([key, cb]),
        onChange: (_cb: Listener) => {},
        players: obj.players,
        orbs: obj.orbs,
        timeLeft: obj.timeLeft,
      };
    }
    if (obj && obj.__onChange) return { onChange: (cb: Listener) => obj.__onChange.push(cb) };
    return { onChange: (_cb: Listener) => {} };
  };
}
