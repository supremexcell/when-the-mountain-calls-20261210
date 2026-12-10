// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.
// The map is a monospace ASCII grid on the left; the quest panel lives on the right.

export const FIELD = { width: 1280, height: 720 };

/** Map grid: 46 columns x 34 rows of 18px cells, drawn at the top-left. */
export const GRID = { cols: 46, rows: 34, cell: 18, x: 12, y: 10 };

/** Side panel: x, y, width. The map ends at GRID.x + 46*18 = 840. */
export const PANEL = { x: 852, y: 10, width: 416 };

/** The 3x3 regions of the pass, numbered 1-9 left to right, top to bottom. */
export const REGIONS = { cols: 3, rows: 3 };

export const PLAYER = { hp: 20, atkMin: 3, atkMax: 5 };

export const ENEMY = {
  wolf: { glyph: 'w', hp: 5, atk: 2, chase: 8 },
  cat: { glyph: 'c', hp: 8, atk: 3, chase: 6 },
  bear: { glyph: 'B', hp: 14, atk: 4, chase: 3 },
};

export const POTION_HEAL = 6;
export const POTION_COUNT = 2;
export const WOLF_COUNT = 4;
export const CAT_COUNT = 2;
export const RETURN_WOLVES = 2;

/** Quest kinds, one per seed (seed % 3). */
export const QUEST = { RELIC: 0, CURSE: 1, BEAST: 2 };
export const QUEST_NAME = ['RELIC', 'CURSE', 'BEAST'];

/** Landmarks named in the true clue, one per region (index = region - 1). */
export const LANDMARKS = [
  'the Old Shrine',
  'the Broken Cairn',
  'the Goat Track',
  'the Frozen Tarn',
  "the Watcher's Stone",
  'the Hollow Pine',
  'the Snowfield',
  'the Wind Gap',
  "the Shepherd's Hut",
];

export const PALETTE = {
  backdrop: '#0b0e14',
  mapBg: '#10141d',
  panelBg: '#151a26',
  panelEdge: '#2c3547',
  wall: '#8a93a6',
  floor: '#3a4152',
  floorDim: '#232838',
  chasm: '#4fc3f7',
  cracked: '#d8a24a',
  exit: '#7ee787',
  relic: '#ffd700',
  shrine: '#c792ea',
  gear: '#ff9f43',
  potion: '#ff6b81',
  player: '#ffd700',
  wolf: '#e5534b',
  cat: '#f0883e',
  bear: '#ff7b72',
  text: '#eef1f5',
  bright: '#ffffff',
  muted: '#9aa3b2',
  dim: '#6b7383',
  quest: '#7ee787',
  warn: '#ffb454',
  bannerBg: '#5a1f1f',
  bannerText: '#ffd7d7',
};

export const FONT_MONO = '"DejaVu Sans Mono", Menlo, Consolas, "Liberation Mono", monospace';
export const FONT_UI = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const BEST_KEY = 'mountain-calls.best';
