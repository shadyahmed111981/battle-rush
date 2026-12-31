import Phaser from 'phaser';
import { Client, Room, getStateCallbacks } from 'colyseus.js';
import './style.css';

// Signals the boot guard in index.html that the bundle parsed and ran.
(window as any).__BR_BOOTED__ = true;

// In development the game server runs on port 2567; once built, it is the same address as the page.
const SERVER_URL = import.meta.env.VITE_SERVER_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${import.meta.env.DEV ? `${location.hostname}:2567` : location.host}`;
const client = new Client(SERVER_URL);
const $ = (id: string) => document.getElementById(id)!;

let room: Room | null = null;
let scene: ArenaScene | null = null;
let game: Phaser.Game | null = null;
let joystickVector = { x: 0, y: 0 };
let joining = false;
let invitedRoom = new URLSearchParams(location.search).get('room');
let onSceneReady: (() => void) | null = null;

class ArenaScene extends Phaser.Scene {
  private players = new Map<string, Phaser.GameObjects.Container>();
  private orbs = new Map<string, Phaser.GameObjects.Arc>();
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private lastInput = 0;
  private arena!: Phaser.GameObjects.Graphics;
  constructor() { super('arena'); }

  create() {
    this.cameras.main.setBackgroundColor('#101c30');
    this.arena = this.add.graphics();
    this.arena.lineStyle(2, 0x38516d, 1);
    this.arena.fillStyle(0x14243a, 1);
    this.arena.fillRoundedRect(8, 8, 784, 484, 18);
    this.arena.strokeRoundedRect(8, 8, 784, 484, 18);
    this.arena.lineStyle(1, 0x2b405b, 0.6);
    for (let x = 32; x < 780; x += 32) this.arena.lineBetween(x, 18, x, 482);
    for (let y = 32; y < 490; y += 32) this.arena.lineBetween(18, y, 782, y);
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.keys = this.input.keyboard!.addKeys('W,A,S,D') as Record<string, Phaser.Input.Keyboard.Key>;
    this.add.text(400, 22, 'ENERGY ARENA', { fontFamily: 'monospace', fontSize: '11px', color: '#6683a4' }).setOrigin(.5, 0);
    scene = this;
    onSceneReady?.();
  }

  update(time: number) {
    if (!room) return;
    const left = this.cursors.left.isDown || this.keys.A.isDown;
    const right = this.cursors.right.isDown || this.keys.D.isDown;
    const up = this.cursors.up.isDown || this.keys.W.isDown;
    const down = this.cursors.down.isDown || this.keys.S.isDown;
    let x = Number(right) - Number(left) + joystickVector.x;
    let y = Number(down) - Number(up) + joystickVector.y;
    const length = Math.hypot(x, y);
    if (length > 1) { x /= length; y /= length; }
    if (time - this.lastInput > 45) {
      room.send('move', { x, y });
      this.lastInput = time;
    }
  }

  addPlayer(id: string, p: any) {
    if (this.players.has(id)) return;
    const color = Number(p.color ?? 0x4de3c0);
    const body = this.add.circle(0, 0, 15, color).setStrokeStyle(3, 0xffffff, .85);
    const shine = this.add.circle(-5, -6, 4, 0xffffff, .65);
    const label = this.add.text(0, 23, String(p.name || 'Player').slice(0, 12), {
      fontFamily: 'monospace', fontSize: '10px', color: '#eaf3ff',
      stroke: '#0a1220', strokeThickness: 3
    }).setOrigin(.5, 0);
    const container = this.add.container(Number(p.x), Number(p.y), [body, shine, label]);
    this.players.set(id, container);
  }
  updatePlayer(id: string, p: any) {
    if (!this.players.has(id)) this.addPlayer(id, p);
    const c = this.players.get(id)!;
    c.setPosition(Number(p.x), Number(p.y));
    const label = c.list[2] as Phaser.GameObjects.Text;
    label.setText(`${String(p.name || 'Player').slice(0, 10)} · ${p.score ?? 0}`);
  }
  removePlayer(id: string) { this.players.get(id)?.destroy(); this.players.delete(id); }
  updateOrb(id: string, p: any) {
    if (!this.orbs.has(id)) {
      const orb = this.add.circle(Number(p.x), Number(p.y), 7, 0x55f0c5).setStrokeStyle(2, 0xc7fff0);
      orb.setBlendMode(Phaser.BlendModes.ADD);
      this.orbs.set(id, orb);
    }
    this.orbs.get(id)!.setPosition(Number(p.x), Number(p.y));
  }
  removeOrb(id: string) { this.orbs.get(id)?.destroy(); this.orbs.delete(id); }
}

function startGame() {
  const ready = new Promise<void>(resolve => { onSceneReady = resolve; });
  $('lobby').classList.add('hidden');
  $('game-wrap').classList.remove('hidden');
  if (game) game.destroy(true);
  game = new Phaser.Game({
    type: Phaser.AUTO, parent: 'game-container', width: 800, height: 500,
    backgroundColor: '#101c30', scene: [ArenaScene],
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true, pixelArt: false }
  });
  return ready;
}
function updateHud() {
  if (!room?.state?.players) return;
  $('player-count').textContent = `${room.state.players.size}/8`;
  $('timer').textContent = String(room.state.timeLeft);
  const me = room.state.players.get(room.sessionId);
  $('my-score').textContent = String(me?.score ?? 0);
  const entries: Array<{name:string,score:number}> = [];
  room.state.players.forEach((p: any) => entries.push({ name: p.name, score: p.score }));
  entries.sort((a,b) => b.score-a.score);
  $('leaderboard').innerHTML = entries.slice(0,5).map(p => `<li>${escapeHtml(p.name)} — ${p.score}</li>`).join('');
}
function escapeHtml(s: string) { return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!)); }

const NOTE = 'Collect energy orbs • First to the top wins when the timer ends';

async function join(privateRoom: boolean) {
  if (joining || room) return;
  joining = true;
  const name = (($('nickname') as HTMLInputElement).value.trim() || 'Player').slice(0,16);
  $('lobby-message').textContent = 'Finding a room…';
  try {
    const r: Room<any> = privateRoom
      ? await client.create('arena', { name, private: true })
      : invitedRoom
        ? await client.joinById(invitedRoom, { name })
        : await client.joinOrCreate('arena', { name });
    room = r;
    $('room-code').textContent = r.roomId.slice(0,6).toUpperCase();
    $('lobby-message').textContent = '';
    document.querySelector('.game-note')!.textContent = NOTE;
    // Attach state listeners only once Phaser can draw, so nobody already in the room is missed.
    await startGame();
    $('connection-text').textContent = 'Connected';
    $('connection-dot').style.background = '#4de3c0';
    const watch: any = getStateCallbacks(r);
    const state = watch(r.state);
    state.listen('timeLeft', (t: number) => {
      if (t === 90) document.querySelector('.game-note')!.textContent = NOTE;
      updateHud();
    });
    state.players.onAdd((p: any, id: string) => {
      scene?.updatePlayer(id,p); updateHud();
      watch(p).onChange(() => { scene?.updatePlayer(id,p); updateHud(); });
    });
    state.players.onRemove((_p: any, id: string) => { scene?.removePlayer(id); updateHud(); });
    state.orbs.onAdd((o: any, id: string) => scene?.updateOrb(id,o));
    state.orbs.onRemove((_o: any, id: string) => scene?.removeOrb(id));
    r.onMessage('roundEnd', (data: any) => {
      document.querySelector('.game-note')!.textContent = `Winner: ${data.winner} — ${data.score} points. Next round in 5s…`;
    });
    r.onLeave(() => { $('connection-text').textContent = 'Disconnected'; $('connection-dot').style.background = '#e9b44c'; });
  } catch (err: any) {
    if (invitedRoom && !privateRoom) {
      forgetInvite();
      $('lobby-message').textContent = 'That room is full or has closed. Press Quick match to play.';
    } else {
      $('lobby-message').textContent = `Could not connect: ${err?.message || 'server unavailable'}`;
    }
  } finally {
    joining = false;
  }
}

function forgetInvite() {
  invitedRoom = null;
  history.replaceState(null, '', location.pathname);
  $('join-public').innerHTML = 'Quick match <span>→</span>';
}
if (invitedRoom) $('join-public').innerHTML = "Join your friend <span>→</span>";

$('invite').addEventListener('click', async () => {
  if (!room) return;
  const url = `${location.origin}${location.pathname}?room=${room.roomId}`;
  try {
    if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ title: 'Battle Rush', url });
    else { await navigator.clipboard.writeText(url); $('invite').textContent = 'Link copied ✓'; setTimeout(() => $('invite').textContent = 'Invite a friend', 2000); }
  } catch (err: any) {
    if (err?.name !== 'AbortError') prompt('Copy this link and send it to your friend:', url);
  }
});

$('join-public').addEventListener('click', () => join(false));
$('join-private').addEventListener('click', () => join(true));
$('leave-room').addEventListener('click', async () => {
  await room?.leave(); room = null; forgetInvite(); game?.destroy(true); game = null;
  $('game-wrap').classList.add('hidden'); $('lobby').classList.remove('hidden');
});
$('nickname').addEventListener('keydown', e => { if (e.key === 'Enter') join(false); });

const joystick = $('joystick'), stick = $('stick');
let pointerId: number | null = null;
function setStick(e: PointerEvent) {
  const r = joystick.getBoundingClientRect();
  const cx = r.left + r.width/2, cy = r.top + r.height/2;
  const dx = e.clientX-cx, dy = e.clientY-cy;
  const max = 29, len = Math.hypot(dx,dy), scale = len > max ? max/len : 1;
  const sx = dx*scale, sy = dy*scale;
  stick.style.transform = `translate(${sx}px,${sy}px)`;
  joystickVector = { x: sx/max, y: sy/max };
}
joystick.addEventListener('pointerdown', e => { pointerId=e.pointerId; joystick.setPointerCapture(pointerId); setStick(e); });
joystick.addEventListener('pointermove', e => { if (pointerId===e.pointerId) setStick(e); });
function resetStick() { pointerId=null; joystickVector={x:0,y:0}; stick.style.transform='translate(0,0)'; }
joystick.addEventListener('pointerup', resetStick);
joystick.addEventListener('pointercancel', resetStick);
