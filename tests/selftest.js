/* Offgrid Arcade — pure rule assertions. Runs in any browser; also driven by tests/run-tests.ps1. */
(function (global) {
  'use strict';

  function runCoreTests() {
    const Core = global.ArcadeCore;
    const results = [];

    function ok(cond, name) {
      const pass = Boolean(cond);
      results.push({ name: name, pass: pass });
      return pass;
    }

    function eq(actual, expected, name) {
      const a = JSON.stringify(actual);
      const e = JSON.stringify(expected);
      return ok(a === e, name + (a === e ? '' : ' [got ' + a + ', expected ' + e + ']'));
    }

    function rngSeq(values) {
      let i = 0;
      return function () { return values[i++ % values.length]; };
    }

    function put(board, cells, player) {
      for (let i = 0; i < cells.length; i += 1) {
        board[cells[i][0]][cells[i][1]] = player;
      }
      return board;
    }

    /* ---------- utilities ---------- */

    ok(Core.clamp(-4, 0, 10) === 0 && Core.clamp(5, 0, 10) === 5 && Core.clamp(44, 0, 10) === 10, 'clamp bounds');
    eq(Core.randInt(10, rngSeq([0])), 0, 'randInt lower bound');
    eq(Core.randInt(10, rngSeq([0.999])), 9, 'randInt upper bound');
    eq(Core.shuffle([1, 2, 3, 4, 5], rngSeq([0.1, 0.7, 0.3, 0.9])).slice().sort(), [1, 2, 3, 4, 5], 'shuffle preserves every item');
    eq(Core.shuffle([], rngSeq([0.5])), [], 'shuffle handles empty list');

    /* ---------- 2048 ---------- */

    eq(Core.emptyBoard(3), [[0, 0, 0], [0, 0, 0], [0, 0, 0]], 'emptyBoard size 3');
    eq(Core.emptyBoard(), [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], 'emptyBoard defaults to 4x4');

    eq(Core.slideLine([2, 2, 4, 4]), { line: [4, 8, 0, 0], gained: 12, moved: true }, 'slideLine merges both pairs');
    eq(Core.slideLine([2, 2, 2, 0]), { line: [4, 2, 0, 0], gained: 4, moved: true }, 'slideLine merges only once per tile');
    eq(Core.slideLine([2, 2, 2, 2]), { line: [4, 4, 0, 0], gained: 8, moved: true }, 'slideLine double pair');
    eq(Core.slideLine([0, 0, 0, 0]), { line: [0, 0, 0, 0], gained: 0, moved: false }, 'slideLine empty no-op');
    eq(Core.slideLine([4, 0, 4, 8]), { line: [8, 8, 0, 0], gained: 8, moved: true }, 'slideLine compacts then merges');
    eq(Core.slideLine([2, 4, 8, 16]), { line: [2, 4, 8, 16], gained: 0, moved: false }, 'slideLine unchanged');

    let b = Core.emptyBoard(2);
    eq(Core.spawnTile(b, rngSeq([0, 0])), { row: 0, col: 0, value: 2 }, 'spawnTile picks first empty and rolls 2');
    eq(b, [[2, 0], [0, 0]], 'spawnTile mutates board');
    b = Core.emptyBoard(2);
    eq(Core.spawnTile(b, rngSeq([0.99, 0.95])), { row: 1, col: 1, value: 4 }, 'spawnTile can roll 4');
    eq(Core.spawnTile([[2, 4], [8, 16]], rngSeq([0])), null, 'spawnTile full board returns null');

    const original = [[2, 2, 0, 0], [4, 0, 4, 0], [0, 0, 0, 0], [8, 8, 8, 8]];
    const left = Core.move2048(original, 'left');
    eq(left.board, [[4, 0, 0, 0], [8, 0, 0, 0], [0, 0, 0, 0], [16, 16, 0, 0]], 'move2048 left');
    eq(left.gained, 44, 'move2048 left gained');
    ok(left.moved, 'move2048 left moved');
    eq(original, [[2, 2, 0, 0], [4, 0, 4, 0], [0, 0, 0, 0], [8, 8, 8, 8]], 'move2048 does not mutate input');
    eq(Core.move2048([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], 'right').board[0], [0, 0, 0, 4], 'move2048 right');
    eq(Core.move2048([[2, 0, 0, 0], [2, 0, 0, 0], [0, 0, 4, 0], [0, 0, 4, 0]], 'up').board, [[4, 0, 8, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], 'move2048 up');
    eq(Core.move2048([[2, 0, 0, 0], [2, 0, 0, 0], [0, 0, 4, 0], [0, 0, 4, 0]], 'up').gained, 12, 'move2048 up gained');
    eq(Core.move2048([[2, 0, 0, 0], [2, 0, 0, 0], [2, 0, 0, 0], [2, 0, 0, 0]], 'down').board, [[0, 0, 0, 0], [0, 0, 0, 0], [4, 0, 0, 0], [4, 0, 0, 0]], 'move2048 down');
    const down2 = Core.move2048([[0, 0, 0, 2], [0, 0, 0, 0], [0, 0, 0, 2], [0, 0, 0, 2]], 'down');
    eq(down2.board[2], [0, 0, 0, 2], 'move2048 down keeps leftover tile');
    eq(down2.board[3], [0, 0, 0, 4], 'move2048 down merges at bottom');
    eq(Core.move2048([[2, 0], [0, 0]], 'diagonal'), { board: [[2, 0], [0, 0]], moved: false, gained: 0 }, 'move2048 invalid direction is a no-op');
    eq(Core.move2048([[2, 4], [8, 16]], 'left').moved, false, 'move2048 full board unchanged');
    ok(Core.has2048Moves([[2, 4], [8, 16]]) === false, 'has2048Moves false when full and no matches');
    ok(Core.has2048Moves([[2, 4], [4, 0]]) === true, 'has2048Moves true with empty cell');
    ok(Core.has2048Moves([[2, 2], [4, 8]]) === true, 'has2048Moves true with horizontal pair');
    ok(Core.has2048Moves([[2, 4], [2, 8]]) === true, 'has2048Moves true with vertical pair');

    /* ---------- Snake ---------- */

    ok(Core.isOpposite('up', 'down') && Core.isOpposite('left', 'right') && Core.isOpposite('down', 'up'), 'isOpposite true for reverses');
    ok(!Core.isOpposite('up', 'left') && !Core.isOpposite('up', 'up') && !Core.isOpposite('up', 'nope'), 'isOpposite false otherwise');
    eq(Core.placeFood([{ x: 0, y: 0 }], 2, 1, rngSeq([0])), { x: 1, y: 0 }, 'placeFood picks only free cell');
    eq(Core.placeFood([{ x: 1, y: 0 }, { x: 0, y: 0 }], 2, 1, rngSeq([0])), null, 'placeFood returns null when full');
    eq(Core.placeFood([{ x: 0, y: 0 }], 1, 1, rngSeq([0])), null, 'placeFood full board returns null');

    const snakeA = { snake: [{ x: 1, y: 1 }, { x: 0, y: 1 }], dir: 'right', food: { x: 3, y: 1 }, cols: 4, rows: 3 };
    const moveA = Core.stepSnake(snakeA, rngSeq([0]));
    eq(moveA.event, 'move', 'stepSnake moves normally');
    eq(moveA.state.snake, [{ x: 2, y: 1 }, { x: 1, y: 1 }], 'stepSnake moves head and drops tail');
    eq(snakeA.snake.length, 2, 'stepSnake does not mutate input');

    const eatA = Core.stepSnake({ snake: [{ x: 1, y: 1 }, { x: 0, y: 1 }], dir: 'right', food: { x: 2, y: 1 }, cols: 4, rows: 3 }, rngSeq([0]));
    eq(eatA.event, 'eat', 'stepSnake eats food');
    eq(eatA.state.snake, [{ x: 2, y: 1 }, { x: 1, y: 1 }, { x: 0, y: 1 }], 'stepSnake grows on eat');
    eq(eatA.state.food, { x: 0, y: 0 }, 'stepSnake respawns food');

    eq(Core.stepSnake({ snake: [{ x: 3, y: 1 }], dir: 'right', food: { x: 0, y: 0 }, cols: 4, rows: 3 }, rngSeq([0])).event, 'dead', 'stepSnake dies at right wall');
    eq(Core.stepSnake({ snake: [{ x: 0, y: 0 }], dir: 'up', food: { x: 3, y: 2 }, cols: 4, rows: 3 }, rngSeq([0])).event, 'dead', 'stepSnake dies at top wall');
    eq(Core.stepSnake({ snake: [{ x: 0, y: 0 }], dir: 'left', food: { x: 3, y: 2 }, cols: 4, rows: 3 }, rngSeq([0])).event, 'dead', 'stepSnake dies at left wall');
    eq(Core.stepSnake({ snake: [{ x: 0, y: 2 }], dir: 'down', food: { x: 3, y: 0 }, cols: 4, rows: 3 }, rngSeq([0])).event, 'dead', 'stepSnake dies at bottom wall');
    eq(Core.stepSnake({ snake: [{ x: 0, y: 0 }], dir: 'sideways', food: { x: 3, y: 2 }, cols: 4, rows: 3 }, rngSeq([0])).event, 'dead', 'stepSnake invalid direction dies');

    const bodyHit = Core.stepSnake({ snake: [{ x: 2, y: 2 }, { x: 2, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 2 }, { x: 1, y: 3 }], dir: 'left', food: { x: 3, y: 0 }, cols: 5, rows: 5 }, rngSeq([0]));
    eq(bodyHit.event, 'dead', 'stepSnake dies when hitting body');
    const tailChase = Core.stepSnake({ snake: [{ x: 2, y: 2 }, { x: 2, y: 3 }, { x: 1, y: 3 }, { x: 1, y: 2 }], dir: 'left', food: { x: 4, y: 4 }, cols: 5, rows: 5 }, rngSeq([0]));
    eq(tailChase.event, 'move', 'stepSnake allows moving into the vacating tail');
    const growIntoBody = Core.stepSnake({ snake: [{ x: 2, y: 2 }, { x: 2, y: 3 }, { x: 1, y: 3 }, { x: 1, y: 2 }], dir: 'left', food: { x: 1, y: 2 }, cols: 5, rows: 5 }, rngSeq([0]));
    eq(growIntoBody.event, 'dead', 'stepSnake blocks tail chase while growing');
    const winRun = Core.stepSnake({ snake: [{ x: 0, y: 0 }], dir: 'right', food: { x: 1, y: 0 }, cols: 2, rows: 1 }, rngSeq([0]));
    eq(winRun.event, 'win', 'stepSnake reports win when board fills');
    eq(winRun.state.food, null, 'stepSnake win has no food left');

    /* ---------- Connect Four ---------- */

    eq(Core.emptyC4(2, 3), [[0, 0, 0], [0, 0, 0]], 'emptyC4 custom size');
    eq(Core.emptyC4().length, 6, 'emptyC4 default rows');
    eq(Core.emptyC4()[0].length, 7, 'emptyC4 default cols');

    const emptyC4 = Core.emptyC4(6, 7);
    const dropA = Core.c4Drop(emptyC4, 3, 1);
    eq(dropA.row, 5, 'c4Drop falls to bottom row');
    eq(dropA.board[5][3], 1, 'c4Drop places player disc');
    eq(emptyC4[5][3], 0, 'c4Drop does not mutate');
    const dropB = Core.c4Drop(dropA.board, 3, 2);
    eq(dropB.row, 4, 'c4Drop stacks on previous disc');
    eq(Core.c4Drop(emptyC4, -1, 1), null, 'c4Drop rejects negative column');
    eq(Core.c4Drop(emptyC4, 7, 1), null, 'c4Drop rejects oversized column');
    eq(Core.c4Drop(emptyC4, 1.5, 1), null, 'c4Drop rejects non-integer column');
    eq(Core.c4Drop(emptyC4, 2, 3), null, 'c4Drop rejects invalid player');
    const fullCol = Core.emptyC4(1, 2);
    fullCol[0][0] = 1;
    eq(Core.c4Drop(fullCol, 0, 2), null, 'c4Drop rejects full column');
    eq(Core.c4AvailableCols([[0, 0, 1, 0], [0, 0, 0, 0]]), [0, 1, 3], 'c4AvailableCols lists open columns');
    eq(Core.c4AvailableCols([[1, 0, 1]]), [1], 'c4AvailableCols skips full columns');

    eq(Core.c4Winner(emptyC4), null, 'c4Winner empty board');
    let c4b = put(Core.emptyC4(6, 7), [[5, 1], [5, 2], [5, 3], [5, 4]], 1);
    let win = Core.c4Winner(c4b);
    eq(win && win.player, 1, 'c4Winner horizontal player 1');
    eq(win && win.cells.length, 4, 'c4Winner horizontal cells');
    c4b = put(Core.emptyC4(6, 7), [[2, 2], [3, 2], [4, 2], [5, 2]], 2);
    win = Core.c4Winner(c4b);
    eq(win && win.player, 2, 'c4Winner vertical player 2');
    c4b = put(Core.emptyC4(6, 7), [[2, 0], [3, 1], [4, 2], [5, 3]], 1);
    win = Core.c4Winner(c4b);
    eq(win && win.player, 1, 'c4Winner descending diagonal');
    c4b = put(Core.emptyC4(6, 7), [[5, 0], [4, 1], [3, 2], [2, 3]], 2);
    win = Core.c4Winner(c4b);
    eq(win && win.player, 2, 'c4Winner ascending diagonal');
    c4b = put(Core.emptyC4(6, 7), [[5, 0], [5, 1], [5, 2]], 1);
    eq(Core.c4Winner(c4b), null, 'c4Winner ignores three in a row');

    eq(Core.c4BestMove(Core.emptyC4(6, 7), 1, 4), 3, 'c4BestMove opens in center column');
    c4b = put(Core.emptyC4(6, 7), [[5, 0], [5, 1], [5, 2]], 1);
    eq(Core.c4BestMove(c4b, 1, 4), 3, 'c4BestMove takes an immediate win');
    eq(Core.c4BestMove(c4b, 2, 4), 3, 'c4BestMove blocks an immediate threat');
    c4b = put(Core.emptyC4(6, 7), [[5, 4], [5, 5], [5, 6]], 2);
    eq(Core.c4BestMove(c4b, 2, 4), 3, 'c4BestMove completes CPU four');
    eq(Core.c4BestMove(Core.emptyC4(6, 7), 9, 4), null, 'c4BestMove invalid player');
    const fullC4 = Core.emptyC4(6, 7).map(function (row) { return row.map(function () { return 1; }); });
    eq(Core.c4BestMove(fullC4, 1, 4), null, 'c4BestMove full board returns null');

    /* ---------- Tic-Tac-Toe ---------- */

    eq(Core.tttWinner(['X', 'X', 'X', '', '', '', '', '', '']), { winner: 'X', line: [0, 1, 2] }, 'tttWinner horizontal');
    eq(Core.tttWinner(['O', '', '', 'O', '', '', 'O', '', '']), { winner: 'O', line: [0, 3, 6] }, 'tttWinner vertical');
    eq(Core.tttWinner(['X', '', '', '', 'X', '', '', '', 'X']), { winner: 'X', line: [0, 4, 8] }, 'tttWinner diagonal');
    eq(Core.tttWinner(['', '', 'O', '', 'O', '', 'O', '', '']), { winner: 'O', line: [2, 4, 6] }, 'tttWinner anti-diagonal');
    eq(Core.tttWinner(['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X']), { winner: 'draw', line: null }, 'tttWinner draw');
    eq(Core.tttWinner(new Array(9).fill('')), null, 'tttWinner empty board');
    eq(Core.tttWinner(['X', 'O', '', '', '', '', '', '', '']), null, 'tttWinner unfinished');

    eq(Core.tttBestMove(new Array(9).fill(''), 'X'), 4, 'tttBestMove opens center');
    eq(Core.tttBestMove(['X', 'X', '', '', 'O', '', '', '', ''], 'X'), 2, 'tttBestMove takes immediate win');
    eq(Core.tttBestMove(['X', 'X', '', '', 'O', '', '', '', 'O'], 'O'), 2, 'tttBestMove blocks opponent');
    eq(Core.tttBestMove(['O', 'O', 'O', 'X', 'X', '', '', '', ''], 'O'), -1, 'tttBestMove respects finished board');
    eq(Core.tttBestMove(new Array(9).fill('X'), 'O'), -1, 'tttBestMove full board');
    eq(Core.tttBestMove(new Array(9).fill(''), 'Z'), -1, 'tttBestMove invalid player');

    function xCanForceWin(cells, turn) {
      const res = Core.tttWinner(cells);
      if (res) return res.winner === 'X';
      if (turn === 'X') {
        for (let i = 0; i < 9; i += 1) {
          if (cells[i]) continue;
          const next = cells.slice();
          next[i] = 'X';
          if (xCanForceWin(next, 'O')) return true;
        }
        return false;
      }
      const move = Core.tttBestMove(cells, 'O');
      if (move < 0) return false;
      const next = cells.slice();
      next[move] = 'O';
      return xCanForceWin(next, 'X');
    }
    ok(xCanForceWin(new Array(9).fill(''), 'X') === false, 'tttBestMove: X cannot force a win against the CPU');

    /* ---------- Minesweeper ---------- */

    const mines = Core.makeMines(9, 9, 10, 40, rngSeq([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]));
    eq(mines.length, 81, 'makeMines returns 81 cells');
    eq(mines.filter(Boolean).length, 10, 'makeMines places exactly 10 mines');
    eq(mines[40], false, 'makeMines keeps the first click safe');
    eq(Core.makeMines(2, 2, 9, 0, rngSeq([0.2, 0.7])).filter(Boolean).length, 3, 'makeMines clamps mine count');
    eq(Core.makeMines(2, 2, 3, 0, rngSeq([0.2, 0.7]))[0], false, 'makeMines safe cell stays safe when count is clamped');

    const m3 = Core.neighborCounts([true, false, false, false, false, false, false, false, false], 3, 3);
    eq(m3, [-1, 1, 0, 1, 1, 0, 0, 0, 0], 'neighborCounts 3x3 corner mine');

    const floodMine = Core.neighborCounts([true, false, false, false, false, false, false, false, false], 3, 3);
    const floodAll = Core.floodReveal(floodMine, 3, 3, 8);
    eq(floodAll.size, 8, 'floodReveal expands across the zero region');
    ok(!floodAll.has(0), 'floodReveal never reveals the mine');
    eq(Array.from(Core.floodReveal(floodMine, 3, 3, 1)), [1], 'floodReveal numbered cell reveals only itself');
    eq(Core.floodReveal(floodMine, 3, 3, 0).size, 0, 'floodReveal on a mine reveals nothing');
    eq(Core.floodReveal(floodMine, 3, 3, 99).size, 0, 'floodReveal ignores out-of-range start');
    eq(Core.floodReveal(floodMine, 3, 3, 1.5).size, 0, 'floodReveal ignores non-integer start');

    const centerMines = new Array(25).fill(false);
    centerMines[12] = true;
    const centerCounts = Core.neighborCounts(centerMines, 5, 5);
    eq(centerCounts[12], -1, 'neighborCounts center mine is -1');
    eq(centerCounts[6], 1, 'neighborCounts diagonal neighbour sees 1 mine');
    eq(Core.floodReveal(centerCounts, 5, 5, 0).size, 24, 'floodReveal reveals every safe cell around a lone center mine');

    /* ---------- Memory ---------- */

    const deck = Core.makeMemoryDeck(['a', 'b', 'c'], rngSeq([0.1, 0.6, 0.3, 0.8, 0.4]));
    eq(deck.length, 6, 'makeMemoryDeck makes two cards per symbol');
    eq(deck.map(function (card) { return card.id; }), [0, 1, 2, 3, 4, 5], 'makeMemoryDeck assigns stable ids');
    eq(deck.filter(function (card) { return card.pair === 0; }).length, 2, 'makeMemoryDeck pairs symbols');
    eq(deck.filter(function (card) { return card.symbol === 'b'; }).length, 2, 'makeMemoryDeck keeps symbols');
    eq(Core.makeMemoryDeck([], rngSeq([0.5])), [], 'makeMemoryDeck handles empty symbols');

    /* ---------- Lights Out ---------- */

    eq(Core.solvedLights(3), [[false, false, false], [false, false, false], [false, false, false]], 'solvedLights 3x3');
    ok(Core.isLightsOut(Core.solvedLights(5)) === true, 'isLightsOut true for solved grid');

    const cornerToggle = Core.toggleLights(Core.solvedLights(3), 0, 0);
    eq(cornerToggle, [[true, true, false], [true, false, false], [false, false, false]], 'toggleLights flips corner plus two neighbours');
    eq(Core.toggleLights(Core.solvedLights(3), 0, 0), [[true, true, false], [true, false, false], [false, false, false]], 'toggleLights deterministic');
    const centerToggle = Core.toggleLights(Core.solvedLights(3), 1, 1);
    eq(centerToggle.flat().filter(Boolean).length, 5, 'toggleLights center flips five cells');
    const twice = Core.toggleLights(centerToggle, 1, 1);
    ok(Core.isLightsOut(twice), 'toggleLights is its own inverse');
    ok(!Core.isLightsOut(centerToggle), 'isLightsOut false when a light is on');
    const solved3 = Core.solvedLights(3);
    Core.toggleLights(solved3, 1, 1);
    ok(Core.isLightsOut(solved3), 'toggleLights does not mutate the source grid');

    const fixedScramble = Core.scrambleLights(3, 0, rngSeq([0]), false);
    ok(Core.isLightsOut(fixedScramble), 'scrambleLights with avoidSolved=false may return solved grid');
    const safeScramble = Core.scrambleLights(3, 0, rngSeq([0]));
    eq(safeScramble.flat().filter(Boolean).length, 5, 'scrambleLights avoids an already-solved start');
    const randomScramble = Core.scrambleLights(5, 10, rngSeq([0.1, 0.9, 0.3, 0.7, 0.5]));
    ok(!Core.isLightsOut(randomScramble), 'scrambleLights returns an unsolved 5x5 board');
    eq(randomScramble.length, 5, 'scrambleLights size 5');
    eq(randomScramble[0].length, 5, 'scrambleLights row width 5');

    /* ---------- Sudoku ---------- */

    function lcg(seed) {
      let s = seed >>> 0;
      return function () {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
    }

    const base = Core.sudokuBase(lcg(42));
    ok(Array.isArray(base) && base.length === 9 && base.every(function (row) { return row.length === 9; }), 'sudokuBase returns a 9x9 grid');
    ok(Core.sudokuIsValid(base), 'sudokuBase produces a valid completed grid');
    eq(base.map(function (row) { return row.slice().sort().join(''); }).every(function (s) { return s === '123456789'; }), true, 'sudokuBase every row contains digits 1-9');
    eq(base[0].map(function (_, c) { return base.map(function (row) { return row[c]; }).sort().join(''); }).every(function (s) { return s === '123456789'; }), true, 'sudokuBase every column contains digits 1-9');
    const baseCopy = base.map(function (row) { return row.slice(); });
    baseCopy[0][0] = baseCopy[0][1];
    ok(!Core.sudokuIsValid(baseCopy), 'sudokuIsValid rejects a row duplicate');
    const baseCopy2 = base.map(function (row) { return row.slice(); });
    baseCopy2[1][0] = baseCopy2[0][0];
    ok(!Core.sudokuIsValid(baseCopy2), 'sudokuIsValid rejects a column duplicate');
    const baseCopy3 = base.map(function (row) { return row.slice(); });
    baseCopy3[1][1] = baseCopy3[0][0];
    ok(!Core.sudokuIsValid(baseCopy3), 'sudokuIsValid rejects a box duplicate');
    const partial = base.map(function (row) { return row.slice(); });
    partial[0] = new Array(9).fill(0);
    ok(Core.sudokuIsValid(partial), 'sudokuIsValid accepts a partially filled grid');
    eq(Core.sudokuSolve(partial), base, 'sudokuSolve completes a partially filled grid');
    eq(Core.sudokuSolve(base), base, 'sudokuSolve returns an already complete grid');
    const impossible = Array.from({ length: 9 }, function () { return new Array(9).fill(0); });
    for (let c = 0; c < 8; c += 1) impossible[0][c] = c + 1;
    impossible[1][8] = 9;
    eq(Core.sudokuSolve(impossible), null, 'sudokuSolve returns null for an impossible puzzle');
    eq(Core.sudokuCountSolutions(base, 2), 1, 'sudokuCountSolutions counts a unique full grid');
    eq(Core.sudokuCountSolutions(partial, 2), 1, 'sudokuCountSolutions counts a unique partial puzzle');
    eq(Core.sudokuCountSolutions(Array.from({ length: 9 }, function () { return new Array(9).fill(0); }), 2), 2, 'sudokuCountSolutions stops at the requested limit');
    eq(Core.sudokuCountSolutions(impossible, 5), 0, 'sudokuCountSolutions returns zero for an impossible puzzle');
    eq(Core.sudokuConflictCells(base).filter(Boolean).length, 0, 'sudokuConflictCells clean on a valid grid');
    const rowConflict = Array.from({ length: 9 }, function () { return new Array(9).fill(0); });
    rowConflict[0][0] = 5;
    rowConflict[0][5] = 5;
    const rowMarks = Core.sudokuConflictCells(rowConflict);
    ok(rowMarks[0] && rowMarks[5] && rowMarks.filter(Boolean).length === 2, 'sudokuConflictCells marks conflicting row cells only');
    const boxConflict = Array.from({ length: 9 }, function () { return new Array(9).fill(0); });
    boxConflict[0][0] = 5;
    boxConflict[1][1] = 5;
    const boxMarks = Core.sudokuConflictCells(boxConflict);
    ok(boxMarks[0] && boxMarks[10] && boxMarks.filter(Boolean).length === 2, 'sudokuConflictCells marks conflicting box cells only');
    eq(Core.sudokuConflictCells(partial).filter(Boolean).length, 0, 'sudokuConflictCells clean on a valid partial grid');
    const generated = Core.sudokuGenerate(60, lcg(7));
    ok(generated && Array.isArray(generated.puzzle) && Array.isArray(generated.solution), 'sudokuGenerate returns puzzle and solution');
    ok(Core.sudokuIsValid(generated.solution) && Core.sudokuIsValid(generated.puzzle), 'sudokuGenerate produces valid grids');
    eq(generated.puzzle.reduce(function (sum, row) { return sum + row.filter(Boolean).length; }, 0), 60, 'sudokuGenerate respects the clue count');
    eq(Core.sudokuCountSolutions(generated.puzzle, 2), 1, 'sudokuGenerate puzzle has a unique solution');
    eq(Core.sudokuSolve(generated.puzzle), generated.solution, 'sudokuGenerate solution matches the solver');
    const sparse = Core.sudokuGenerate(5, lcg(9));
    const sparseClues = sparse.puzzle.reduce(function (sum, row) { return sum + row.filter(Boolean).length; }, 0);
    ok(sparseClues >= 17 && Core.sudokuCountSolutions(sparse.puzzle, 2) === 1, 'sudokuGenerate clamps minimum clues to 17 and keeps uniqueness', sparseClues);

    /* ---------- Word Guess ---------- */

    eq(Core.wordleScore('crane', 'crane'), ['correct', 'correct', 'correct', 'correct', 'correct'], 'wordleScore exact match');
    eq(Core.wordleScore('crane', 'slate'), ['absent', 'absent', 'correct', 'absent', 'correct'], 'wordleScore correct and absent');
    eq(Core.wordleScore('crate', 'trace'), ['present', 'correct', 'correct', 'present', 'correct'], 'wordleScore present letters');
    eq(Core.wordleScore('crate', 'TRACE'), ['present', 'correct', 'correct', 'present', 'correct'], 'wordleScore is case-insensitive');
    eq(Core.wordleScore('llama', 'hello'), ['present', 'present', 'absent', 'absent', 'absent'], 'wordleScore respects duplicate letter counts');
    eq(Core.wordleScore('level', 'lemon'), ['correct', 'correct', 'absent', 'absent', 'absent'], 'wordleScore consumes duplicates matched as correct');
    eq(Core.wordleScore('', 'trace'), [], 'wordleScore handles empty guess');
    const keyStates = Core.wordleKeyStates(['crate', 'trace'], 'trace');
    eq(keyStates.T, 'correct', 'wordleKeyStates upgrades present to correct');
    eq(keyStates.R, 'correct', 'wordleKeyStates records correct letters');
    const keyStates2 = Core.wordleKeyStates(['crate', 'crisp'], 'trace');
    eq(keyStates2.C, 'present', 'wordleKeyStates keeps present status across guesses');
    eq(keyStates2.I, 'absent', 'wordleKeyStates records absent letters');
    eq(Core.wordleKeyStates([], 'trace'), {}, 'wordleKeyStates empty guesses');
    eq(Core.wordleKeyStates(['crane'], 'trace').N, 'absent', 'wordleKeyStates keys absent letters');

    /* ---------- Checkers ---------- */

    const ck = Core.checkersInitial();
    eq(ck.length, 8, 'checkersInitial has eight rows');
    eq(ck[0].length, 8, 'checkersInitial has eight columns');
    eq(ck.flat().filter(function (v) { return v === 1 || v === 3; }).length, 12, 'checkersInitial places 12 player pieces');
    eq(ck.flat().filter(function (v) { return v === 2 || v === 4; }).length, 12, 'checkersInitial places 12 CPU pieces');
    ok(ck[0][1] === 2 && ck[0][0] === 0 && ck[2][1] === 2 && ck[3][0] === 0, 'checkersInitial lays out the CPU side');
    ok(ck[5][0] === 1 && ck[6][1] === 1 && ck[7][6] === 1 && ck[7][7] === 0, 'checkersInitial lays out the player side');
    const ckMoves1 = Core.checkersMoves(ck, 1);
    const ckMoves2 = Core.checkersMoves(ck, 2);
    eq(ckMoves1.length, 7, 'checkersMoves initial player has 7 opening moves');
    eq(ckMoves2.length, 7, 'checkersMoves initial CPU has 7 opening moves');
    ok(ckMoves1.every(function (m) { return m.capture === null; }), 'checkersMoves initial moves are quiet steps');
    const ckCapture = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    ckCapture[5][2] = 1;
    ckCapture[4][3] = 2;
    ckCapture[7][0] = 1;
    const forced = Core.checkersMoves(ckCapture, 1);
    eq(forced.length, 1, 'checkersMoves forces a capture over a quiet move');
    eq(forced[0], { from: [5, 2], to: [3, 4], capture: [4, 3] }, 'checkersMoves returns the mandatory capture');
    const doubleBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    doubleBoard[5][2] = 1;
    doubleBoard[4][3] = 2;
    doubleBoard[2][3] = 2;
    doubleBoard[7][0] = 1;
    const doubleMoves = Core.checkersMoves(doubleBoard, 1);
    eq(doubleMoves.length, 1, 'checkersMoves treats a double jump as one complete move');
    ok(doubleMoves[0].jumps && doubleMoves[0].jumps.length === 2, 'checkersMoves chains consecutive captures');
    eq(doubleMoves[0].to, [1, 2], 'checkersMoves double jump ends on the final landing square');
    const doubleApplied = Core.checkersApply(doubleBoard, doubleMoves[0]);
    eq(doubleApplied[5][2], 0, 'checkersApply double jump clears the origin');
    eq(doubleApplied[4][3], 0, 'checkersApply double jump removes the first captured piece');
    eq(doubleApplied[2][3], 0, 'checkersApply double jump removes the second captured piece');
    eq(doubleApplied[1][2], 1, 'checkersApply double jump lands the mover at the end');
    eq(doubleBoard[2][3], 2, 'checkersApply double jump does not mutate the input board');
    const promoChainBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    promoChainBoard[2][2] = 1;
    promoChainBoard[1][3] = 2;
    promoChainBoard[1][5] = 2;
    const promoChain = Core.checkersMoves(promoChainBoard, 1);
    eq(promoChain.length, 1, 'checkersMoves offers the promoting jump');
    eq(promoChain[0].to, [0, 4], 'checkersMoves stops a jump chain when a man is crowned');
    const promoChainAfter = Core.checkersApply(promoChainBoard, promoChain[0]);
    eq(promoChainAfter[0][4], 3, 'checkersApply crowns the piece at the end of the chain');
    eq(promoChainAfter[1][5], 2, 'checkersApply leaves the unjumped piece when crowning ends the turn');
    const branchBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    branchBoard[5][2] = 1;
    branchBoard[4][1] = 2;
    branchBoard[4][3] = 2;
    branchBoard[2][1] = 2;
    branchBoard[2][5] = 2;
    const branchMoves = Core.checkersMoves(branchBoard, 1);
    eq(branchMoves.length, 2, 'checkersMoves returns both complete double-jump branches');
    ok(branchMoves.every(function (m) { return m.jumps && m.jumps.length === 2; }), 'checkersMoves never returns a partial chain when more jumps exist');
    ok(branchMoves.some(function (m) { return m.to[0] === 1 && m.to[1] === 2; }) && branchMoves.some(function (m) { return m.to[0] === 1 && m.to[1] === 6; }), 'checkersMoves offers both double-jump landing squares');
    const branchApplied = Core.checkersApply(branchBoard, branchMoves[0]);
    eq(branchApplied[5][2], 0, 'checkersApply branching chain clears its start square');
    eq(branchApplied.flat().filter(function (v) { return v === 2; }).length, 2, 'checkersApply branching chain captures exactly two pieces');
    const kingChainBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    kingChainBoard[2][2] = 3;
    kingChainBoard[3][3] = 2;
    kingChainBoard[3][5] = 2;
    const kingChain = Core.checkersMoves(kingChainBoard, 1);
    eq(kingChain.length, 1, 'checkersMoves finds one king double-jump chain');
    eq(kingChain[0].to, [2, 6], 'checkersMoves king lands on the final square of its chain');
    const kingChainAfter = Core.checkersApply(kingChainBoard, kingChain[0]);
    eq(kingChainAfter[2][6], 3, 'checkersApply keeps a multi-jumping king crowned');
    const cpuPromoChainBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    cpuPromoChainBoard[5][2] = 2;
    cpuPromoChainBoard[6][3] = 1;
    cpuPromoChainBoard[6][5] = 1;
    const cpuPromoChain = Core.checkersMoves(cpuPromoChainBoard, 2);
    eq(cpuPromoChain.length, 1, 'checkersMoves offers the CPU promoting jump');
    eq(cpuPromoChain[0].to, [7, 4], 'checkersMoves stops a CPU man jump chain on promotion');
    const cpuPromoChainAfter = Core.checkersApply(cpuPromoChainBoard, cpuPromoChain[0]);
    eq(cpuPromoChainAfter[7][4], 4, 'checkersApply crowns a CPU man at the end of a chain');
    eq(cpuPromoChainAfter[6][5], 1, 'checkersApply leaves the unjumped piece when CPU promotion ends the turn');
    const backwardBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    backwardBoard[5][2] = 1;
    backwardBoard[6][3] = 2;
    const backwardMoves = Core.checkersMoves(backwardBoard, 1);
    ok(backwardMoves.length > 0 && backwardMoves.every(function (m) { return m.capture === null; }), 'checkersMoves does not let a man capture backwards');
    ok(backwardBoard[5][2] === 1 && backwardBoard[6][3] === 2, 'checkersMoves does not mutate the input board');
    const cpuDoubleBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    cpuDoubleBoard[2][2] = 2;
    cpuDoubleBoard[3][3] = 1;
    cpuDoubleBoard[5][5] = 1;
    const cpuDouble = Core.checkersBestMove(cpuDoubleBoard, 2, 2);
    ok(cpuDouble && cpuDouble.jumps && cpuDouble.jumps.length === 2 && cpuDouble.to[0] === 6 && cpuDouble.to[1] === 6, 'checkersBestMove chooses a complete CPU double jump');
    const kingBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    kingBoard[4][4] = 3;
    kingBoard[5][5] = 2;
    const kingMoves = Core.checkersMoves(kingBoard, 1);
    eq(kingMoves.length, 1, 'checkersMoves king can capture backwards');
    eq(kingMoves[0], { from: [4, 4], to: [6, 6], capture: [5, 5] }, 'checkersMoves king capture target');
    const kingOpen = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    kingOpen[3][3] = 3;
    eq(Core.checkersMoves(kingOpen, 1).length, 4, 'checkersMoves king has four quiet directions');
    const applied = Core.checkersApply(ckCapture, forced[0]);
    eq(applied[5][2], 0, 'checkersApply clears the origin');
    eq(applied[4][3], 0, 'checkersApply removes the captured piece');
    eq(applied[3][4], 1, 'checkersApply lands the mover');
    eq(ckCapture[5][2], 1, 'checkersApply does not mutate the input board');
    const promoBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    promoBoard[1][0] = 1;
    const promoted = Core.checkersApply(promoBoard, { from: [1, 0], to: [0, 1], capture: null });
    eq(promoted[0][1], 3, 'checkersApply promotes player men to kings');
    const cpuPromoBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    cpuPromoBoard[6][1] = 2;
    const cpuPromoted = Core.checkersApply(cpuPromoBoard, { from: [6, 1], to: [7, 0], capture: null });
    eq(cpuPromoted[7][0], 4, 'checkersApply promotes CPU men to kings');
    const quietBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    quietBoard[6][0] = 1;
    const quietMove = { from: [6, 0], to: [5, 1], capture: null };
    const quietAfter = Core.checkersApply(quietBoard, quietMove);
    eq(quietAfter[5][1], 1, 'checkersApply moves a player man without promotion');
    eq(Core.checkersWinner(ck, 1), null, 'checkersWinner returns null on the opening board');
    const onlyPlayer = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    onlyPlayer[7][0] = 1;
    eq(Core.checkersWinner(onlyPlayer, 1), 'player', 'checkersWinner detects the CPU has no pieces');
    const onlyCpu = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    onlyCpu[0][1] = 2;
    eq(Core.checkersWinner(onlyCpu, 2), 'cpu', 'checkersWinner detects the player has no pieces');
    const stuckPlayer = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    stuckPlayer[0][0] = 1;
    stuckPlayer[0][2] = 2;
    eq(Core.checkersWinner(stuckPlayer, 1), 'cpu', 'checkersWinner detects a player with no legal moves');
    const stuckCpu = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    stuckCpu[0][0] = 1;
    stuckCpu[7][7] = 2;
    eq(Core.checkersWinner(stuckCpu, 2), 'player', 'checkersWinner detects a CPU with no legal moves');
    const cpuBest = Core.checkersBestMove(ck, 2, 2);
    ok(cpuBest && Array.isArray(cpuBest.from) && Array.isArray(cpuBest.to), 'checkersBestMove returns a move for the CPU');
    ok(ckMoves2.some(function (m) { return m.from[0] === cpuBest.from[0] && m.from[1] === cpuBest.from[1] && m.to[0] === cpuBest.to[0] && m.to[1] === cpuBest.to[1]; }), 'checkersBestMove picks a legal CPU move');
    const cpuCaptureBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    cpuCaptureBoard[2][2] = 2;
    cpuCaptureBoard[3][3] = 1;
    cpuCaptureBoard[6][0] = 2;
    const cpuCapture = Core.checkersBestMove(cpuCaptureBoard, 2, 2);
    eq(cpuCapture, { from: [2, 2], to: [4, 4], capture: [3, 3] }, 'checkersBestMove takes the mandatory CPU capture');
    const playerCaptureBoard = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    playerCaptureBoard[5][2] = 1;
    playerCaptureBoard[4][3] = 2;
    playerCaptureBoard[7][0] = 1;
    const playerCapture = Core.checkersBestMove(playerCaptureBoard, 1, 2);
    eq(playerCapture, { from: [5, 2], to: [3, 4], capture: [4, 3] }, 'checkersBestMove takes the mandatory player capture');
    eq(Core.checkersBestMove(onlyPlayer, 2, 2), null, 'checkersBestMove returns null when the CPU has no moves');
    eq(Core.checkersBestMove(onlyCpu, 1, 2), null, 'checkersBestMove returns null when the player has no moves');

    /* ---------- Chess ---------- */
    function emptyChessState(turn) {
      return {
        board: Array.from({ length: 8 }, function () { return new Array(8).fill(''); }),
        turn: turn || 'w',
        castling: { wk: false, wq: false, bk: false, bq: false },
        ep: null
      };
    }
    const chessStart = Core.chessInitial();
    eq(chessStart.turn, 'w', 'chessInitial starts with white');
    eq(chessStart.board[7][4], 'K', 'chessInitial places the white king on e1');
    eq(chessStart.board[0][4], 'k', 'chessInitial places the black king on e8');
    eq(chessStart.board[6][0], 'P', 'chessInitial places white pawns on rank 2');
    eq(chessStart.board[1][7], 'p', 'chessInitial places black pawns on rank 7');
    eq(Core.chessLegalMoves(chessStart).length, 20, 'chessLegalMoves has 20 opening moves');
    const knightMoves = Core.chessLegalMoves(chessStart).filter(function (m) { return m.from[0] === 7 && m.from[1] === 1; });
    eq(knightMoves.length, 2, 'chessLegalMoves gives the b1 knight two moves');
    const pawnDouble = Core.chessLegalMoves(chessStart).filter(function (m) { return m.from[0] === 6 && m.from[1] === 4 && m.to[0] === 4 && m.to[1] === 4; });
    eq(pawnDouble.length, 1, 'chessLegalMoves allows a double pawn push');
    const afterE4 = Core.chessApply(chessStart, pawnDouble[0]);
    eq(afterE4.board[6][4], '', 'chessApply clears the pawn origin');
    eq(afterE4.board[4][4], 'P', 'chessApply lands the pawn');
    eq(afterE4.turn, 'b', 'chessApply flips the turn');
    eq(afterE4.ep[0], 5, 'chessApply records the en passant square row');
    eq(afterE4.ep[1], 4, 'chessApply records the en passant square column');
    eq(chessStart.board[6][4], 'P', 'chessApply does not mutate the original state');
    const afterE5 = Core.chessApply(afterE4, { from: [1, 4], to: [3, 4] });
    eq(afterE5.ep[0], 2, 'chessApply records a black double push en passant square');
    eq(afterE5.ep[1], 4, 'chessApply records a black double push en passant column');
    eq(Core.chessStatus(chessStart), 'playing', 'chessStatus reports playing on the opening board');

    const epState = emptyChessState('b');
    epState.board[0][4] = 'k';
    epState.board[7][4] = 'K';
    epState.board[3][4] = 'P';
    epState.board[1][3] = 'p';
    const epAfter = Core.chessApply(epState, { from: [1, 3], to: [3, 3] });
    epAfter.turn = 'w';
    epAfter.castling = { wk: false, wq: false, bk: false, bq: false };
    const epMove = Core.chessLegalMoves(epAfter).filter(function (m) { return m.ep; })[0];
    ok(epMove, 'chessLegalMoves offers an en passant capture');
    eq(epMove.from, [3, 4], 'en passant capture starts beside the pawn');
    eq(epMove.to, [2, 3], 'en passant capture lands behind the pawn');
    const epDone = Core.chessApply(epAfter, epMove);
    eq(epDone.board[3][3], '', 'chessApply removes the en passant captured pawn');
    eq(epDone.board[2][3], 'P', 'chessApply lands the en passant pawn');

    const castleState = emptyChessState('w');
    castleState.board[7][4] = 'K';
    castleState.board[7][7] = 'R';
    castleState.board[0][4] = 'k';
    castleState.castling.wk = true;
    const castleK = Core.chessLegalMoves(castleState).filter(function (m) { return m.castle === 'K'; })[0];
    ok(castleK, 'chessLegalMoves offers kingside castling');
    eq(castleK.to, [7, 6], 'kingside castling lands the king on g1');
    const castleDone = Core.chessApply(castleState, castleK);
    eq(castleDone.board[7][6], 'K', 'chessApply moves the castling king');
    eq(castleDone.board[7][5], 'R', 'chessApply moves the castling rook');
    eq(castleDone.board[7][7], '', 'chessApply clears the rook origin');
    eq(castleDone.castling.wk, false, 'chessApply removes kingside castling rights');
    const castleQState = emptyChessState('w');
    castleQState.board[7][4] = 'K';
    castleQState.board[7][0] = 'R';
    castleQState.board[0][4] = 'k';
    castleQState.castling.wq = true;
    const castleQ = Core.chessLegalMoves(castleQState).filter(function (m) { return m.castle === 'Q'; })[0];
    ok(castleQ, 'chessLegalMoves offers queenside castling');
    eq(castleQ.to, [7, 2], 'queenside castling lands the king on c1');
    const castleQDone = Core.chessApply(castleQState, castleQ);
    eq(castleQDone.board[7][2], 'K', 'chessApply moves the queenside king');
    eq(castleQDone.board[7][3], 'R', 'chessApply moves the queenside rook');
    eq(castleQDone.board[7][0], '', 'chessApply clears the queenside rook origin');
    const castleBlocked = emptyChessState('w');
    castleBlocked.board[7][4] = 'K';
    castleBlocked.board[7][7] = 'R';
    castleBlocked.board[0][0] = 'k';
    castleBlocked.board[1][6] = 'r';
    castleBlocked.castling.wk = true;
    ok(!Core.chessLegalMoves(castleBlocked).some(function (m) { return m.castle === 'K'; }), 'chessLegalMoves blocks castling through an attacked square');

    const promoState = emptyChessState('w');
    promoState.board[7][4] = 'K';
    promoState.board[0][0] = 'k';
    promoState.board[1][3] = 'P';
    const promoMoves = Core.chessLegalMoves(promoState).filter(function (m) { return m.from[0] === 1 && m.from[1] === 3 && m.to[0] === 0 && m.to[1] === 3; });
    eq(promoMoves.length, 1, 'chessLegalMoves allows a promotion push');
    const promoDone = Core.chessApply(promoState, promoMoves[0]);
    eq(promoDone.board[0][3], 'Q', 'chessApply auto-promotes a white pawn to a queen');

    const pinState = emptyChessState('w');
    pinState.board[0][0] = 'k';
    pinState.board[7][4] = 'K';
    pinState.board[7][5] = 'R';
    pinState.board[7][7] = 'r';
    const pinMoves = Core.chessLegalMoves(pinState).filter(function (m) { return m.from[0] === 7 && m.from[1] === 5; });
    ok(pinMoves.length > 0, 'pinned piece still has blocking moves');
    ok(pinMoves.every(function (m) { return m.to[0] === 7 && m.to[1] >= 6; }), 'chessLegalMoves filters moves that expose the king');
    const checkState = emptyChessState('w');
    checkState.board[7][4] = 'K';
    checkState.board[7][7] = 'r';
    checkState.board[0][0] = 'k';
    ok(Core.chessInCheck(checkState, 'w'), 'chessInCheck detects a rook check');
    ok(Core.chessAttacked(checkState, 7, 4, 'b'), 'chessAttacked sees a rook line');
    eq(Core.chessStatus(checkState), 'check', 'chessStatus reports check when moves exist');

    let fool = Core.chessInitial();
    fool = Core.chessApply(fool, { from: [6, 5], to: [5, 5] });
    fool = Core.chessApply(fool, { from: [1, 4], to: [3, 4] });
    fool = Core.chessApply(fool, { from: [6, 6], to: [4, 6] });
    fool = Core.chessApply(fool, { from: [0, 3], to: [4, 7] });
    ok(Core.chessInCheck(fool, 'w'), 'fool\'s mate leaves white in check');
    eq(Core.chessStatus(fool), 'checkmate', 'chessStatus detects checkmate');
    eq(Core.chessLegalMoves(fool).length, 0, 'chessLegalMoves has no moves in checkmate');
    eq(Core.chessBestMove(fool, 2), null, 'chessBestMove returns null in checkmate');

    const stale = emptyChessState('b');
    stale.board[0][0] = 'k';
    stale.board[2][1] = 'Q';
    stale.board[2][2] = 'K';
    ok(!Core.chessInCheck(stale, 'b'), 'stalemate king is not in check');
    eq(Core.chessStatus(stale), 'stalemate', 'chessStatus detects stalemate');
    eq(Core.chessBestMove(stale, 2), null, 'chessBestMove returns null in stalemate');

    const startBest = Core.chessBestMove(chessStart, 1);
    ok(startBest && Array.isArray(startBest.from) && Array.isArray(startBest.to), 'chessBestMove returns an opening move');
    ok(Core.chessLegalMoves(chessStart).some(function (m) { return m.from[0] === startBest.from[0] && m.from[1] === startBest.from[1] && m.to[0] === startBest.to[0] && m.to[1] === startBest.to[1]; }), 'chessBestMove picks a legal move');
    const captureState = emptyChessState('w');
    captureState.board[7][4] = 'K';
    captureState.board[4][4] = 'Q';
    captureState.board[0][7] = 'k';
    captureState.board[4][7] = 'r';
    const captureBest = Core.chessBestMove(captureState, 2);
    eq(captureBest.from, [4, 4], 'chessBestMove chooses the queen');
    eq(captureBest.to, [4, 7], 'chessBestMove grabs a free rook');

    /* ---------- Solitaire ---------- */
    const solDeck = Core.solitaireDeck();
    eq(solDeck.length, 52, 'solitaireDeck creates 52 cards');
    const uniqueDeck = {};
    solDeck.forEach(function (card) { uniqueDeck[card.suit + card.rank] = true; });
    eq(Object.keys(uniqueDeck).length, 52, 'solitaireDeck has 52 unique cards');
    ok(solDeck.every(function (card) { return card.faceUp === false; }), 'solitaireDeck starts face down');
    const solDeal = Core.solitaireDeal();
    eq(solDeal.stock.length, 24, 'solitaireDeal leaves 24 cards in the stock');
    eq(solDeal.waste.length, 0, 'solitaireDeal starts with an empty waste');
    eq(solDeal.tableau.length, 7, 'solitaireDeal deals 7 tableau columns');
    eq(solDeal.tableau.map(function (pile) { return pile.length; }), [1, 2, 3, 4, 5, 6, 7], 'solitaireDeal piles grow 1 through 7');
    ok(solDeal.tableau.every(function (pile) { return pile[pile.length - 1].faceUp && pile.slice(0, -1).every(function (c) { return !c.faceUp; }); }), 'solitaireDeal turns only the top tableau card face up');
    let dealtCards = solDeal.stock.length + solDeal.waste.length;
    solDeal.tableau.forEach(function (pile) { dealtCards += pile.length; });
    eq(dealtCards, 52, 'solitaireDeal accounts for all 52 cards');
    ok(['S', 'H', 'D', 'C'].every(function (s) { return solDeal.foundations[s].length === 0; }), 'solitaireDeal starts with four empty foundations');
    eq(Core.solitaireColor('H'), 'red', 'solitaireColor hearts are red');
    eq(Core.solitaireColor('D'), 'red', 'solitaireColor diamonds are red');
    eq(Core.solitaireColor('S'), 'black', 'solitaireColor spades are black');
    eq(Core.solitaireColor('C'), 'black', 'solitaireColor clubs are black');
    ok(Core.solitaireCanTableau({ suit: 'H', rank: 7, faceUp: true }, { suit: 'S', rank: 8, faceUp: true }), 'solitaireCanTableau allows red 7 on black 8');
    ok(Core.solitaireCanTableau({ suit: 'C', rank: 7, faceUp: true }, { suit: 'D', rank: 8, faceUp: true }), 'solitaireCanTableau allows black 7 on red 8');
    ok(!Core.solitaireCanTableau({ suit: 'H', rank: 7, faceUp: true }, { suit: 'D', rank: 8, faceUp: true }), 'solitaireCanTableau rejects same-colour stacking');
    ok(!Core.solitaireCanTableau({ suit: 'H', rank: 6, faceUp: true }, { suit: 'S', rank: 8, faceUp: true }), 'solitaireCanTableau rejects non-consecutive ranks');
    ok(!Core.solitaireCanTableau({ suit: 'H', rank: 7, faceUp: false }, { suit: 'S', rank: 8, faceUp: true }), 'solitaireCanTableau rejects face-down cards');
    ok(Core.solitaireCanTableau({ suit: 'S', rank: 13, faceUp: true }, null), 'solitaireCanTableau allows a king on an empty column');
    ok(!Core.solitaireCanTableau({ suit: 'S', rank: 12, faceUp: true }, null), 'solitaireCanTableau rejects a non-king on an empty column');
    ok(Core.solitaireCanFoundation({ suit: 'S', rank: 1, faceUp: true }, []), 'solitaireCanFoundation allows an ace on an empty foundation');
    ok(!Core.solitaireCanFoundation({ suit: 'S', rank: 2, faceUp: true }, []), 'solitaireCanFoundation rejects a two on an empty foundation');
    ok(Core.solitaireCanFoundation({ suit: 'S', rank: 2, faceUp: true }, [{ suit: 'S', rank: 1, faceUp: true }]), 'solitaireCanFoundation stacks ascending same-suit cards');
    ok(!Core.solitaireCanFoundation({ suit: 'H', rank: 2, faceUp: true }, [{ suit: 'S', rank: 1, faceUp: true }]), 'solitaireCanFoundation rejects a different suit');
    ok(!Core.solitaireCanFoundation({ suit: 'S', rank: 3, faceUp: true }, [{ suit: 'S', rank: 1, faceUp: true }]), 'solitaireCanFoundation rejects skipped ranks');
    ok(!Core.solitaireCanFoundation({ suit: 'S', rank: 1, faceUp: false }, []), 'solitaireCanFoundation rejects face-down cards');
    const wonState = { foundations: { S: [], H: [], D: [], C: [] } };
    ['S', 'H', 'D', 'C'].forEach(function (s) { for (let r = 1; r <= 13; r += 1) wonState.foundations[s].push({ suit: s, rank: r, faceUp: true }); });
    ok(Core.solitaireIsWon(wonState), 'solitaireIsWon recognises all 52 foundation cards');
    wonState.foundations.C.pop();
    ok(!Core.solitaireIsWon(wonState), 'solitaireIsWon is false with 51 foundation cards');

    /* ---------- Bubble Shooter ---------- */
    const bgrid = Array.from({ length: 4 }, function () { return new Array(4).fill(null); });
    eq(Core.bubbleCluster(bgrid, 0, 0).length, 0, 'bubbleCluster returns empty for an empty cell');
    bgrid[0][0] = 'red';
    bgrid[0][1] = 'red';
    bgrid[1][1] = 'red';
    bgrid[2][2] = 'blue';
    eq(Core.bubbleCluster(bgrid, 0, 0).length, 3, 'bubbleCluster finds a connected colour group');
    eq(Core.bubbleCluster(bgrid, 2, 2).length, 1, 'bubbleCluster isolates a different colour');
    bgrid[1][0] = 'blue';
    eq(Core.bubbleCluster(bgrid, 0, 0).length, 3, 'bubbleCluster ignores orthogonally disconnected same-colour bubbles');
    eq(Core.bubbleCluster(bgrid, 9, 9).length, 0, 'bubbleCluster handles out-of-range cells');
    const fgrid = Array.from({ length: 4 }, function () { return new Array(4).fill(null); });
    fgrid[0][1] = 'red';
    fgrid[1][1] = 'red';
    fgrid[2][2] = 'red';
    fgrid[3][0] = 'blue';
    const floaters = Core.bubbleFloaters(fgrid);
    eq(floaters.length, 2, 'bubbleFloaters finds bubbles disconnected from the top row');
    ok(floaters.some(function (x) { return x.r === 2 && x.c === 2; }), 'bubbleFloaters includes the dangling red bubble');
    ok(floaters.some(function (x) { return x.r === 3 && x.c === 0; }), 'bubbleFloaters includes the floating blue bubble');
    fgrid[0][1] = null;
    eq(Core.bubbleFloaters(fgrid).length, 3, 'bubbleFloaters marks a whole disconnected group');
    eq(Core.bubbleFloaters(Array.from({ length: 3 }, function () { return [null, null]; })).length, 0, 'bubbleFloaters returns empty for an empty grid');

    const passed = results.filter(function (r) { return r.pass; }).length;
    return {
      total: results.length,
      passed: passed,
      failed: results.length - passed,
      results: results
    };
  }

  global.runCoreTests = runCoreTests;
})(typeof window !== 'undefined' ? window : globalThis);
