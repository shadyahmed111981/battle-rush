import { Schema, MapSchema, type } from '@colyseus/schema';

export class Player extends Schema {
  @type('string') name = 'Player';
  @type('number') x = 400;
  @type('number') y = 250;
  @type('number') vx = 0;
  @type('number') vy = 0;
  @type('number') score = 0;
  @type('number') color = 0x4de3c0;
}
export class Orb extends Schema {
  @type('number') x = 100;
  @type('number') y = 100;
}
export class ArenaState extends Schema {
  @type({ map: Player }) players = new MapSchema<Player>();
  @type({ map: Orb }) orbs = new MapSchema<Orb>();
  @type('number') timeLeft = 90;
}