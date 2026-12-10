// The screenshot scenes behind ?shot=start|play|return|end. Each one plays the real rules
// forward from a fresh world, steered by the autopilot in world.js, so the frame is what a
// short game really looks like and the same seed always gives the same frame.
import { autopilotRun } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Is a living enemy standing next to the player right now? */
function adjacentEnemy(world) {
  const s = world.state;
  const p = s.player;
  for (const e of s.enemies) {
    if (Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1) return e;
  }
  return null;
}

/**
 * Set `world` to the named scene (start, play, return or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  // The world is fresh from the page load: do NOT reset it here. reset() rebuilds the
  // map from the random stream's next draws, which would stage a different mountain
  // than the one the playtest verified for this seed.
  if (name === 'play') {
    // An ordinary encounter with a real choice: fight on hurt, or step back and drink.
    // Stop the first time a foe is in reach, the quest is still open, and the player
    // has taken a few hits — for seed 7 that is a wolf at HP 15, quest still active.
    autopilotRun(
      world,
      (w) => (adjacentEnemy(w) !== null && w.state.phase === 'out' && w.state.player.hp <= 15) || w.state.phase === 'return',
      2000,
    );
    if (!adjacentEnemy(world) && world.state.phase === 'out') {
      autopilotRun(world, (w) => adjacentEnemy(w) !== null, 800);
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'return') {
    // Finish the quest, let the pass change, then walk a few turns toward home.
    autopilotRun(world, (w) => w.state.phase === 'return', 3000);
    autopilotRun(world, null, 8);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'end') {
    // Play the whole run out: win by reaching the exit after the quest, or die trying.
    autopilotRun(world, null, 4000);
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.turns };
  }
  return { screen: SCREEN_TITLE, best: 0 };
}
