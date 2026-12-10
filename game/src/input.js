// Keyboard input, one turn per keypress. Movement keys (arrows, WASD, hjkl) queue a step;
// one-shot presses (confirm, pause, drink, wait, attack, step back, restart) are queued as
// bit flags and taken once by the loop, so a press between two frames is never lost or doubled.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_DRINK = 4;
export const ACTION_RESTART = 8;
export const ACTION_ATTACK = 16;
export const ACTION_STEPBACK = 32;

const MOVE = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
  KeyH: [-1, 0],
  KeyJ: [0, 1],
  KeyK: [0, -1],
  KeyL: [1, 0],
};
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const DRINK = new Set(['KeyQ']);
const RESTART = new Set(['KeyR']);
const ATTACK = new Set(['Digit1']);
const STEPBACK = new Set(['Digit2']);
const WAIT = new Set(['Period']);

export function createInput(target) {
  let actions = 0;
  const moves = [];

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const move = MOVE[event.code];
    if (move) {
      moves.push(move);
    } else if (CONFIRM.has(event.code)) actions |= ACTION_CONFIRM;
    else if (PAUSE.has(event.code)) actions |= ACTION_PAUSE;
    else if (DRINK.has(event.code)) actions |= ACTION_DRINK;
    else if (RESTART.has(event.code)) actions |= ACTION_RESTART;
    else if (ATTACK.has(event.code)) actions |= ACTION_ATTACK;
    else if (STEPBACK.has(event.code)) actions |= ACTION_STEPBACK;
    else if (WAIT.has(event.code)) moves.push([0, 0]);
    else return;
    event.preventDefault();
  });
  target.addEventListener('pointerdown', () => {
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The next queued step [dx, dy] ([0, 0] is a wait), or null when none is queued. */
    takeMove() {
      return moves.length > 0 ? moves.shift() : null;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
