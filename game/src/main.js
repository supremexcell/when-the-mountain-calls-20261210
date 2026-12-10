// Boot and the one loop: the game is turn-based, so one keypress is one turn — the loop reads
// the queued input, advances the world one turn per press, and paints what is there. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the mountain. ?shot=start|play|return|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_DEAD, EVENT_QUEST, EVENT_WIN } from './world.js';
import { ACTION_ATTACK, ACTION_CONFIRM, ACTION_DRINK, ACTION_PAUSE, ACTION_RESTART, ACTION_STEPBACK, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed), seed);
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    screen = SCREEN_PLAY;
    announce(`Playing. Seed ${seed}. ${world.state.clue}`);
  }

  function endGame(won) {
    screen = SCREEN_OVER;
    if (won && (best === 0 || world.state.turns < best)) {
      best = world.state.turns;
      saveBest(best);
    }
    announce(world.state.outcome);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) startGame();
    else if (actions & ACTION_RESTART && (screen === SCREEN_OVER || screen === SCREEN_PLAY)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (screen !== SCREEN_PLAY) return actions;
    if (actions & ACTION_DRINK) takeTurn({ drink: true });
    else if (actions & ACTION_ATTACK) takeTurn({ attack: true });
    else if (actions & ACTION_STEPBACK) takeTurn({ stepBack: true });
    return actions;
  }

  function takeTurn(action) {
    const events = world.act(action);
    if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_DEAD) endGame(false);
    else if (events & EVENT_QUEST) announce('Quest done. Head home through Region 1.');
    if (world.state.over && screen === SCREEN_PLAY) endGame(world.state.won);
  }

  function frame() {
    requestAnimationFrame(frame);
    handleActions();
    if (screen === SCREEN_PLAY) {
      // One queued keypress is one turn; drain the queue (a few per frame at most).
      for (let i = 0; i < 4; i += 1) {
        const move = input.takeMove();
        if (!move) break;
        if (move[0] === 0 && move[1] === 0) takeTurn({ wait: true });
        else takeTurn({ dx: move[0], dy: move[1] });
        if (screen !== SCREEN_PLAY) break;
      }
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting turns pile up unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('When the Mountain Calls. Press Enter or Space to begin.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
