/* Offgrid Arcade — pure game rules. No DOM, no network, no timers. */
(function (global) {
  'use strict';

  const Core = {};

  Core.clamp = function (value, min, max) {
    return Math.max(min, Math.min(max, value));
  };

  Core.randInt = function (n, rng) {
    const random = rng || Math.random;
    return Math.floor(random() * n);
  };

  Core.shuffle = function (items, rng) {
    const random = rng || Math.random;
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  };

  /* ---------- 2048 ---------- */

  Core.emptyBoard = function (size) {
    const n = size || 4;
    return Array.from({ length: n }, function () { return new Array(n).fill(0); });
  };

  Core.spawnTile = function (board, rng) {
    const random = rng || Math.random;
    const empty = [];
    for (let r = 0; r < board.length; r += 1) {
      for (let c = 0; c < board[r].length; c += 1) {
        if (board[r][c] === 0) empty.push([r, c]);
      }
    }
    if (!empty.length) return null;
    const spot = empty[Math.floor(random() * empty.length)];
    const value = random() < 0.9 ? 2 : 4;
    board[spot[0]][spot[1]] = value;
    return { row: spot[0], col: spot[1], value: value };
  };

  Core.slideLine = function (line) {
    const nums = line.filter(function (v) { return v !== 0; });
    const out = [];
    let gained = 0;
    for (let i = 0; i < nums.length; i += 1) {
      if (i + 1 < nums.length && nums[i] === nums[i + 1]) {
        const merged = nums[i] * 2;
        out.push(merged);
        gained += merged;
        i += 1;
      } else {
        out.push(nums[i]);
      }
    }
    while (out.length < line.length) out.push(0);
    let moved = false;
    for (let i = 0; i < line.length; i += 1) {
      if (out[i] !== line[i]) { moved = true; break; }
    }
    return { line: out, gained: gained, moved: moved };
  };

  function transpose(matrix) {
    return matrix[0].map(function (_, c) {
      return matrix.map(function (row) { return row[c]; });
    });
  }

  Core.move2048 = function (board, dir) {
    if (['left', 'right', 'up', 'down'].indexOf(dir) === -1) {
      return { board: board.map(function (r) { return r.slice(); }), moved: false, gained: 0 };
    }
    let work = board.map(function (r) { return r.slice(); });
    if (dir === 'up') work = transpose(work);
    if (dir === 'down') work = transpose(work).map(function (r) { return r.slice().reverse(); });
    if (dir === 'right') work = work.map(function (r) { return r.slice().reverse(); });

    let moved = false;
    let gained = 0;
    work = work.map(function (row) {
      const res = Core.slideLine(row);
      if (res.moved) moved = true;
      gained += res.gained;
      return res.line;
    });

    if (dir === 'right') work = work.map(function (r) { return r.slice().reverse(); });
    if (dir === 'up') work = transpose(work);
    if (dir === 'down') {
      work = work.map(function (r) { return r.slice().reverse(); });
      work = transpose(work);
    }
    return { board: work, moved: moved, gained: gained };
  };

  Core.has2048Moves = function (board) {
    for (let r = 0; r < board.length; r += 1) {
      for (let c = 0; c < board[r].length; c += 1) {
        if (board[r][c] === 0) return true;
        if (c + 1 < board[r].length && board[r][c] === board[r][c + 1]) return true;
        if (r + 1 < board.length && board[r][c] === board[r + 1][c]) return true;
      }
    }
    return false;
  };

  /* ---------- Snake ---------- */

  Core.DIRS = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  };

  Core.isOpposite = function (a, b) {
    const da = Core.DIRS[a];
    const db = Core.DIRS[b];
    return Boolean(da && db && da.x === -db.x && da.y === -db.y);
  };

  Core.placeFood = function (snake, cols, rows, rng) {
    const random = rng || Math.random;
    const occupied = {};
    for (let i = 0; i < snake.length; i += 1) occupied[snake[i].x + ',' + snake[i].y] = true;
    const free = [];
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        if (!occupied[x + ',' + y]) free.push({ x: x, y: y });
      }
    }
    if (!free.length) return null;
    return free[Math.floor(random() * free.length)];
  };

  Core.stepSnake = function (state, rng) {
    const d = Core.DIRS[state.dir];
    if (!d) return { state: state, event: 'dead' };
    const head = { x: state.snake[0].x + d.x, y: state.snake[0].y + d.y };
    if (head.x < 0 || head.y < 0 || head.x >= state.cols || head.y >= state.rows) {
      return { state: state, event: 'dead' };
    }
    const willGrow = Boolean(state.food && head.x === state.food.x && head.y === state.food.y);
    const body = willGrow ? state.snake : state.snake.slice(0, -1);
    for (let i = 0; i < body.length; i += 1) {
      if (body[i].x === head.x && body[i].y === head.y) return { state: state, event: 'dead' };
    }
    const snake = [head].concat(state.snake);
    let food = state.food;
    let event = 'move';
    if (willGrow) {
      event = 'eat';
      food = Core.placeFood(snake, state.cols, state.rows, rng);
      if (!food) event = 'win';
    } else {
      snake.pop();
    }
    return {
      state: { snake: snake, dir: state.dir, food: food, cols: state.cols, rows: state.rows },
      event: event
    };
  };

  /* ---------- Connect Four ---------- */

  Core.emptyC4 = function (rows, cols) {
    const r = rows || 6;
    const c = cols || 7;
    return Array.from({ length: r }, function () { return new Array(c).fill(0); });
  };

  Core.c4Drop = function (board, col, player) {
    const rows = board.length;
    const cols = board[0].length;
    if (!Number.isInteger(col) || col < 0 || col >= cols) return null;
    if (player !== 1 && player !== 2) return null;
    for (let r = rows - 1; r >= 0; r -= 1) {
      if (board[r][col] === 0) {
        const next = board.map(function (row) { return row.slice(); });
        next[r][col] = player;
        return { board: next, row: r, col: col };
      }
    }
    return null;
  };

  Core.c4AvailableCols = function (board) {
    const cols = [];
    for (let c = 0; c < board[0].length; c += 1) {
      if (board[0][c] === 0) cols.push(c);
    }
    return cols;
  };

  Core.c4Winner = function (board) {
    const rows = board.length;
    const cols = board[0].length;
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const p = board[r][c];
        if (!p) continue;
        for (let d = 0; d < dirs.length; d += 1) {
          const dr = dirs[d][0];
          const dc = dirs[d][1];
          const er = r + dr * 3;
          const ec = c + dc * 3;
          if (er < 0 || er >= rows || ec < 0 || ec >= cols) continue;
          const cells = [[r, c]];
          let ok = true;
          for (let k = 1; k <= 3; k += 1) {
            const rr = r + dr * k;
            const cc = c + dc * k;
            if (board[rr][cc] !== p) { ok = false; break; }
            cells.push([rr, cc]);
          }
          if (ok) return { player: p, cells: cells };
        }
      }
    }
    return null;
  };

  function c4Order(board) {
    const cols = board[0].length;
    const mid = (cols - 1) / 2;
    return Core.c4AvailableCols(board).sort(function (a, b) {
      return Math.abs(a - mid) - Math.abs(b - mid);
    });
  }

  function c4Evaluate(board, me) {
    const rows = board.length;
    const cols = board[0].length;
    const opp = me === 1 ? 2 : 1;
    let score = 0;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const weight = c === Math.floor(cols / 2) ? 4 : (c === Math.floor(cols / 2) - 1 || c === Math.floor(cols / 2) + 1 ? 2 : 1);
        if (board[r][c] === me) score += weight;
        else if (board[r][c] === opp) score -= weight;
      }
    }
    return score;
  }

  function c4Minimax(board, turn, me, depth, alpha, beta) {
    const win = Core.c4Winner(board);
    if (win) return win.player === me ? 100000 + depth : -100000 - depth;
    const cols = c4Order(board);
    if (!cols.length || depth <= 0) return c4Evaluate(board, me);
    const other = turn === 1 ? 2 : 1;
    if (turn === me) {
      let best = -Infinity;
      for (let i = 0; i < cols.length; i += 1) {
        const next = Core.c4Drop(board, cols[i], turn).board;
        best = Math.max(best, c4Minimax(next, other, me, depth - 1, alpha, beta));
        alpha = Math.max(alpha, best);
        if (alpha >= beta) break;
      }
      return best;
    }
    let best = Infinity;
    for (let i = 0; i < cols.length; i += 1) {
      const next = Core.c4Drop(board, cols[i], turn).board;
      best = Math.min(best, c4Minimax(next, other, me, depth - 1, alpha, beta));
      beta = Math.min(beta, best);
      if (alpha >= beta) break;
    }
    return best;
  }

  Core.c4BestMove = function (board, player, depth) {
    const maxDepth = depth || 4;
    if (player !== 1 && player !== 2) return null;
    const cols = c4Order(board);
    if (!cols.length) return null;
    const other = player === 1 ? 2 : 1;
    let bestScore = -Infinity;
    let bestCol = cols[0];
    for (let i = 0; i < cols.length; i += 1) {
      const col = cols[i];
      const next = Core.c4Drop(board, col, player).board;
      let score;
      if (Core.c4Winner(next)) {
        score = 100000 + maxDepth;
      } else if (maxDepth <= 1) {
        score = c4Evaluate(next, player);
      } else {
        score = c4Minimax(next, other, player, maxDepth - 1, -Infinity, Infinity);
      }
      if (score > bestScore) {
        bestScore = score;
        bestCol = col;
      }
    }
    return bestCol;
  };

  /* ---------- Tic-Tac-Toe ---------- */

  Core.TTT_LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ];

  Core.tttWinner = function (cells) {
    for (let i = 0; i < Core.TTT_LINES.length; i += 1) {
      const line = Core.TTT_LINES[i];
      const a = cells[line[0]];
      if (a && a === cells[line[1]] && a === cells[line[2]]) {
        return { winner: a, line: line.slice() };
      }
    }
    for (let i = 0; i < cells.length; i += 1) {
      if (!cells[i]) return null;
    }
    return { winner: 'draw', line: null };
  };

  const TTT_ORDER = [4, 0, 2, 6, 8, 1, 3, 5, 7];

  function tttMinimax(cells, turn, me, depth) {
    const res = Core.tttWinner(cells);
    if (res) {
      if (res.winner === 'draw') return 0;
      return res.winner === me ? 10 - depth : depth - 10;
    }
    const other = turn === 'X' ? 'O' : 'X';
    let best = turn === me ? -Infinity : Infinity;
    for (let i = 0; i < TTT_ORDER.length; i += 1) {
      const move = TTT_ORDER[i];
      if (cells[move]) continue;
      const next = cells.slice();
      next[move] = turn;
      const score = tttMinimax(next, other, me, depth + 1);
      best = turn === me ? Math.max(best, score) : Math.min(best, score);
    }
    return best;
  }

  Core.tttBestMove = function (cells, player) {
    if (player !== 'X' && player !== 'O') return -1;
    if (Core.tttWinner(cells)) return -1;
    const other = player === 'X' ? 'O' : 'X';
    const avail = TTT_ORDER.filter(function (i) { return !cells[i]; });
    if (!avail.length) return -1;
    for (let i = 0; i < avail.length; i += 1) {
      const next = cells.slice();
      next[avail[i]] = player;
      const res = Core.tttWinner(next);
      if (res && res.winner === player) return avail[i];
    }
    for (let i = 0; i < avail.length; i += 1) {
      const next = cells.slice();
      next[avail[i]] = other;
      const res = Core.tttWinner(next);
      if (res && res.winner === other) return avail[i];
    }
    let bestScore = -Infinity;
    let bestMove = avail[0];
    for (let i = 0; i < avail.length; i += 1) {
      const next = cells.slice();
      next[avail[i]] = player;
      const score = tttMinimax(next, other, player, 0);
      if (score > bestScore) {
        bestScore = score;
        bestMove = avail[i];
      }
    }
    return bestMove;
  };

  /* ---------- Minesweeper ---------- */

  Core.makeMines = function (rows, cols, count, safeIndex, rng) {
    const random = rng || Math.random;
    const total = rows * cols;
    const mines = new Array(total).fill(false);
    const safe = Math.max(0, Math.min(total - 1, safeIndex));
    const candidates = [];
    for (let i = 0; i < total; i += 1) {
      if (i !== safe) candidates.push(i);
    }
    const picked = Core.shuffle(candidates, random).slice(0, Math.max(0, Math.min(count, candidates.length)));
    for (let i = 0; i < picked.length; i += 1) mines[picked[i]] = true;
    return mines;
  };

  Core.neighborCounts = function (mines, rows, cols) {
    const counts = new Array(rows * cols).fill(0);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const idx = r * cols + c;
        if (mines[idx]) { counts[idx] = -1; continue; }
        let n = 0;
        for (let dr = -1; dr <= 1; dr += 1) {
          for (let dc = -1; dc <= 1; dc += 1) {
            if (!dr && !dc) continue;
            const rr = r + dr;
            const cc = c + dc;
            if (rr >= 0 && cc >= 0 && rr < rows && cc < cols && mines[rr * cols + cc]) n += 1;
          }
        }
        counts[idx] = n;
      }
    }
    return counts;
  };

  Core.floodReveal = function (counts, rows, cols, startIndex) {
    const revealed = new Set();
    const total = rows * cols;
    if (!Number.isInteger(startIndex) || startIndex < 0 || startIndex >= total || counts[startIndex] < 0) {
      return revealed;
    }
    const stack = [startIndex];
    while (stack.length) {
      const idx = stack.pop();
      if (revealed.has(idx)) continue;
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      if (counts[idx] < 0) continue;
      revealed.add(idx);
      if (counts[idx] !== 0) continue;
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (!dr && !dc) continue;
          const rr = r + dr;
          const cc = c + dc;
          if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
          const ni = rr * cols + cc;
          if (!revealed.has(ni) && counts[ni] >= 0) stack.push(ni);
        }
      }
    }
    return revealed;
  };

  /* ---------- Memory ---------- */

  Core.makeMemoryDeck = function (symbols, rng) {
    const deck = [];
    for (let i = 0; i < symbols.length; i += 1) {
      deck.push({ pair: i, symbol: symbols[i] });
      deck.push({ pair: i, symbol: symbols[i] });
    }
    return Core.shuffle(deck, rng).map(function (card, index) {
      return { id: index, pair: card.pair, symbol: card.symbol };
    });
  };

  /* ---------- Lights Out ---------- */

  Core.solvedLights = function (size) {
    const n = size || 5;
    return Array.from({ length: n }, function () { return new Array(n).fill(false); });
  };

  Core.toggleLights = function (grid, row, col) {
    const size = grid.length;
    const next = grid.map(function (r) { return r.slice(); });
    const flips = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < flips.length; i += 1) {
      const r = row + flips[i][0];
      const c = col + flips[i][1];
      if (r >= 0 && c >= 0 && r < size && c < size) next[r][c] = !next[r][c];
    }
    return next;
  };

  Core.isLightsOut = function (grid) {
    return grid.every(function (row) {
      return row.every(function (light) { return !light; });
    });
  };

  Core.scrambleLights = function (size, moves, rng, avoidSolved) {
    const n = size || 5;
    const random = rng || Math.random;
    let grid = Core.solvedLights(n);
    const count = moves === undefined ? 10 : moves;
    for (let i = 0; i < count; i += 1) {
      grid = Core.toggleLights(grid, Core.randInt(n, random), Core.randInt(n, random));
    }
    if (avoidSolved !== false && Core.isLightsOut(grid)) {
      const mid = Math.floor(n / 2);
      grid = Core.toggleLights(grid, mid, mid);
    }
    return grid;
  };

  /* ---------- Sudoku ---------- */

  Core.sudokuBase = function (rng) {
    const random = rng || Math.random;
    let board = Array.from({ length: 9 }, function (_, r) {
      return Array.from({ length: 9 }, function (_, c) {
        return ((r * 3 + Math.floor(r / 3) + c) % 9) + 1;
      });
    });
    const digits = Core.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], random);
    board = board.map(function (row) { return row.map(function (v) { return digits[v - 1]; }); });
    const rows = [];
    Core.shuffle([0, 1, 2], random).forEach(function (band) {
      Core.shuffle([0, 1, 2], random).forEach(function (i) { rows.push(band * 3 + i); });
    });
    board = rows.map(function (r) { return board[r]; });
    const cols = [];
    Core.shuffle([0, 1, 2], random).forEach(function (stack) {
      Core.shuffle([0, 1, 2], random).forEach(function (i) { cols.push(stack * 3 + i); });
    });
    return board.map(function (row) { return cols.map(function (c) { return row[c]; }); });
  };

  function sudokuOptions(board, r, c) {
    const used = {};
    for (let i = 0; i < 9; i += 1) {
      if (board[r][i]) used[board[r][i]] = true;
      if (board[i][c]) used[board[i][c]] = true;
    }
    const br = Math.floor(r / 3) * 3;
    const bc = Math.floor(c / 3) * 3;
    for (let rr = br; rr < br + 3; rr += 1) {
      for (let cc = bc; cc < bc + 3; cc += 1) {
        if (board[rr][cc]) used[board[rr][cc]] = true;
      }
    }
    const out = [];
    for (let v = 1; v <= 9; v += 1) if (!used[v]) out.push(v);
    return out;
  }

  Core.sudokuCountSolutions = function (puzzle, limit) {
    const max = limit || 2;
    const board = puzzle.map(function (row) { return row.slice(); });
    let count = 0;
    function search() {
      if (count >= max) return;
      let best = null;
      for (let r = 0; r < 9; r += 1) {
        for (let c = 0; c < 9; c += 1) {
          if (board[r][c] !== 0) continue;
          const list = sudokuOptions(board, r, c);
          if (!list.length) return;
          if (!best || list.length < best.list.length) {
            best = { r: r, c: c, list: list };
            if (list.length === 1) { r = 9; break; }
          }
        }
      }
      if (!best) { count += 1; return; }
      for (let i = 0; i < best.list.length; i += 1) {
        board[best.r][best.c] = best.list[i];
        search();
        board[best.r][best.c] = 0;
        if (count >= max) return;
      }
    }
    search();
    return count;
  };

  Core.sudokuSolve = function (puzzle) {
    const board = puzzle.map(function (row) { return row.slice(); });
    function search() {
      let best = null;
      for (let r = 0; r < 9; r += 1) {
        for (let c = 0; c < 9; c += 1) {
          if (board[r][c] !== 0) continue;
          const list = sudokuOptions(board, r, c);
          if (!list.length) return false;
          if (!best || list.length < best.list.length) {
            best = { r: r, c: c, list: list };
            if (list.length === 1) { r = 9; break; }
          }
        }
      }
      if (!best) return true;
      for (let i = 0; i < best.list.length; i += 1) {
        board[best.r][best.c] = best.list[i];
        if (search()) return true;
        board[best.r][best.c] = 0;
      }
      return false;
    }
    return search() ? board : null;
  };

  Core.sudokuIsValid = function (board) {
    for (let i = 0; i < 9; i += 1) {
      const row = {};
      const col = {};
      for (let j = 0; j < 9; j += 1) {
        const rv = board[i][j];
        const cv = board[j][i];
        if (rv) { if (row[rv]) return false; row[rv] = true; }
        if (cv) { if (col[cv]) return false; col[cv] = true; }
      }
    }
    for (let br = 0; br < 3; br += 1) {
      for (let bc = 0; bc < 3; bc += 1) {
        const seen = {};
        for (let r = 0; r < 3; r += 1) {
          for (let c = 0; c < 3; c += 1) {
            const v = board[br * 3 + r][bc * 3 + c];
            if (v) { if (seen[v]) return false; seen[v] = true; }
          }
        }
      }
    }
    return true;
  };

  Core.sudokuConflictCells = function (board) {
    const marks = new Array(81).fill(false);
    function mark(indices) {
      const map = {};
      for (let i = 0; i < indices.length; i += 1) {
        const idx = indices[i];
        const v = board[Math.floor(idx / 9)][idx % 9];
        if (!v) continue;
        if (!map[v]) map[v] = [];
        map[v].push(idx);
      }
      Object.keys(map).forEach(function (key) {
        if (map[key].length > 1) {
          map[key].forEach(function (idx) { marks[idx] = true; });
        }
      });
    }
    for (let i = 0; i < 9; i += 1) {
      const row = [];
      const col = [];
      const box = [];
      const br = Math.floor(i / 3) * 3;
      const bc = (i % 3) * 3;
      for (let j = 0; j < 9; j += 1) {
        row.push(i * 9 + j);
        col.push(j * 9 + i);
        box.push((br + Math.floor(j / 3)) * 9 + (bc + (j % 3)));
      }
      mark(row);
      mark(col);
      mark(box);
    }
    return marks;
  };

  Core.sudokuGenerate = function (clues, rng) {
    const random = rng || Math.random;
    const target = clues === undefined ? 36 : Core.clamp(clues, 17, 81);
    const solution = Core.sudokuBase(random);
    const puzzle = solution.map(function (row) { return row.slice(); });
    const order = Core.shuffle(Array.from({ length: 81 }, function (_, i) { return i; }), random);
    let remaining = 81;
    for (let i = 0; i < order.length && remaining > target; i += 1) {
      const idx = order[i];
      const r = Math.floor(idx / 9);
      const c = idx % 9;
      const backup = puzzle[r][c];
      puzzle[r][c] = 0;
      if (Core.sudokuCountSolutions(puzzle, 2) !== 1) puzzle[r][c] = backup;
      else remaining -= 1;
    }
    return { puzzle: puzzle, solution: solution };
  };

  /* ---------- Word Guess ---------- */

  Core.wordleScore = function (guess, answer) {
    const g = String(guess || '').toUpperCase();
    const a = String(answer || '').toUpperCase();
    const out = new Array(g.length).fill('absent');
    const pool = {};
    for (let i = 0; i < a.length; i += 1) pool[a[i]] = (pool[a[i]] || 0) + 1;
    for (let i = 0; i < g.length; i += 1) {
      if (g[i] === a[i]) { out[i] = 'correct'; pool[g[i]] -= 1; }
    }
    for (let i = 0; i < g.length; i += 1) {
      if (out[i] === 'correct') continue;
      const ch = g[i];
      if (pool[ch] > 0) { out[i] = 'present'; pool[ch] -= 1; }
    }
    return out;
  };

  Core.wordleKeyStates = function (guesses, answer) {
    const rank = { absent: 1, present: 2, correct: 3 };
    const map = {};
    for (let i = 0; i < guesses.length; i += 1) {
      const g = String(guesses[i]).toUpperCase();
      const score = Core.wordleScore(g, answer);
      for (let j = 0; j < g.length; j += 1) {
        const ch = g[j];
        if (!map[ch] || rank[score[j]] > rank[map[ch]]) map[ch] = score[j];
      }
    }
    return map;
  };

  /* ---------- Checkers ---------- */

  Core.checkersInitial = function () {
    const board = Array.from({ length: 8 }, function () { return new Array(8).fill(0); });
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        if ((r + c) % 2 !== 1) continue;
        if (r < 3) board[r][c] = 2;
        else if (r > 4) board[r][c] = 1;
      }
    }
    return board;
  };

  function checkersOwner(piece) {
    if (!piece) return 0;
    return piece <= 2 ? piece : piece - 2;
  }

  function checkersDirs(piece) {
    if (piece === 1) return [[-1, -1], [-1, 1]];
    if (piece === 2) return [[1, -1], [1, 1]];
    return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  }

  Core.checkersMoves = function (board, player) {
    const captures = [];
    const steps = [];
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const piece = board[r][c];
        if (!piece || checkersOwner(piece) !== player) continue;
        const dirs = checkersDirs(piece);
        for (let i = 0; i < dirs.length; i += 1) {
          const dr = dirs[i][0];
          const dc = dirs[i][1];
          const mr = r + dr;
          const mc = c + dc;
          if (mr >= 0 && mr < 8 && mc >= 0 && mc < 8 && board[mr][mc] === 0) {
            steps.push({ from: [r, c], to: [mr, mc], capture: null });
          }
        }
        // Find every complete jump chain for this piece (multi-jumps are mandatory).
        const chains = [];
        (function explore(b, cr, cc, cp, jumps) {
          const cdirs = checkersDirs(cp);
          let canJump = false;
          for (let di = 0; di < cdirs.length; di += 1) {
            const dr = cdirs[di][0];
            const dc = cdirs[di][1];
            const mr = cr + dr;
            const mc = cc + dc;
            const tr = cr + dr * 2;
            const tc = cc + dc * 2;
            if (tr < 0 || tr >= 8 || tc < 0 || tc >= 8) continue;
            if (b[tr][tc] !== 0 || checkersOwner(b[mr][mc]) !== 3 - player) continue;
            canJump = true;
            const nb = b.map(function (row) { return row.slice(); });
            nb[cr][cc] = 0;
            nb[mr][mc] = 0;
            let np = cp;
            let promoted = false;
            if (cp === 1 && tr === 0) { np = 3; promoted = true; }
            if (cp === 2 && tr === 7) { np = 4; promoted = true; }
            nb[tr][tc] = np;
            const nj = jumps.concat([{ to: [tr, tc], capture: [mr, mc] }]);
            if (promoted) {
              chains.push(nj);
            } else {
              const extended = explore(nb, tr, tc, np, nj);
              if (!extended) chains.push(nj);
            }
          }
          return canJump;
        })(board, r, c, piece, []);
        for (let ci = 0; ci < chains.length; ci += 1) {
          const jumps = chains[ci];
          if (jumps.length === 1) {
            captures.push({ from: [r, c], to: jumps[0].to, capture: jumps[0].capture });
          } else {
            captures.push({
              from: [r, c],
              to: jumps[jumps.length - 1].to,
              capture: jumps[0].capture,
              jumps: jumps
            });
          }
        }
      }
    }
    if (captures.length) return captures;
    const quiet = [];
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const piece = board[r][c];
        if (!piece || checkersOwner(piece) !== player) continue;
        const dirs = checkersDirs(piece);
        for (let i = 0; i < dirs.length; i += 1) {
          const mr = r + dirs[i][0];
          const mc = c + dirs[i][1];
          if (mr >= 0 && mr < 8 && mc >= 0 && mc < 8 && board[mr][mc] === 0) {
            quiet.push({ from: [r, c], to: [mr, mc], capture: null });
          }
        }
      }
    }
    return quiet;
  };

  Core.checkersApply = function (board, move) {
    const next = board.map(function (row) { return row.slice(); });
    let piece = next[move.from[0]][move.from[1]];
    next[move.from[0]][move.from[1]] = 0;
    if (move.jumps && move.jumps.length) {
      let pr = move.from[0];
      let pc = move.from[1];
      for (let i = 0; i < move.jumps.length; i += 1) {
        const jump = move.jumps[i];
        next[pr][pc] = 0;
        next[jump.capture[0]][jump.capture[1]] = 0;
        if (piece === 1 && jump.to[0] === 0) piece = 3;
        if (piece === 2 && jump.to[0] === 7) piece = 4;
        next[jump.to[0]][jump.to[1]] = piece;
        pr = jump.to[0];
        pc = jump.to[1];
      }
      return next;
    }
    if (move.capture) next[move.capture[0]][move.capture[1]] = 0;
    if (piece === 1 && move.to[0] === 0) piece = 3;
    if (piece === 2 && move.to[0] === 7) piece = 4;
    next[move.to[0]][move.to[1]] = piece;
    return next;
  };

  Core.checkersWinner = function (board, turn) {
    let playerPieces = 0;
    let cpuPieces = 0;
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const owner = checkersOwner(board[r][c]);
        if (owner === 1) playerPieces += 1;
        else if (owner === 2) cpuPieces += 1;
      }
    }
    if (!playerPieces) return 'cpu';
    if (!cpuPieces) return 'player';
    if (!Core.checkersMoves(board, turn).length) return turn === 1 ? 'cpu' : 'player';
    return null;
  };

  Core.checkersBestMove = function (board, player, depth) {
    const maxDepth = depth === undefined ? 4 : depth;
    function evaluate(b) {
      let score = 0;
      for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c < 8; c += 1) {
          const piece = b[r][c];
          const owner = checkersOwner(piece);
          if (owner === 2) {
            score += piece === 4 ? 165 : 100;
            if (piece === 2) score += r * 3;
            if (c >= 2 && c <= 5) score += 4;
          } else if (owner === 1) {
            score -= piece === 3 ? 165 : 100;
            if (piece === 1) score -= (7 - r) * 3;
            if (c >= 2 && c <= 5) score -= 4;
          }
        }
      }
      return score;
    }
    function search(b, turn, d, alpha, beta) {
      const moves = Core.checkersMoves(b, turn);
      if (!moves.length) return turn === 2 ? -100000 - d : 100000 + d;
      if (d <= 0) return evaluate(b);
      if (turn === 2) {
        let best = -Infinity;
        for (let i = 0; i < moves.length; i += 1) {
          const val = search(Core.checkersApply(b, moves[i]), 1, d - 1, alpha, beta);
          if (val > best) best = val;
          if (best > alpha) alpha = best;
          if (alpha >= beta) break;
        }
        return best;
      }
      let best = Infinity;
      for (let i = 0; i < moves.length; i += 1) {
        const val = search(Core.checkersApply(b, moves[i]), 2, d - 1, alpha, beta);
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (alpha >= beta) break;
      }
      return best;
    }
    const moves = Core.checkersMoves(board, player);
    if (!moves.length) return null;
    let bestMove = moves[0];
    let bestVal = player === 2 ? -Infinity : Infinity;
    let alpha = -Infinity;
    let beta = Infinity;
    for (let i = 0; i < moves.length; i += 1) {
      const val = search(Core.checkersApply(board, moves[i]), 3 - player, maxDepth - 1, alpha, beta);
      if (player === 2) {
        if (val > bestVal) { bestVal = val; bestMove = moves[i]; }
        if (bestVal > alpha) alpha = bestVal;
      } else {
        if (val < bestVal) { bestVal = val; bestMove = moves[i]; }
        if (bestVal < beta) beta = bestVal;
      }
    }
    return bestMove;
  };

  /* ---------- Chess ---------- */

  function chessInBounds(r, c) {
    return r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  function chessSideOf(piece) {
    if (!piece) return '';
    return piece === piece.toUpperCase() ? 'w' : 'b';
  }

  Core.chessInitial = function () {
    const board = Array.from({ length: 8 }, function () { return new Array(8).fill(''); });
    const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
    for (let c = 0; c < 8; c += 1) {
      board[0][c] = back[c];
      board[1][c] = 'p';
      board[6][c] = 'P';
      board[7][c] = back[c].toUpperCase();
    }
    return {
      board: board,
      turn: 'w',
      castling: { wk: true, wq: true, bk: true, bq: true },
      ep: null
    };
  };

  Core.chessClone = function (state) {
    return {
      board: state.board.map(function (row) { return row.slice(); }),
      turn: state.turn,
      castling: {
        wk: Boolean(state.castling.wk),
        wq: Boolean(state.castling.wq),
        bk: Boolean(state.castling.bk),
        bq: Boolean(state.castling.bq)
      },
      ep: state.ep ? [state.ep[0], state.ep[1]] : null
    };
  };

  Core.chessAttacked = function (state, r, c, bySide) {
    if (!chessInBounds(r, c)) return false;
    const b = state.board;
    const pawnRow = bySide === 'w' ? r + 1 : r - 1;
    const pawn = bySide === 'w' ? 'P' : 'p';
    for (let dc = -1; dc <= 1; dc += 2) {
      if (chessInBounds(pawnRow, c + dc) && b[pawnRow][c + dc] === pawn) return true;
    }
    const knight = bySide === 'w' ? 'N' : 'n';
    const jumps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    for (let i = 0; i < jumps.length; i += 1) {
      const nr = r + jumps[i][0];
      const nc = c + jumps[i][1];
      if (chessInBounds(nr, nc) && b[nr][nc] === knight) return true;
    }
    const king = bySide === 'w' ? 'K' : 'k';
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (!dr && !dc) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (chessInBounds(nr, nc) && b[nr][nc] === king) return true;
      }
    }
    const rook = bySide === 'w' ? 'R' : 'r';
    const bishop = bySide === 'w' ? 'B' : 'b';
    const queen = bySide === 'w' ? 'Q' : 'q';
    const rays = [
      [-1, 0, rook, queen], [1, 0, rook, queen], [0, -1, rook, queen], [0, 1, rook, queen],
      [-1, -1, bishop, queen], [-1, 1, bishop, queen], [1, -1, bishop, queen], [1, 1, bishop, queen]
    ];
    for (let i = 0; i < rays.length; i += 1) {
      const dr = rays[i][0];
      const dc = rays[i][1];
      let nr = r + dr;
      let nc = c + dc;
      while (chessInBounds(nr, nc)) {
        const p = b[nr][nc];
        if (p) {
          if (p === rays[i][2] || p === rays[i][3]) return true;
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
    return false;
  };

  function chessFindKing(board, side) {
    const target = side === 'w' ? 'K' : 'k';
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        if (board[r][c] === target) return [r, c];
      }
    }
    return null;
  }

  Core.chessInCheck = function (state, side) {
    const king = chessFindKing(state.board, side);
    if (!king) return false;
    return Core.chessAttacked(state, king[0], king[1], side === 'w' ? 'b' : 'w');
  };

  function chessPseudoMoves(state) {
    const b = state.board;
    const side = state.turn;
    const enemy = side === 'w' ? 'b' : 'w';
    const out = [];
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const piece = b[r][c];
        if (!piece || chessSideOf(piece) !== side) continue;
        const low = piece.toLowerCase();
        const from = [r, c];
        if (low === 'p') {
          const dir = side === 'w' ? -1 : 1;
          const startRow = side === 'w' ? 6 : 1;
          const oneR = r + dir;
          if (chessInBounds(oneR, c) && !b[oneR][c]) {
            out.push({ from: from, to: [oneR, c] });
            if (r === startRow && !b[r + dir * 2][c]) out.push({ from: from, to: [r + dir * 2, c] });
          }
          for (let dc = -1; dc <= 1; dc += 2) {
            const tr = r + dir;
            const tc = c + dc;
            if (!chessInBounds(tr, tc)) continue;
            const target = b[tr][tc];
            if (target && chessSideOf(target) === enemy) {
              out.push({ from: from, to: [tr, tc] });
            } else if (state.ep && state.ep[0] === tr && state.ep[1] === tc && !target) {
              const epPawn = b[r][tc];
              if (epPawn && epPawn.toLowerCase() === 'p' && chessSideOf(epPawn) === enemy) {
                out.push({ from: from, to: [tr, tc], ep: true });
              }
            }
          }
        } else if (low === 'n') {
          const steps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
          for (let i = 0; i < steps.length; i += 1) {
            const nr = r + steps[i][0];
            const nc = c + steps[i][1];
            if (!chessInBounds(nr, nc)) continue;
            const target = b[nr][nc];
            if (!target || chessSideOf(target) === enemy) out.push({ from: from, to: [nr, nc] });
          }
        } else if (low === 'k') {
          for (let dr = -1; dr <= 1; dr += 1) {
            for (let dc = -1; dc <= 1; dc += 1) {
              if (!dr && !dc) continue;
              const nr = r + dr;
              const nc = c + dc;
              if (!chessInBounds(nr, nc)) continue;
              const target = b[nr][nc];
              if (!target || chessSideOf(target) === enemy) out.push({ from: from, to: [nr, nc] });
            }
          }
          const homeRow = side === 'w' ? 7 : 0;
          const rookPiece = side === 'w' ? 'R' : 'r';
          if (r === homeRow && c === 4) {
            const kingSafe = !Core.chessAttacked(state, homeRow, 4, enemy);
            if (state.castling[side + 'k'] && b[homeRow][7] === rookPiece && !b[homeRow][5] && !b[homeRow][6] &&
                kingSafe && !Core.chessAttacked(state, homeRow, 5, enemy) && !Core.chessAttacked(state, homeRow, 6, enemy)) {
              out.push({ from: from, to: [homeRow, 6], castle: 'K' });
            }
            if (state.castling[side + 'q'] && b[homeRow][0] === rookPiece && !b[homeRow][1] && !b[homeRow][2] && !b[homeRow][3] &&
                kingSafe && !Core.chessAttacked(state, homeRow, 3, enemy) && !Core.chessAttacked(state, homeRow, 2, enemy)) {
              out.push({ from: from, to: [homeRow, 2], castle: 'Q' });
            }
          }
        } else {
          let dirs;
          if (low === 'b') dirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
          else if (low === 'r') dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
          else dirs = [[-1, -1], [-1, 1], [1, -1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]];
          for (let i = 0; i < dirs.length; i += 1) {
            let nr = r + dirs[i][0];
            let nc = c + dirs[i][1];
            while (chessInBounds(nr, nc)) {
              const target = b[nr][nc];
              if (!target) {
                out.push({ from: from, to: [nr, nc] });
              } else {
                if (chessSideOf(target) === enemy) out.push({ from: from, to: [nr, nc] });
                break;
              }
              nr += dirs[i][0];
              nc += dirs[i][1];
            }
          }
        }
      }
    }
    return out;
  }

  Core.chessApply = function (state, move) {
    const next = Core.chessClone(state);
    const b = next.board;
    const fr = move.from[0];
    const fc = move.from[1];
    const tr = move.to[0];
    const tc = move.to[1];
    let piece = b[fr][fc];
    const side = chessSideOf(piece);
    b[fr][fc] = '';
    if (move.ep) b[fr][tc] = '';
    if (move.castle === 'K') {
      b[tr][5] = b[tr][7];
      b[tr][7] = '';
    } else if (move.castle === 'Q') {
      b[tr][3] = b[tr][0];
      b[tr][0] = '';
    }
    if (piece === 'P' && tr === 0) piece = 'Q';
    if (piece === 'p' && tr === 7) piece = 'q';
    b[tr][tc] = piece;
    if (piece === 'K') { next.castling.wk = false; next.castling.wq = false; }
    if (piece === 'k') { next.castling.bk = false; next.castling.bq = false; }
    if (fr === 7 && fc === 7) next.castling.wk = false;
    if (fr === 7 && fc === 0) next.castling.wq = false;
    if (fr === 0 && fc === 7) next.castling.bk = false;
    if (fr === 0 && fc === 0) next.castling.bq = false;
    if (tr === 7 && tc === 7) next.castling.wk = false;
    if (tr === 7 && tc === 0) next.castling.wq = false;
    if (tr === 0 && tc === 7) next.castling.bk = false;
    if (tr === 0 && tc === 0) next.castling.bq = false;
    if (piece.toLowerCase() === 'p' && Math.abs(tr - fr) === 2) next.ep = [(fr + tr) / 2, tc];
    else next.ep = null;
    next.turn = side === 'w' ? 'b' : 'w';
    return next;
  };

  Core.chessLegalMoves = function (state) {
    const side = state.turn;
    const pseudo = chessPseudoMoves(state);
    const legal = [];
    for (let i = 0; i < pseudo.length; i += 1) {
      const next = Core.chessApply(state, pseudo[i]);
      if (!Core.chessInCheck(next, side)) legal.push(pseudo[i]);
    }
    return legal;
  };

  Core.chessStatus = function (state) {
    const moves = Core.chessLegalMoves(state);
    const check = Core.chessInCheck(state, state.turn);
    if (!moves.length) return check ? 'checkmate' : 'stalemate';
    return check ? 'check' : 'playing';
  };

  Core.chessBestMove = function (state, depth) {
    const maxDepth = depth === undefined ? 2 : depth;
    const pieceValue = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
    function evaluate(board) {
      let score = 0;
      for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c < 8; c += 1) {
          const p = board[r][c];
          if (!p) continue;
          const low = p.toLowerCase();
          let v = pieceValue[low];
          if (low === 'p') v += (p === 'P' ? (6 - r) : (r - 1)) * 6;
          if (low === 'n' || low === 'b') v += (3 - Math.abs(r - 3.5)) + (3 - Math.abs(c - 3.5));
          if (low === 'k' && r >= 2 && r <= 6 && c >= 2 && c <= 5) v -= 8;
          score += p === p.toUpperCase() ? v : -v;
        }
      }
      return score;
    }
    function search(st, d, alpha, beta) {
      const moves = Core.chessLegalMoves(st);
      if (!moves.length) {
        if (Core.chessInCheck(st, st.turn)) return st.turn === 'w' ? -100000 - d : 100000 + d;
        return 0;
      }
      if (d <= 0) return evaluate(st.board);
      if (st.turn === 'w') {
        let best = -Infinity;
        for (let i = 0; i < moves.length; i += 1) {
          const val = search(Core.chessApply(st, moves[i]), d - 1, alpha, beta);
          if (val > best) best = val;
          if (best > alpha) alpha = best;
          if (alpha >= beta) break;
        }
        return best;
      }
      let best = Infinity;
      for (let i = 0; i < moves.length; i += 1) {
        const val = search(Core.chessApply(st, moves[i]), d - 1, alpha, beta);
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (alpha >= beta) break;
      }
      return best;
    }
    const moves = Core.chessLegalMoves(state);
    if (!moves.length) return null;
    let bestMove = moves[0];
    let bestVal = state.turn === 'w' ? -Infinity : Infinity;
    let alpha = -Infinity;
    let beta = Infinity;
    for (let i = 0; i < moves.length; i += 1) {
      const val = search(Core.chessApply(state, moves[i]), maxDepth - 1, alpha, beta);
      if (state.turn === 'w') {
        if (val > bestVal) { bestVal = val; bestMove = moves[i]; }
        if (bestVal > alpha) alpha = bestVal;
      } else {
        if (val < bestVal) { bestVal = val; bestMove = moves[i]; }
        if (bestVal < beta) beta = bestVal;
      }
    }
    return bestMove;
  };

  /* ---------- Solitaire ---------- */

  Core.solitaireDeck = function (rng) {
    const deck = [];
    ['S', 'H', 'D', 'C'].forEach(function (suit) {
      for (let rank = 1; rank <= 13; rank += 1) {
        deck.push({ suit: suit, rank: rank, faceUp: false });
      }
    });
    return Core.shuffle(deck, rng);
  };

  Core.solitaireDeal = function (rng) {
    const deck = Core.solitaireDeck(rng);
    const tableau = [[], [], [], [], [], [], []];
    let idx = 0;
    for (let col = 0; col < 7; col += 1) {
      for (let k = 0; k <= col; k += 1) {
        const card = deck[idx];
        idx += 1;
        tableau[col].push({ suit: card.suit, rank: card.rank, faceUp: k === col });
      }
    }
    const stock = deck.slice(idx).map(function (card) {
      return { suit: card.suit, rank: card.rank, faceUp: false };
    });
    return {
      tableau: tableau,
      stock: stock,
      waste: [],
      foundations: { S: [], H: [], D: [], C: [] }
    };
  };

  Core.solitaireColor = function (suit) {
    return suit === 'H' || suit === 'D' ? 'red' : 'black';
  };

  Core.solitaireCanTableau = function (card, onto) {
    if (!card || !card.faceUp) return false;
    if (!onto) return card.rank === 13;
    return Boolean(onto.faceUp) && card.rank === onto.rank - 1 &&
      Core.solitaireColor(card.suit) !== Core.solitaireColor(onto.suit);
  };

  Core.solitaireCanFoundation = function (card, pile) {
    if (!card || !card.faceUp) return false;
    const target = pile || [];
    if (!target.length) return card.rank === 1;
    const top = target[target.length - 1];
    return top.suit === card.suit && card.rank === top.rank + 1;
  };

  Core.solitaireIsWon = function (state) {
    let total = 0;
    Object.keys(state.foundations).forEach(function (suit) {
      total += state.foundations[suit].length;
    });
    return total === 52;
  };

  /* ---------- Bubble Shooter ---------- */

  Core.bubbleCluster = function (grid, row, col) {
    if (!grid[row] || !grid[row][col]) return [];
    const rows = grid.length;
    const cols = grid[0] ? grid[0].length : 0;
    const color = grid[row][col];
    const seen = {};
    const out = [];
    const queue = [[row, col]];
    seen[row + ',' + col] = true;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (queue.length) {
      const cur = queue.shift();
      out.push({ r: cur[0], c: cur[1] });
      for (let i = 0; i < dirs.length; i += 1) {
        const nr = cur[0] + dirs[i][0];
        const nc = cur[1] + dirs[i][1];
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        const key = nr + ',' + nc;
        if (seen[key] || grid[nr][nc] !== color) continue;
        seen[key] = true;
        queue.push([nr, nc]);
      }
    }
    return out;
  };

  Core.bubbleFloaters = function (grid) {
    const rows = grid.length;
    const cols = grid[0] ? grid[0].length : 0;
    const connected = {};
    const queue = [];
    for (let c = 0; c < cols; c += 1) {
      if (grid[0][c]) {
        connected['0,' + c] = true;
        queue.push([0, c]);
      }
    }
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (queue.length) {
      const cur = queue.shift();
      for (let i = 0; i < dirs.length; i += 1) {
        const nr = cur[0] + dirs[i][0];
        const nc = cur[1] + dirs[i][1];
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || !grid[nr][nc]) continue;
        const key = nr + ',' + nc;
        if (connected[key]) continue;
        connected[key] = true;
        queue.push([nr, nc]);
      }
    }
    const out = [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (grid[r][c] && !connected[r + ',' + c]) out.push({ r: r, c: c });
      }
    }
    return out;
  };

  /* Export for browsers and for optional CommonJS test runners. */
  global.ArcadeCore = Core;
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
})(typeof window !== 'undefined' ? window : globalThis);
