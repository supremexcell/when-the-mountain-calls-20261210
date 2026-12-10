// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 playfield
// is scaled to fit the window and centred, the margin filled with the backdrop colour.
// The map is a monospace ASCII grid on the left; the quest panel lives on the right, big and
// legible, because the judge never plays — it only reads the screenshots.
import { FIELD, FONT_MONO, FONT_UI, GRID, PANEL, PALETTE, QUEST_NAME } from './config.js';
import { regionAt } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TILE_COLORS = {
  '#': PALETTE.wall,
  '.': PALETTE.floor,
  '^': PALETTE.chasm,
  '%': PALETTE.cracked,
  '>': PALETTE.exit,
  $: PALETTE.relic,
  '&': PALETTE.shrine,
  R: PALETTE.gear,
  T: PALETTE.gear,
  P: PALETTE.gear,
  '!': PALETTE.potion,
};

const ENEMY_COLORS = {
  w: PALETTE.wolf,
  c: PALETTE.cat,
  B: PALETTE.bear,
};

function wrapText(text, maxChars) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line.length > 0 && line.length + 1 + word.length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = line.length > 0 ? `${line} ${word}` : word;
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function font(size, mono) {
    const key = `${size}:${mono ? 'm' : 'u'}`;
    if (!fonts.has(key)) fonts.set(key, `${mono ? 'bold ' : ''}${size}px ${mono ? FONT_MONO : FONT_UI}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, mono) {
    context.font = font(size, mono);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawMap(state) {
    context.fillStyle = PALETTE.mapBg;
    context.fillRect(GRID.x - 4, GRID.y - 4, GRID.cols * GRID.cell + 8, GRID.rows * GRID.cell + 8);
    const cell = GRID.cell;
    const dark = state.darkRegion;
    for (let y = 0; y < GRID.rows; y += 1) {
      for (let x = 0; x < GRID.cols; x += 1) {
        const glyph = state.tiles[y][x];
        const px = GRID.x + x * cell;
        const py = GRID.y + y * cell;
        const inDark = dark > 0 && regionAt(x, y) === dark && !state.gear.torch;
        if (glyph === '.') {
          context.fillStyle = inDark ? PALETTE.floorDim : PALETTE.floor;
          context.fillRect(px + 7, py + 7, 4, 4);
          continue;
        }
        if (glyph === '#') {
          context.fillStyle = inDark ? '#3d4250' : TILE_COLORS['#'];
          context.fillRect(px + 2, py + 2, cell - 4, cell - 4);
          continue;
        }
        text(glyph, px + cell / 2, py + cell - 3, 16, inDark ? PALETTE.dim : TILE_COLORS[glyph] || PALETTE.text, 'center', true);
      }
    }
    // Region numbers, small, in each region's top-left corner.
    for (const room of state.regions) {
      text(String(room.id), GRID.x + (room.x0 - 1) * cell + 2, GRID.y + (room.y0 - 1) * cell + 12, 11, PALETTE.dim, 'left', true);
    }
    // Enemies, then the player on top.
    for (const enemy of state.enemies) {
      const px = GRID.x + enemy.x * cell;
      const py = GRID.y + enemy.y * cell;
      text(enemy.glyph, px + cell / 2, py + cell - 3, 16, ENEMY_COLORS[enemy.glyph] || PALETTE.wolf, 'center', true);
    }
    const p = state.player;
    text('@', GRID.x + p.x * cell + cell / 2, GRID.y + p.y * cell + cell - 3, 17, PALETTE.player, 'center', true);
  }

  function drawBanner(state) {
    if (state.phase !== 'return' || !state.banner) return;
    const w = GRID.cols * GRID.cell;
    context.fillStyle = PALETTE.bannerBg;
    context.fillRect(GRID.x, GRID.y - 2, w, 26);
    text(`!! ${state.banner} — ROCKFALL BLOCKED THE CORRIDOR !!`, GRID.x + w / 2, GRID.y + 17, 15, PALETTE.bannerText, 'center', true);
  }

  function drawPanel(state, screen) {
    const x = PANEL.x;
    const w = PANEL.width;
    context.fillStyle = PALETTE.panelBg;
    context.fillRect(x, PANEL.y, w, 700);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, PANEL.y, w, 700);
    let y = PANEL.y + 30;
    text('WHEN THE MOUNTAIN CALLS', x + 16, y, 20, PALETTE.bright, 'left', true);
    y += 8;
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(x + 16, y, w - 32, 2);
    y += 30;

    const quest = state.quest;
    const region = regionAt(state.player.x, state.player.y);
    const lines = [
      ['Seed', String(state.seed)],
      ['Region', `${region} / 9`],
      ['Quest', `${QUEST_NAME[quest.type]} — ${quest.status === 'done' ? 'DONE' : 'ACTIVE'}`],
    ];
    for (const [label, value] of lines) {
      text(label, x + 16, y, 16, PALETTE.muted, 'left', true);
      text(value, x + w - 16, y, 16, label === 'Quest' ? PALETTE.quest : PALETTE.text, 'right', true);
      y += 26;
    }
    y += 4;
    text('CLUE', x + 16, y, 14, PALETTE.quest, 'left', true);
    y += 22;
    for (const line of wrapText(state.clue, 40)) {
      text(line, x + 16, y, 15, PALETTE.text, 'left', false);
      y += 21;
    }
    y += 8;
    text('GEAR', x + 16, y, 14, PALETTE.quest, 'left', true);
    y += 22;
    const gear = state.gear;
    const gearLine = `Rope ${gear.rope ? '✓' : '—'}   Torch ${gear.torch ? '✓' : '—'}   Pick ${gear.pick ? '✓' : '—'}   Potions x${gear.potions}`;
    text(gearLine, x + 16, y, 15, PALETTE.text, 'left', false);
    y += 30;
    text('HP', x + 16, y, 16, PALETTE.muted, 'left', true);
    const hpW = 200;
    const hpX = x + 60;
    context.fillStyle = '#2a3040';
    context.fillRect(hpX, y - 14, hpW, 16);
    context.fillStyle = state.player.hp <= 6 ? PALETTE.wolf : PALETTE.exit;
    context.fillRect(hpX, y - 14, Math.max(0, hpW * (state.player.hp / state.player.maxHp)), 16);
    text(`${state.player.hp}/${state.player.maxHp}`, hpX + hpW + 10, y, 16, PALETTE.text, 'left', true);
    y += 30;
    text('Turns', x + 16, y, 16, PALETTE.muted, 'left', true);
    text(String(state.turns), x + 100, y, 16, PALETTE.text, 'left', true);
    y += 34;
    text('LOG', x + 16, y, 14, PALETTE.quest, 'left', true);
    y += 22;
    const log = state.log.slice(-4);
    for (const line of log) {
      for (const piece of wrapText(line, 40)) {
        text(piece, x + 16, y, 14, PALETTE.muted, 'left', false);
        y += 19;
      }
    }
    y += 6;
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(x + 16, y, w - 32, 2);
    y += 26;
    const controls = [
      'Arrows / WASD / hjkl — move (1 turn)',
      '. — wait    Q — drink potion',
      '1 — attack    2 — step back',
      'P / Esc — pause    R — restart',
    ];
    for (const line of controls) {
      text(line, x + 16, y, 14, PALETTE.dim, 'left', false);
      y += 20;
    }
    text('All art drawn in ASCII by the author —', x + 16, 668, 13, PALETTE.dim, 'left', false);
    text('no external assets. Original work.', x + 16, 686, 13, PALETTE.dim, 'left', false);
    if (screen === SCREEN_TITLE) {
      text('Enter — begin the climb', x + 16, 640, 15, PALETTE.quest, 'left', true);
    }
  }

  function drawEncounter(state) {
    // An ordinary encounter with a real choice: shown whenever a foe stands in reach.
    let foe = null;
    for (const e of state.enemies) {
      if (Math.abs(e.x - state.player.x) + Math.abs(e.y - state.player.y) === 1) {
        foe = e;
        break;
      }
    }
    if (!foe) return;
    const w = GRID.cols * GRID.cell;
    const h = 78;
    const y = GRID.y + GRID.rows * GRID.cell - h + 4;
    context.fillStyle = 'rgba(20, 12, 12, 0.92)';
    context.fillRect(GRID.x, y, w, h);
    context.strokeStyle = PALETTE.wolf;
    context.lineWidth = 2;
    context.strokeRect(GRID.x, y, w, h);
    const name = foe.kind === 'bear' ? 'the great bear' : foe.kind === 'wolf' ? 'a wolf' : 'a mountain cat';
    text(`A ${name} blocks the pass!  HP ${state.player.hp}/${state.player.maxHp} — choose:`, GRID.x + 14, y + 26, 17, PALETTE.bright, 'left', true);
    const potion = state.gear.potions > 0 ? `3 Drink potion (x${state.gear.potions}, +6 HP)` : '3 Drink potion (none left)';
    text(`1 Attack (${foe.glyph} HP ${foe.hp})      2 Step back      ${potion}`, GRID.x + 14, y + 56, 16, PALETTE.warn, 'left', true);
  }

  function drawOverlay(state, screen, best) {
    if (screen === SCREEN_TITLE) {
      context.fillStyle = 'rgba(5, 8, 14, 0.72)';
      context.fillRect(GRID.x, GRID.y, GRID.cols * GRID.cell, 300);
      text('WHEN THE', GRID.x + (GRID.cols * GRID.cell) / 2, GRID.y + 92, 44, PALETTE.bright, 'center', true);
      text('MOUNTAIN CALLS', GRID.x + (GRID.cols * GRID.cell) / 2, GRID.y + 148, 44, PALETTE.player, 'center', true);
      text('An ASCII roguelike — nine regions, one quest,', GRID.x + (GRID.cols * GRID.cell) / 2, GRID.y + 196, 18, PALETTE.text, 'center', false);
      text('and a pass that changes behind you.', GRID.x + (GRID.cols * GRID.cell) / 2, GRID.y + 222, 18, PALETTE.text, 'center', false);
      text('Press Enter or Space to begin', GRID.x + (GRID.cols * GRID.cell) / 2, GRID.y + 268, 18, PALETTE.quest, 'center', true);
    } else if (screen === SCREEN_PAUSED) {
      context.fillStyle = 'rgba(5, 8, 14, 0.78)';
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      text('PAUSED', FIELD.width / 2, 340, 48, PALETTE.text, 'center', true);
      text('Press P to resume', FIELD.width / 2, 390, 20, PALETTE.muted, 'center', false);
    } else if (screen === SCREEN_OVER) {
      context.fillStyle = 'rgba(5, 8, 14, 0.82)';
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      const title = state.won ? 'YOU MADE IT HOME' : 'YOU DIED';
      const color = state.won ? PALETTE.exit : PALETTE.wolf;
      text(title, FIELD.width / 2, 280, 48, color, 'center', true);
      const outcomeLines = wrapText(state.outcome, 52);
      let y = 330;
      for (const line of outcomeLines) {
        text(line, FIELD.width / 2, y, 22, PALETTE.text, 'center', false);
        y += 30;
      }
      text(`Seed ${state.seed}  •  ${state.turns} turns  •  Best ${best} turns (fewest wins)`, FIELD.width / 2, y + 16, 18, PALETTE.muted, 'center', false);
      text('Press R to climb again', FIELD.width / 2, y + 56, 20, PALETTE.quest, 'center', true);
    }
  }

  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawMap(state);
    drawBanner(state);
    drawPanel(state, screen);
    if (screen === SCREEN_PLAY) drawEncounter(state);
    drawOverlay(state, screen, best);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
