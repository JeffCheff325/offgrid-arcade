<p align="center">
  <img src="assets/icon.svg" width="72" height="72" alt="Offgrid Arcade icon">
</p>

# Offgrid Arcade

A modern, unblocked-games style website with **40 original offline browser games** — including **Voxel Craft 3D** and eight new picks modelled on popular unblocked formats (Cube Dash, Doodle Ascent, Rail Rush, Moto Hill, Drift Circuit, Balloon Defense, Elemental Temple, Block Burst) — plus the **real EaglercraftX 1.8.8 offline client bundled with the site** so it runs inside an embedded window even when eaglercraft.com is blocked. No sign-up, no installs. The 40 original games load with zero network calls; the embedded Eaglercraft client is a third-party official offline download hosted from this same site, and the optional official eaglercraft.com links only open in a new tab when clicked.

## Play now

Open `index.html` in any modern browser (Chrome, Edge, Firefox, Safari). No build step or server is required.

## Games

| Game | Category | Controls |
| --- | --- | --- |
| Eaglercraft | Arcade | Wait for the embedded EaglercraftX 1.8.8 boot screen (a status note shows if loading takes over 18s or fails), then click inside the game to play; use Reload client / Open full tab if needed, or the Voxel Craft 3D fallback |
| 2048 | Puzzle | Arrow keys / WASD / swipe |
| Snake | Arcade | Arrow keys / WASD / swipe |
| Brick Breaker | Arcade | Mouse, touch, or ← →; Space / click to launch |
| Flappy Dash | Arcade | Click / tap / Space |
| Sky Hopper | Arcade | ← → / A D / drag |
| Block Drop | Puzzle | ← → move, ↑ / X rotate, ↓ soft drop, Space hard drop · touch: tap sides to move, tap middle to rotate, swipe down to hard drop |
| Minesweeper | Puzzle | Click reveal, right-click or Flag mode to flag |
| Connect Four | Board | Click a column (vs CPU) |
| Tic-Tac-Toe | Board | Click a square (vs unbeatable CPU) |
| Memory Flip | Brain | Click / tap cards |
| Star Blaster | Action | A D / arrows / mouse / drag — auto-fire |
| Neon Pong | Arcade | Mouse / touch / W S / ↑ ↓ — first to 7 |
| Dino Dash | Arcade | Space / ↑ / W / hold tap — release early for a short hop |
| Lights Out | Puzzle | Click / tap lights |
| Sudoku | Puzzle | Click a cell, then the number pad or keys 1–9; arrows move; 0 / Backspace / Delete erases (pressing the same digit again is a no-op) |
| Word Guess | Brain | Type on your keyboard or tap the on-screen keys — six tries |
| Checkers | Board | Click a piece, then a highlighted square (vs CPU; captures and multi-jump chains are mandatory) |
| Tower Stack | Arcade | Click / tap / Space to drop each moving block |
| Hoop Shot | Arcade | Move to aim, then click / tap / Space to shoot before the 30s clock runs out |
| Hop Road | Arcade | Arrow keys / WASD / swipe to hop across traffic |
| Chess | Board | Click a piece, then a highlighted square (vs CPU; castling, en passant, auto-queen, undo, move list) |
| Voxel Craft 3D | Arcade | WASD / arrows move, Space jump, double-tap Space toggles fly (hold Space rise / Shift sink), mouse lock or drag to look, left click / F mine, right click / R place, 1–9 pick block, New world resets · touch: on-screen movement pad, drag to look, Jump / Mine / Place buttons |
| Klondike Solitaire | Brain | Click the stock to draw; click a card then click a destination pile |
| Bubble Shooter | Arcade | Move to aim; click / tap / Space to fire |
| Turbo Racer | Arcade | A D / arrows / pointer drag; auto-accelerate — weave between traffic on the four-lane road |
| Maze Muncher | Arcade | Arrow keys / WASD / swipe; eat pellets, dodge ghosts |
| Bomber Blitz | Arcade | Arrows / WASD move · Space / Enter / tap places a bomb |
| Blob Arena | Arcade | WASD / arrows or move the pointer to steer |
| Fruit Frenzy | Arcade | Drag or swipe across flying fruit |
| Cave Chopper | Arcade | Hold Space / W / ArrowUp / pointer to thrust |
| Air Hockey | Action | Pointer / drag or WASD / arrows — first to 7 |
| Castle Guard | Arcade | Click an empty grass tile near the path to build a tower · auto waves |
| Cube Dash | Arcade | Space / ↑ / click to jump neon spikes and tall blocks, stay low under floating bars, and grab gold orbs for +5 |
| Doodle Ascent | Arcade | ← → / A D or drag to steer; bounce up ledges, grab gold stars (+5) and use green springs for a boost |
| Rail Rush | Arcade | ← → switch lanes · Space / ↑ jump low barriers · switch lanes for tall pink gates · collect coins |
| Moto Hill | Arcade | Space / ↑ / tap to jump rocks over rolling hills; auto-cruise · hold airtime for an AIR bonus on landing |
| Drift Circuit | Arcade | ↑ accelerate · ← → steer · hold Space or the touch DRIFT button to slide · chain drifts for combo, collect gold tokens (+25), avoid cones |
| Balloon Defense | Action | Pointer / drag or Left / Right aim · click / Space fire · pop balloons before the danger line; gold giants take two hits; chain pops for combo |
| Elemental Temple | Puzzle | Arrows / WASD / D-pad / swipe move · Space / Q / Switch button swaps Fire and Water · solve three rooms by reaching both doors; gems add bonus points |
| Block Burst | Puzzle | Click / tap or arrows + Enter to place · 1 / 2 / 3 pick a shape · fill rows or columns to clear for streak bonuses |

## Features

- **40 complete original games plus the real EaglercraftX 1.8.8 client** in `js/games.js` — canvas action games, eight new popular-format originals (rhythm cube runner, doodle-style vertical jumper, three-lane rail runner, hill-climb moto, drift arena, balloon turret defense, two-hero switch puzzle, block-fit grid puzzle), an upgraded first-person 3D WebGL block sandbox (Voxel Craft 3D: raw WebGL 1, procedurally generated textures, zero libraries, 40×24×40 world, snow-capped mountains, sandy pond, blocky clouds, 9-slot hotbar with brick and snow, held-block hand overlay, double-tap fly mode, auto-saved block edits in `localStorage`, and a New world button), full DOM board/puzzle games (Chess, Solitaire, Sudoku, Word Guess, Checkers), and an Eaglercraft panel embedding the real bundled client.
- **Real EaglercraftX 1.8.8 bundled locally**: `eaglercraft/eaglercraft-1.8.8.html` is the official offline download listed at `https://eaglercraft.com/downloads` (CDN archive `eaglercraft1-8-62da5f39.zip`), copied verbatim and unmodified. It is embedded via a same-origin `iframe` (`src="eaglercraft/eaglercraft-1.8.8.html"`), so blocking eaglercraft.com does not stop it loading. The panel also has Reload client, Open full tab, the original offline Voxel Craft 3D fallback, and three optional official eaglercraft.com links (`target="_blank"`, `rel="noopener noreferrer"`). Attribution and source details are in `eaglercraft/NOTICE.txt`. Eaglercraft is third-party software, not original Offgrid Arcade code, and is not affiliated with Mojang or Microsoft.
- **Pure, tested rules** in `js/core.js` (2048 merges, snake stepping, Connect Four minimax, Tic-Tac-Toe minimax, Minesweeper flood-fill, Lights Out, Memory deck, Sudoku generation/solver, Word Guess scoring, Checkers rules with mandatory multi-jump chains and minimax, Chess legal-move generation/minimax, Solitaire deal/move validation, Bubble Shooter cluster/float detection).
- **Modern responsive UI**: sticky glass header, editorial hero, custom SVG cover art, filter chips, live search (`/` shortcut), favorites, and an in-page modal player.
- **Keyboard + touch**: every game can be played with a mouse or touch; swipe/drag controls are included where they make sense.
- **Persistence**: high scores and favorites are saved in `localStorage` only. The app degrades gracefully when storage is blocked.
- **Accessible**: semantic buttons, ARIA labels/live regions, focus-visible states, focus trap in the player, Esc to close, reduced-motion support, and safe text rendering (no user input is inserted as HTML).

## Files

```text
index.html      Page shell, hero, library, player modal
styles.css      Design system, responsive layout, in-game DOM styles
js/core.js      Pure game rules (no DOM)
js/catalog.js   Game metadata + self-contained SVG cover art
js/games.js     40 game implementations + Eaglercraft embedded client panel (each returns a cleanup function)
js/app.js       Library rendering, filters, favorites, player lifecycle, storage
eaglercraft/    Official EaglercraftX 1.8.8 offline client (third-party, unmodified) + NOTICE.txt
tests/          Headless assertion harness, CDP smoke test and coverage runner
assets/icon.svg Brand icon
```

## Testing

The project has no runtime or test dependencies. Tests use a local Chrome headless shell (auto-detected under `%USERPROFILE%\.deepai-code\tools\chrome-headless-shell`) or any Chromium executable via Windows PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1
```

Run it from this folder. The runner starts headless Chromium through the DevTools protocol, runs the pure-rule assertions (`tests/selftest.js`), opens all 41 cards (40 original games plus the Eaglercraft client) and exercises them (`tests/e2e.js`), reloads the page to verify `localStorage` persistence and hash deep links, measures JavaScript line coverage, and writes `tests/artifacts/test-report.json` (including `timings` for startup, rules, e2e, coverage, persistence and total). Use `-SkipCoverage` for a faster smoke run, `-ChromePath <path>` (or the `CHROME_PATH` environment variable) to pick a specific Chromium binary, `-Port <int>` to force a DevTools port, or `-TimeoutSec <seconds>` / `-CdpTimeoutSec <seconds>` to tune the overall and per-DevTools-call timeouts. Artifacts written under `tests/artifacts/`: `test-report.json`, `chrome-out.txt`, `chrome-err.txt` and temporary `profile-*` folders. For the embedded Eaglercraft iframe to load its large self-contained client, test from an HTTP(S) host (e.g. GitHub Pages); the automated file:// smoke checks verify the iframe mount, same-origin `src`, loader/error states, fallback, reload control and safe external links without waiting for the full 34 MB client to boot.

`tests/coverage-summary.txt` is a manually maintained snapshot (the runner does not regenerate it); `tests/artifacts/test-report.json` is the authoritative result of the latest run.

## Notes

- "Unblocked" here means no installs, accounts, or external game portals are required; this is a static site you can host on any static host (GitHub Pages, Netlify, Cloudflare Pages, a school-allowed web server, or a USB stick). It does not bypass network filters by itself.
- Research drew on popular unblocked-games portals (UBG365, UBG66, Classroom 6x, Unblocked Games 77) to identify trending formats such as Geometry Dash-style runners, Doodle Jump-style vertical jumpers, Subway Surfers-style lane runners, Moto X3M-style hill racers, drift arenas, Bloons-style pop defense, Fireboy & Watergirl-style two-character switch puzzles and Block Blast-style grid puzzles. No third-party site code, art, branding, or copyrighted games were copied; all 40 games are original implementations inspired by well-known arcade, puzzle, word, and board-game genres. Voxel Craft 3D is an original first-person WebGL block sandbox built from scratch — mining, building, snow-capped mountains, clouds, brick/snow blocks, 9-slot hotbar, fly mode, saved worlds and New world. Chess uses custom inline SVG pieces with a capture tray, move list and undo. The 40 original games contain no third-party code, assets, embedded portals, or tracking.
- The Eaglercraft panel embeds the real third-party EaglercraftX 1.8.8 offline client from `eaglercraft/eaglercraft-1.8.8.html`, copied verbatim from the official offline download. Its three optional official links go to `https://eaglercraft.com/play?launch=1`, `https://eaglercraft.com/play?version=1.8.8` and `https://eaglercraft.com/servers`; they open the independent third-party site in a new tab with its own ads, analytics, accounts and terms. The client runs local singleplayer without eaglercraft.com, but requires a WebGL-capable browser and an HTTP(S) host for the embedded iframe (or use Open full tab). Eaglercraft and its bundled components belong to their respective authors under their own terms — verify licensing/redistribution terms before publishing this folder publicly. Eaglercraft is not affiliated with Mojang or Microsoft.
