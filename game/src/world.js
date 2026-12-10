// The game's rules and state, with no drawing and no browser in it: a seeded mountain pass of
// nine connected regions, one @ adventurer, one quest per seed, gear that gates danger, enemies
// that move on your turn, and a pass that changes behind you when the quest is done.
// act() advances exactly one keyboard turn and returns what happened as bit flags.
import { ENEMY, GRID, LANDMARKS, POTION_COUNT, POTION_HEAL, QUEST, QUEST_NAME, REGIONS, PLAYER, RETURN_WOLVES, WOLF_COUNT, CAT_COUNT } from './config.js';
import { pick, rollInt } from './random.js';

export const EVENT_MOVE = 1;
export const EVENT_PICKUP = 2;
export const EVENT_HIT = 4;
export const EVENT_KILL = 8;
export const EVENT_QUEST = 16;
export const EVENT_WIN = 32;
export const EVENT_DEAD = 64;
export const EVENT_BLOCKED = 128;
export const EVENT_BREAK = 256;
export const EVENT_DRINK = 512;
export const EVENT_CHANGE = 1024;

const DIRS = [
  { dx: 0, dy: -1 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
  { dx: 1, dy: 0 },
];

const QUEST_VERB = ['Recover the Sun Relic', 'Break the curse at the shrine', 'Drive out the great bear'];
const QUEST_NOUN = ['relic', 'curse', 'beast'];
const QUEST_TARGET_GLYPH = ['$', '&', 'B'];

/** Region id (1-9) for a tile, left to right, top to bottom. */
export function regionAt(x, y) {
  const boundsX = regionBoundsX();
  const boundsY = regionBoundsY();
  let col = 0;
  while (col < 2 && x >= boundsX[col + 1]) col += 1;
  let row = 0;
  while (row < 2 && y >= boundsY[row + 1]) row += 1;
  return row * REGIONS.cols + col + 1;
}

function regionBoundsX() {
  return [0, 15, 30, GRID.cols];
}

function regionBoundsY() {
  return [0, 11, 22, GRID.rows];
}

function key(x, y) {
  return `${x},${y}`;
}

/** Breadth-first search. `passable(x, y)` decides the tiles. Returns the step list or null. */
export function bfsPath(state, sx, sy, tx, ty, passable) {
  if (sx === tx && sy === ty) return [];
  const prev = new Map();
  const queue = [[sx, sy]];
  prev.set(key(sx, sy), null);
  while (queue.length > 0) {
    const [x, y] = queue.shift();
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= GRID.cols || ny >= GRID.rows) continue;
      const k = key(nx, ny);
      if (prev.has(k)) continue;
      if (!passable(nx, ny)) continue;
      prev.set(k, [x, y]);
      if (nx === tx && ny === ty) {
        const path = [];
        let cur = [nx, ny];
        while (cur) {
          path.unshift({ x: cur[0], y: cur[1] });
          cur = prev.get(key(cur[0], cur[1]));
        }
        return path.slice(1);
      }
      queue.push([nx, ny]);
    }
  }
  return null;
}

/** Every tile reachable from (sx, sy) under `passable`, as a Set of "x,y" keys. */
export function bfsReachable(state, sx, sy, passable) {
  const seen = new Set([key(sx, sy)]);
  const queue = [[sx, sy]];
  while (queue.length > 0) {
    const [x, y] = queue.shift();
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= GRID.cols || ny >= GRID.rows) continue;
      const k = key(nx, ny);
      if (seen.has(k) || !passable(nx, ny)) continue;
      seen.add(k);
      queue.push([nx, ny]);
    }
  }
  return seen;
}

export function createWorld(random, seed) {
  const state = {
    seed,
    tiles: [],
    regions: [],
    darkRegion: 0,
    chasmTiles: [],
    crackedTile: null,
    collapseTiles: [],
    corridors: [],
    player: { x: 0, y: 0, hp: PLAYER.hp, maxHp: PLAYER.hp },
    enemies: [],
    pickups: [],
    quest: { type: seed % 3, targetRegion: 0, targetX: 0, targetY: 0, status: 'active' },
    clue: '',
    gear: { rope: false, torch: false, pick: false, potions: 0 },
    exit: { x: 0, y: 0 },
    start: { x: 0, y: 0 },
    turns: 0,
    phase: 'out',
    over: false,
    won: false,
    outcome: '',
    log: [],
    banner: null,
  };

  function tile(x, y) {
    return state.tiles[y][x];
  }

  function setTile(x, y, glyph) {
    state.tiles[y][x] = glyph;
  }

  function isWall(x, y) {
    return tile(x, y) === '#';
  }

  function log(message) {
    state.log.push(message);
    if (state.log.length > 8) state.log.shift();
  }

  function enemyAt(x, y) {
    for (const e of state.enemies) if (e.x === x && e.y === y) return e;
    return null;
  }

  function pickupAt(x, y) {
    for (const p of state.pickups) if (p.x === x && p.y === y) return p;
    return null;
  }

  /** Can the player stand on this tile with the gear they carry right now? */
  function playerPassable(x, y) {
    if (x < 0 || y < 0 || x >= GRID.cols || y >= GRID.rows) return false;
    const t = tile(x, y);
    if (t === '#' || t === '%') return false;
    if (t === '^' && !state.gear.rope) return false;
    if (regionAt(x, y) === state.darkRegion && !state.gear.torch) return false;
    return true;
  }

  /** Passability ignoring gear gates (raw map connectivity). */
  function rawPassable(x, y) {
    if (x < 0 || y < 0 || x >= GRID.cols || y >= GRID.rows) return false;
    return tile(x, y) !== '#';
  }

  function buildMap() {
    // Rock everywhere, then carve nine rooms and the corridors between neighbours.
    // Clear every list a previous build filled, so reset() starts truly fresh.
    state.regions = [];
    state.corridors = [];
    state.chasmTiles = [];
    state.collapseTiles = [];
    state.enemies = [];
    state.pickups = [];
    state.tiles = [];
    for (let y = 0; y < GRID.rows; y += 1) {
      state.tiles.push(new Array(GRID.cols).fill('#'));
    }
    const bx = regionBoundsX();
    const by = regionBoundsY();
    const rooms = [];
    for (let r = 0; r < REGIONS.rows; r += 1) {
      for (let c = 0; c < REGIONS.cols; c += 1) {
        const id = r * REGIONS.cols + c + 1;
        const x0 = bx[c];
        const x1 = bx[c + 1];
        const y0 = by[r];
        const y1 = by[r + 1];
        const w = x1 - x0 - 4 - rollInt(random, 3);
        const h = y1 - y0 - 4 - rollInt(random, 3);
        const rx = x0 + 2 + rollInt(random, Math.max(1, x1 - x0 - 2 - w));
        const ry = y0 + 2 + rollInt(random, Math.max(1, y1 - y0 - 2 - h));
        for (let y = ry; y < ry + h; y += 1) {
          for (let x = rx; x < rx + w; x += 1) setTile(x, y, '.');
        }
        const room = { id, x0: rx, y0: ry, x1: rx + w - 1, y1: ry + h - 1, cx: rx + Math.floor(w / 2), cy: ry + Math.floor(h / 2), landmark: LANDMARKS[id - 1] };
        rooms.push(room);
        state.regions.push(room);
      }
    }
    // Corridors: every room to its right and lower neighbour, so the region graph has cycles
    // and no single corridor is the only way anywhere.
    function carveCorridor(a, b) {
      const path = [];
      let x = a.cx;
      let y = a.cy;
      const horizFirst = random() < 0.5;
      function carveTo(nx, ny) {
        while (x !== nx) {
          x += Math.sign(nx - x);
          if (tile(x, y) === '#') setTile(x, y, '.');
          path.push({ x, y });
        }
        while (y !== ny) {
          y += Math.sign(ny - y);
          if (tile(x, y) === '#') setTile(x, y, '.');
          path.push({ x, y });
        }
      }
      if (horizFirst) {
        carveTo(b.cx, y);
        carveTo(x, b.cy);
      } else {
        carveTo(x, b.cy);
        carveTo(b.cx, y);
      }
      state.corridors.push(path);
    }
    for (const room of rooms) {
      const right = rooms.find((o) => o.id === room.id + 1 && Math.floor((room.id - 1) / 3) === Math.floor((o.id - 1) / 3));
      const below = rooms.find((o) => o.id === room.id + 3);
      if (right) carveCorridor(room, right);
      if (below) carveCorridor(room, below);
    }

    // The quest: type from the seed, target region 5-9.
    state.quest.targetRegion = 5 + rollInt(random, 5);
    const targetRoom = rooms[state.quest.targetRegion - 1];

    // One dark region (regions 5-9 only, so the gear in regions 2-4 is always reachable
    // without the Torch): no Torch, no entry.
    state.darkRegion = 5 + rollInt(random, 5);

    // A chasm stretch across one corridor: 3 '^' tiles in a row on a straight run.
    const longCorridors = state.corridors.filter((c) => c.length >= 6);
    const chasmCorridor = pick(random, longCorridors);
    const start = 2 + rollInt(random, Math.max(1, chasmCorridor.length - 5));
    for (let i = 0; i < 3; i += 1) {
      const t = chasmCorridor[start + i];
      setTile(t.x, t.y, '^');
      state.chasmTiles.push({ x: t.x, y: t.y });
    }

    // A cracked wall between two rooms: a '#' with floor on both sides, off any corridor.
    const candidates = [];
    for (let y = 1; y < GRID.rows - 1; y += 1) {
      for (let x = 1; x < GRID.cols - 1; x += 1) {
        if (tile(x, y) !== '#') continue;
        const horiz = tile(x - 1, y) !== '#' && tile(x + 1, y) !== '#';
        const vert = tile(x, y - 1) !== '#' && tile(x, y + 1) !== '#';
        if (horiz || vert) candidates.push({ x, y });
      }
    }
    if (candidates.length > 0) {
      const spot = pick(random, candidates);
      setTile(spot.x, spot.y, '%');
      state.crackedTile = spot;
    }

    // Exit and player start in region 1.
    const room1 = rooms[0];
    state.exit = { x: room1.x0, y: room1.y0 };
    setTile(state.exit.x, state.exit.y, '>');
    state.start = { x: room1.x0 + 1, y: room1.y0 };
    state.player.x = state.start.x;
    state.player.y = state.start.y;

    // Quest target in its region.
    const qx = targetRoom.cx;
    const qy = targetRoom.cy;
    state.quest.targetX = qx;
    state.quest.targetY = qy;
    const qtype = state.quest.type;
    if (qtype === QUEST.RELIC) {
      state.pickups.push({ x: qx, y: qy, kind: 'relic' });
      setTile(qx, qy, '$');
    } else if (qtype === QUEST.CURSE) {
      state.pickups.push({ x: qx, y: qy, kind: 'shrine' });
      setTile(qx, qy, '&');
    } else {
      state.enemies.push({ x: qx, y: qy, kind: 'bear', glyph: ENEMY.bear.glyph, hp: ENEMY.bear.hp, atk: ENEMY.bear.atk, homeX: qx, homeY: qy });
    }
    const landmark = targetRoom.landmark;
    if (qtype === QUEST.RELIC) state.clue = `The relic lies in Region ${state.quest.targetRegion}, by ${landmark}.`;
    else if (qtype === QUEST.CURSE) state.clue = `The shrine waits in Region ${state.quest.targetRegion}, by ${landmark}. Bring the Torch.`;
    else state.clue = `The bear dens in Region ${state.quest.targetRegion}, by ${landmark}.`;

    // Gear in regions 2-4, never inside the dark region.
    const gearRegions = [2, 3, 4].filter((r) => r !== state.darkRegion);
    const gearKinds = ['rope', 'torch', 'pick'];
    const gearGlyphs = { rope: 'R', torch: 'T', pick: 'P' };
    for (const kind of gearKinds) {
      const regionId = gearRegions.length > 0 ? pick(random, gearRegions) : 2;
      const room = rooms[regionId - 1];
      const spot = randomFloorIn(room, 8);
      if (!spot) continue;
      state.pickups.push({ x: spot.x, y: spot.y, kind });
      setTile(spot.x, spot.y, gearGlyphs[kind]);
    }

    // Potions, two, anywhere with floor.
    for (let i = 0; i < POTION_COUNT; i += 1) {
      const room = pick(random, rooms);
      const spot = randomFloorIn(room, 12);
      if (!spot) continue;
      state.pickups.push({ x: spot.x, y: spot.y, kind: 'potion' });
      setTile(spot.x, spot.y, '!');
    }

    // Wolves and mountain cats, kept away from the start.
    function spawnEnemy(kind) {
      const spec = ENEMY[kind];
      for (let tries = 0; tries < 40; tries += 1) {
        const room = pick(random, rooms);
        const spot = randomFloorIn(room, 12);
        if (!spot) continue;
        const dist = Math.abs(spot.x - state.start.x) + Math.abs(spot.y - state.start.y);
        if (dist < 6) continue;
        if (enemyAt(spot.x, spot.y) || pickupAt(spot.x, spot.y)) continue;
        state.enemies.push({ x: spot.x, y: spot.y, kind, glyph: spec.glyph, hp: spec.hp, atk: spec.atk });
        return;
      }
    }
    for (let i = 0; i < WOLF_COUNT; i += 1) spawnEnemy('wolf');
    for (let i = 0; i < CAT_COUNT; i += 1) spawnEnemy('cat');

    // A bear for a BEAST quest guards its target; the relic and shrine get a wolf nearby.
    if (qtype !== QUEST.BEAST) {
      const guard = { x: qx + 1, y: qy, kind: 'wolf', glyph: ENEMY.wolf.glyph, hp: ENEMY.wolf.hp, atk: ENEMY.wolf.atk };
      if (tile(guard.x, guard.y) === '.') state.enemies.push(guard);
    }
  }

  function randomFloorIn(room, tries) {
    for (let i = 0; i < tries; i += 1) {
      const x = room.x0 + rollInt(random, room.x1 - room.x0 + 1);
      const y = room.y0 + rollInt(random, room.y1 - room.y0 + 1);
      if (tile(x, y) !== '.') continue;
      if (x === state.start.x && y === state.start.y) continue;
      if (enemyAt(x, y) || pickupAt(x, y)) continue;
      return { x, y };
    }
    return null;
  }

  function questName() {
    return QUEST_NAME[state.quest.type];
  }

  function regionName(id) {
    return `Region ${id}`;
  }

  function completeQuest() {
    state.quest.status = 'done';
    state.phase = 'return';
    state.banner = 'THE PASS HAS CHANGED';
    log('Quest done! Now get home — the pass has changed behind you.');
    applyReturnPhase();
    return EVENT_QUEST | EVENT_CHANGE;
  }

  /** The brief's signature beat: rockfall, a new shortcut, fresh wolves on the way back. */
  function applyReturnPhase() {
    // Rockfall: collapse the middle of a corridor far from the player.
    const far = state.corridors.filter((c) => {
      if (c.length < 6) return false;
      return c.every((t) => Math.abs(t.x - state.player.x) + Math.abs(t.y - state.player.y) > 4);
    });
    const corridor = far.length > 0 ? pick(random, far) : state.corridors[0];
    if (corridor) {
      const start = 1 + rollInt(random, Math.max(1, corridor.length - 4));
      for (let i = 0; i < 3; i += 1) {
        const t = corridor[start + i];
        if (tile(t.x, t.y) === '.' || tile(t.x, t.y) === '^') {
          setTile(t.x, t.y, '#');
          state.collapseTiles.push({ x: t.x, y: t.y });
        }
      }
    }
    // A cracked wall elsewhere breaks open into a new shortcut.
    if (state.crackedTile && tile(state.crackedTile.x, state.crackedTile.y) === '%') {
      setTile(state.crackedTile.x, state.crackedTile.y, '.');
    } else {
      const candidates = [];
      for (let y = 1; y < GRID.rows - 1; y += 1) {
        for (let x = 1; x < GRID.cols - 1; x += 1) {
          if (tile(x, y) !== '#') continue;
          const horiz = tile(x - 1, y) !== '#' && tile(x + 1, y) !== '#';
          if (horiz) candidates.push({ x, y });
        }
      }
      if (candidates.length > 0) {
        const spot = pick(random, candidates);
        setTile(spot.x, spot.y, '.');
        state.crackedTile = spot;
      }
    }
    // Two scavenger wolves spawn ahead on the way home — 8 to 14 tiles from the player and
    // closer to the exit than the player is — so the return journey meets them, not a mob
    // that drops on the player's head in the quest room.
    for (let i = 0; i < RETURN_WOLVES; i += 1) {
      const exitDist = Math.abs(state.exit.x - state.player.x) + Math.abs(state.exit.y - state.player.y);
      for (let tries = 0; tries < 60; tries += 1) {
        const dx = rollInt(random, 29) - 14;
        const dy = rollInt(random, 29) - 14;
        const x = state.player.x + dx;
        const y = state.player.y + dy;
        if (x < 0 || y < 0 || x >= GRID.cols || y >= GRID.rows) continue;
        const dist = Math.abs(x - state.player.x) + Math.abs(y - state.player.y);
        if (dist < 8 || dist > 14) continue;
        if (tile(x, y) !== '.') continue;
        if (Math.abs(state.exit.x - x) + Math.abs(state.exit.y - y) >= exitDist) continue;
        if (enemyAt(x, y) || (x === state.player.x && y === state.player.y)) continue;
        state.enemies.push({ x, y, kind: 'wolf', glyph: ENEMY.wolf.glyph, hp: ENEMY.wolf.hp, atk: ENEMY.wolf.atk });
        break;
      }
    }
    log('Rockfall! The main corridor is blocked. A wall cracked open elsewhere.');
  }

  function die() {
    state.over = true;
    state.won = false;
    const region = regionAt(state.player.x, state.player.y);
    const tail =
      state.quest.type === QUEST.RELIC
        ? 'the mountain keeps its relic.'
        : state.quest.type === QUEST.CURSE
          ? 'the curse keeps the mountain.'
          : 'the bear keeps the pass.';
    state.outcome = `You died in Region ${region} — ${tail}`;
    log(state.outcome);
  }

  function win() {
    state.over = true;
    state.won = true;
    const noun = QUEST_NOUN[state.quest.type];
    state.outcome = `You carried the ${noun} home through Region 1 — the mountain lets you pass. (${state.turns} turns)`;
    log(state.outcome);
  }

  function hurtPlayer(damage, source) {
    state.player.hp -= damage;
    log(`${source} hits you for ${damage}.`);
    if (state.player.hp <= 0) {
      state.player.hp = 0;
      die();
      return EVENT_HIT | EVENT_DEAD;
    }
    return EVENT_HIT;
  }

  function attackEnemy(enemy) {
    const damage = PLAYER.atkMin + rollInt(random, PLAYER.atkMax - PLAYER.atkMin + 1);
    enemy.hp -= damage;
    let events = 0;
    if (enemy.hp <= 0) {
      state.enemies.splice(state.enemies.indexOf(enemy), 1);
      log(`You kill the ${enemy.kind} (${damage}).`);
      events |= EVENT_KILL;
      if (enemy.kind === 'bear' && state.quest.type === QUEST.BEAST && state.quest.status === 'active') {
        events |= completeQuest();
      }
      return events;
    }
    log(`You hit the ${enemy.kind} for ${damage}.`);
    enemy.acted = true;
    events |= hurtPlayer(enemy.atk, `The ${enemy.kind}`);
    return events;
  }

  function collectPickup(pickup) {
    state.pickups.splice(state.pickups.indexOf(pickup), 1);
    setTile(pickup.x, pickup.y, '.');
    if (pickup.kind === 'rope') {
      state.gear.rope = true;
      log('Picked up the ROPE — you can cross chasms now.');
    } else if (pickup.kind === 'torch') {
      state.gear.torch = true;
      log('Picked up the TORCH — the dark region is open to you.');
    } else if (pickup.kind === 'pick') {
      state.gear.pick = true;
      log('Picked up the PICK — bump % cracked walls to break them.');
    } else if (pickup.kind === 'potion') {
      state.gear.potions += 1;
      log(`Picked up a potion (!) — heals ${POTION_HEAL}. Press Q to drink.`);
    } else if (pickup.kind === 'relic') {
      log('You lift the Sun Relic. It is warm as a coal.');
      return completeQuest();
    } else if (pickup.kind === 'shrine') {
      if (state.gear.torch) {
        log('The Torch wakes the shrine. The curse breaks like ice.');
        return completeQuest();
      }
      log('The shrine is cold and dark. You need the Torch.');
      state.pickups.push(pickup);
      setTile(pickup.x, pickup.y, '&');
      return 0;
    }
    return EVENT_PICKUP;
  }

  function tryMove(dx, dy) {
    const px = state.player.x;
    const py = state.player.y;
    const tx = px + dx;
    const ty = py + dy;
    if (tx < 0 || ty < 0 || tx >= GRID.cols || ty >= GRID.rows) return EVENT_BLOCKED;
    const t = tile(tx, ty);
    const enemy = enemyAt(tx, ty);
    if (enemy) return attackEnemy(enemy);
    if (t === '#') {
      log('Solid rock. No way through.');
      return EVENT_BLOCKED;
    }
    if (t === '%') {
      if (state.gear.pick) {
        setTile(tx, ty, '.');
        log('The Pick bites — the cracked wall crumbles into a shortcut.');
        return EVENT_BREAK;
      }
      log('A cracked wall (%). You need the Pick to break it.');
      return EVENT_BLOCKED;
    }
    if (t === '^' && !state.gear.rope) {
      log('A chasm (^). You need the Rope to cross.');
      return EVENT_BLOCKED;
    }
    if (regionAt(tx, ty) === state.darkRegion && !state.gear.torch) {
      log(`Region ${state.darkRegion} is pitch dark. You need the Torch.`);
      return EVENT_BLOCKED;
    }
    state.player.x = tx;
    state.player.y = ty;
    let events = EVENT_MOVE;
    const pickup = pickupAt(tx, ty);
    if (pickup) events |= collectPickup(pickup);
    if (state.over) return events;
    if (t === '>') {
      if (state.quest.status === 'done') {
        win();
        return events | EVENT_WIN;
      }
      log('The way home waits — finish your task first.');
    }
    return events;
  }

  function drinkPotion() {
    if (state.gear.potions <= 0) {
      log('No potion to drink.');
      return EVENT_BLOCKED;
    }
    if (state.player.hp >= state.player.maxHp) {
      log('You are already hale — save the potion.');
      return EVENT_BLOCKED;
    }
    state.gear.potions -= 1;
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + POTION_HEAL);
    log(`You drink a potion. +${POTION_HEAL} HP.`);
    return EVENT_DRINK;
  }

  function enemyPhase() {
    let events = 0;
    for (const enemy of [...state.enemies]) {
      if (state.over) break;
      if (enemy.acted) {
        enemy.acted = false;
        continue;
      }
      // A foe attacks only from an orthogonal neighbour — the same reach the player's
      // bump attack has. A diagonal foe must step in first, so it can never grind the
      // player from a tile the player cannot strike back from.
      const dist = Math.abs(enemy.x - state.player.x) + Math.abs(enemy.y - state.player.y);
      if (dist <= 1) {
        events |= hurtPlayer(enemy.atk, `The ${enemy.kind}`);
        continue;
      }
      const spec = ENEMY[enemy.kind];
      const chaseRange = spec.chase;
      let step = null;
      // The bear is leashed to its den: past 6 tiles from home it turns back instead of
      // shadowing the player across the whole mountain.
      if (enemy.kind === 'bear' && enemy.homeX !== undefined) {
        const homeDist = Math.abs(enemy.x - enemy.homeX) + Math.abs(enemy.y - enemy.homeY);
        if (homeDist > 6) {
          const path = bfsPath(state, enemy.x, enemy.y, enemy.homeX, enemy.homeY, (x, y) => {
            if (tile(x, y) === '#' || tile(x, y) === '%') return false;
            if (enemyAt(x, y)) return false;
            return true;
          });
          if (path && path.length > 0) step = path[0];
        }
      }
      if (step === null && dist <= chaseRange) {
        const path = bfsPath(state, enemy.x, enemy.y, state.player.x, state.player.y, (x, y) => {
          if (x === state.player.x && y === state.player.y) return true;
          if (tile(x, y) === '#' || tile(x, y) === '%') return false;
          if (enemyAt(x, y)) return false;
          return true;
        });
        if (path && path.length > 0) step = path[0];
      } else if (step === null && (enemy.kind === 'cat' || enemy.kind === 'wolf')) {
        if (random() < 0.5) {
          const d = pick(random, DIRS);
          step = { x: enemy.x + d.dx, y: enemy.y + d.dy };
        }
      }
      if (step) {
        const nx = step.x;
        const ny = step.y;
        if (nx < 0 || ny < 0 || nx >= GRID.cols || ny >= GRID.rows) continue;
        if (tile(nx, ny) === '#' || tile(nx, ny) === '%') continue;
        if (enemyAt(nx, ny)) continue;
        if (nx === state.player.x && ny === state.player.y) continue;
        enemy.x = nx;
        enemy.y = ny;
      }
    }
    for (const enemy of state.enemies) enemy.acted = false;
    return events;
  }

  /**
   * One keyboard turn. action is {dx, dy} to move/bump, {wait:true}, {drink:true},
   * {attack:true} (hit the nearest adjacent enemy) or {stepBack:true} (retreat).
   */
  function act(action) {
    if (state.over) return 0;
    state.turns += 1;
    let events = 0;
    if (action.drink) {
      events |= drinkPotion();
    } else if (action.wait) {
      log('You wait, listening to the mountain.');
    } else if (action.attack) {
      let best = null;
      let bestDist = Infinity;
      for (const e of state.enemies) {
        const d = Math.abs(e.x - state.player.x) + Math.abs(e.y - state.player.y);
        if (d === 1 && d < bestDist) {
          best = e;
          bestDist = d;
        }
      }
      if (best) events |= attackEnemy(best);
      else log('Nothing in reach to attack.');
    } else if (action.stepBack) {
      let best = null;
      let bestScore = -Infinity;
      for (const d of DIRS) {
        const nx = state.player.x + d.dx;
        const ny = state.player.y + d.dy;
        if (!playerPassable(nx, ny) || enemyAt(nx, ny)) continue;
        let score = 0;
        for (const e of state.enemies) score += Math.abs(e.x - nx) + Math.abs(e.y - ny);
        if (score > bestScore) {
          bestScore = score;
          best = d;
        }
      }
      if (best) {
        state.player.x += best.dx;
        state.player.y += best.dy;
        events |= EVENT_MOVE;
        log('You step back from the fight.');
      } else {
        log('Nowhere to step back to.');
        events |= EVENT_BLOCKED;
      }
    } else {
      events |= tryMove(action.dx || 0, action.dy || 0);
    }
    if (!state.over) events |= enemyPhase();
    return events;
  }

  /** Deterministic fingerprint of the map and everything on it. */
  function mapHash() {
    let hash = 2166136261;
    const text = state.tiles.map((row) => row.join('')).join('\n')
      + '|' + state.enemies.map((e) => `${e.kind}@${e.x},${e.y}:${e.hp}`).join(',')
      + '|' + state.pickups.map((p) => `${p.kind}@${p.x},${p.y}`).join(',');
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
  }

  function reset() {
    buildMap();
    state.player.hp = PLAYER.hp;
    state.turns = 0;
    state.phase = 'out';
    state.over = false;
    state.won = false;
    state.outcome = '';
    state.log = [];
    state.banner = null;
    state.gear = { rope: false, torch: false, pick: false, potions: 0 };
    state.quest.status = 'active';
    log(`Seed ${seed}. Quest: ${questName()} — ${QUEST_VERB[state.quest.type]}.`);
    log(`Clue: ${state.clue}`);
  }

  buildMap();
  log(`Seed ${seed}. Quest: ${questName()} — ${QUEST_VERB[state.quest.type]}.`);
  log(`Clue: ${state.clue}`);

  return {
    state,
    act,
    reset,
    mapHash,
    tile,
    regionAt,
    playerPassable,
    rawPassable,
    bfsPath,
    bfsReachable,
    questName,
    regionName,
    enemyAt,
    pickupAt,
  };
}

// ---- Autopilot: plays the real rules forward, used by the screenshot scenes and the playtest. ----

/** The next action the autopilot would take, or null when the run is over. */
export function autopilotAction(world) {
  const s = world.state;
  if (s.over) return null;
  const p = s.player;

  // Stuck detector: the autopilot keeps no other memory, but a tile visited three times
  // in fourteen turns means the pathing is jammed (a wolf shadowing a detour, a step-back
  // loop) — go aggressive for eight turns to break it instead of wandering forever.
  if (!world._autoMem) world._autoMem = { hist: [], aggressiveUntil: 0 };
  const mem = world._autoMem;
  const posKey = `${p.x},${p.y}`;
  mem.hist.push(posKey);
  if (mem.hist.length > 14) mem.hist.shift();
  const visits = mem.hist.filter((k) => k === posKey).length;
  if (visits >= 3) mem.aggressiveUntil = s.turns + 8;
  const aggressive = s.turns <= mem.aggressiveUntil;

  if (p.hp <= 8 && s.gear.potions > 0) return { drink: true };

  // The route to a target: around foes when the detour costs no extra steps, otherwise
  // straight through them. A chasing wolf shadows any detour, stepping onto whichever
  // row the player just left, so a detour that costs steps never gets anywhere.
  function choosePath(target) {
    const avoidPath = pathTo(target, false);
    const throughPath = pathTo(target, true);
    if (avoidPath && (!throughPath || avoidPath.length <= throughPath.length)) return avoidPath;
    return throughPath;
  }

  // Low on health and no potion in hand: detour for a potion FIRST, before any
  // fighting decision — stepping back from a bear forever heals nothing.
  if (p.hp <= 12 && s.gear.potions === 0 && s.phase !== 'return') {
    const potion = s.pickups.find((pk) => pk.kind === 'potion');
    if (potion) {
      const potionPath = choosePath(potion);
      if (potionPath && potionPath.length > 0) {
        const step = potionPath[0];
        return { dx: step.x - p.x, dy: step.y - p.y };
      }
    }
  }

  // A foe in reach gets fought — by bumping it, so the blow lands on the foe chosen,
  // not whichever the array lists first. Walking past wolves lets them pile up on the
  // trail and strike the moment the player must stop; one bump costs at most a 2 HP
  // counterattack, and the wolf is usually dead in one or two hits. The bear is the
  // exception: it hits for 4 and takes four hits to kill, so only engage it near full
  // health, or with a potion in hand — or, when jammed, at 8+ HP and die trying
  // rather than step back forever. Otherwise step back and go heal first.
  const adjacents = s.enemies.filter((e) => Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1);
  if (adjacents.length > 0) {
    const bear = adjacents.find((e) => e.kind === 'bear' && s.quest.type === QUEST.BEAST);
    if (bear) {
      // The bear hits for 4 and takes four hits to kill: engage near full health, or
      // with a potion in hand. Otherwise step back and go heal first — unless the
      // stuck detector has fired and there is nothing left to heal with, in which
      // case die trying: a lost run should end, not step back forever.
      if (p.hp >= 16 || (p.hp >= 10 && s.gear.potions > 0) || aggressive) {
        return { dx: bear.x - p.x, dy: bear.y - p.y };
      }
      return { stepBack: true };
    }
    const foe = adjacents[0];
    return { dx: foe.x - p.x, dy: foe.y - p.y };
  }

  // BFS to a target. Enemies are obstacles by default (route around them); with
  // `throughEnemies` they are passable, which is how a blocked 1-wide corridor is found.
  function pathTo(target, throughEnemies) {
    return world.bfsPath(s, p.x, p.y, target.x, target.y, (x, y) => {
      if (x === target.x && y === target.y) return true;
      if (!world.playerPassable(x, y)) return false;
      if (!throughEnemies && world.enemyAt(x, y)) return false;
      return true;
    });
  }

  // The quest objective: the relic/shrine tile, or the bear itself for a BEAST quest.
  function questTarget() {
    if (s.quest.type === QUEST.BEAST) {
      return s.enemies.find((e) => e.kind === 'bear') || null;
    }
    return { x: s.quest.targetX, y: s.quest.targetY };
  }

  let target = null;
  if (s.phase === 'return' || s.quest.status === 'done') {
    target = s.exit;
  } else {
    // A CURSE quest can only be settled with the Torch in hand, and a target in the
    // dark region needs it too: fetch the Torch first, or the autopilot will stand
    // on the shrine forever being told it is cold.
    const needsTorch = !s.gear.torch && (s.quest.type === QUEST.CURSE || s.quest.targetRegion === s.darkRegion);
    const torchPickup = s.pickups.find((pk) => pk.kind === 'torch');
    if (needsTorch && torchPickup && pathTo(torchPickup, false)) {
      target = torchPickup;
    }
  }
  if (!target && s.phase !== 'return' && s.quest.status !== 'done') {
    const qt = questTarget();
    if (qt && pathTo(qt, false)) {
      target = qt;
    } else if (qt && pathTo(qt, true)) {
      // The only way through is past a foe: go to it and fight.
      target = qt;
    } else if (qt) {
      // No way to the quest at all under the gear carried: fetch the gating gear.
      // Torch first (dark region), then Rope (chasm), then Pick (cracked wall).
      for (const kind of ['torch', 'rope', 'pick']) {
        if (kind === 'torch' && s.gear.torch) continue;
        if (kind === 'rope' && s.gear.rope) continue;
        if (kind === 'pick' && s.gear.pick) continue;
        const gear = s.pickups.find((pk) => pk.kind === kind);
        if (gear && pathTo(gear, false)) {
          target = gear;
          break;
        }
      }
      if (!target) target = qt;
    }
  }
  if (!target) return { wait: true };

  const path = choosePath(target);
  if (path && path.length > 0) {
    const step = path[0];
    return { dx: step.x - p.x, dy: step.y - p.y };
  }
  // Already standing on the objective (a shrine without its Torch, say): wait rather
  // than stepping off and straight back on forever.
  if (p.x === target.x && p.y === target.y) return { wait: true };
  // No path even through enemies: step greedily toward the objective.
  let best = null;
  let bestDist = Infinity;
  for (const d of DIRS) {
    const nx = p.x + d.dx;
    const ny = p.y + d.dy;
    if (!world.playerPassable(nx, ny)) continue;
    const dist = Math.abs(nx - target.x) + Math.abs(ny - target.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  if (best) return { dx: best.dx, dy: best.dy };
  return { wait: true };
}

/** Play the autopilot until `stop(world)` is true or `maxTurns` pass. Returns the turn count. */
export function autopilotRun(world, stop, maxTurns) {
  let turns = 0;
  while (turns < maxTurns && !world.state.over) {
    if (stop && stop(world)) break;
    const action = autopilotAction(world);
    if (!action) break;
    world.act(action);
    turns += 1;
  }
  return turns;
}
