# When the Mountain Calls: The ASCII Roguelike

[![make.fun bounty](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/c/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![make.fun rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/supremexcell/when-the-mountain-calls-20261210/rank.svg)](https://make.fun/c/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard)
[![make.fun reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/supremexcell/when-the-mountain-calls-20261210/reward.svg)](https://make.fun/c/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard)

An original browser ASCII roguelike: nine seeded regions, one `@` adventurer, a relic,
a curse or a beast to settle, gear that opens the way, and a pass that changes behind
you. Pure text, zero dependencies, no network at runtime — every glyph is drawn by the
author in ASCII. Serve `game/` with any static server and open `game/index.html`.

## How to play

Cross the mountain pass one keyboard turn at a time. Each seed sets exactly one quest:

- **RELIC** — find the `$` Sun Relic in the target region, then return to the `>` exit in Region 1.
- **CURSE** — reach the `&` shrine in the target region and step on it while carrying the Torch.
- **BEAST** — kill the `B` great bear in the target region, then return to the exit.

The panel always shows a **true clue** naming the target region and its landmark, so
you never have to guess where to go.

### Gear (found in Regions 2–4, walk onto to pick up)

- **Rope `R`** — cross `^` chasm tiles, blocked without it.
- **Torch `T`** — enter the dark region, blocked without it; it also wakes the shrine.
- **Pick `P`** — bump `%` cracked walls to break them into floor, opening a shortcut.
- **Potion `!`** — heals 6 HP. Press `Q` to drink.

### Enemies

- `w` wolf (HP 5, atk 2) — chases within 8 tiles. `c` mountain cat (HP 8, atk 3).
- `B` bear (HP 14, atk 4) — guards the quest target and stays near its den.
- Bump an enemy to attack (3–5 damage); a living enemy counterattacks. You have 20 HP.

### The pass changes

The moment the quest is done, rockfall collapses the main corridor (`#`), a cracked
wall elsewhere breaks open into a new shortcut, and two scavenger wolves appear ahead
on the way home. Reach the `>` exit in Region 1 after the quest to win. Death ends
the run, and the run reports its outcome.

## Controls

| Key | Action |
| --- | --- |
| Arrows / WASD / hjkl | Move (one turn) |
| `.` | Wait a turn |
| `1` | Attack the nearest foe in reach |
| `2` | Step back from a fight |
| `Q` | Drink a potion |
| `P` / Esc | Pause |
| Enter / Space | Start |
| `R` | Restart after the run ends |

## Screenshots

Staged by the game's own autopilot, which plays the real rules forward:

- `1-start.jpg` — title, map and quest panel (`?shot=start&seed=7`)
- `2-play.jpg` — an ordinary encounter with a real choice (`?shot=play&seed=7`)
- `3-return.jpg` — the changed pass after the quest (`?shot=return&seed=7`)
- `4-end.jpg` — the run's end with its outcome (`?shot=end&seed=7`)

## Credits

All art drawn in ASCII by the author — no external assets. Original work.
