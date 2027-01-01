/* Offgrid Arcade — game implementations. Every game is self-contained and returns a cleanup fn. */
(function (global) {
  'use strict';

  const Core = global.ArcadeCore;
  const Games = {};
  const W = 960;
  const H = 640;
  const TAU = Math.PI * 2;
  const DISPLAY = 'Bahnschrift, "Segoe UI", Arial, sans-serif';
  const MONO = 'Consolas, "Courier New", monospace';

  function register(id, factory) {
    Games[id] = factory;
  }

  /* ---------- Shared helpers ---------- */

  function rr(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function fillRR(ctx, x, y, w, h, r, color) {
    rr(ctx, x, y, w, h, r);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function strokeRR(ctx, x, y, w, h, r, color, width) {
    rr(ctx, x, y, w, h, r);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function startLoop(update) {
    let raf = 0;
    let last = 0;
    let stopped = false;
    function frame(now) {
      if (stopped) return;
      if (!last) last = now;
      const dt = Math.min(0.04, Math.max(0, (now - last) / 1000));
      last = now;
      update(dt);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return function stop() {
      stopped = true;
      cancelAnimationFrame(raf);
    };
  }

  function bindKeys(opts) {
    const pressed = new Set();
    const keys = opts.keys || [];
    function down(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      const tag = target && target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (keys.indexOf(k) === -1) return;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target && target.isContentEditable)) return;
      if ((tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') && (k === ' ' || k === 'enter')) return;
      if (target && target.closest && target.closest('.game-overlay')) {
        if (k === ' ' || k === 'enter') return;
      }
      e.preventDefault();
      const already = pressed.has(k);
      pressed.add(k);
      if (opts.onDown) opts.onDown(k, e, already);
    }
    function up(e) {
      const k = e.key.toLowerCase();
      pressed.delete(k);
      if (opts.onUp) opts.onUp(k, e);
    }
    function blur() {
      pressed.clear();
    }
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return {
      pressed: pressed,
      destroy: function () {
        window.removeEventListener('keydown', down);
        window.removeEventListener('keyup', up);
        window.removeEventListener('blur', blur);
      }
    };
  }

  function makeCanvas(root, label) {
    root.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', label);
    root.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    return { canvas: canvas, ctx: ctx };
  }

  function domGame(root) {
    root.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'dom-game';
    root.appendChild(wrap);
    return wrap;
  }

  function clearOverlay(root) {
    const nodes = root.querySelectorAll('.game-overlay');
    for (let i = 0; i < nodes.length; i += 1) nodes[i].remove();
  }

  function focusRoot(root) {
    const target = root.querySelector('canvas') || root;
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
    }
  }

  function showOverlay(root, opts) {
    clearOverlay(root);
    const overlay = document.createElement('div');
    overlay.className = 'game-overlay';
    const title = document.createElement('h3');
    title.textContent = opts.title || 'Game over';
    overlay.appendChild(title);
    if (opts.text) {
      const p = document.createElement('p');
      p.textContent = opts.text;
      overlay.appendChild(p);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-primary overlay-btn';
    btn.textContent = opts.button || 'Play again';
    btn.addEventListener('click', function () {
      if (opts.onButton) opts.onButton();
      requestAnimationFrame(function () { focusRoot(root); });
    });
    overlay.appendChild(btn);
    root.appendChild(overlay);
    try { btn.focus({ preventScroll: true }); } catch (err) { try { btn.focus(); } catch (e2) { /* ignore */ } }
    return overlay;
  }

  function canvasPoint(canvas, e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width * W,
      y: (e.clientY - rect.top) / rect.height * H
    };
  }

  function burst(particles, x, y, color, count, speed) {
    const base = speed || 170;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * TAU;
      const sp = base * (0.35 + Math.random() * 0.75);
      const life = 0.35 + Math.random() * 0.4;
      particles.push({
        x: x, y: y,
        vx: Math.cos(angle) * sp,
        vy: Math.sin(angle) * sp,
        life: life, max: life,
        size: 2 + Math.random() * 3.5,
        color: color
      });
    }
  }

  function updateParticles(particles, dt, gravity) {
    const g = gravity === undefined ? 220 : gravity;
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  function drawParticles(ctx, particles) {
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawStat(ctx, x, y, label, value, alignRight) {
    ctx.save();
    rr(ctx, x, y, 156, 56, 16);
    ctx.fillStyle = 'rgba(4, 8, 12, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = alignRight ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.font = '700 11px ' + MONO;
    ctx.fillText(label, alignRight ? x + 138 : x + 18, y + 18);
    ctx.fillStyle = '#f4f6f1';
    ctx.font = '800 25px ' + DISPLAY;
    ctx.fillText(String(value), alignRight ? x + 138 : x + 18, y + 39);
    ctx.restore();
  }

  function circleRectHit(cx, cy, r, rx, ry, rw, rh) {
    const nx = Math.max(rx, Math.min(cx, rx + rw));
    const ny = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - nx;
    const dy = cy - ny;
    return dx * dx + dy * dy <= r * r;
  }

  /* ==========================================================================
     2048
     ========================================================================== */

  register('merge2048', function (root, api) {
    const wrap = domGame(root);
    wrap.innerHTML = '<div class="g2048">' +
      '<div class="g2048-top">' +
        '<div><div class="g2048-name">2048</div><div class="g2048-sub">Join tiles. Reach <b>2048</b>.</div></div>' +
        '<div class="g2048-scores">' +
          '<div class="score-box"><span>Score</span><strong data-role="score">0</strong></div>' +
          '<div class="score-box"><span>Best</span><strong data-role="best">0</strong></div>' +
        '</div>' +
      '</div>' +
      '<div class="g2048-board" role="grid" aria-label="2048 board"></div>' +
      '<p class="g2048-help">Use <kbd>←</kbd><kbd>↑</kbd><kbd>→</kbd><kbd>↓</kbd> or swipe to move.</p>' +
    '</div>';
    const game = wrap.firstElementChild;
    const boardEl = game.querySelector('.g2048-board');
    const scoreEl = game.querySelector('[data-role="score"]');
    const bestEl = game.querySelector('[data-role="best"]');

    const cells = [];
    for (let i = 0; i < 16; i += 1) {
      const cell = document.createElement('div');
      cell.className = 'g2048-cell';
      cell.dataset.v = '0';
      boardEl.appendChild(cell);
      cells.push(cell);
    }

    let board = Core.emptyBoard(4);
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let finished = false;
    let won = false;
    let paused = false;

    function syncScores() {
      scoreEl.textContent = String(score);
      bestEl.textContent = String(best);
    }

    function render() {
      for (let i = 0; i < 16; i += 1) {
        const value = board[Math.floor(i / 4)][i % 4];
        cells[i].dataset.v = value > 4096 ? 'big' : String(value);
        cells[i].textContent = value ? String(value) : '';
      }
    }

    function maxTile() {
      let top = 0;
      for (let r = 0; r < 4; r += 1) {
        for (let c = 0; c < 4; c += 1) top = Math.max(top, board[r][c]);
      }
      return top;
    }

    function finish() {
      finished = true;
      api.submitScore(score);
      showOverlay(root, {
        title: 'No moves left',
        text: 'You scored ' + score + ' point' + (score === 1 ? '' : 's') + '.',
        button: 'Play again',
        onButton: reset
      });
    }

    function reset() {
      clearOverlay(root);
      board = Core.emptyBoard(4);
      Core.spawnTile(board);
      Core.spawnTile(board);
      score = 0;
      finished = false;
      won = false;
      paused = false;
      render();
      syncScores();
    }

    function move(dir) {
      if (finished || paused) return;
      const res = Core.move2048(board, dir);
      if (!res.moved) return;
      board = res.board;
      score += res.gained;
      Core.spawnTile(board);
      render();
      if (score > best) {
        best = score;
        api.submitScore(score);
      }
      syncScores();
      if (!won && maxTile() >= 2048) {
        won = true;
        paused = true;
        showOverlay(root, {
          title: 'You made 2048!',
          text: 'Keep going for a bigger tile, or start fresh from the Restart button.',
          button: 'Keep going',
          onButton: function () {
            clearOverlay(root);
            paused = false;
            if (Core.has2048Moves(board)) focusRoot(root);
            else finish();
          }
        });
        return;
      }
      if (!Core.has2048Moves(board)) finish();
    }

    const keyMap = { arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
    const keys = bindKeys({
      keys: ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's'],
      onDown: function (k, e, already) {
        if (already) return;
        if (keyMap[k]) move(keyMap[k]);
      }
    });

    let swipe = null;
    function onPointerDown(e) {
      swipe = { x: e.clientX, y: e.clientY, id: e.pointerId };
      if (boardEl.setPointerCapture) {
        try { boardEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
    }
    function onPointerUp(e) {
      if (!swipe || swipe.id !== e.pointerId) return;
      const dx = e.clientX - swipe.x;
      const dy = e.clientY - swipe.y;
      swipe = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 'right' : 'left');
      else move(dy > 0 ? 'down' : 'up');
    }
    function onPointerCancel() { swipe = null; }

    boardEl.addEventListener('pointerdown', onPointerDown);
    boardEl.addEventListener('pointerup', onPointerUp);
    boardEl.addEventListener('pointercancel', onPointerCancel);

    reset();

    return function destroy() {
      keys.destroy();
      boardEl.removeEventListener('pointerdown', onPointerDown);
      boardEl.removeEventListener('pointerup', onPointerUp);
      boardEl.removeEventListener('pointercancel', onPointerCancel);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Snake
     ========================================================================== */

  register('snake', function (root, api) {
    const made = makeCanvas(root, 'Snake. Use arrow keys or W A S D to steer, or swipe on the board.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const COLS = 24;
    const ROWS = 16;
    const CELL = 40;

    let snake = [];
    let dir = 'right';
    let nextDir = 'right';
    let food = null;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let alive = true;
    let tickMs = 120;
    let acc = 0;
    let clock = 0;
    let particles = [];

    function reset() {
      clearOverlay(root);
      snake = [{ x: 7, y: 8 }, { x: 6, y: 8 }, { x: 5, y: 8 }, { x: 4, y: 8 }];
      dir = 'right';
      nextDir = 'right';
      food = Core.placeFood(snake, COLS, ROWS);
      score = 0;
      alive = true;
      tickMs = 120;
      acc = 0;
      particles = [];
      draw(clock);
    }

    function steer(candidate) {
      if (!alive || !candidate) return;
      if (candidate === nextDir || candidate === dir || Core.isOpposite(candidate, dir)) return;
      nextDir = candidate;
    }

    function step() {
      dir = nextDir;
      const oldFood = food;
      const res = Core.stepSnake({ snake: snake, dir: dir, food: food, cols: COLS, rows: ROWS });
      if (res.event === 'dead') {
        alive = false;
        burst(particles, snake[0].x * CELL + CELL / 2, snake[0].y * CELL + CELL / 2, '#d4ff3f', 18, 220);
        api.submitScore(score);
        showOverlay(root, {
          title: 'Game over',
          text: 'You scored ' + score + ' points with a snake ' + snake.length + ' segments long.',
          button: 'Play again',
          onButton: reset
        });
        return;
      }
      snake = res.state.snake;
      food = res.state.food;
      if (res.event === 'eat' || res.event === 'win') {
        score += 10;
        tickMs = Math.max(64, 120 - Math.floor(score / 40) * 6);
        if (oldFood) burst(particles, oldFood.x * CELL + CELL / 2, oldFood.y * CELL + CELL / 2, '#ff6b6b', 12, 150);
        if (api.submitScore(score) || score > best) best = Math.max(best, score);
      }
      if (res.event === 'win') {
        alive = false;
        showOverlay(root, {
          title: 'Perfect run!',
          text: 'You filled the entire board for ' + score + ' points.',
          button: 'Play again',
          onButton: reset
        });
      }
    }

    const keyMap = { arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down', arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right' };
    const keys = bindKeys({
      keys: ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'],
      onDown: function (k) { steer(keyMap[k]); }
    });

    function update(dt) {
      clock += dt;
      if (alive) {
        acc += dt * 1000;
        while (acc >= tickMs && alive) {
          acc -= tickMs;
          step();
        }
      }
      updateParticles(particles, dt, 120);
    }

    function draw() {
      ctx.fillStyle = '#06110e';
      ctx.fillRect(0, 0, W, H);
      const glow = ctx.createRadialGradient(W * 0.5, H * 0.55, 40, W * 0.5, H * 0.55, 560);
      glow.addColorStop(0, 'rgba(32, 140, 96, 0.22)');
      glow.addColorStop(1, 'rgba(6, 17, 14, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(190, 255, 210, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = CELL; x < W; x += CELL) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
      for (let y = CELL; y < H; y += CELL) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
      ctx.stroke();

      if (food) {
        const fx = food.x * CELL + CELL / 2;
        const fy = food.y * CELL + CELL / 2;
        const pulse = 1 + Math.sin(clock * 5) * 0.06;
        ctx.save();
        ctx.shadowColor = '#ff5a4f';
        ctx.shadowBlur = 22;
        ctx.fillStyle = '#ff5a4f';
        ctx.beginPath();
        ctx.arc(fx, fy, 13 * pulse, 0, TAU);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
        ctx.beginPath();
        ctx.arc(fx - 4, fy - 5, 4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#b7ff4a';
        ctx.beginPath();
        ctx.ellipse(fx + 6, fy - 17, 8, 4, -0.55, 0, TAU);
        ctx.fill();
      }

      for (let i = snake.length - 1; i >= 0; i -= 1) {
        const seg = snake[i];
        const t = snake.length > 1 ? i / (snake.length - 1) : 0;
        const pad = i === 0 ? 2.5 : 4;
        ctx.save();
        if (i === 0) {
          ctx.shadowColor = 'rgba(212, 255, 63, 0.65)';
          ctx.shadowBlur = 20;
        }
        ctx.fillStyle = 'hsl(' + (92 - t * 46) + ', 86%, ' + (62 - t * 26) + '%)';
        rr(ctx, seg.x * CELL + pad, seg.y * CELL + pad, CELL - pad * 2, CELL - pad * 2, i === 0 ? 13 : 11);
        ctx.fill();
        ctx.restore();
        if (i === 0) {
          const d = Core.DIRS[dir] || Core.DIRS.right;
          const cx = seg.x * CELL + CELL / 2;
          const cy = seg.y * CELL + CELL / 2;
          const px = -d.y;
          const py = d.x;
          ctx.fillStyle = '#06110e';
          for (let s = -1; s <= 1; s += 2) {
            ctx.beginPath();
            ctx.arc(cx + d.x * 8 + px * 7 * s, cy + d.y * 8 + py * 7 * s, 3.4, 0, TAU);
            ctx.fill();
          }
        }
      }

      drawParticles(ctx, particles);
      drawStat(ctx, 22, 20, 'SCORE', score, false);
      drawStat(ctx, W - 178, 20, 'BEST', best, true);
    }

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });

    let swipe = null;
    function onPointerDown(e) {
      swipe = { x: e.clientX, y: e.clientY, id: e.pointerId };
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
    }
    function onPointerUp(e) {
      if (!swipe || swipe.id !== e.pointerId) return;
      const dx = e.clientX - swipe.x;
      const dy = e.clientY - swipe.y;
      swipe = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
      if (Math.abs(dx) > Math.abs(dy)) steer(dx > 0 ? 'right' : 'left');
      else steer(dy > 0 ? 'down' : 'up');
    }
    function onPointerCancel() { swipe = null; }
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);

    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Brick Breaker
     ========================================================================== */

  register('breakout', function (root, api) {
    const made = makeCanvas(root, 'Brick Breaker. Move with the mouse, touch, or arrow keys. Press Space or click to launch.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const PADDLE_Y = 588;
    const PADDLE_W = 152;
    const PADDLE_H = 16;
    const BALL_R = 10;
    const TOP_WALL = 72;
    const ROWS = 5;
    const COLS = 10;
    const BRICK_H = 26;
    const BRICK_GAP = 9;
    const BRICK_W = 76;
    const PAD_X = (W - (COLS * BRICK_W + (COLS - 1) * BRICK_GAP)) / 2;
    const BRICK_TOP = 94;
    const ROW_COLORS = ['#ff6b6b', '#ffb84a', '#d4ff3f', '#4de3ff', '#a78bfa'];

    let paddleX = W / 2;
    let pointerTarget = null;
    let ball = { x: W / 2, y: PADDLE_Y - BALL_R - 2, vx: 0, vy: 0, r: BALL_R };
    let bricks = [];
    let bricksLeft = 0;
    let lives = 3;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let attached = true;
    let running = true;
    let clock = 0;
    let flash = 0;
    let particles = [];

    function buildBricks() {
      bricks = [];
      for (let r = 0; r < ROWS; r += 1) {
        for (let c = 0; c < COLS; c += 1) {
          bricks.push({
            x: PAD_X + c * (BRICK_W + BRICK_GAP),
            y: BRICK_TOP + r * (BRICK_H + BRICK_GAP),
            w: BRICK_W, h: BRICK_H, row: r, alive: true
          });
        }
      }
      bricksLeft = bricks.length;
    }

    function reset() {
      clearOverlay(root);
      buildBricks();
      paddleX = W / 2;
      pointerTarget = null;
      ball = { x: W / 2, y: PADDLE_Y - BALL_R - 2, vx: 0, vy: 0, r: BALL_R };
      lives = 3;
      score = 0;
      attached = true;
      running = true;
      flash = 0;
      particles = [];
    }

    function launch() {
      if (!running || !attached) return;
      attached = false;
      const angle = (Math.random() - 0.5) * 0.56;
      const speed = 470;
      ball.vx = Math.sin(angle) * speed;
      ball.vy = -Math.cos(angle) * speed;
    }

    function loseLife() {
      lives -= 1;
      burst(particles, ball.x, Math.min(H - 8, ball.y), '#4de3ff', 14, 200);
      if (lives <= 0) {
        running = false;
        api.submitScore(score);
        showOverlay(root, {
          title: 'Game over',
          text: 'You scored ' + score + ' points and left ' + bricksLeft + ' brick' + (bricksLeft === 1 ? '' : 's') + '.',
          button: 'Play again',
          onButton: reset
        });
        return;
      }
      attached = true;
      ball.vx = 0;
      ball.vy = 0;
      flash = 0.35;
    }

    function stepBall(h) {
      const prevX = ball.x;
      const prevY = ball.y;
      ball.x += ball.vx * h;
      ball.y += ball.vy * h;

      if (ball.x - ball.r < 0) { ball.x = ball.r; ball.vx = Math.abs(ball.vx); }
      if (ball.x + ball.r > W) { ball.x = W - ball.r; ball.vx = -Math.abs(ball.vx); }
      if (ball.y - ball.r < TOP_WALL) { ball.y = TOP_WALL + ball.r; ball.vy = Math.abs(ball.vy); }
      if (ball.y + ball.r > H) { loseLife(); return; }

      if (ball.vy > 0 && ball.y + ball.r >= PADDLE_Y && ball.y - ball.r <= PADDLE_Y + PADDLE_H &&
          Math.abs(ball.x - paddleX) <= PADDLE_W / 2 + ball.r) {
        const hit = Core.clamp((ball.x - paddleX) / (PADDLE_W / 2), -1, 1);
        const speed = Math.min(680, Math.hypot(ball.vx, ball.vy) + 10);
        const angle = hit * 1.02;
        ball.vx = Math.sin(angle) * speed;
        ball.vy = -Math.cos(angle) * speed;
        ball.y = PADDLE_Y - ball.r - 0.5;
        burst(particles, ball.x, PADDLE_Y, '#4de3ff', 4, 90);
      }

      for (let i = 0; i < bricks.length; i += 1) {
        const b = bricks[i];
        if (!b.alive) continue;
        if (!circleRectHit(ball.x, ball.y, ball.r, b.x, b.y, b.w, b.h)) continue;
        b.alive = false;
        bricksLeft -= 1;
        score += 10;
        if (score > best) best = score;
        api.submitScore(score);
        burst(particles, b.x + b.w / 2, b.y + b.h / 2, ROW_COLORS[b.row], 10, 170);
        if (prevY - ball.r >= b.y + b.h) ball.vy = Math.abs(ball.vy);
        else if (prevY + ball.r <= b.y) ball.vy = -Math.abs(ball.vy);
        else if (prevX + ball.r <= b.x) ball.vx = -Math.abs(ball.vx);
        else if (prevX - ball.r >= b.x + b.w) ball.vx = Math.abs(ball.vx);
        else { ball.vx *= -1; ball.vy *= -1; }
        if (bricksLeft <= 0) {
          running = false;
          api.submitScore(score);
          showOverlay(root, {
            title: 'Board cleared!',
            text: 'Clean sweep with ' + lives + ' ' + (lives === 1 ? 'life' : 'lives') + ' to spare. Score: ' + score + '.',
            button: 'Play again',
            onButton: reset
          });
        }
        break;
      }
    }

    function update(dt) {
      clock += dt;
      flash = Math.max(0, flash - dt);
      if (running) {
        const left = keys.pressed.has('arrowleft') || keys.pressed.has('a');
        const right = keys.pressed.has('arrowright') || keys.pressed.has('d');
        if (left || right) {
          pointerTarget = null;
          if (left) paddleX -= 760 * dt;
          if (right) paddleX += 760 * dt;
        }
        if (pointerTarget !== null) paddleX += (pointerTarget - paddleX) * Math.min(1, dt * 24);
        paddleX = Core.clamp(paddleX, PADDLE_W / 2, W - PADDLE_W / 2);
        if (attached) {
          ball.x = paddleX;
          ball.y = PADDLE_Y - ball.r - 2;
        } else {
          const speed = Math.hypot(ball.vx, ball.vy);
          const steps = Math.max(1, Math.ceil(speed * dt / 7));
          for (let s = 0; s < steps && running && !attached; s += 1) stepBall(dt / steps);
        }
      }
      updateParticles(particles, dt, 260);
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#070c1c');
      bg.addColorStop(1, '#111c42');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      const halo = ctx.createRadialGradient(W / 2, 0, 20, W / 2, 0, 520);
      halo.addColorStop(0, 'rgba(77, 227, 255, 0.16)');
      halo.addColorStop(1, 'rgba(77, 227, 255, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(125, 211, 252, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 48; x < W; x += 48) { ctx.moveTo(x + 0.5, TOP_WALL); ctx.lineTo(x + 0.5, H); }
      for (let y = TOP_WALL + 24; y < H; y += 48) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(0, TOP_WALL - 2, W, 2);

      for (let i = 0; i < bricks.length; i += 1) {
        const b = bricks[i];
        if (!b.alive) continue;
        ctx.save();
        ctx.shadowColor = ROW_COLORS[b.row];
        ctx.shadowBlur = 10;
        fillRR(ctx, b.x, b.y, b.w, b.h, 7, ROW_COLORS[b.row]);
        ctx.restore();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        rr(ctx, b.x + 5, b.y + 4, b.w - 10, 4, 2);
        ctx.fill();
      }

      ctx.save();
      ctx.shadowColor = 'rgba(77, 227, 255, 0.85)';
      ctx.shadowBlur = 20;
      const pg = ctx.createLinearGradient(paddleX - PADDLE_W / 2, 0, paddleX + PADDLE_W / 2, 0);
      pg.addColorStop(0, '#2dd4bf');
      pg.addColorStop(0.5, '#7ef1ff');
      pg.addColorStop(1, '#4de3ff');
      fillRR(ctx, paddleX - PADDLE_W / 2, PADDLE_Y, PADDLE_W, PADDLE_H, 8, pg);
      ctx.restore();
      fillRR(ctx, paddleX - PADDLE_W / 2 + 14, PADDLE_Y + 3, PADDLE_W - 44, 4, 2, 'rgba(255, 255, 255, 0.42)');

      ctx.save();
      ctx.shadowColor = '#ffe066';
      ctx.shadowBlur = 22;
      ctx.fillStyle = '#ffe066';
      if (!attached) {
        ctx.globalAlpha = 0.2;
        ctx.beginPath(); ctx.arc(ball.x - ball.vx * 0.018, ball.y - ball.vy * 0.018, ball.r, 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.4;
        ctx.beginPath(); ctx.arc(ball.x - ball.vx * 0.009, ball.y - ball.vy * 0.009, ball.r, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = '#fff4c2';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, TAU);
      ctx.fill();
      ctx.restore();
      if (!attached) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.beginPath();
        ctx.arc(ball.x - 3, ball.y - 3, 3, 0, TAU);
        ctx.fill();
      }

      drawParticles(ctx, particles);

      if (flash > 0) {
        ctx.fillStyle = 'rgba(255, 90, 79, ' + (flash * 0.45) + ')';
        ctx.fillRect(0, 0, W, H);
      }

      ctx.save();
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.font = '700 11px ' + MONO;
      ctx.fillText('SCORE', 34, 22);
      ctx.fillText('BEST', 176, 22);
      ctx.fillStyle = '#f4f6f1';
      ctx.font = '800 27px ' + DISPLAY;
      ctx.fillText(String(score), 34, 46);
      ctx.fillText(String(best), 176, 46);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.font = '700 11px ' + MONO;
      ctx.textAlign = 'right';
      ctx.fillText('LIVES', W - 34, 22);
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(W - 46 - i * 26, 46, 7, 0, TAU);
        ctx.fillStyle = i < lives ? '#4de3ff' : 'rgba(255, 255, 255, 0.14)';
        ctx.fill();
      }
      ctx.restore();

      if (attached && running) {
        const alpha = 0.62 + Math.sin(clock * 4) * 0.25;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(212, 255, 63, ' + alpha + ')';
        ctx.font = '700 13px ' + MONO;
        ctx.fillText('CLICK OR PRESS SPACE TO LAUNCH', W / 2, H - 22);
        ctx.restore();
      }
    }

    const keys = bindKeys({
      keys: ['arrowleft', 'arrowright', 'a', 'd', ' ', 'spacebar'],
      onDown: function (k, e) {
        if (k === ' ' || k === 'spacebar') {
          if (!e.repeat) launch();
        }
      }
    });

    function onPointerMove(e) {
      pointerTarget = Core.clamp(canvasPoint(canvas, e).x, PADDLE_W / 2, W - PADDLE_W / 2);
    }
    function onPointerDown(e) {
      e.preventDefault();
      pointerTarget = Core.clamp(canvasPoint(canvas, e).x, PADDLE_W / 2, W - PADDLE_W / 2);
      launch();
    }
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });

    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Flappy Dash
     ========================================================================== */

  register('flappy', function (root, api) {
    const made = makeCanvas(root, 'Flappy Dash. Click, tap, or press Space to flap through the gaps.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const GROUND = 580;
    const PIPE_W = 84;
    const GAP = 176;
    const SPACING = 322;
    const SPEED = 218;
    const GRAVITY = 1500;
    const FLAP = -486;

    let bird = { x: 226, y: 300, vy: 0, rot: 0 };
    let pipes = [];
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let started = false;
    let alive = true;
    let flaps = 0;
    let clock = 0;
    const clouds = [
      { x: 70, y: 96, s: 1.0, sp: 9 }, { x: 350, y: 60, s: 0.7, sp: 6 },
      { x: 600, y: 120, s: 1.2, sp: 11 }, { x: 850, y: 70, s: 0.8, sp: 7 }
    ];

    function reset() {
      clearOverlay(root);
      bird = { x: 226, y: 300, vy: 0, rot: 0 };
      pipes = [{ x: 930, gapY: 306, passed: false }];
      score = 0;
      started = false;
      alive = true;
      flaps = 0;
    }

    function flap() {
      if (!alive) return;
      started = true;
      flaps += 1;
      bird.vy = FLAP;
    }

    function die() {
      if (!alive) return;
      alive = false;
      api.submitScore(score);
      let title = 'Ouch!';
      if (score >= 12) title = 'Sky legend!';
      else if (score >= 5) title = 'Nice flying!';
      showOverlay(root, {
        title: title,
        text: 'You cleared ' + score + ' pipe' + (score === 1 ? '' : 's') + '. Best: ' + best + '.',
        button: 'Try again',
        onButton: reset
      });
    }

    function update(dt) {
      clock += dt;
      if (!alive) return;
      if (!started) {
        bird.y = 300 + Math.sin(clock * 3.2) * 9;
        bird.rot = -0.12;
        return;
      }
      bird.vy = Math.min(840, bird.vy + GRAVITY * dt);
      bird.y += bird.vy * dt;
      bird.rot += (Core.clamp(bird.vy / 640, -0.5, 1.12) - bird.rot) * Math.min(1, dt * 12);
      if (bird.y - 18 < 0) { bird.y = 18; bird.vy = 0; }

      for (let i = pipes.length - 1; i >= 0; i -= 1) {
        const p = pipes[i];
        p.x -= SPEED * dt;
        if (!p.passed && p.x + PIPE_W < bird.x - 2) {
          p.passed = true;
          score += 1;
          if (score > best) best = score;
          api.submitScore(score);
        }
        if (p.x + PIPE_W < -20) pipes.splice(i, 1);
      }
      const last = pipes[pipes.length - 1];
      if (last && last.x < W - SPACING) {
        pipes.push({ x: last.x + SPACING, gapY: 166 + Math.random() * 236, passed: false });
      }

      if (bird.y + 15 >= GROUND) {
        bird.y = GROUND - 15;
        die();
        return;
      }
      for (let i = 0; i < pipes.length; i += 1) {
        const p = pipes[i];
        const topH = p.gapY - GAP / 2;
        const bottomY = p.gapY + GAP / 2;
        if (circleRectHit(bird.x, bird.y, 14, p.x, -40, PIPE_W, topH + 40) ||
            circleRectHit(bird.x, bird.y, 14, p.x, bottomY, PIPE_W, GROUND - bottomY)) {
          die();
          return;
        }
      }
    }

    function drawCloud(x, y, s, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(x, y, 44 * s, 16 * s, 0, 0, TAU);
      ctx.ellipse(x + 28 * s, y - 9 * s, 28 * s, 14 * s, 0, 0, TAU);
      ctx.ellipse(x - 26 * s, y - 4 * s, 22 * s, 11 * s, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function drawPipe(p) {
      const topH = p.gapY - GAP / 2;
      const bottomY = p.gapY + GAP / 2;
      const grad = ctx.createLinearGradient(p.x, 0, p.x + PIPE_W, 0);
      grad.addColorStop(0, '#4bd96c');
      grad.addColorStop(0.45, '#28ae52');
      grad.addColorStop(1, '#137a36');
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
      fillRR(ctx, p.x + 8, -10, PIPE_W, topH + 10, 8, 'rgba(0, 0, 0, 0.16)');
      fillRR(ctx, p.x + 8, bottomY, PIPE_W, GROUND - bottomY, 8, 'rgba(0, 0, 0, 0.14)');
      ctx.fillStyle = grad;
      rr(ctx, p.x, -30, PIPE_W, topH + 30, 8); ctx.fill();
      rr(ctx, p.x, bottomY, PIPE_W, GROUND - bottomY, 8); ctx.fill();
      ctx.fillStyle = '#f2b84b';
      fillRR(ctx, p.x - 6, topH - 28, PIPE_W + 12, 28, 8, '#f2b84b');
      fillRR(ctx, p.x - 6, bottomY, PIPE_W + 12, 28, 8, '#f2b84b');
      ctx.fillStyle = grad;
      fillRR(ctx, p.x - 4, topH - 25, PIPE_W + 8, 21, 6, grad);
      fillRR(ctx, p.x - 4, bottomY + 3, PIPE_W + 8, 21, 6, grad);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      fillRR(ctx, p.x + 11, -20, 10, topH + 8, 5, 'rgba(255, 255, 255, 0.26)');
      fillRR(ctx, p.x + 11, bottomY + 10, 10, GROUND - bottomY - 18, 5, 'rgba(255, 255, 255, 0.24)');
      ctx.restore();
    }

    function drawBird() {
      ctx.save();
      ctx.translate(bird.x, bird.y);
      ctx.rotate(bird.rot);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.ellipse(0, 2, 24, 21, 0, 0, TAU);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#d29200';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath();
      ctx.ellipse(1, 9, 14, 8, -0.15, 0, TAU);
      ctx.fill();
      const wingShift = alive && started ? Math.sin(clock * 22) * 3 : 0;
      ctx.save();
      ctx.translate(-3, 6 + wingShift);
      ctx.rotate(-0.35 + wingShift * 0.05);
      ctx.fillStyle = '#fff7d6';
      ctx.beginPath();
      ctx.ellipse(-4, 0, 12, 7, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#d29200';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(10, -8, 9, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#151515';
      ctx.beginPath();
      ctx.arc(13, -8, 4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(14.4, -9.6, 1.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ff7a3d';
      ctx.beginPath();
      ctx.moveTo(19, 0); ctx.lineTo(39, 6); ctx.lineTo(19, 11);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#c9541c';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 130, 100, 0.65)';
      ctx.beginPath();
      ctx.arc(1, 12, 4.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function draw() {
      const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
      sky.addColorStop(0, '#2f9fe0');
      sky.addColorStop(0.68, '#8fe3ff');
      sky.addColorStop(1, '#d4f6ff');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = '#fff7c2';
      ctx.beginPath(); ctx.arc(790, 116, 70, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fffbe2';
      ctx.beginPath(); ctx.arc(790, 116, 46, 0, TAU); ctx.fill();
      ctx.restore();

      for (let i = 0; i < clouds.length; i += 1) {
        const c = clouds[i];
        const x = ((c.x + clock * c.sp) % (W + 180)) - 90;
        drawCloud(x, c.y, c.s, 0.52);
      }

      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#1a6f57';
      ctx.beginPath();
      ctx.moveTo(0, 548);
      for (let i = 0; i <= 12; i += 1) {
        const x = i * 80;
        const y = 548 - [34, 58, 26, 70, 40, 62, 30, 52, 76, 36, 56, 28, 46][i];
        ctx.lineTo(x, y);
        ctx.lineTo(x + 40, 548);
      }
      ctx.lineTo(W, 548);
      ctx.lineTo(W, GROUND);
      ctx.lineTo(0, GROUND);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      for (let i = 0; i < pipes.length; i += 1) drawPipe(pipes[i]);
      drawBird();

      ctx.fillStyle = '#173a2a';
      ctx.fillRect(0, GROUND, W, H - GROUND);
      ctx.fillStyle = '#74df6d';
      ctx.fillRect(0, GROUND, W, 10);
      ctx.fillStyle = '#4fbe5a';
      ctx.fillRect(0, GROUND + 10, W, 4);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      const off = (clock * SPEED) % 70;
      for (let x = -70 + off; x < W + 70; x += 70) {
        ctx.moveTo(x, GROUND + 26);
        ctx.lineTo(x - 26, H);
      }
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 82px ' + DISPLAY;
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(9, 30, 44, 0.55)';
      ctx.strokeText(String(score), W / 2, 92);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(score), W / 2, 92);
      ctx.restore();
      drawStat(ctx, 22, 20, 'BEST', best, false);

      if (flaps === 0) {
        const alpha = 0.82 + Math.sin(clock * 4.5) * 0.12;
        ctx.save();
        ctx.globalAlpha = alpha;
        fillRR(ctx, W / 2 - 170, 466, 340, 52, 26, 'rgba(8, 24, 38, 0.78)');
        strokeRR(ctx, W / 2 - 170, 466, 340, 52, 26, 'rgba(255, 255, 255, 0.22)', 1.5);
        ctx.fillStyle = '#d4ff3f';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 15px ' + MONO;
        ctx.fillText('SPACE / TAP TO START', W / 2, 493);
        ctx.restore();
      }
    }

    const keys = bindKeys({
      keys: [' ', 'spacebar', 'arrowup', 'w'],
      onDown: function (k, e) { if (!e.repeat) flap(); }
    });
    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      flap();
    }
    canvas.addEventListener('pointerdown', onPointerDown);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });

    reset();
    draw();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Sky Hopper
     ========================================================================== */

  register('skyhop', function (root, api) {
    const made = makeCanvas(root, 'Sky Hopper. Use left and right arrows, A and D, or drag to steer. Bounce upward and do not fall.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const GRAVITY = 2100;
    const JUMP = -825;
    const BOOST_JUMP = -1130;
    const CAMERA_Y = 250;

    let player = { x: W / 2, y: 410, w: 58, h: 58, vx: 0, vy: 0 };
    let platforms = [];
    let topY = 160;
    let climb = 0;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let alive = true;
    let clock = 0;
    let pointerX = null;
    let particles = [];

    function makePlatform(x, y, w, type) {
      return {
        x: x, y: y, w: w, type: type,
        dir: Math.random() < 0.5 ? -1 : 1,
        speed: 74 + Math.random() * 48
      };
    }

    function buildInitial() {
      platforms = [
        makePlatform(W / 2, 520, 184, 'normal'),
        makePlatform(246, 430, 152, 'normal'),
        makePlatform(706, 340, 152, 'normal'),
        makePlatform(418, 250, 152, 'normal'),
        makePlatform(770, 160, 132, 'boost')
      ];
      topY = 160;
    }

    function reset() {
      clearOverlay(root);
      player = { x: W / 2, y: 410, w: 58, h: 58, vx: 0, vy: 0 };
      buildInitial();
      climb = 0;
      score = 0;
      alive = true;
      pointerX = null;
      particles = [];
    }

    function die() {
      if (!alive) return;
      alive = false;
      api.submitScore(score);
      showOverlay(root, {
        title: score >= 80 ? 'Sky high!' : 'So close!',
        text: 'You climbed ' + score + ' m. Best: ' + best + ' m.',
        button: 'Jump again',
        onButton: reset
      });
    }

    const keys = bindKeys({
      keys: ['arrowleft', 'arrowright', 'a', 'd'],
      onDown: function (k) {
        if (k === 'arrowleft' || k === 'a' || k === 'arrowright' || k === 'd') pointerX = null;
      }
    });

    function update(dt) {
      clock += dt;
      if (alive) {
        const left = keys.pressed.has('arrowleft') || keys.pressed.has('a');
        const right = keys.pressed.has('arrowright') || keys.pressed.has('d');
        if (pointerX !== null) {
          player.vx = Core.clamp((pointerX - player.x) * 10, -820, 820);
        } else {
          const target = (right ? 1 : 0) - (left ? 1 : 0);
          player.vx += (target * 480 - player.vx) * Math.min(1, dt * 14);
        }
        player.x += player.vx * dt;
        if (player.x < 36) { player.x = 36; if (player.vx < 0) player.vx = 0; }
        if (player.x > W - 36) { player.x = W - 36; if (player.vx > 0) player.vx = 0; }

        for (let i = 0; i < platforms.length; i += 1) {
          const p = platforms[i];
          if (p.type !== 'move') continue;
          p.x += p.dir * p.speed * dt;
          if (p.x < 82) { p.x = 82; p.dir = 1; }
          if (p.x > W - 82) { p.x = W - 82; p.dir = -1; }
        }

        const prevBottom = player.y + player.h / 2;
        player.vy += GRAVITY * dt;
        player.y += player.vy * dt;
        const bottom = player.y + player.h / 2;

        if (player.vy > 0) {
          for (let i = 0; i < platforms.length; i += 1) {
            const p = platforms[i];
            if (player.x + 21 > p.x - p.w / 2 && player.x - 21 < p.x + p.w / 2 &&
                prevBottom <= p.y + 8 && bottom >= p.y) {
              player.y = p.y - player.h / 2 - 0.01;
              player.vy = p.type === 'boost' ? BOOST_JUMP : JUMP;
              burst(particles, player.x, p.y, p.type === 'boost' ? '#ffcf5c' : '#d4ff3f', 7, 120);
              break;
            }
          }
        }

        if (player.y < CAMERA_Y) {
          const dy = CAMERA_Y - player.y;
          player.y = CAMERA_Y;
          climb += dy;
          topY += dy;
          for (let i = 0; i < platforms.length; i += 1) platforms[i].y += dy;
          for (let i = 0; i < particles.length; i += 1) particles[i].y += dy;
          platforms = platforms.filter(function (p) { return p.y < H + 60; });
          const difficulty = Core.clamp(climb / 2600, 0, 1);
          while (topY > -36) {
            const gap = (113 - difficulty * 26) + Math.random() * 9;
            topY -= gap;
            const prev = platforms[platforms.length - 1];
            const lastX = prev ? prev.x : W / 2;
            let lo = Math.max(92, lastX - 300);
            let hi = Math.min(W - 92, lastX + 300);
            if (hi - lo < 160) { lo = 92; hi = W - 92; }
            const x = lo + Math.random() * (hi - lo);
            const roll = Math.random();
            let type = 'normal';
            let width = 150;
            if (roll < 0.2 + difficulty * 0.12) { type = 'move'; width = 142; }
            else if (roll > 0.86) { type = 'boost'; width = 120; }
            platforms.push(makePlatform(x, topY, width, type));
          }
        }

        score = Math.floor(climb / 10);
        if (score > best) { best = score; api.submitScore(score); }
        if (player.y - player.h / 2 > H + 24) die();
      }
      updateParticles(particles, dt, 300);
    }

    function drawPlatform(p) {
      const x = p.x - p.w / 2;
      const y = p.y;
      const color = p.type === 'boost' ? '#ffcf5c' : p.type === 'move' ? '#4de3ff' : '#d4ff3f';
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 18;
      fillRR(ctx, x, y, p.w, 18, 9, color);
      ctx.restore();
      fillRR(ctx, x + 9, y + 3, p.w - 18, 5, 2.5, 'rgba(255, 255, 255, 0.45)');
      fillRR(ctx, x + 9, y + 13, p.w - 18, 3, 1.5, 'rgba(0, 0, 0, 0.16)');
      ctx.save();
      ctx.fillStyle = 'rgba(7, 12, 26, 0.6)';
      if (p.type === 'boost') {
        ctx.beginPath();
        ctx.moveTo(p.x - 8, y + 12); ctx.lineTo(p.x, y + 4); ctx.lineTo(p.x + 8, y + 12);
        ctx.closePath();
        ctx.fill();
      } else if (p.type === 'move') {
        ctx.font = '700 11px ' + MONO;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('↔', p.x, y + 9);
      }
      ctx.restore();
    }

    function drawPlayer() {
      ctx.save();
      const tilt = Core.clamp(player.vx / 2600, -0.24, 0.24);
      const shadowY = Math.min(H - 20, player.y + 54);
      ctx.fillStyle = 'rgba(10, 6, 36, 0.22)';
      ctx.beginPath();
      ctx.ellipse(player.x, shadowY, 24, 7, 0, 0, TAU);
      ctx.fill();
      ctx.translate(player.x, player.y);
      ctx.rotate(tilt);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 8;
      fillRR(ctx, -29, -29, 58, 58, 21, '#fff7e2');
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#d4ff3f';
      ctx.beginPath();
      ctx.moveTo(-29, -7);
      ctx.quadraticCurveTo(-29, -29, 0, -29);
      ctx.quadraticCurveTo(29, -29, 29, -7);
      ctx.quadraticCurveTo(12, -16, 0, -16);
      ctx.quadraticCurveTo(-12, -16, -29, -7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#17103f';
      ctx.beginPath(); ctx.arc(-9, 4, 4.4, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(10, 4, 4.4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(-7.6, 2.4, 1.5, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(11.4, 2.4, 1.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#17103f';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0.5, 12, 6, 0.18 * Math.PI, 0.82 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 140, 120, 0.55)';
      ctx.beginPath(); ctx.arc(-19, 11, 4.6, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(19.5, 11, 4.6, 0, TAU); ctx.fill();
      ctx.restore();
    }

    function draw() {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#150e3d');
      sky.addColorStop(0.46, '#4a30c4');
      sky.addColorStop(0.8, '#d65da0');
      sky.addColorStop(1, '#ff9a7f');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      for (let i = 0; i < 34; i += 1) {
        const x = (i * 173 + 41) % W;
        const y = (i * 97 + 23) % 380;
        const tw = 0.35 + Math.sin(clock * 1.8 + i * 1.7) * 0.3;
        ctx.fillStyle = 'rgba(255, 255, 255, ' + Math.max(0.08, tw) + ')';
        ctx.beginPath();
        ctx.arc(x, y, i % 4 === 0 ? 2.2 : 1.4, 0, TAU);
        ctx.fill();
      }

      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(808, 110, 54, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f5cf86';
      ctx.beginPath(); ctx.arc(790, 98, 11, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(826, 128, 7, 0, TAU); ctx.fill();
      ctx.restore();

      for (let i = 0; i < 3; i += 1) {
        const cx = ((i * 380 + 120 + clock * (6 + i * 2)) % (W + 260)) - 130;
        const cy = 250 + i * 118;
        ctx.fillStyle = 'rgba(255, 255, 255, ' + (0.08 + i * 0.025) + ')';
        ctx.beginPath();
        ctx.ellipse(cx, cy, 140, 34, 0, 0, TAU);
        ctx.ellipse(cx + 74, cy - 20, 86, 30, 0, 0, TAU);
        ctx.ellipse(cx - 64, cy - 10, 70, 24, 0, 0, TAU);
        ctx.fill();
      }

      for (let i = 0; i < platforms.length; i += 1) drawPlatform(platforms[i]);
      if (alive) drawPlayer();
      drawParticles(ctx, particles);

      drawStat(ctx, 22, 20, 'HEIGHT', score + ' m', false);
      drawStat(ctx, W - 178, 20, 'BEST', best + ' m', true);

      if (alive && score === 0 && clock < 4.2) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        fillRR(ctx, W / 2 - 190, 112, 380, 48, 24, 'rgba(9, 7, 36, 0.6)');
        ctx.fillStyle = '#fff7e2';
        ctx.font = '700 14px ' + MONO;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('← → / A D  ·  DRAG TO STEER', W / 2, 137);
        ctx.restore();
      }
    }

    function onPointerDown(e) {
      e.preventDefault();
      pointerX = Core.clamp(canvasPoint(canvas, e).x, 36, W - 36);
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
      canvas.focus({ preventScroll: true });
    }
    function onPointerMove(e) {
      if (e.pointerType === 'mouse' || pointerX !== null) pointerX = Core.clamp(canvasPoint(canvas, e).x, 36, W - 36);
    }
    function onPointerUp() { if (pointerX !== null) pointerX = null; }
    function onPointerLeave() { if (pointerX !== null) pointerX = null; }
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });

    reset();
    draw();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Block Drop
     ========================================================================== */

  register('blockdrop', function (root, api) {
    const made = makeCanvas(root, 'Block Drop. Use left and right arrows to move, up to rotate, down to soft drop, and Space to hard drop. On touch, tap the sides to move, tap the middle to rotate, or swipe down to drop.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const COLS = 10;
    const ROWS = 20;
    const CELL = 28;
    const BW = COLS * CELL;
    const BH = ROWS * CELL;
    const BX = (W - BW) / 2;
    const BY = 44;

    const SHAPES = {
      I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
      J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
      L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
      O: [[1, 1], [1, 1]],
      S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
      T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
      Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]]
    };
    const COLORS = { I: '#4de3ff', J: '#6c8cff', L: '#ffa94d', O: '#ffd43b', S: '#7bd88f', T: '#b197fc', Z: '#ff6b6b' };
    const TYPES = Object.keys(SHAPES);
    const SCORES = [0, 100, 300, 500, 800];

    let board = [];
    let current = null;
    let nextType = 'T';
    let bag = [];
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let lines = 0;
    let level = 1;
    let over = false;
    let dropAcc = 0;
    let clock = 0;
    let flashRows = [];
    let particles = [];

    function makeBoard() {
      return Array.from({ length: ROWS }, function () { return new Array(COLS).fill(null); });
    }

    function takeFromBag() {
      if (!bag.length) bag = Core.shuffle(TYPES);
      return bag.pop();
    }

    function cloneShape(shape) {
      return shape.map(function (row) { return row.slice(); });
    }

    function collides(shape, px, py) {
      for (let r = 0; r < shape.length; r += 1) {
        for (let c = 0; c < shape[r].length; c += 1) {
          if (!shape[r][c]) continue;
          const bx = px + c;
          const by = py + r;
          if (bx < 0 || bx >= COLS || by >= ROWS) return true;
          if (by >= 0 && board[by][bx]) return true;
        }
      }
      return false;
    }

    function rotateMatrix(shape, dir) {
      const n = shape.length;
      const out = Array.from({ length: n }, function () { return new Array(n).fill(0); });
      for (let r = 0; r < n; r += 1) {
        for (let c = 0; c < n; c += 1) {
          if (dir > 0) out[c][n - 1 - r] = shape[r][c];
          else out[n - 1 - c][r] = shape[r][c];
        }
      }
      return out;
    }

    function spawn() {
      const type = nextType;
      current = {
        type: type,
        shape: cloneShape(SHAPES[type]),
        x: Math.floor((COLS - SHAPES[type][0].length) / 2),
        y: 0
      };
      nextType = takeFromBag();
      dropAcc = 0;
      if (collides(current.shape, current.x, current.y)) gameOver();
    }

    function getInterval() {
      return Math.max(90, 700 - (level - 1) * 62);
    }

    function submitIfBest() {
      if (score > best) {
        best = score;
        api.submitScore(score);
      }
    }

    function gameOver() {
      if (over) return;
      over = true;
      api.submitScore(score);
      showOverlay(root, {
        title: 'Stacked out',
        text: 'Score: ' + score + ' · Lines: ' + lines + ' · Level: ' + level + '.',
        button: 'Play again',
        onButton: reset
      });
    }

    function lock() {
      if (over) return;
      const shape = current.shape;
      for (let r = 0; r < shape.length; r += 1) {
        for (let c = 0; c < shape[r].length; c += 1) {
          if (!shape[r][c]) continue;
          const bx = current.x + c;
          const by = current.y + r;
          if (by >= 0) board[by][bx] = current.type;
        }
      }
      const fullRows = [];
      for (let r = 0; r < ROWS; r += 1) {
        let full = true;
        for (let c = 0; c < COLS; c += 1) {
          if (!board[r][c]) { full = false; break; }
        }
        if (full) fullRows.push(r);
      }
      if (fullRows.length) {
        for (let i = 0; i < fullRows.length; i += 1) {
          flashRows.push({ y: BY + fullRows[i] * CELL, life: 0.3, max: 0.3 });
          for (let c = 0; c < COLS; c += 1) {
            burst(particles, BX + c * CELL + CELL / 2, BY + fullRows[i] * CELL + CELL / 2, COLORS[current.type], 2, 120);
          }
        }
        board = board.filter(function (_, r) { return fullRows.indexOf(r) === -1; });
        while (board.length < ROWS) board.unshift(new Array(COLS).fill(null));
        lines += fullRows.length;
        score += (SCORES[fullRows.length] || 800) * level;
        level = 1 + Math.floor(lines / 10);
      }
      submitIfBest();
      spawn();
    }

    function move(dx) {
      if (over || !current) return;
      if (!collides(current.shape, current.x + dx, current.y)) current.x += dx;
    }

    function rotate(dir) {
      if (over || !current) return;
      const rotated = rotateMatrix(current.shape, dir);
      const kicks = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1], [-1, -1], [1, -1]];
      for (let i = 0; i < kicks.length; i += 1) {
        const nx = current.x + kicks[i][0];
        const ny = current.y + kicks[i][1];
        if (!collides(rotated, nx, ny)) {
          current.shape = rotated;
          current.x = nx;
          current.y = ny;
          return;
        }
      }
    }

    function softDrop() {
      if (over || !current) return;
      if (!collides(current.shape, current.x, current.y + 1)) {
        current.y += 1;
        score += 1;
        dropAcc = 0;
        if (score > best) best = score;
      } else {
        lock();
      }
    }

    function hardDrop() {
      if (over || !current) return;
      let dist = 0;
      while (!collides(current.shape, current.x, current.y + 1)) {
        current.y += 1;
        dist += 1;
      }
      score += dist * 2;
      lock();
    }

    function reset() {
      clearOverlay(root);
      board = makeBoard();
      bag = Core.shuffle(TYPES);
      nextType = bag.pop();
      score = 0;
      lines = 0;
      level = 1;
      over = false;
      dropAcc = 0;
      flashRows = [];
      particles = [];
      current = null;
      spawn();
    }

    const keys = bindKeys({
      keys: ['arrowleft', 'arrowright', 'arrowdown', 'arrowup', 'a', 'd', 's', 'w', ' ', 'spacebar', 'x', 'z', 'enter'],
      onDown: function (k, e) {
        if (k === 'arrowleft' || k === 'a') move(-1);
        else if (k === 'arrowright' || k === 'd') move(1);
        else if (k === 'arrowdown' || k === 's') softDrop();
        else if (k === 'arrowup' || k === 'w' || k === 'x') { if (!e.repeat) rotate(1); }
        else if (k === 'z') { if (!e.repeat) rotate(-1); }
        else if (k === ' ' || k === 'spacebar') { if (!e.repeat) hardDrop(); }
        else if (k === 'enter' && over) reset();
      }
    });

    let touchActive = false;
    let touchMoved = false;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchAnchorX = 0;
    function onBlockPointerDown(e) {
      if (over || !current) return;
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const p = canvasPoint(canvas, e);
      touchActive = true;
      touchMoved = false;
      touchStartX = p.x;
      touchStartY = p.y;
      touchAnchorX = p.x;
    }
    function onBlockPointerMove(e) {
      if (!touchActive || over || !current) return;
      e.preventDefault();
      const p = canvasPoint(canvas, e);
      const dx = p.x - touchAnchorX;
      if (Math.abs(dx) >= 38) {
        move(dx > 0 ? 1 : -1);
        touchMoved = true;
        touchAnchorX += Math.sign(dx) * 38;
      }
    }
    function onBlockPointerUp(e) {
      if (!touchActive) return;
      touchActive = false;
      if (over || !current) return;
      e.preventDefault();
      const p = canvasPoint(canvas, e);
      const dx = p.x - touchStartX;
      const dy = p.y - touchStartY;
      if (Math.abs(dy) > 54 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        if (dy > 0) hardDrop();
        else if (!touchMoved) rotate(1);
      } else if (!touchMoved && Math.hypot(dx, dy) < 18) {
        if (p.x < W * 0.4) move(-1);
        else if (p.x > W * 0.6) move(1);
        else rotate(1);
      }
    }
    function onBlockPointerCancel() {
      touchActive = false;
    }
    function onBlockLostCapture() {
      touchActive = false;
    }
    canvas.addEventListener('pointerdown', onBlockPointerDown);
    canvas.addEventListener('pointermove', onBlockPointerMove);
    canvas.addEventListener('pointerup', onBlockPointerUp);
    canvas.addEventListener('pointercancel', onBlockPointerCancel);
    canvas.addEventListener('lostpointercapture', onBlockLostCapture);

    function update(dt) {
      clock += dt;
      for (let i = flashRows.length - 1; i >= 0; i -= 1) {
        flashRows[i].life -= dt;
        if (flashRows[i].life <= 0) flashRows.splice(i, 1);
      }
      updateParticles(particles, dt, 260);
      if (over || !current) return;
      dropAcc += dt * 1000;
      let guard = 0;
      while (dropAcc >= getInterval() && !over && guard < 8) {
        guard += 1;
        dropAcc -= getInterval();
        if (!collides(current.shape, current.x, current.y + 1)) current.y += 1;
        else lock();
      }
    }

    function drawBlock(x, y, size, color, alpha, ghost) {
      const inset = 2;
      const s = size - inset * 2;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (ghost) {
        fillRR(ctx, x + inset, y + inset, s, s, 6, 'rgba(255, 255, 255, 0.035)');
        strokeRR(ctx, x + inset + 1, y + inset + 1, s - 2, s - 2, 6, color, 2);
      } else {
        fillRR(ctx, x + inset, y + inset, s, s, 6, color);
        fillRR(ctx, x + inset + 4, y + inset + 4, s - 8, 4, 2, 'rgba(255, 255, 255, 0.34)');
        fillRR(ctx, x + inset + 4, y + size - inset - 7, s - 8, 3, 1.5, 'rgba(0, 0, 0, 0.2)');
        strokeRR(ctx, x + inset + 0.5, y + inset + 0.5, s - 1, s - 1, 6, 'rgba(255, 255, 255, 0.14)', 1);
      }
      ctx.restore();
    }

    function drawMini(type, cx, cy, size) {
      const shape = SHAPES[type];
      let minR = 9, maxR = -1, minC = 9, maxC = -1;
      for (let r = 0; r < shape.length; r += 1) {
        for (let c = 0; c < shape[r].length; c += 1) {
          if (!shape[r][c]) continue;
          minR = Math.min(minR, r); maxR = Math.max(maxR, r);
          minC = Math.min(minC, c); maxC = Math.max(maxC, c);
        }
      }
      const startX = cx - ((maxC - minC + 1) * size) / 2 - minC * size;
      const startY = cy - ((maxR - minR + 1) * size) / 2 - minR * size;
      for (let r = 0; r < shape.length; r += 1) {
        for (let c = 0; c < shape[r].length; c += 1) {
          if (!shape[r][c]) continue;
          drawBlock(startX + c * size, startY + r * size, size, COLORS[type], 1, false);
        }
      }
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0a0820');
      bg.addColorStop(1, '#1b1240');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      const glow = ctx.createRadialGradient(700, 80, 10, 700, 80, 420);
      glow.addColorStop(0, 'rgba(139, 92, 246, 0.26)');
      glow.addColorStop(1, 'rgba(139, 92, 246, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#d4ff3f';
      ctx.font = '700 12px ' + MONO;
      ctx.fillText('PUZZLE / ENDLESS', 54, 44);
      ctx.font = '800 62px ' + DISPLAY;
      ctx.fillStyle = '#f4f6f1';
      ctx.fillText('BLOCK', 52, 104);
      ctx.fillStyle = '#d4ff3f';
      ctx.fillText('DROP', 52, 162);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.font = '600 14px ' + MONO;
      ctx.fillText('Stack clean. Clear lines.', 54, 190);
      ctx.restore();

      fillRR(ctx, 52, 212, 236, 96, 16, 'rgba(255, 255, 255, 0.045)');
      strokeRR(ctx, 52.5, 212.5, 235, 95, 16, 'rgba(255, 255, 255, 0.09)', 1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.font = '700 11px ' + MONO;
      ctx.fillText('SCORE', 70, 238);
      ctx.fillStyle = '#f4f6f1';
      ctx.font = '800 40px ' + DISPLAY;
      ctx.fillText(String(score), 70, 287);

      fillRR(ctx, 52, 326, 112, 76, 16, 'rgba(255, 255, 255, 0.045)');
      strokeRR(ctx, 52.5, 326.5, 111, 75, 16, 'rgba(255, 255, 255, 0.09)', 1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.font = '700 10px ' + MONO;
      ctx.fillText('LINES', 68, 350);
      ctx.fillStyle = '#f4f6f1';
      ctx.font = '800 26px ' + DISPLAY;
      ctx.fillText(String(lines), 68, 384);

      fillRR(ctx, 176, 326, 112, 76, 16, 'rgba(255, 255, 255, 0.045)');
      strokeRR(ctx, 176.5, 326.5, 111, 75, 16, 'rgba(255, 255, 255, 0.09)', 1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.font = '700 10px ' + MONO;
      ctx.fillText('LEVEL', 192, 350);
      ctx.fillStyle = '#d4ff3f';
      ctx.font = '800 26px ' + DISPLAY;
      ctx.fillText(String(level), 192, 384);

      ctx.save();
      ctx.font = '600 13px ' + MONO;
      const hints = [['← →', 'MOVE'], ['↑ / X', 'ROTATE'], ['↓', 'SOFT DROP'], ['SPACE', 'HARD DROP']];
      for (let i = 0; i < hints.length; i += 1) {
        const y = 466 + i * 30;
        ctx.fillStyle = '#d4ff3f';
        ctx.fillText(hints[i][0], 54, y);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.fillText(hints[i][1], 148, y);
      }
      ctx.fillStyle = '#d4ff3f';
      ctx.font = '700 10px ' + MONO;
      ctx.fillText('TOUCH', 54, 590);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.font = '600 10px ' + MONO;
      ctx.fillText('TAP SIDES MOVE', 112, 584);
      ctx.fillText('TAP MID ROTATE', 112, 598);
      ctx.fillText('SWIPE DOWN DROP', 112, 612);
      ctx.restore();

      fillRR(ctx, 648, 92, 244, 214, 18, 'rgba(255, 255, 255, 0.045)');
      strokeRR(ctx, 648.5, 92.5, 243, 213, 18, 'rgba(255, 255, 255, 0.09)', 1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.font = '700 11px ' + MONO;
      ctx.fillText('NEXT UP', 670, 122);
      if (nextType) drawMini(nextType, 770, 204, 27);

      fillRR(ctx, 648, 330, 244, 154, 18, 'rgba(255, 255, 255, 0.03)');
      strokeRR(ctx, 648.5, 330.5, 243, 153, 18, 'rgba(255, 255, 255, 0.07)', 1);
      ctx.fillStyle = '#d4ff3f';
      ctx.font = '700 11px ' + MONO;
      ctx.fillText('PRO TIP', 670, 360);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.font = '600 14px ' + BODY_FONT;
      ctx.fillText('Clear four lines at once for a', 670, 390);
      ctx.fillText('big bonus. Every ten lines', 670, 412);
      ctx.fillText('turns up the drop speed.', 670, 434);

      drawStat(ctx, 648, 508, 'BEST', best, false);
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.font = '600 12px ' + MONO;
      ctx.fillText('Keep the stack below the lid.', 650, 592);
      ctx.restore();

      fillRR(ctx, BX - 8, BY - 8, BW + 16, BH + 16, 18, 'rgba(3, 5, 12, 0.82)');
      strokeRR(ctx, BX - 7.5, BY - 7.5, BW + 15, BH + 15, 18, 'rgba(255, 255, 255, 0.12)', 1.5);
      fillRR(ctx, BX, BY, BW, BH, 8, 'rgba(7, 10, 23, 0.9)');

      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 1; c < COLS; c += 1) { ctx.moveTo(BX + c * CELL + 0.5, BY); ctx.lineTo(BX + c * CELL + 0.5, BY + BH); }
      for (let r = 1; r < ROWS; r += 1) { ctx.moveTo(BX, BY + r * CELL + 0.5); ctx.lineTo(BX + BW, BY + r * CELL + 0.5); }
      ctx.stroke();
      ctx.restore();

      for (let r = 0; r < ROWS; r += 1) {
        for (let c = 0; c < COLS; c += 1) {
          const type = board[r] && board[r][c];
          if (type) drawBlock(BX + c * CELL, BY + r * CELL, CELL, COLORS[type], 1, false);
        }
      }

      if (current && !over) {
        let ghostY = current.y;
        while (!collides(current.shape, current.x, ghostY + 1)) ghostY += 1;
        for (let r = 0; r < current.shape.length; r += 1) {
          for (let c = 0; c < current.shape[r].length; c += 1) {
            if (!current.shape[r][c]) continue;
            const gy = ghostY + r;
            if (gy >= 0) drawBlock(BX + (current.x + c) * CELL, BY + gy * CELL, CELL, COLORS[current.type], 0.55, true);
          }
        }
        for (let r = 0; r < current.shape.length; r += 1) {
          for (let c = 0; c < current.shape[r].length; c += 1) {
            if (!current.shape[r][c]) continue;
            const py = current.y + r;
            if (py >= 0) drawBlock(BX + (current.x + c) * CELL, BY + py * CELL, CELL, COLORS[current.type], 1, false);
          }
        }
      }

      for (let i = 0; i < flashRows.length; i += 1) {
        const f = flashRows[i];
        ctx.fillStyle = 'rgba(255, 255, 255, ' + (f.life / f.max * 0.55) + ')';
        ctx.fillRect(BX, f.y, BW, CELL);
      }
      drawParticles(ctx, particles);
    }

    const BODY_FONT = '"Segoe UI", Arial, sans-serif';
    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });

    reset();
    draw();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onBlockPointerDown);
      canvas.removeEventListener('pointermove', onBlockPointerMove);
      canvas.removeEventListener('pointerup', onBlockPointerUp);
      canvas.removeEventListener('pointercancel', onBlockPointerCancel);
      canvas.removeEventListener('lostpointercapture', onBlockLostCapture);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Minesweeper
     ========================================================================== */

  register('minesweeper', function (root, api) {
    const wrap = domGame(root);
    wrap.innerHTML = '<div class="ms">' +
      '<div class="ms-head">' +
        '<div class="ms-counter"><span class="ms-ico" aria-hidden="true">⚑</span><strong data-role="mines">010</strong></div>' +
        '<button class="ms-face" type="button" data-role="face" aria-label="Start a new Minesweeper game">🙂</button>' +
        '<div class="ms-counter"><span class="ms-ico" aria-hidden="true">◷</span><strong data-role="time">000</strong></div>' +
      '</div>' +
      '<div class="ms-tools">' +
        '<button class="ms-flag-toggle" type="button" data-role="flagmode" aria-pressed="false">⚑ Flag mode: off</button>' +
        '<span class="ms-note">Right-click flags on desktop</span>' +
      '</div>' +
      '<div class="ms-grid" role="grid" aria-label="Minesweeper board, 9 by 9"></div>' +
    '</div>';
    const game = wrap.firstElementChild;
    const gridEl = game.querySelector('.ms-grid');
    const minesEl = game.querySelector('[data-role="mines"]');
    const timeEl = game.querySelector('[data-role="time"]');
    const faceEl = game.querySelector('[data-role="face"]');
    const flagBtn = game.querySelector('[data-role="flagmode"]');

    const ROWS = 9;
    const COLS = 9;
    const MINES = 10;
    const TOTAL = ROWS * COLS;

    const cells = [];
    for (let i = 0; i < TOTAL; i += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ms-cell';
      btn.dataset.i = String(i);
      gridEl.appendChild(btn);
      cells.push(btn);
    }

    let mines = [];
    let counts = [];
    let revealed = new Set();
    let flags = new Set();
    let started = false;
    let over = false;
    let won = false;
    let time = 0;
    let exploded = -1;
    let flagMode = false;
    let timerId = null;
    let failTimer = null;

    function pad(n) {
      return String(n).padStart(3, '0');
    }

    function updateCounters() {
      minesEl.textContent = pad(Math.max(0, MINES - flags.size));
      timeEl.textContent = pad(time);
    }

    function render() {
      for (let i = 0; i < TOTAL; i += 1) {
        const cell = cells[i];
        const row = Math.floor(i / COLS) + 1;
        const col = (i % COLS) + 1;
        let cls = 'ms-cell';
        let text = '';
        let n = '';
        let label = 'Row ' + row + ' column ' + col;
        const hasMine = mines.length > 0 && mines[i];
        if (hasMine) {
          if (revealed.has(i)) {
            cls += ' is-revealed ' + (i === exploded ? 'is-exploded' : 'is-mine');
            text = '✹';
            label += i === exploded ? ', exploded mine' : ', mine';
          } else if (over) {
            if (flags.has(i)) {
              cls += ' is-revealed is-flag';
              text = '⚑';
              label += ', flagged mine';
            } else {
              cls += ' is-revealed is-mine';
              text = '✹';
              label += ', mine';
            }
          } else if (flags.has(i)) {
            cls += ' is-flag';
            text = '⚑';
            label += ', flagged';
          } else {
            label += ', hidden';
          }
        } else if (revealed.has(i)) {
          cls += ' is-revealed';
          if (counts[i] > 0) {
            text = String(counts[i]);
            n = String(counts[i]);
            label += ', ' + counts[i] + ' adjacent mines';
          } else {
            label += ', empty';
          }
        } else if (over && flags.has(i)) {
          cls += ' is-flag is-wrong';
          text = '⚑';
          label += ', wrong flag';
        } else if (flags.has(i)) {
          cls += ' is-flag';
          text = '⚑';
          label += ', flagged';
        } else {
          label += ', hidden';
        }
        cell.className = cls;
        cell.textContent = text;
        if (n) cell.dataset.n = n; else delete cell.dataset.n;
        cell.setAttribute('aria-label', label);
      }
    }

    function startTimer() {
      if (timerId) return;
      timerId = setInterval(function () {
        time = Math.min(999, time + 1);
        timeEl.textContent = pad(time);
      }, 1000);
    }

    function stopTimer() {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    }

    function reset() {
      stopTimer();
      if (failTimer) { clearTimeout(failTimer); failTimer = null; }
      clearOverlay(root);
      mines = [];
      counts = [];
      revealed = new Set();
      flags = new Set();
      started = false;
      over = false;
      won = false;
      time = 0;
      exploded = -1;
      flagMode = false;
      flagBtn.setAttribute('aria-pressed', 'false');
      flagBtn.textContent = '⚑ Flag mode: off';
      faceEl.textContent = '🙂';
      updateCounters();
      render();
    }

    function winGame() {
      over = true;
      won = true;
      stopTimer();
      for (let i = 0; i < TOTAL; i += 1) {
        if (mines[i]) flags.add(i);
      }
      faceEl.textContent = '😎';
      updateCounters();
      render();
      api.submitScore(time);
      showOverlay(root, {
        title: 'Field cleared!',
        text: 'You flagged every mine and cleared the field in ' + time + ' seconds.',
        button: 'Play again',
        onButton: reset
      });
    }

    function reveal(i) {
      if (over || revealed.has(i) || flags.has(i)) return;
      if (!started) {
        started = true;
        mines = Core.makeMines(ROWS, COLS, MINES, i);
        counts = Core.neighborCounts(mines, ROWS, COLS);
        startTimer();
      }
      if (mines[i]) {
        exploded = i;
        over = true;
        stopTimer();
        faceEl.textContent = '😵';
        render();
        failTimer = setTimeout(function () {
          failTimer = null;
          if (over && !won) {
            showOverlay(root, {
              title: 'Boom!',
              text: 'You hit a mine after ' + time + ' seconds. The first click is always safe, so use it wisely.',
              button: 'Try again',
              onButton: reset
            });
          }
        }, 420);
        return;
      }
      const opened = Core.floodReveal(counts, ROWS, COLS, i);
      opened.forEach(function (idx) { revealed.add(idx); });
      render();
      if (revealed.size === TOTAL - MINES) winGame();
    }

    function toggleFlag(i) {
      if (over || revealed.has(i)) return;
      if (flags.has(i)) {
        flags.delete(i);
      } else if (flags.size >= MINES) {
        api.toast('All ' + MINES + ' mines are already flagged');
        return;
      } else {
        flags.add(i);
      }
      updateCounters();
      render();
    }

    function onGridClick(e) {
      const cell = e.target.closest('.ms-cell');
      if (!cell) return;
      const i = Number(cell.dataset.i);
      if (flagMode) toggleFlag(i);
      else reveal(i);
    }

    function onGridContext(e) {
      const cell = e.target.closest('.ms-cell');
      if (!cell) return;
      e.preventDefault();
      toggleFlag(Number(cell.dataset.i));
    }

    function onFaceClick() { reset(); }

    function onFlagModeClick() {
      flagMode = !flagMode;
      flagBtn.setAttribute('aria-pressed', String(flagMode));
      flagBtn.textContent = flagMode ? '⚑ Flag mode: on' : '⚑ Flag mode: off';
    }

    gridEl.addEventListener('click', onGridClick);
    gridEl.addEventListener('contextmenu', onGridContext);
    faceEl.addEventListener('click', onFaceClick);
    flagBtn.addEventListener('click', onFlagModeClick);

    reset();

    return function destroy() {
      stopTimer();
      if (failTimer) { clearTimeout(failTimer); failTimer = null; }
      gridEl.removeEventListener('click', onGridClick);
      gridEl.removeEventListener('contextmenu', onGridContext);
      faceEl.removeEventListener('click', onFaceClick);
      flagBtn.removeEventListener('click', onFlagModeClick);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Connect Four
     ========================================================================== */

  register('connect4', function (root, api) {
    const wrap = domGame(root);
    wrap.innerHTML = '<div class="c4">' +
      '<div class="c4-head">' +
        '<div class="c4-score"><span class="c4-dot p1" aria-hidden="true"></span>You <strong data-role="you">0</strong></div>' +
        '<div class="c4-turn" data-role="turn" aria-live="polite">Your move</div>' +
        '<div class="c4-score">CPU <strong data-role="cpu">0</strong><span class="c4-dot p2" aria-hidden="true"></span></div>' +
      '</div>' +
      '<div class="c4-board" role="grid" aria-label="Connect Four board, 7 columns by 6 rows"></div>' +
      '<p class="c4-help">Click a column to drop your red disc. Get four in a row before the CPU does.</p>' +
    '</div>';
    const game = wrap.firstElementChild;
    const boardEl = game.querySelector('.c4-board');
    const turnEl = game.querySelector('[data-role="turn"]');
    const youEl = game.querySelector('[data-role="you"]');
    const cpuEl = game.querySelector('[data-role="cpu"]');

    const ROWS = 6;
    const COLS = 7;
    const cells = [];
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'c4-cell';
        btn.dataset.row = String(r);
        btn.dataset.col = String(c);
        btn.dataset.p = '0';
        btn.setAttribute('aria-label', 'Row ' + (r + 1) + ' column ' + (c + 1) + ', empty');
        boardEl.appendChild(btn);
        cells.push(btn);
      }
    }

    let board = Core.emptyC4(ROWS, COLS);
    let over = false;
    let turn = 1;
    let thinking = false;
    let youWins = 0;
    let cpuWins = 0;
    let streak = 0;
    let timers = [];

    function later(fn, ms) {
      const id = setTimeout(function () {
        timers = timers.filter(function (t) { return t !== id; });
        fn();
      }, ms);
      timers.push(id);
    }

    function clearTimers() {
      for (let i = 0; i < timers.length; i += 1) clearTimeout(timers[i]);
      timers = [];
    }

    function clearGhost() {
      for (let i = 0; i < cells.length; i += 1) cells[i].classList.remove('ghost-p1');
    }

    function render(winCells) {
      for (let r = 0; r < ROWS; r += 1) {
        for (let c = 0; c < COLS; c += 1) {
          const cell = cells[r * COLS + c];
          const p = board[r][c];
          cell.dataset.p = String(p);
          cell.classList.remove('ghost-p1', 'is-win');
          if (winCells) {
            for (let i = 0; i < winCells.length; i += 1) {
              if (winCells[i][0] === r && winCells[i][1] === c) { cell.classList.add('is-win'); break; }
            }
          }
          cell.setAttribute('aria-label', 'Row ' + (r + 1) + ' column ' + (c + 1) + ', ' + (p === 1 ? 'your disc' : p === 2 ? 'CPU disc' : 'empty'));
        }
      }
    }

    function reset() {
      clearTimers();
      clearOverlay(root);
      board = Core.emptyC4(ROWS, COLS);
      over = false;
      turn = 1;
      thinking = false;
      clearGhost();
      render();
      turnEl.textContent = 'Your move';
    }

    function checkEnd() {
      const win = Core.c4Winner(board);
      if (win) {
        over = true;
        thinking = false;
        turn = 0;
        if (win.player === 1) {
          youWins += 1;
          streak += 1;
          youEl.textContent = String(youWins);
          api.submitScore(streak);
          render(win.cells);
          turnEl.textContent = 'You win!';
          showOverlay(root, {
            title: 'You win!',
            text: 'Four in a row! Current win streak: ' + streak + '.',
            button: 'Play again',
            onButton: reset
          });
        } else {
          cpuWins += 1;
          streak = 0;
          cpuEl.textContent = String(cpuWins);
          render(win.cells);
          turnEl.textContent = 'CPU wins';
          showOverlay(root, {
            title: 'CPU wins',
            text: 'The CPU connected four. Read the board and run it back.',
            button: 'Play again',
            onButton: reset
          });
        }
        return true;
      }
      if (!Core.c4AvailableCols(board).length) {
        over = true;
        thinking = false;
        turn = 0;
        streak = 0;
        turnEl.textContent = 'Draw';
        showOverlay(root, {
          title: "It's a draw",
          text: 'Board full, nobody connected four. One more round?',
          button: 'Play again',
          onButton: reset
        });
        return true;
      }
      return false;
    }

    function cpuMove() {
      if (over) return;
      const col = Core.c4BestMove(board, 2, 4);
      if (col === null) { checkEnd(); return; }
      const drop = Core.c4Drop(board, col, 2);
      if (!drop) { checkEnd(); return; }
      board = drop.board;
      render();
      if (checkEnd()) return;
      turn = 1;
      thinking = false;
      turnEl.textContent = 'Your move';
    }

    function humanMove(col) {
      if (over || turn !== 1 || thinking) return;
      const drop = Core.c4Drop(board, col, 1);
      if (!drop) {
        api.toast('That column is full');
        return;
      }
      board = drop.board;
      clearGhost();
      render();
      if (checkEnd()) return;
      turn = 2;
      thinking = true;
      turnEl.textContent = 'CPU thinking…';
      later(cpuMove, 380);
    }

    function onBoardClick(e) {
      const cell = e.target.closest('.c4-cell');
      if (!cell) return;
      humanMove(Number(cell.dataset.col));
    }

    function onBoardHover(e) {
      if (over || turn !== 1 || thinking) return;
      const cell = e.target.closest('.c4-cell');
      if (!cell) return;
      const col = Number(cell.dataset.col);
      clearGhost();
      const drop = Core.c4Drop(board, col, 1);
      if (!drop) return;
      cells[drop.row * COLS + col].classList.add('ghost-p1');
    }

    function onBoardLeave() { clearGhost(); }

    boardEl.addEventListener('click', onBoardClick);
    boardEl.addEventListener('mouseover', onBoardHover);
    boardEl.addEventListener('mouseleave', onBoardLeave);

    reset();

    return function destroy() {
      clearTimers();
      boardEl.removeEventListener('click', onBoardClick);
      boardEl.removeEventListener('mouseover', onBoardHover);
      boardEl.removeEventListener('mouseleave', onBoardLeave);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Tic-Tac-Toe
     ========================================================================== */

  register('tictactoe', function (root, api) {
    const wrap = domGame(root);
    wrap.innerHTML = '<div class="ttt">' +
      '<div class="ttt-head">' +
        '<div class="ttt-score"><span>You</span><strong data-role="you">0</strong></div>' +
        '<div class="ttt-status" data-role="status" aria-live="polite">Your turn · You are X</div>' +
        '<div class="ttt-score"><span>CPU</span><strong data-role="cpu">0</strong></div>' +
      '</div>' +
      '<div class="ttt-board" role="grid" aria-label="Tic Tac Toe board"></div>' +
      '<p class="ttt-help">You are X. The CPU plays O and never loses — can you force a draw?</p>' +
    '</div>';
    const game = wrap.firstElementChild;
    const boardEl = game.querySelector('.ttt-board');
    const statusEl = game.querySelector('[data-role="status"]');
    const youEl = game.querySelector('[data-role="you"]');
    const cpuEl = game.querySelector('[data-role="cpu"]');

    const cellsEl = [];
    for (let i = 0; i < 9; i += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ttt-cell';
      btn.dataset.i = String(i);
      boardEl.appendChild(btn);
      cellsEl.push(btn);
    }

    let cells = new Array(9).fill('');
    let turn = 'X';
    let over = false;
    let wins = 0;
    let cpuWins = 0;
    let streak = 0;
    let timers = [];

    function later(fn, ms) {
      const id = setTimeout(function () {
        timers = timers.filter(function (t) { return t !== id; });
        fn();
      }, ms);
      timers.push(id);
    }

    function clearTimers() {
      for (let i = 0; i < timers.length; i += 1) clearTimeout(timers[i]);
      timers = [];
    }

    function render(winLine) {
      for (let i = 0; i < 9; i += 1) {
        const cell = cellsEl[i];
        cell.textContent = cells[i];
        if (cells[i]) cell.dataset.mark = cells[i];
        else delete cell.dataset.mark;
        cell.classList.toggle('is-win', Boolean(winLine) && winLine.indexOf(i) !== -1);
        cell.disabled = over || Boolean(cells[i]) || turn !== 'X';
        const pos = 'Row ' + (Math.floor(i / 3) + 1) + ' column ' + (i % 3 + 1);
        const state = cells[i] ? (cells[i] === 'X' ? 'X, yours' : 'O, CPU') : 'empty';
        cell.setAttribute('aria-label', pos + ', ' + state);
      }
    }

    function reset() {
      clearTimers();
      clearOverlay(root);
      cells = new Array(9).fill('');
      turn = 'X';
      over = false;
      render();
      statusEl.textContent = 'Your turn · You are X';
    }

    function finish(res) {
      over = true;
      render(res.line);
      if (res.winner === 'X') {
        wins += 1;
        streak += 1;
        youEl.textContent = String(wins);
        api.submitScore(streak);
        statusEl.textContent = 'You win!';
        showOverlay(root, {
          title: 'You beat the CPU!',
          text: 'A perfect line. Current win streak: ' + streak + '.',
          button: 'Play again',
          onButton: reset
        });
      } else if (res.winner === 'O') {
        cpuWins += 1;
        streak = 0;
        cpuEl.textContent = String(cpuWins);
        statusEl.textContent = 'CPU wins';
        showOverlay(root, {
          title: 'CPU takes it',
          text: 'The CPU found a line this time. Want another go?',
          button: 'Play again',
          onButton: reset
        });
      } else {
        streak = 0;
        statusEl.textContent = 'Draw';
        showOverlay(root, {
          title: 'Dead heat',
          text: 'Nobody blinked. You held the unbeatable CPU to a draw.',
          button: 'Play again',
          onButton: reset
        });
      }
    }

    function cpuMove() {
      if (over) return;
      const move = Core.tttBestMove(cells, 'O');
      if (move < 0) {
        finish(Core.tttWinner(cells) || { winner: 'draw', line: null });
        return;
      }
      cells[move] = 'O';
      const res = Core.tttWinner(cells);
      if (res) { finish(res); return; }
      turn = 'X';
      render();
      statusEl.textContent = 'Your turn · You are X';
    }

    function playerMove(i) {
      if (over || turn !== 'X' || cells[i]) return;
      cells[i] = 'X';
      const res = Core.tttWinner(cells);
      if (res) { finish(res); return; }
      turn = 'O';
      render();
      statusEl.textContent = 'CPU is thinking…';
      later(cpuMove, 280);
    }

    function onBoardClick(e) {
      const cell = e.target.closest('.ttt-cell');
      if (!cell) return;
      playerMove(Number(cell.dataset.i));
    }

    boardEl.addEventListener('click', onBoardClick);
    reset();

    return function destroy() {
      clearTimers();
      boardEl.removeEventListener('click', onBoardClick);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Memory Flip
     ========================================================================== */

  register('memory', function (root, api) {
    const wrap = domGame(root);
    wrap.innerHTML = '<div class="mem">' +
      '<div class="mem-head">' +
        '<div class="mem-stat"><span>Moves</span><strong data-role="moves">0</strong></div>' +
        '<div class="mem-title">Memory Flip</div>' +
        '<div class="mem-stat"><span>Time</span><strong data-role="time">0:00</strong></div>' +
      '</div>' +
      '<div class="mem-board" role="grid" aria-label="Memory card board, 4 by 4"></div>' +
      '<p class="mem-help">Flip two cards. Match all eight pairs in as few moves as possible.</p>' +
    '</div>';
    const game = wrap.firstElementChild;
    const boardEl = game.querySelector('.mem-board');
    const movesEl = game.querySelector('[data-role="moves"]');
    const timeEl = game.querySelector('[data-role="time"]');

    const SYMBOLS = ['🚀', '🪐', '👾', '⚡', '🎧', '🔥', '🌙', '🍕'];

    let deck = [];
    let first = null;
    let lock = false;
    let moves = 0;
    let matched = 0;
    let started = false;
    let elapsed = 0;
    let over = false;
    let timerId = null;
    let timers = [];

    function later(fn, ms) {
      const id = setTimeout(function () {
        timers = timers.filter(function (t) { return t !== id; });
        fn();
      }, ms);
      timers.push(id);
    }

    function clearTimers() {
      for (let i = 0; i < timers.length; i += 1) clearTimeout(timers[i]);
      timers = [];
    }

    function stopTimer() {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    }

    function fmtTime(total) {
      const m = Math.floor(total / 60);
      const s = total % 60;
      return m + ':' + String(s).padStart(2, '0');
    }

    function startTimer() {
      if (timerId) return;
      timerId = setInterval(function () {
        elapsed += 1;
        timeEl.textContent = fmtTime(elapsed);
      }, 1000);
    }

    function buildBoard() {
      boardEl.innerHTML = '';
      for (let i = 0; i < deck.length; i += 1) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'mem-card';
        card.dataset.i = String(i);
        card.setAttribute('aria-label', 'Hidden card ' + (i + 1));
        const inner = document.createElement('span');
        inner.className = 'mem-card-inner';
        const back = document.createElement('span');
        back.className = 'mem-face mem-back';
        back.textContent = '✦';
        back.setAttribute('aria-hidden', 'true');
        const front = document.createElement('span');
        front.className = 'mem-face mem-front';
        front.textContent = deck[i].symbol;
        front.setAttribute('aria-hidden', 'true');
        inner.appendChild(back);
        inner.appendChild(front);
        card.appendChild(inner);
        boardEl.appendChild(card);
      }
    }

    function win() {
      over = true;
      stopTimer();
      api.submitScore(moves);
      showOverlay(root, {
        title: 'All matched!',
        text: 'You cleared the board in ' + moves + ' moves and ' + fmtTime(elapsed) + '.',
        button: 'Play again',
        onButton: reset
      });
    }

    function reset() {
      clearTimers();
      stopTimer();
      clearOverlay(root);
      deck = Core.makeMemoryDeck(SYMBOLS);
      first = null;
      lock = false;
      moves = 0;
      matched = 0;
      started = false;
      elapsed = 0;
      over = false;
      movesEl.textContent = '0';
      timeEl.textContent = '0:00';
      buildBoard();
    }

    function onBoardClick(e) {
      const card = e.target.closest('.mem-card');
      if (!card) return;
      const idx = Number(card.dataset.i);
      if (lock || over || card.classList.contains('is-flipped') || card.classList.contains('is-matched')) return;
      if (!started) {
        started = true;
        startTimer();
      }
      card.classList.add('is-flipped');
      card.setAttribute('aria-label', deck[idx].symbol);
      if (first === null) {
        first = idx;
        return;
      }
      if (idx === first) return;
      moves += 1;
      movesEl.textContent = String(moves);
      const a = deck[first];
      const b = deck[idx];
      if (a.pair === b.pair) {
        const firstCard = boardEl.children[first];
        firstCard.classList.add('is-matched');
        card.classList.add('is-matched');
        matched += 1;
        first = null;
        if (matched === deck.length / 2) win();
      } else {
        lock = true;
        const firstIdx = first;
        first = null;
        later(function () {
          const c1 = boardEl.children[firstIdx];
          const c2 = boardEl.children[idx];
          if (c1) {
            c1.classList.remove('is-flipped');
            c1.setAttribute('aria-label', 'Hidden card ' + (firstIdx + 1));
          }
          if (c2) {
            c2.classList.remove('is-flipped');
            c2.setAttribute('aria-label', 'Hidden card ' + (idx + 1));
          }
          lock = false;
        }, 760);
      }
    }

    boardEl.addEventListener('click', onBoardClick);
    reset();

    return function destroy() {
      clearTimers();
      stopTimer();
      boardEl.removeEventListener('click', onBoardClick);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Star Blaster
     ========================================================================== */

  register('blaster', function (root, api) {
    const made = makeCanvas(root, 'Star Blaster. Move with A and D, arrow keys, the mouse, or drag on touch. Your ship fires automatically.');
    const canvas = made.canvas;
    const ctx = made.ctx;

    let player = { x: W / 2, y: 556, cooldown: 0, invuln: 1.2 };
    let bullets = [];
    let enemies = [];
    let enemyBullets = [];
    let particles = [];
    let stars = [];
    let lives = 3;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let elapsed = 0;
    let spawnTimer = 0.8;
    let alive = true;
    let shake = 0;
    let targetX = null;
    let clock = 0;

    function makeStars() {
      const list = [];
      for (let i = 0; i < 86; i += 1) {
        list.push({
          x: Math.random() * W,
          y: Math.random() * H,
          z: 0.25 + Math.random() * 0.75,
          r: 0.7 + Math.random() * 1.6,
          tw: Math.random() * TAU
        });
      }
      return list;
    }

    function reset() {
      clearOverlay(root);
      player = { x: W / 2, y: 556, cooldown: 0, invuln: 1.2 };
      bullets = [];
      enemies = [];
      enemyBullets = [];
      particles = [];
      stars = makeStars();
      lives = 3;
      score = 0;
      elapsed = 0;
      spawnTimer = 0.8;
      alive = true;
      shake = 0;
      targetX = null;
    }

    function hitPlayer() {
      if (!alive || player.invuln > 0) return;
      lives -= 1;
      shake = 0.36;
      player.invuln = 1.9;
      enemyBullets = [];
      burst(particles, player.x, player.y, '#4de3ff', 26, 280);
      if (lives <= 0) {
        alive = false;
        api.submitScore(score);
        showOverlay(root, {
          title: 'Ship down',
          text: 'You scored ' + score + ' points in ' + Math.floor(elapsed) + ' seconds.',
          button: 'Fly again',
          onButton: reset
        });
      } else {
        api.toast('Hull hit — ' + lives + ' ' + (lives === 1 ? 'life' : 'lives') + ' left');
      }
    }

    function spawnEnemy() {
      const diff = Math.min(1, elapsed / 60);
      const roll = Math.random();
      let type = 'scout';
      if (roll > 0.86 && elapsed > 12) type = 'tank';
      else if (roll > 0.48) type = 'zig';
      const r = type === 'tank' ? 32 : 24;
      const x = 74 + Math.random() * (W - 148);
      enemies.push({
        type: type,
        x: x, baseX: x, y: -48 - Math.random() * 24,
        t: Math.random() * TAU,
        r: r,
        hp: type === 'tank' ? 4 : 1,
        maxHp: type === 'tank' ? 4 : 1,
        speed: type === 'tank' ? 64 : type === 'zig' ? 102 + diff * 26 : 122 + diff * 52,
        amp: type === 'zig' ? 92 + Math.random() * 58 : 0,
        freq: 1.5 + Math.random() * 1.2,
        value: type === 'tank' ? 40 : type === 'zig' ? 15 : 10,
        fireTimer: type === 'scout' ? 2.3 + Math.random() * 1.6 : 1.2 + Math.random() * 1.5,
        hit: 0,
        dead: false
      });
    }

    const keys = bindKeys({
      keys: ['arrowleft', 'arrowright', 'a', 'd'],
      onDown: function (k) {
        if (k === 'arrowleft' || k === 'arrowright' || k === 'a' || k === 'd') targetX = null;
      }
    });

    function update(dt) {
      clock += dt;
      for (let i = 0; i < stars.length; i += 1) {
        const s = stars[i];
        s.y += (18 + s.z * 70 + Math.min(50, elapsed * 0.4)) * dt;
        if (s.y > H + 4) { s.y = -4; s.x = Math.random() * W; }
      }
      if (shake > 0) shake = Math.max(0, shake - dt);
      updateParticles(particles, dt, 150);
      if (!alive) return;

      elapsed += dt;
      player.invuln = Math.max(0, player.invuln - dt);
      const left = keys.pressed.has('arrowleft') || keys.pressed.has('a');
      const right = keys.pressed.has('arrowright') || keys.pressed.has('d');
      if (left || right) targetX = null;
      if (targetX !== null) {
        player.x += Core.clamp(targetX - player.x, -620 * dt, 620 * dt);
      } else {
        player.x += ((right ? 1 : 0) - (left ? 1 : 0)) * 560 * dt;
      }
      player.x = Core.clamp(player.x, 36, W - 36);

      player.cooldown -= dt;
      if (player.cooldown <= 0) {
        player.cooldown = 0.142;
        bullets.push({ x: player.x - 11, y: player.y - 24, vy: -730, r: 3.5 });
        bullets.push({ x: player.x + 11, y: player.y - 24, vy: -730, r: 3.5 });
      }

      spawnTimer -= dt;
      if (spawnTimer <= 0 && enemies.length < 14) {
        spawnTimer = Math.max(0.34, 0.9 - elapsed * 0.006) * (0.75 + Math.random() * 0.6);
        spawnEnemy();
      }

      for (let i = bullets.length - 1; i >= 0; i -= 1) {
        const b = bullets[i];
        b.y += b.vy * dt;
        if (b.y < -22) { bullets.splice(i, 1); continue; }
        let hit = false;
        for (let j = enemies.length - 1; j >= 0; j -= 1) {
          const e = enemies[j];
          if (e.dead) continue;
          if (Math.abs(b.x - e.x) < e.r * 0.86 && Math.abs(b.y - e.y) < e.r * 0.86) {
            e.hp -= 1;
            e.hit = 0.12;
            hit = true;
            burst(particles, b.x, b.y, '#d4ff3f', 3, 80);
            if (e.hp <= 0) {
              e.dead = true;
              score += e.value;
              if (score > best) best = score;
              api.submitScore(score);
              burst(particles, e.x, e.y, e.type === 'tank' ? '#ffcf5c' : e.type === 'zig' ? '#b197fc' : '#ff6b6b', 18, 230);
            }
            break;
          }
        }
        if (hit) bullets.splice(i, 1);
      }

      for (let i = enemies.length - 1; i >= 0; i -= 1) {
        const e = enemies[i];
        if (e.dead || e.y > H + 70) { enemies.splice(i, 1); continue; }
        e.t += dt;
        e.hit = Math.max(0, e.hit - dt);
        e.y += e.speed * dt;
        if (e.type === 'zig') e.x = Core.clamp(e.baseX + Math.sin(e.t * e.freq) * e.amp, 34, W - 34);
        e.fireTimer -= dt;
        if (e.fireTimer <= 0 && e.y > 40 && e.y < H - 190 && enemyBullets.length < 4) {
          e.fireTimer = (e.type === 'tank' ? 1.25 : 1.8) + Math.random() * 1.3;
          const ang = Math.atan2(player.y - e.y, player.x - e.x);
          const sp = 236 + Math.min(70, elapsed * 0.8);
          enemyBullets.push({ x: e.x, y: e.y + e.r * 0.55, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: 6 });
        }
        if (player.invuln <= 0 && Math.abs(e.x - player.x) < 22 + e.r * 0.62 && Math.abs(e.y - player.y) < 22 + e.r * 0.62) {
          e.dead = true;
          burst(particles, e.x, e.y, '#ff6b6b', 16, 220);
          hitPlayer();
          if (!alive) break;
        }
      }

      for (let i = enemyBullets.length - 1; i >= 0; i -= 1) {
        const b = enemyBullets[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < -24 || b.x > W + 24 || b.y < -24 || b.y > H + 24) { enemyBullets.splice(i, 1); continue; }
        if (player.invuln <= 0 && Math.abs(b.x - player.x) < 19 && Math.abs(b.y - player.y) < 23) {
          enemyBullets.splice(i, 1);
          hitPlayer();
          if (!alive) break;
        }
      }
    }

    function drawEnemy(e) {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.shadowColor = e.type === 'tank' ? '#ffcf5c' : e.type === 'zig' ? '#b197fc' : '#ff6b6b';
      ctx.shadowBlur = 16;
      const body = e.hit > 0 ? '#ffffff' : e.type === 'tank' ? '#ffcf5c' : e.type === 'zig' ? '#b197fc' : '#ff6b6b';
      ctx.fillStyle = body;
      ctx.beginPath();
      if (e.type === 'tank') {
        for (let i = 0; i < 6; i += 1) {
          const a = Math.PI / 6 + i * TAU / 6;
          const px = Math.cos(a) * e.r;
          const py = Math.sin(a) * e.r;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
      } else if (e.type === 'zig') {
        ctx.moveTo(0, e.r);
        ctx.lineTo(-e.r * 0.92, 0);
        ctx.lineTo(-e.r * 0.45, -e.r * 0.72);
        ctx.lineTo(0, -e.r * 0.36);
        ctx.lineTo(e.r * 0.45, -e.r * 0.72);
        ctx.lineTo(e.r * 0.92, 0);
        ctx.closePath();
      } else {
        ctx.moveTo(0, e.r);
        ctx.lineTo(-e.r, -e.r * 0.5);
        ctx.lineTo(-e.r * 0.44, -e.r * 0.24);
        ctx.lineTo(0, -e.r * 0.6);
        ctx.lineTo(e.r * 0.44, -e.r * 0.24);
        ctx.lineTo(e.r, -e.r * 0.5);
        ctx.closePath();
      }
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(8, 10, 28, 0.72)';
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 0.3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff4c2';
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 0.13, 0, TAU);
      ctx.fill();
      if (e.type === 'tank') {
        for (let i = 0; i < e.maxHp; i += 1) {
          ctx.fillStyle = i < e.hp ? '#d4ff3f' : 'rgba(255, 255, 255, 0.2)';
          ctx.fillRect(-16 + i * 9, -e.r - 12, 6, 4);
        }
      }
      ctx.restore();
    }

    function drawShip() {
      ctx.save();
      ctx.translate(player.x, player.y);
      if (player.invuln > 0 && Math.floor(clock * 18) % 2 === 0) ctx.globalAlpha = 0.45;
      const flame = 12 + Math.sin(clock * 42) * 5;
      ctx.fillStyle = '#ff9a3d';
      ctx.beginPath();
      ctx.moveTo(-11, 17); ctx.lineTo(0, 24 + flame); ctx.lineTo(11, 17);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff3a8';
      ctx.beginPath();
      ctx.moveTo(-5, 18); ctx.lineTo(0, 19 + flame * 0.6); ctx.lineTo(5, 18);
      ctx.closePath();
      ctx.fill();
      ctx.shadowColor = 'rgba(77, 227, 255, 0.8)';
      ctx.shadowBlur = 22;
      const body = ctx.createLinearGradient(0, -30, 0, 22);
      body.addColorStop(0, '#e2fcff');
      body.addColorStop(0.45, '#4de3ff');
      body.addColorStop(1, '#2563eb');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(0, -31);
      ctx.lineTo(23, 17);
      ctx.lineTo(10, 12);
      ctx.lineTo(0, 20);
      ctx.lineTo(-10, 12);
      ctx.lineTo(-23, 17);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(226, 252, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.fillStyle = 'rgba(7, 12, 34, 0.58)';
      ctx.beginPath();
      ctx.moveTo(0, -16); ctx.lineTo(10, 5); ctx.lineTo(0, 2); ctx.lineTo(-10, 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d4ff3f';
      ctx.beginPath();
      ctx.arc(0, 6, 5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#04051a');
      bg.addColorStop(0.55, '#0b0a2c');
      bg.addColorStop(1, '#1a1044');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      const neb = ctx.createRadialGradient(760, 130, 20, 760, 130, 360);
      neb.addColorStop(0, 'rgba(124, 58, 237, 0.25)');
      neb.addColorStop(1, 'rgba(124, 58, 237, 0)');
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, W, H);
      const neb2 = ctx.createRadialGradient(180, 520, 20, 180, 520, 330);
      neb2.addColorStop(0, 'rgba(14, 165, 233, 0.16)');
      neb2.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.fillStyle = neb2;
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      if (shake > 0) {
        const mag = 10 * (shake / 0.36);
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      for (let i = 0; i < stars.length; i += 1) {
        const s = stars[i];
        const tw = 0.45 + Math.sin(clock * 2.2 + s.tw) * 0.35;
        ctx.fillStyle = 'rgba(255, 255, 255, ' + Math.max(0.12, tw) * s.z + ')';
        if (s.r > 1.7) ctx.fillRect(s.x, s.y, s.r * 2.2, 1.6);
        else { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill(); }
      }

      for (let i = 0; i < bullets.length; i += 1) {
        const b = bullets[i];
        ctx.save();
        ctx.shadowColor = '#d4ff3f';
        ctx.shadowBlur = 14;
        fillRR(ctx, b.x - 2.5, b.y, 5, 18, 2.5, '#d4ff3f');
        ctx.restore();
      }
      for (let i = 0; i < enemyBullets.length; i += 1) {
        const b = enemyBullets[i];
        ctx.save();
        ctx.shadowColor = '#ff6b6b';
        ctx.shadowBlur = 14;
        ctx.fillStyle = '#ff6b6b';
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffe4de';
        ctx.beginPath(); ctx.arc(b.x - 1.5, b.y - 1.5, 2.2, 0, TAU); ctx.fill();
        ctx.restore();
      }

      for (let i = 0; i < enemies.length; i += 1) if (!enemies[i].dead) drawEnemy(enemies[i]);
      if (alive) drawShip();
      drawParticles(ctx, particles);
      ctx.restore();

      drawStat(ctx, 22, 20, 'SCORE', score, false);
      drawStat(ctx, W - 178, 20, 'BEST', best, true);
      ctx.save();
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.font = '700 10px ' + MONO;
      ctx.fillText('LIVES', W - 36, 94);
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(W - 46 - i * 24, 116, 7, 0, TAU);
        ctx.fillStyle = i < lives ? '#4de3ff' : 'rgba(255, 255, 255, 0.14)';
        ctx.fill();
      }
      ctx.restore();

      if (alive && elapsed < 7) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 0.62 - elapsed * 0.06);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 13px ' + MONO;
        ctx.fillText('MOVE: A D / ARROWS / MOUSE  ·  AUTO-FIRE ON', W / 2, H - 22);
        ctx.restore();
      }
    }

    function onPointerMove(e) {
      targetX = Core.clamp(canvasPoint(canvas, e).x, 36, W - 36);
    }
    function onPointerDown(e) {
      e.preventDefault();
      targetX = Core.clamp(canvasPoint(canvas, e).x, 36, W - 36);
      canvas.focus({ preventScroll: true });
    }
    function onPointerUp(e) {
      if (e.pointerType !== 'mouse') targetX = null;
    }
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });

    reset();
    draw();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Neon Pong
     ========================================================================== */

  register('pong', function (root, api) {
    const made = makeCanvas(root, 'Neon Pong. Move your paddle with the mouse, touch, W and S, or the up and down arrows. First to seven wins.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const PADDLE_W = 16;
    const PADDLE_H = 112;
    const PLAYER_X = 46;
    const CPU_X = W - 46 - PADDLE_W;
    const TARGET = 7;
    const TOP = 12;
    const BOTTOM = H - 12;

    let playerY = H / 2;
    let cpuY = H / 2;
    let ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 11 };
    let speed = 430;
    let scores = [0, 0];
    let running = true;
    let serveDelay = 1.0;
    let serveDir = Math.random() < 0.5 ? -1 : 1;
    let trail = [];
    let pointerY = null;
    let flash = 0;
    let clock = 0;
    let streak = 0;

    function reset() {
      clearOverlay(root);
      playerY = H / 2;
      cpuY = H / 2;
      ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 11 };
      speed = 430;
      scores = [0, 0];
      running = true;
      serveDelay = 1.0;
      serveDir = Math.random() < 0.5 ? -1 : 1;
      trail = [];
      pointerY = null;
      flash = 0;
    }

    function serve() {
      ball.x = W / 2;
      ball.y = H / 2;
      const angle = (Math.random() - 0.5) * 0.72;
      ball.vx = Math.cos(angle) * speed * serveDir;
      ball.vy = Math.sin(angle) * speed;
      serveDir *= -1;
      trail = [];
    }

    function point(scorer) {
      if (!running) return;
      scores[scorer] += 1;
      flash = 0.36;
      if (scores[scorer] >= TARGET) {
        running = false;
        if (scorer === 0) {
          streak += 1;
          api.submitScore(streak);
          showOverlay(root, {
            title: 'You win!',
            text: 'Final score ' + scores[0] + ' – ' + scores[1] + '. First to ' + TARGET + '. Win streak: ' + streak + '.',
            button: 'Play again',
            onButton: reset
          });
        } else {
          streak = 0;
          showOverlay(root, {
            title: 'CPU wins',
            text: 'Final score ' + scores[0] + ' – ' + scores[1] + '. The CPU got to ' + TARGET + ' first.',
            button: 'Play again',
            onButton: reset
          });
        }
        return;
      }
      ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 11 };
      trail = [];
      speed = 430;
      serveDelay = 1.05;
    }

    function stepBall(h) {
      ball.x += ball.vx * h;
      ball.y += ball.vy * h;

      if (ball.y - ball.r < TOP) { ball.y = TOP + ball.r; ball.vy = Math.abs(ball.vy); }
      if (ball.y + ball.r > BOTTOM) { ball.y = BOTTOM - ball.r; ball.vy = -Math.abs(ball.vy); }

      if (ball.x - ball.r > W) { point(0); return; }
      if (ball.x + ball.r < 0) { point(1); return; }

      if (ball.vx < 0 && ball.x - ball.r <= PLAYER_X + PADDLE_W && ball.x + ball.r >= PLAYER_X &&
          ball.y + ball.r >= playerY - PADDLE_H / 2 && ball.y - ball.r <= playerY + PADDLE_H / 2) {
        const hit = Core.clamp((ball.y - playerY) / (PADDLE_H / 2), -1, 1);
        speed = Math.min(760, Math.hypot(ball.vx, ball.vy) + 22);
        const angle = hit * 0.95;
        ball.vx = Math.cos(angle) * speed;
        ball.vy = Math.sin(angle) * speed;
        ball.x = PLAYER_X + PADDLE_W + ball.r + 0.5;
        trail = [];
      }

      if (ball.vx > 0 && ball.x + ball.r >= CPU_X && ball.x - ball.r <= CPU_X + PADDLE_W &&
          ball.y + ball.r >= cpuY - PADDLE_H / 2 && ball.y - ball.r <= cpuY + PADDLE_H / 2) {
        const hit = Core.clamp((ball.y - cpuY) / (PADDLE_H / 2), -1, 1);
        speed = Math.min(760, Math.hypot(ball.vx, ball.vy) + 22);
        const angle = hit * 0.95;
        ball.vx = -Math.cos(angle) * speed;
        ball.vy = Math.sin(angle) * speed;
        ball.x = CPU_X - ball.r - 0.5;
        trail = [];
      }
    }

    function update(dt) {
      clock += dt;
      flash = Math.max(0, flash - dt);
      if (!running) return;

      const up = keys.pressed.has('arrowup') || keys.pressed.has('w');
      const down = keys.pressed.has('arrowdown') || keys.pressed.has('s');
      if (up || down) pointerY = null;
      if (pointerY !== null) {
        playerY += Core.clamp(pointerY - playerY, -760 * dt, 760 * dt);
      } else {
        playerY += ((down ? 1 : 0) - (up ? 1 : 0)) * 640 * dt;
      }
      playerY = Core.clamp(playerY, PADDLE_H / 2 + 10, H - PADDLE_H / 2 - 10);

      const cpuTarget = ball.vx > 0 ? ball.y + Math.sin(clock * 2.2) * 16 : H / 2;
      cpuY += Core.clamp(cpuTarget - cpuY, -410 * dt, 410 * dt);
      cpuY = Core.clamp(cpuY, PADDLE_H / 2 + 10, H - PADDLE_H / 2 - 10);

      if (serveDelay > 0) {
        serveDelay -= dt;
        if (serveDelay <= 0) serve();
        return;
      }

      const steps = Math.max(1, Math.ceil(speed * dt / 7));
      for (let s = 0; s < steps && running; s += 1) stepBall(dt / steps);
      if (!running) return;

      trail.unshift({ x: ball.x, y: ball.y });
      if (trail.length > 14) trail.pop();
    }

    function drawPaddle(x, y, colorTop, colorBottom, glow) {
      ctx.save();
      ctx.shadowColor = glow;
      ctx.shadowBlur = 24;
      const grad = ctx.createLinearGradient(0, y - PADDLE_H / 2, 0, y + PADDLE_H / 2);
      grad.addColorStop(0, colorTop);
      grad.addColorStop(1, colorBottom);
      fillRR(ctx, x, y - PADDLE_H / 2, PADDLE_W, PADDLE_H, 8, grad);
      ctx.restore();
      fillRR(ctx, x + 4, y - PADDLE_H / 2 + 10, 4, PADDLE_H - 20, 2, 'rgba(255, 255, 255, 0.38)');
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#04050d');
      bg.addColorStop(0.55, '#090f24');
      bg.addColorStop(1, '#141138');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      const halo = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, 420);
      halo.addColorStop(0, 'rgba(77, 227, 255, 0.1)');
      halo.addColorStop(1, 'rgba(77, 227, 255, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, H);

      strokeRR(ctx, 12.5, 12.5, W - 25, H - 25, 16, 'rgba(255, 255, 255, 0.07)', 2);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 14]);
      ctx.beginPath();
      ctx.moveTo(W / 2, 22);
      ctx.lineTo(W / 2, H - 22);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 84px ' + DISPLAY;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.fillText(String(scores[0]), W / 2 - 104, 88);
      ctx.fillText(String(scores[1]), W / 2 + 104, 88);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.font = '700 12px ' + MONO;
      ctx.fillText('FIRST TO ' + TARGET, W / 2, 132);
      ctx.restore();

      for (let i = trail.length - 1; i >= 0; i -= 1) {
        const t = trail[i];
        const k = 1 - i / trail.length;
        ctx.globalAlpha = k * k * 0.35;
        ctx.fillStyle = '#ffe066';
        ctx.beginPath();
        ctx.arc(t.x, t.y, ball.r * (0.35 + k * 0.6), 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      drawPaddle(PLAYER_X, playerY, '#f4ffc4', '#9dcc19', 'rgba(212, 255, 63, 0.85)');
      drawPaddle(CPU_X, cpuY, '#ffc2ae', '#ff5a4f', 'rgba(255, 107, 74, 0.85)');

      ctx.save();
      ctx.shadowColor = 'rgba(255, 224, 102, 0.9)';
      ctx.shadowBlur = 24;
      ctx.fillStyle = '#fff6cf';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, TAU);
      ctx.fill();
      ctx.restore();
      if (serveDelay > 0 && running) {
        const ring = 26 + Math.sin(clock * 5) * 5;
        ctx.strokeStyle = 'rgba(212, 255, 63, ' + (0.35 + Math.sin(clock * 5) * 0.18) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, ring, 0, TAU);
        ctx.stroke();
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.font = '700 13px ' + MONO;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('GET READY', W / 2, 414);
        ctx.restore();
      }

      if (flash > 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, ' + (flash * 0.22) + ')';
        ctx.fillRect(0, 0, W, H);
      }

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.font = '600 12px ' + MONO;
      ctx.fillText('MOVE: MOUSE / TOUCH / W S / ↑ ↓', W / 2, H - 28);
      ctx.restore();

      if (running && serveDelay <= 0 && !trail.length) {
        // no-op: kept for stable frame timing
      }
    }

    const keys = bindKeys({
      keys: ['arrowup', 'arrowdown', 'w', 's'],
      onDown: function (k) {
        if (k === 'arrowup' || k === 'arrowdown' || k === 'w' || k === 's') pointerY = null;
      }
    });

    function onPointerMove(e) {
      pointerY = Core.clamp(canvasPoint(canvas, e).y, PADDLE_H / 2 + 10, H - PADDLE_H / 2 - 10);
    }
    function onPointerDown(e) {
      e.preventDefault();
      pointerY = Core.clamp(canvasPoint(canvas, e).y, PADDLE_H / 2 + 10, H - PADDLE_H / 2 - 10);
      canvas.focus({ preventScroll: true });
    }
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });

    reset();
    draw();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Dino Dash
     ========================================================================== */

  register('dino', function (root, api) {
    const made = makeCanvas(root, 'Dino Dash. Press Space, the up arrow, W, or tap to jump. Release early for a shorter jump.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const GROUND = 540;
    const GRAVITY = 2400;
    const JUMP = -910;
    const DINO_W = 54;
    const DINO_H = 64;
    const JUMP_KEYS = [' ', 'spacebar', 'arrowup', 'w'];

    let dino = { x: 150, y: GROUND - DINO_H, vy: 0, onGround: true };
    let obstacles = [];
    let particles = [];
    let started = false;
    let alive = true;
    let speed = 420;
    let distance = 0;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let nextSpawnAt = 700;
    let groundOffset = 0;
    let runPhase = 0;
    let dustAcc = 0;
    let clock = 0;
    const CLOUDS = [{ x: 90, y: 104, s: 1 }, { x: 360, y: 72, s: 0.68 }, { x: 640, y: 142, s: 0.92 }, { x: 880, y: 88, s: 0.6 }];

    function reset() {
      clearOverlay(root);
      dino = { x: 150, y: GROUND - DINO_H, vy: 0, onGround: true };
      obstacles = [];
      particles = [];
      started = false;
      alive = true;
      speed = 420;
      distance = 0;
      score = 0;
      nextSpawnAt = 700;
      groundOffset = 0;
      runPhase = 0;
      dustAcc = 0;
      clock = 0;
    }

    function jump() {
      if (!alive) return;
      started = true;
      if (dino.onGround) {
        dino.vy = JUMP;
        dino.onGround = false;
        for (let i = 0; i < 5; i += 1) {
          particles.push({
            x: dino.x + 10 + Math.random() * 26, y: GROUND - 4,
            vx: -40 - Math.random() * 90, vy: -30 - Math.random() * 50,
            life: 0.32, max: 0.32, size: 2 + Math.random() * 2.5, color: '#ffcf6a'
          });
        }
      }
    }

    function die() {
      if (!alive) return;
      alive = false;
      if (score > best) best = score;
      api.submitScore(score);
      let title = 'Wipeout!';
      if (score >= 55) title = 'Speed demon!';
      else if (score >= 22) title = 'Nice run!';
      showOverlay(root, {
        title: title,
        text: 'You scored ' + score + ' points. Best: ' + best + '.',
        button: 'Run again',
        onButton: reset
      });
    }

    const keys = bindKeys({
      keys: JUMP_KEYS,
      onDown: function (k, e) {
        if (!e.repeat) jump();
      },
      onUp: function (k) {
        if (k === ' ' || k === 'spacebar' || k === 'arrowup' || k === 'w') releaseJump();
      }
    });
    function releaseJump() {
      if (alive && started && dino.vy < -390) dino.vy = -390;
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 110);
      if (!alive || !started) return;

      speed = Math.min(840, 420 + score * 1.15);
      const move = speed * dt;
      distance += move;
      score = Math.floor(distance / 10);
      if (score > best) { best = score; api.submitScore(score); }
      groundOffset = (groundOffset + move) % 80;
      runPhase += move;

      dino.vy += GRAVITY * dt;
      dino.y += dino.vy * dt;
      if (dino.y + DINO_H >= GROUND) {
        if (!dino.onGround && dino.vy > 300) {
          for (let i = 0; i < 4; i += 1) {
            particles.push({
              x: dino.x + 8 + Math.random() * 30, y: GROUND - 3,
              vx: -50 - Math.random() * 70, vy: -20 - Math.random() * 40,
              life: 0.28, max: 0.28, size: 2 + Math.random() * 2, color: '#ffcf6a'
            });
          }
        }
        dino.y = GROUND - DINO_H;
        dino.vy = 0;
        dino.onGround = true;
      }

      dustAcc += dt;
      if (dustAcc > 0.16 && dino.onGround) {
        dustAcc = 0;
        particles.push({
          x: dino.x + 6, y: GROUND - 4, vx: -70 - Math.random() * 70, vy: -18 - Math.random() * 30,
          life: 0.3, max: 0.3, size: 2 + Math.random() * 2, color: '#ffcf6a'
        });
      }

      if (distance >= nextSpawnAt) {
        const roll = Math.random();
        let type = 'single';
        if (roll > 0.74) type = 'tall';
        else if (roll > 0.36) type = 'double';
        const dims = { single: { w: 30, h: 58 }, double: { w: 58, h: 68 }, tall: { w: 34, h: 94 } };
        obstacles.push({ x: W + 30, w: dims[type].w, h: dims[type].h, type: type, passed: false });
        const gapTime = Math.max(0.86, 1.04 + Math.random() * 0.74 - Math.min(0.2, score / 500));
        nextSpawnAt = distance + speed * gapTime;
      }

      for (let i = obstacles.length - 1; i >= 0; i -= 1) {
        const o = obstacles[i];
        o.x -= move;
        if (!o.passed && o.x + o.w < dino.x) o.passed = true;
        if (o.x + o.w < -24) { obstacles.splice(i, 1); continue; }
        const dx = dino.x + 8;
        const dy = dino.y + 7;
        const dw = DINO_W - 16;
        const dh = DINO_H - 9;
        const ox = o.x + 4;
        const oy = GROUND - o.h + 6;
        const ow = o.w - 8;
        const oh = o.h - 6;
        if (dx < ox + ow && dx + dw > ox && dy < oy + oh && dy + dh > oy) {
          burst(particles, dino.x + 30, dino.y + 30, '#d4ff3f', 16, 210);
          die();
          return;
        }
      }
    }

    function drawCloud(x, y, s, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(x, y, 42 * s, 13 * s, 0, 0, TAU);
      ctx.ellipse(x + 26 * s, y - 9 * s, 26 * s, 12 * s, 0, 0, TAU);
      ctx.ellipse(x - 24 * s, y - 4 * s, 20 * s, 10 * s, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function drawMesas(offset, baseY, color, alpha, scale) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      for (let i = -1; i < 3; i += 1) {
        const bx = i * 520 - offset;
        ctx.beginPath();
        ctx.moveTo(bx, GROUND + 30);
        ctx.lineTo(bx, baseY);
        ctx.lineTo(bx + 52 * scale, baseY - 52 * scale);
        ctx.lineTo(bx + 96 * scale, baseY - 62 * scale);
        ctx.lineTo(bx + 136 * scale, baseY - 24 * scale);
        ctx.lineTo(bx + 190 * scale, baseY - 78 * scale);
        ctx.lineTo(bx + 232 * scale, baseY - 92 * scale);
        ctx.lineTo(bx + 276 * scale, baseY - 46 * scale);
        ctx.lineTo(bx + 324 * scale, baseY - 64 * scale);
        ctx.lineTo(bx + 364 * scale, baseY - 26 * scale);
        ctx.lineTo(bx + 430 * scale, baseY - 80 * scale);
        ctx.lineTo(bx + 478 * scale, baseY - 66 * scale);
        ctx.lineTo(bx + 520 * scale, baseY);
        ctx.lineTo(bx + 520 * scale, GROUND + 30);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    function drawCactus(baseX, height, thick) {
      const w = thick || 17;
      ctx.save();
      ctx.lineJoin = 'round';
      const fill = '#2fbf71';
      const stroke = '#0e5c44';
      const left = baseX - w / 2;
      const leftArmX = left - 13;
      const rightArmX = left + w - 1;
      const armY = GROUND - height * 0.58;
      // left arm
      fillRR(ctx, leftArmX, armY, 13, 10, 5, fill);
      fillRR(ctx, leftArmX, armY - 18, 13, 27, 6, fill);
      strokeRR(ctx, leftArmX, armY - 18, 13, 27, 6, stroke, 2.4);
      // right arm
      fillRR(ctx, rightArmX, armY + 10, 13, 10, 5, fill);
      fillRR(ctx, rightArmX, armY - 6, 13, 25, 6, fill);
      strokeRR(ctx, rightArmX, armY - 6, 13, 25, 6, stroke, 2.4);
      // trunk
      fillRR(ctx, left, GROUND - height, w, height, w / 2, fill);
      strokeRR(ctx, left, GROUND - height, w, height, w / 2, stroke, 2.6);
      // highlight
      fillRR(ctx, left + 4, GROUND - height + 9, 3.5, height - 24, 1.75, 'rgba(180, 255, 210, 0.36)');
      // tiny needles
      ctx.strokeStyle = 'rgba(10, 70, 50, 0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let y = GROUND - height + 18; y < GROUND - 10; y += 18) {
        ctx.moveTo(left + 2, y); ctx.lineTo(left - 4, y - 4);
        ctx.moveTo(left + w - 2, y + 6); ctx.lineTo(left + w + 4, y + 2);
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawDino() {
      ctx.save();
      ctx.translate(dino.x, dino.y);
      const swing = dino.onGround && started && alive ? Math.sin(runPhase * 0.052) * 5.5 : 0;
      const tuck = dino.onGround ? 0 : 4;
      ctx.shadowColor = 'rgba(30, 8, 44, 0.35)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 6;
      // tail
      ctx.fillStyle = '#d4ff3f';
      ctx.beginPath();
      ctx.moveTo(8, 36); ctx.lineTo(-14, 28); ctx.lineTo(-8, 42); ctx.lineTo(8, 48);
      ctx.closePath();
      ctx.fill();
      // body
      fillRR(ctx, 3, 30, 41, 26, 12, '#d4ff3f');
      // head
      fillRR(ctx, 22, 3, 34, 31, 13, '#d4ff3f');
      fillRR(ctx, 45, 18, 15, 14, 6.5, '#d4ff3f');
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#6a9410';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      rr(ctx, 22, 3, 34, 31, 13); ctx.stroke();
      rr(ctx, 45, 18, 15, 14, 6.5); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(46, 13); ctx.lineTo(50, 13);
      ctx.strokeStyle = '#173a1a';
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(48, 13, 1.3, 0, TAU); ctx.fillStyle = '#173a1a'; ctx.fill();
      // eye
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(43, 11, 5.4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#14200d';
      ctx.beginPath(); ctx.arc(44.6, 11.4, 2.7, 0, TAU); ctx.fill();
      // smile
      ctx.strokeStyle = '#4e7010';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(48, 26); ctx.lineTo(55, 25);
      ctx.stroke();
      // arm
      fillRR(ctx, 8, 38, 16, 7, 3.5, '#b7e635');
      // legs
      ctx.fillStyle = '#b7e635';
      fillRR(ctx, 11 + swing + tuck * 0.4, 50, 10, 14 - tuck, 4.5, '#b7e635');
      fillRR(ctx, 28 - swing - tuck * 0.4, 50, 10, 14 - tuck, 4.5, '#b7e635');
      ctx.restore();
    }

    function draw() {
      const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
      sky.addColorStop(0, '#20124e');
      sky.addColorStop(0.42, '#74307e');
      sky.addColorStop(0.7, '#d65b78');
      sky.addColorStop(0.88, '#ff9a5c');
      sky.addColorStop(1, '#ffcf7a');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      for (let i = 0; i < 18; i += 1) {
        const x = (i * 157 + 29) % W;
        const y = (i * 71 + 18) % 210;
        ctx.fillStyle = 'rgba(255, 255, 255, ' + (0.18 + (i % 3) * 0.12) + ')';
        ctx.beginPath();
        ctx.arc(x, y, i % 4 === 0 ? 1.8 : 1.1, 0, TAU);
        ctx.fill();
      }

      ctx.save();
      ctx.fillStyle = '#ffe8a3';
      ctx.globalAlpha = 0.9;
      ctx.shadowColor = '#ffe8a3';
      ctx.shadowBlur = 50;
      ctx.beginPath();
      ctx.arc(766, 386, 88, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff4cc';
      ctx.beginPath();
      ctx.arc(766, 386, 62, 0, TAU);
      ctx.fill();
      ctx.restore();

      for (let i = 0; i < CLOUDS.length; i += 1) {
        const c = CLOUDS[i];
        const span = W + 220;
        const x = (((c.x - distance * 0.025) % span) + span) % span - 110;
        drawCloud(x, c.y, c.s, 0.3);
      }

      drawMesas((distance * 0.08) % 520, GROUND - 16, '#4a2167', 0.6, 0.92);
      drawMesas((distance * 0.16) % 520, GROUND - 2, '#2c1547', 0.9, 0.64);

      ctx.fillStyle = '#1a102d';
      ctx.fillRect(0, GROUND, W, H - GROUND);
      ctx.fillStyle = '#ffcf6a';
      ctx.fillRect(0, GROUND, W, 5);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.fillRect(0, GROUND + 5, W, 6);

      ctx.fillStyle = 'rgba(255, 207, 106, 0.32)';
      for (let i = 0; i < 15; i += 1) {
        const x = i * 80 - groundOffset;
        fillRR(ctx, x, GROUND + 24, 30, 4, 2, 'rgba(255, 207, 106, 0.28)');
        fillRR(ctx, x + 46, GROUND + 48, 14, 4, 2, 'rgba(255, 207, 106, 0.18)');
      }

      for (let i = 0; i < obstacles.length; i += 1) {
        const o = obstacles[i];
        if (o.type === 'double') {
          drawCactus(o.x + 14, o.h - 10, 15);
          drawCactus(o.x + 43, o.h, 17);
        } else {
          drawCactus(o.x + o.w / 2, o.h, o.type === 'tall' ? 19 : 17);
        }
      }

      if (alive) drawDino();
      drawParticles(ctx, particles);

      drawStat(ctx, 22, 20, 'SCORE', score, false);
      drawStat(ctx, W - 178, 20, 'BEST', best, true);

      if (!started) {
        const alpha = 0.82 + Math.sin(clock * 4.5) * 0.12;
        ctx.save();
        ctx.globalAlpha = alpha;
        fillRR(ctx, W / 2 - 174, 430, 348, 50, 25, 'rgba(15, 8, 36, 0.66)');
        strokeRR(ctx, W / 2 - 174, 430, 348, 50, 25, 'rgba(255, 255, 255, 0.22)', 1.5);
        ctx.fillStyle = '#ffe7a8';
        ctx.font = '700 15px ' + MONO;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('SPACE / TAP TO START', W / 2, 455);
        ctx.restore();
      }
    }

    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      jump();
    }
    function onPointerUp(e) {
      if (e) e.preventDefault();
      releaseJump();
    }
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });

    reset();
    draw();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Lights Out
     ========================================================================== */

  register('lightsout', function (root, api) {
    const wrap = domGame(root);
    wrap.innerHTML = '<div class="lo">' +
      '<div class="lo-head">' +
        '<div><div class="lo-title">Lights Out</div><div class="lo-sub">Turn off every light.</div></div>' +
        '<div class="lo-stats">' +
          '<div class="score-box"><span>Moves</span><strong data-role="moves">0</strong></div>' +
          '<div class="score-box"><span>Lit</span><strong data-role="lit">0</strong></div>' +
        '</div>' +
      '</div>' +
      '<div class="lo-board" role="grid" aria-label="Lights Out board, 5 by 5"></div>' +
      '<p class="lo-help">Each tap flips that light and its neighbours. Clear the board in as few moves as possible.</p>' +
    '</div>';
    const game = wrap.firstElementChild;
    const boardEl = game.querySelector('.lo-board');
    const movesEl = game.querySelector('[data-role="moves"]');
    const litEl = game.querySelector('[data-role="lit"]');

    const SIZE = 5;
    const cells = [];
    for (let i = 0; i < SIZE * SIZE; i += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lo-cell';
      btn.dataset.i = String(i);
      btn.dataset.on = 'false';
      boardEl.appendChild(btn);
      cells.push(btn);
    }

    let grid = Core.solvedLights(SIZE);
    let moves = 0;
    let over = false;

    function sync() {
      let lit = 0;
      for (let r = 0; r < SIZE; r += 1) {
        for (let c = 0; c < SIZE; c += 1) {
          const i = r * SIZE + c;
          const on = grid[r][c];
          if (on) lit += 1;
          cells[i].dataset.on = String(on);
          cells[i].setAttribute('aria-pressed', String(on));
          cells[i].setAttribute('aria-label', 'Row ' + (r + 1) + ' column ' + (c + 1) + ', light ' + (on ? 'on' : 'off'));
        }
      }
      movesEl.textContent = String(moves);
      litEl.textContent = String(lit);
    }

    function reset() {
      clearOverlay(root);
      grid = Core.scrambleLights(SIZE, 10, Math.random);
      moves = 0;
      over = false;
      sync();
    }

    function onBoardClick(e) {
      const cell = e.target.closest('.lo-cell');
      if (!cell || over) return;
      const idx = Number(cell.dataset.i);
      const r = Math.floor(idx / SIZE);
      const c = idx % SIZE;
      grid = Core.toggleLights(grid, r, c);
      moves += 1;
      sync();
      if (Core.isLightsOut(grid)) {
        over = true;
        api.submitScore(moves);
        showOverlay(root, {
          title: 'Lights out!',
          text: 'Solved in ' + moves + ' move' + (moves === 1 ? '' : 's') + '.',
          button: 'Play again',
          onButton: reset
        });
      }
    }

    boardEl.addEventListener('click', onBoardClick);
    reset();

    return function destroy() {
      boardEl.removeEventListener('click', onBoardClick);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Sudoku
     ========================================================================== */

  register('sudoku', function (root, api) {
    const wrap = domGame(root);
    wrap.innerHTML = '<div class="sd">' +
      '<div class="sd-top">' +
        '<div class="sd-info"><span class="sd-chip">Time <strong data-role="time">0:00</strong></span><span class="sd-chip">Mistakes <strong data-role="mistakes">0</strong></span></div>' +
        '<span class="sd-status" data-role="status" aria-live="polite">Pick a cell, then a number</span>' +
      '</div>' +
      '<div class="sd-board" data-role="board" role="grid" aria-label="Sudoku board"></div>' +
      '<div class="sd-pad" data-role="pad">' +
        [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<button class="sd-num" type="button" data-num="' + n + '">' + n + '</button>'; }).join('') +
        '<button class="sd-num is-text" type="button" data-action="erase">Erase</button>' +
        '<button class="sd-num is-text is-wide" type="button" data-action="new">New puzzle</button>' +
      '</div>' +
    '</div>';

    const boardEl = wrap.querySelector('[data-role="board"]');
    const padEl = wrap.querySelector('[data-role="pad"]');
    const timeEl = wrap.querySelector('[data-role="time"]');
    const mistakesEl = wrap.querySelector('[data-role="mistakes"]');
    const statusEl = wrap.querySelector('[data-role="status"]');
    let solution = [];
    let grid = [];
    let given = [];
    let selected = -1;
    let mistakes = 0;
    let elapsed = 0;
    let timerId = null;
    let started = false;
    let done = false;
    let cells = [];

    function fmtTime(total) {
      const m = Math.floor(total / 60);
      const s = total % 60;
      return m + ':' + String(s).padStart(2, '0');
    }

    function stopTimer() {
      if (timerId) { clearInterval(timerId); timerId = null; }
    }

    function startTimer() {
      if (timerId || done) return;
      timerId = setInterval(function () {
        elapsed += 1;
        timeEl.textContent = fmtTime(elapsed);
      }, 1000);
    }

    function buildGrid() {
      boardEl.innerHTML = '';
      cells = [];
      for (let i = 0; i < 81; i += 1) {
        const r = Math.floor(i / 9);
        const c = i % 9;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sd-cell';
        btn.dataset.i = String(i);
        btn.setAttribute('role', 'gridcell');
        if (c % 3 === 2 && c !== 8) btn.classList.add('is-box-right');
        if (r % 3 === 2 && r !== 8) btn.classList.add('is-box-bottom');
        boardEl.appendChild(btn);
        cells.push(btn);
      }
    }

    function render() {
      const conflicts = Core.sudokuConflictCells(grid);
      const selR = selected >= 0 ? Math.floor(selected / 9) : -1;
      const selC = selected >= 0 ? selected % 9 : -1;
      const selVal = selected >= 0 ? grid[selR][selC] : 0;
      for (let i = 0; i < 81; i += 1) {
        const r = Math.floor(i / 9);
        const c = i % 9;
        const v = grid[r][c];
        const btn = cells[i];
        btn.textContent = v ? String(v) : '';
        const isGiven = Boolean(given[r][c]);
        btn.classList.toggle('is-given', isGiven);
        btn.classList.toggle('is-user', !isGiven && v !== 0);
        btn.classList.toggle('is-selected', i === selected);
        btn.classList.toggle('is-peer', selected >= 0 && i !== selected &&
          (r === selR || c === selC || (Math.floor(r / 3) === Math.floor(selR / 3) && Math.floor(c / 3) === Math.floor(selC / 3))));
        btn.classList.toggle('is-same', Boolean(selVal) && v === selVal && i !== selected);
        btn.classList.toggle('is-conflict', conflicts[i]);
        btn.setAttribute('aria-label', 'Row ' + (r + 1) + ' column ' + (c + 1) + ', ' + (v ? String(v) : 'empty') + (isGiven ? ', given' : ''));
      }
    }

    function select(idx) {
      if (done) return;
      selected = idx;
      const r = Math.floor(idx / 9);
      const c = idx % 9;
      statusEl.textContent = given[r][c] ? 'Clue locked at row ' + (r + 1) + ', column ' + (c + 1) : 'Cell selected — pick a number';
      render();
    }

    function place(num) {
      if (done) return;
      if (selected < 0) { statusEl.textContent = 'Pick a cell first'; return; }
      const r = Math.floor(selected / 9);
      const c = selected % 9;
      if (given[r][c]) { statusEl.textContent = 'That clue is locked'; return; }
      if (num === 0) {
        if (!started) { started = true; startTimer(); }
        grid[r][c] = 0;
        statusEl.textContent = 'Cell cleared';
        render();
        return;
      }
      if (grid[r][c] === num) return;
      if (!started) { started = true; startTimer(); }
      grid[r][c] = num;
      if (num !== solution[r][c]) {
        mistakes += 1;
        mistakesEl.textContent = String(mistakes);
        statusEl.textContent = 'Not quite — keep going';
      } else {
        statusEl.textContent = 'Nice!';
      }
      render();
      let complete = true;
      for (let rr = 0; rr < 9 && complete; rr += 1) {
        for (let cc = 0; cc < 9; cc += 1) {
          if (grid[rr][cc] === 0) { complete = false; break; }
        }
      }
      if (complete && Core.sudokuIsValid(grid)) {
        done = true;
        stopTimer();
        statusEl.textContent = 'Solved!';
        api.submitScore(elapsed);
        showOverlay(root, {
          title: 'Puzzle solved!',
          text: 'You cracked it in ' + fmtTime(elapsed) + ' with ' + mistakes + ' mistake' + (mistakes === 1 ? '' : 's') + '.',
          button: 'New puzzle',
          onButton: reset
        });
      }
    }

    function moveSelection(dr, dc) {
      if (done) return;
      if (selected < 0) { selected = 40; render(); return; }
      let r = Math.floor(selected / 9) + dr;
      let c = selected % 9 + dc;
      r = Core.clamp(r, 0, 8);
      c = Core.clamp(c, 0, 8);
      selected = r * 9 + c;
      render();
    }

    function onBoardClick(e) {
      const cell = e.target.closest('.sd-cell');
      if (!cell) return;
      select(Number(cell.dataset.i));
    }

    function onPadClick(e) {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.num) place(Number(btn.dataset.num));
      else if (btn.dataset.action === 'erase') place(0);
      else if (btn.dataset.action === 'new') reset();
    }

    const keyMap = { arrowup: [-1, 0], arrowdown: [1, 0], arrowleft: [0, -1], arrowright: [0, 1] };
    const keys = bindKeys({
      keys: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'backspace', 'delete', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'],
      onDown: function (k, e, already) {
        if (k >= '1' && k <= '9') { if (e.repeat || already) return; place(Number(k)); return; }
        if (k === 'backspace' || k === 'delete' || k === '0') { place(0); return; }
        if (keyMap[k]) moveSelection(keyMap[k][0], keyMap[k][1]);
      }
    });

    function reset() {
      stopTimer();
      clearOverlay(root);
      const gen = Core.sudokuGenerate(36);
      solution = gen.solution;
      grid = gen.puzzle.map(function (row) { return row.slice(); });
      given = gen.puzzle.map(function (row) { return row.map(function (v) { return v !== 0; }); });
      selected = -1;
      mistakes = 0;
      elapsed = 0;
      started = false;
      done = false;
      timeEl.textContent = '0:00';
      mistakesEl.textContent = '0';
      statusEl.textContent = 'Pick a cell, then a number';
      buildGrid();
      render();
    }

    boardEl.addEventListener('click', onBoardClick);
    padEl.addEventListener('click', onPadClick);
    reset();

    return function destroy() {
      stopTimer();
      keys.destroy();
      boardEl.removeEventListener('click', onBoardClick);
      padEl.removeEventListener('click', onPadClick);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Word Guess
     ========================================================================== */

  register('wordguess', function (root, api) {
    const WORDS = ('ABOUT ABOVE ACTOR ADMIT ADOPT ADULT AFTER AGAIN AGENT AGREE AHEAD ALARM ALBUM ALERT ALIVE ALLOW ALONE ALONG AMBER AMONG ANGEL ANGLE ANGRY APART APPLE APPLY ARENA ARGUE ARISE ARRAY ASIDE AUDIO AVOID AWAKE AWARD AWARE BAKER BASIC BASIN BEACH BEGAN BEGIN BEING BELOW BENCH BIRTH BLACK BLAME BLIND BLOCK BLOOD BOARD BOOST BRAIN BRAND BRAVE BREAD BREAK BRIEF BRING BROAD BROKE BROWN BUILD BUILT CABLE CARRY CATCH CAUSE CHAIN CHAIR CHART CHASE CHEAP CHECK CHEST CHIEF CHILD CHOSE CIVIL CLAIM CLASS CLEAN CLEAR CLICK CLIMB CLOCK CLOSE COACH COAST COULD COUNT COURT COVER CRAFT CRASH CREAM CRIME CROSS CROWD CROWN CURVE CYCLE DAILY DANCE DEALT DEBUT DELAY DEPTH DOING DOUBT DOZEN DRAFT DRAMA DRAWN DREAM DRESS DRINK DRIVE DROVE EAGER EARLY EARTH EIGHT ELITE EMPTY ENEMY ENJOY ENTER ENTRY EQUAL ERROR EVENT EVERY EXACT EXIST EXTRA FAITH FALSE FAULT FIBER FIELD FIFTH FIFTY FIGHT FINAL FIRST FIXED FLASH FLEET FLOOR FLUID FOCUS FORCE FORTH FORTY FORUM FOUND FRAME FRAUD FRESH FRONT FRUIT FULLY FUNNY GIANT GIVEN GLASS GLOBE GOING GRACE GRADE GRAND GRANT GRASS GREAT GREEN GROUP GROWN GUARD GUESS GUEST GUIDE HAPPY HEART HEAVY HENCE HORSE HOTEL HOUSE HUMAN IDEAL IMAGE INDEX INNER INPUT ISSUE JOINT JUDGE KNOWN LABEL LARGE LASER LATER LAUGH LAYER LEARN LEAST LEAVE LEGAL LEVEL LIGHT LIMIT LOCAL LOGIC LOOSE LOVER LOWER LUCKY LUNCH MAGIC MAJOR MAKER MARCH MATCH MAYBE MAYOR MEANT MEDIA METAL MIGHT MINOR MINUS MIXED MODEL MONEY MONTH MORAL MOTOR MOUNT MOUSE MOUTH MOVIE MUSIC NEVER NEWLY NIGHT NOISE NORTH NOTED NOVEL NURSE OCCUR OCEAN OFFER OFTEN ORDER OTHER OUGHT PAINT PANEL PAPER PARTY PEACE PHASE PHONE PHOTO PIECE PILOT PITCH PLACE PLAIN PLANE PLANT PLATE POINT POUND POWER PRESS PRICE PRIDE PRIME PRINT PRIOR PRIZE PROOF PROUD PROVE QUEEN QUICK QUIET QUITE RADIO RAISE RANGE RAPID RATIO REACH READY REFER RIGHT RIVAL RIVER ROUGH ROUND ROUTE ROYAL RURAL SCALE SCENE SCOPE SCORE SENSE SERVE SEVEN SHALL SHAPE SHARE SHARP SHEET SHELF SHELL SHIFT SHIRT SHOCK SHOOT SHORT SHOWN SIGHT SINCE SIXTH SIXTY SKILL SLEEP SLIDE SMALL SMART SMILE SMOKE SOLID SOLVE SORRY SOUND SOUTH SPACE SPARE SPEAK SPEED SPEND SPENT SPLIT SPOKE SPORT STAFF STAGE STAKE STAND START STATE STEAM STEEL STICK STILL STOCK STONE STOOD STORE STORM STORY STRIP STUCK STUDY STUFF STYLE SUGAR SUITE SUPER SWEET TABLE TAKEN TASTE TEACH TEETH THANK THEFT THEIR THEME THERE THESE THICK THING THINK THIRD THOSE THREE THREW THROW TIGHT TIMES TIRED TITLE TODAY TOPIC TOTAL TOUCH TOUGH TOWER TRACK TRADE TRAIN TREAT TREND TRIAL TRIED TRUCK TRULY TRUST TRUTH TWICE UNDER UNION UNITY UNTIL UPPER UPSET URBAN USAGE USUAL VALID VALUE VIDEO VISIT VITAL VOICE WASTE WATCH WATER WHEEL WHERE WHICH WHILE WHITE WHOLE WHOSE WOMAN WOMEN WORLD WORRY WORSE WORST WORTH WOULD WOUND WRITE WRONG WROTE YIELD YOUNG YOUTH').split(' ');
    const KEY_ROWS = [
      ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
      ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
      ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK']
    ];
    const wrap = domGame(root);
    wrap.innerHTML = '<div class="wg">' +
      '<div class="wg-top"><span class="wg-status" data-role="status" aria-live="polite">Guess the five-letter word</span></div>' +
      '<div class="wg-board" data-role="board" aria-label="Word guess board"></div>' +
      '<div class="wg-keys" data-role="keys" aria-label="On-screen keyboard"></div>' +
    '</div>';
    const boardEl = wrap.querySelector('[data-role="board"]');
    const keysEl = wrap.querySelector('[data-role="keys"]');
    const statusEl = wrap.querySelector('[data-role="status"]');
    let answer = '';
    let guesses = [];
    let current = '';
    let over = false;

    function renderBoard() {
      boardEl.innerHTML = '';
      for (let r = 0; r < 6; r += 1) {
        const row = document.createElement('div');
        row.className = 'wg-row';
        let letters = '';
        let states = null;
        if (r < guesses.length) {
          letters = guesses[r];
          states = Core.wordleScore(letters, answer);
        } else if (r === guesses.length && !over) {
          letters = current;
        }
        for (let c = 0; c < 5; c += 1) {
          const tile = document.createElement('div');
          tile.className = 'wg-tile';
          const ch = letters[c] || '';
          tile.textContent = ch;
          if (ch) tile.classList.add('is-filled');
          if (states && states[c]) tile.dataset.state = states[c];
          row.appendChild(tile);
        }
        boardEl.appendChild(row);
      }
    }

    function renderKeys() {
      const states = Core.wordleKeyStates(guesses, answer);
      keysEl.innerHTML = '';
      for (let r = 0; r < KEY_ROWS.length; r += 1) {
        const row = document.createElement('div');
        row.className = 'wg-krow';
        for (let i = 0; i < KEY_ROWS[r].length; i += 1) {
          const k = KEY_ROWS[r][i];
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'wg-key' + (k.length > 1 ? ' is-wide' : '');
          btn.dataset.key = k;
          btn.textContent = k === 'BACK' ? '\u232b' : k;
          btn.setAttribute('aria-label', k === 'BACK' ? 'Backspace' : k === 'ENTER' ? 'Enter' : k);
          if (states[k]) btn.dataset.state = states[k];
          row.appendChild(btn);
        }
        keysEl.appendChild(row);
      }
    }

    function submitGuess() {
      if (over) return;
      if (current.length < 5) { statusEl.textContent = 'Not enough letters'; return; }
      if (WORDS.indexOf(current) === -1) { statusEl.textContent = 'Not in the word list'; return; }
      const guess = current;
      current = '';
      guesses.push(guess);
      renderBoard();
      renderKeys();
      if (guess === answer) {
        over = true;
        statusEl.textContent = 'You got it!';
        api.submitScore(guesses.length);
        showOverlay(root, {
          title: 'Word cracked!',
          text: 'You found ' + answer + ' in ' + guesses.length + ' guess' + (guesses.length === 1 ? '' : 'es') + '.',
          button: 'Play again',
          onButton: reset
        });
        return;
      }
      if (guesses.length >= 6) {
        over = true;
        statusEl.textContent = 'Out of tries — the word was ' + answer;
        showOverlay(root, {
          title: 'Out of tries',
          text: 'The word was ' + answer + '. Better luck on the next one!',
          button: 'Play again',
          onButton: reset
        });
        return;
      }
      statusEl.textContent = 'Try ' + (guesses.length + 1) + ' of 6';
    }

    function onKey(k) {
      if (over) return;
      if (k === 'ENTER') { submitGuess(); return; }
      if (k === 'BACK') { current = current.slice(0, -1); renderBoard(); return; }
      if (/^[A-Z]$/.test(k) && current.length < 5) {
        current += k;
        renderBoard();
      }
    }

    function onKeyClick(e) {
      const btn = e.target.closest('.wg-key');
      if (!btn) return;
      onKey(btn.dataset.key);
    }

    const letterKeys = 'abcdefghijklmnopqrstuvwxyz'.split('');
    const keys = bindKeys({
      keys: letterKeys.concat(['enter', 'backspace']),
      onDown: function (k) {
        if (k === 'enter') onKey('ENTER');
        else if (k === 'backspace') onKey('BACK');
        else if (k.length === 1 && k >= 'a' && k <= 'z') onKey(k.toUpperCase());
      }
    });

    function reset() {
      clearOverlay(root);
      answer = WORDS[Math.floor(Math.random() * WORDS.length)];
      guesses = [];
      current = '';
      over = false;
      statusEl.textContent = 'Guess the five-letter word';
      renderBoard();
      renderKeys();
    }

    keysEl.addEventListener('click', onKeyClick);
    reset();

    return function destroy() {
      keys.destroy();
      keysEl.removeEventListener('click', onKeyClick);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Checkers
     ========================================================================== */

  register('checkers', function (root, api) {
    const wrap = domGame(root);
    wrap.innerHTML = '<div class="ck">' +
      '<div class="ck-top">' +
        '<div class="ck-score"><span class="ck-chip">You <strong data-role="you">0</strong></span><span class="ck-chip">CPU <strong data-role="cpu">0</strong></span></div>' +
        '<span class="ck-status" data-role="status" aria-live="polite">Your move</span>' +
      '</div>' +
      '<div class="ck-board" data-role="board" aria-label="Checkers board"></div>' +
    '</div>';
    const boardEl = wrap.querySelector('[data-role="board"]');
    const statusEl = wrap.querySelector('[data-role="status"]');
    const youEl = wrap.querySelector('[data-role="you"]');
    const cpuEl = wrap.querySelector('[data-role="cpu"]');
    let board = [];
    let turn = 1;
    let selected = null;
    let legal = [];
    let lastMove = null;
    let over = false;
    let wins = 0;
    let cpuWins = 0;
    let streak = 0;
    let cpuTimer = 0;

    function render() {
      boardEl.innerHTML = '';
      for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c < 8; c += 1) {
          const cell = document.createElement('button');
          cell.type = 'button';
          cell.className = 'ck-cell ' + ((r + c) % 2 === 1 ? 'is-dark' : 'is-light');
          cell.dataset.r = String(r);
          cell.dataset.c = String(c);
          if (selected && selected[0] === r && selected[1] === c) cell.classList.add('is-selected');
          if (legal.some(function (m) { return m.to[0] === r && m.to[1] === c; })) cell.classList.add('is-target');
          if (lastMove && ((lastMove.from[0] === r && lastMove.from[1] === c) || (lastMove.to[0] === r && lastMove.to[1] === c))) cell.classList.add('is-last');
          const piece = board[r][c];
          if (piece) {
            const el = document.createElement('span');
            const king = piece === 3 || piece === 4;
            const isPlayerPiece = piece === 1 || piece === 3;
            el.className = 'ck-piece ' + (isPlayerPiece ? 'is-p1' : 'is-p2') + (king ? ' is-king' : '');
            if (king) el.textContent = '\u265b';
            cell.appendChild(el);
            cell.setAttribute('aria-label', (isPlayerPiece ? 'Red' : 'White') + ' piece at row ' + (r + 1) + ' column ' + (c + 1) + (king ? ', king' : ''));
          } else {
            cell.setAttribute('aria-label', 'Empty square row ' + (r + 1) + ' column ' + (c + 1));
          }
          boardEl.appendChild(cell);
        }
      }
    }

    function finish(winner) {
      over = true;
      if (cpuTimer) { clearTimeout(cpuTimer); cpuTimer = 0; }
      if (winner === 'player') {
        wins += 1;
        streak += 1;
        youEl.textContent = String(wins);
        api.submitScore(streak);
        statusEl.textContent = 'You win!';
        showOverlay(root, {
          title: 'You win!',
          text: 'The CPU has no moves left. Win streak: ' + streak + '.',
          button: 'Play again',
          onButton: reset
        });
      } else {
        cpuWins += 1;
        streak = 0;
        cpuEl.textContent = String(cpuWins);
        statusEl.textContent = 'CPU wins';
        showOverlay(root, {
          title: 'CPU wins',
          text: 'The CPU cleared your pieces this time. Rematch?',
          button: 'Play again',
          onButton: reset
        });
      }
    }

    function cpuTurn() {
      cpuTimer = 0;
      if (over) return;
      const move = Core.checkersBestMove(board, 2, 4);
      if (!move) { finish('player'); return; }
      board = Core.checkersApply(board, move);
      lastMove = move;
      render();
      const winner = Core.checkersWinner(board, 1);
      if (winner) { finish(winner); return; }
      turn = 1;
      selected = null;
      legal = [];
      statusEl.textContent = 'Your move';
      render();
    }

    function makeMove(move) {
      board = Core.checkersApply(board, move);
      lastMove = move;
      selected = null;
      legal = [];
      render();
      const winner = Core.checkersWinner(board, 2);
      if (winner) { finish(winner); return; }
      turn = 2;
      statusEl.textContent = 'CPU is thinking…';
      cpuTimer = setTimeout(cpuTurn, 380);
    }

    function onBoardClick(e) {
      const cell = e.target.closest('.ck-cell');
      if (!cell || over || turn !== 1) return;
      const r = Number(cell.dataset.r);
      const c = Number(cell.dataset.c);
      const move = legal.filter(function (m) { return m.to[0] === r && m.to[1] === c; })[0];
      if (selected && move) { makeMove(move); return; }
      const piece = board[r][c];
      if (piece === 1 || piece === 3) {
        selected = [r, c];
        legal = Core.checkersMoves(board, 1).filter(function (m) { return m.from[0] === r && m.from[1] === c; });
        statusEl.textContent = legal.length ? 'Pick a highlighted square' : 'That piece has no legal moves';
        render();
        return;
      }
      selected = null;
      legal = [];
      render();
    }

    function reset() {
      if (cpuTimer) { clearTimeout(cpuTimer); cpuTimer = 0; }
      clearOverlay(root);
      board = Core.checkersInitial();
      turn = 1;
      selected = null;
      legal = [];
      lastMove = null;
      over = false;
      statusEl.textContent = 'Your move';
      render();
    }

    boardEl.addEventListener('click', onBoardClick);
    reset();

    return function destroy() {
      if (cpuTimer) { clearTimeout(cpuTimer); cpuTimer = 0; }
      boardEl.removeEventListener('click', onBoardClick);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Tower Stack
     ========================================================================== */

  register('stack', function (root, api) {
    const made = makeCanvas(root, 'Tower Stack. Click, tap or press Space to drop each block.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const BLOCK_W = 220;
    const BLOCK_H = 38;
    const BASE_Y = 560;
    const SCROLL_Y = 250;
    const COLORS = ['#ff6b6b', '#ffb84a', '#d4ff3f', '#4de3ff', '#a78bfa', '#ff6b9d', '#ffcf5c'];
    let blocks = [];
    let curX = 40;
    let dir = 1;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let alive = true;
    let particles = [];
    let clock = 0;
    let flashText = '';
    let flashTimer = 0;
    let stars = [];

    function makeStars() {
      const list = [];
      for (let i = 0; i < 46; i += 1) {
        list.push({ x: Math.random() * W, y: Math.random() * 400, r: 0.8 + Math.random() * 1.8, a: 0.25 + Math.random() * 0.55 });
      }
      return list;
    }

    function reset() {
      clearOverlay(root);
      blocks = [{ x: (W - BLOCK_W) / 2, w: BLOCK_W, y: BASE_Y, color: COLORS[0] }];
      curX = Core.clamp(blocks[0].x - 140, 24, W - 24 - BLOCK_W);
      dir = 1;
      score = 0;
      alive = true;
      particles = [];
      clock = 0;
      flashText = '';
      flashTimer = 0;
      stars = makeStars();
      draw();
    }

    function drop() {
      if (!alive) return;
      const top = blocks[blocks.length - 1];
      const left = Math.max(curX, top.x);
      const right = Math.min(curX + top.w, top.x + top.w);
      const overlap = right - left;
      if (overlap <= 0) {
        alive = false;
        api.submitScore(score);
        showOverlay(root, {
          title: 'Stacked out',
          text: 'You stacked ' + score + ' block' + (score === 1 ? '' : 's') + '.',
          button: 'Stack again',
          onButton: reset
        });
        return;
      }
      const perfect = Math.abs(curX - top.x) < 7;
      const next = {
        x: perfect ? top.x : left,
        w: perfect ? top.w : overlap,
        y: top.y - BLOCK_H,
        color: COLORS[blocks.length % COLORS.length]
      };
      blocks.push(next);
      score = blocks.length - 1;
      if (score > best) best = score;
      api.submitScore(score);
      burst(particles, next.x + next.w / 2, next.y + BLOCK_H / 2, next.color, perfect ? 18 : 9, perfect ? 220 : 140);
      if (perfect) { flashText = 'PERFECT!'; flashTimer = 0.6; }
      if (next.y < SCROLL_Y) {
        for (let i = 0; i < blocks.length; i += 1) blocks[i].y += BLOCK_H;
      }
      const newTop = blocks[blocks.length - 1];
      curX = Core.clamp(newTop.x - 140, 24, W - 24 - newTop.w);
      dir = 1;
      if (newTop.w <= 26) {
        alive = false;
        showOverlay(root, {
          title: 'Too thin!',
          text: 'You stacked ' + score + ' block' + (score === 1 ? '' : 's') + '.',
          button: 'Stack again',
          onButton: reset
        });
      }
      draw();
    }

    function update(dt) {
      clock += dt;
      if (flashTimer > 0) flashTimer = Math.max(0, flashTimer - dt);
      updateParticles(particles, dt, 220);
      if (!alive) return;
      const top = blocks[blocks.length - 1];
      const speed = Math.min(520, 230 + score * 9);
      curX += dir * speed * dt;
      if (curX < 24) { curX = 24; dir = 1; }
      if (curX + top.w > W - 24) { curX = W - 24 - top.w; dir = -1; }
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#120d2a');
      bg.addColorStop(0.55, '#3a1d5e');
      bg.addColorStop(1, '#ff8a5c');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < stars.length; i += 1) {
        const s = stars[i];
        ctx.globalAlpha = s.a;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255, 232, 176, 0.82)';
      ctx.beginPath();
      ctx.arc(800, 98, 44, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 248, 220, 0.22)';
      ctx.beginPath();
      ctx.arc(800, 98, 66, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(18, 10, 40, 0.55)';
      ctx.beginPath();
      ctx.moveTo(0, 560);
      for (let i = 0; i <= 8; i += 1) ctx.lineTo(i * 120, 500 + Math.sin(i * 1.7) * 24);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();

      for (let i = 0; i < blocks.length; i += 1) {
        const b = blocks[i];
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
        fillRR(ctx, b.x, b.y, b.w, BLOCK_H - 3, 8, b.color);
        ctx.restore();
        fillRR(ctx, b.x + 5, b.y + 4, Math.max(0, b.w - 10), 5, 2.5, 'rgba(255,255,255,0.32)');
        fillRR(ctx, b.x + 5, b.y + BLOCK_H - 12, Math.max(0, b.w - 10), 4, 2, 'rgba(0,0,0,0.18)');
      }

      if (alive) {
        const top = blocks[blocks.length - 1];
        const y = top.y - BLOCK_H;
        ctx.save();
        ctx.shadowColor = COLORS[blocks.length % COLORS.length];
        ctx.shadowBlur = 22;
        fillRR(ctx, curX, y, top.w, BLOCK_H - 3, 8, COLORS[blocks.length % COLORS.length]);
        ctx.restore();
        fillRR(ctx, curX + 5, y + 4, Math.max(0, top.w - 10), 5, 2.5, 'rgba(255,255,255,0.36)');
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 7]);
        ctx.beginPath();
        ctx.moveTo(top.x, y + BLOCK_H / 2);
        ctx.lineTo(curX, y + BLOCK_H / 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      drawParticles(ctx, particles);
      drawStat(ctx, 22, 20, 'HEIGHT', score, false);
      drawStat(ctx, W - 178, 20, 'BEST', best, true);
      if (flashTimer > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, flashTimer * 2.2);
        ctx.textAlign = 'center';
        ctx.font = '800 44px ' + DISPLAY;
        ctx.fillStyle = '#d4ff3f';
        ctx.fillText(flashText, W / 2, 250);
        ctx.restore();
      }
    }

    const keys = bindKeys({
      keys: [' ', 'enter'],
      onDown: function (k, e, already) { if (already) return; if (k === ' ' || k === 'enter') drop(); }
    });
    function onPointerDown(e) { e.preventDefault(); canvas.focus({ preventScroll: true }); drop(); }
    canvas.addEventListener('pointerdown', onPointerDown);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Hoop Shot
     ========================================================================== */

  register('hoop', function (root, api) {
    const made = makeCanvas(root, 'Hoop Shot. Move to aim, then click, tap or press Space to shoot.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const GRAVITY = 1500;
    const BALL_X = 180;
    const BALL_Y = 500;
    const RIM_Y = 270;
    let ball = { x: BALL_X, y: BALL_Y, vx: 0, vy: 0, r: 22 };
    let aim = { x: 720, y: 210 };
    let trail = [];
    let particles = [];
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let timeLeft = 30;
    let running = true;
    let scored = false;
    let flight = 0;
    let clock = 0;
    let flash = 0;
    let hoopX = 760;
    let hoopDir = 1;

    function resetBall() {
      ball = { x: BALL_X, y: BALL_Y, vx: 0, vy: 0, r: 22 };
      trail = [];
      scored = false;
      flight = 0;
    }

    function shotVector() {
      const dx = aim.x - ball.x;
      const dy = aim.y - ball.y;
      const dist = Math.max(60, Math.hypot(dx, dy));
      const t = Core.clamp(dist / 620, 0.5, 1.15);
      return { vx: dx / t, vy: (dy - 0.5 * GRAVITY * t * t) / t, t: t };
    }

    function shoot() {
      if (!running || ball.vx !== 0 || ball.vy !== 0) return;
      const v = shotVector();
      ball.vx = v.vx;
      ball.vy = v.vy;
      flight = 0;
      scored = false;
      trail = [];
    }

    function reset() {
      clearOverlay(root);
      score = 0;
      timeLeft = 30;
      running = true;
      clock = 0;
      flash = 0;
      particles = [];
      hoopX = 760;
      hoopDir = 1;
      aim = { x: 720, y: 210 };
      resetBall();
      draw();
    }

    function update(dt) {
      clock += dt;
      if (flash > 0) flash = Math.max(0, flash - dt);
      updateParticles(particles, dt, 300);
      if (!running) return;
      timeLeft -= dt;
      if (timeLeft <= 0) {
        timeLeft = 0;
        running = false;
        api.submitScore(score);
        showOverlay(root, {
          title: "Time's up!",
          text: 'You scored ' + score + ' point' + (score === 1 ? '' : 's') + '. Best: ' + best + '.',
          button: 'Play again',
          onButton: reset
        });
        return;
      }
      hoopX = 760 + Math.sin(clock * 0.8) * 60;
      const prevY = ball.y;
      const flying = ball.vx !== 0 || ball.vy !== 0;
      if (flying) {
        flight += dt;
        ball.vy += GRAVITY * dt;
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        trail.unshift({ x: ball.x, y: ball.y });
        if (trail.length > 16) trail.pop();
        if (!scored && ball.vy > 0 && prevY < RIM_Y && ball.y >= RIM_Y && Math.abs(ball.x - hoopX) < 34) {
          scored = true;
          score += 2;
          if (score > best) best = score;
          api.submitScore(score);
          flash = 0.45;
          burst(particles, hoopX, RIM_Y + 10, '#ffcf5c', 22, 260);
          burst(particles, hoopX, RIM_Y + 10, '#d4ff3f', 10, 190);
        }
        if (ball.x + ball.r > hoopX + 64 && ball.vx > 0 && ball.y > RIM_Y - 100 && ball.y < RIM_Y + 30) {
          ball.x = hoopX + 64 - ball.r;
          ball.vx = -ball.vx * 0.45;
        }
        if (flight > 2.4 || ball.y > H + 60 || ball.x < -80 || ball.x > W + 80) resetBall();
      }
    }

    function drawHoop() {
      const boardX = hoopX + 56;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(hoopX, 580, 120, 18, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(boardX, 96, 12, 190);
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillRect(boardX - 12, 108, 10, 92);
      ctx.strokeStyle = '#ff6b4a';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hoopX - 48, RIM_Y);
      ctx.lineTo(hoopX + 48, RIM_Y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(244,246,241,0.55)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 7; i += 1) {
        const x1 = hoopX - 46 + i * 15;
        const x2 = hoopX - 28 + i * 9;
        ctx.beginPath();
        ctx.moveTo(x1, RIM_Y + 4);
        ctx.lineTo(x2, RIM_Y + 58);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(hoopX - 28, RIM_Y + 58);
      ctx.lineTo(hoopX + 28, RIM_Y + 58);
      ctx.stroke();
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#081226');
      bg.addColorStop(0.65, '#15294f');
      bg.addColorStop(0.66, '#b85c25');
      bg.addColorStop(1, '#e08a45');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i += 1) {
        ctx.beginPath();
        ctx.moveTo(0, 470 + i * 30);
        ctx.lineTo(W, 470 + i * 30);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      for (let i = 0; i < 5; i += 1) {
        ctx.beginPath();
        ctx.arc(120 + i * 190, 420, 54, Math.PI, TAU);
        ctx.fill();
      }
      drawHoop();

      if (running && ball.vx === 0 && ball.vy === 0) {
        const v = shotVector();
        ctx.fillStyle = 'rgba(212,255,63,0.75)';
        for (let i = 1; i <= 12; i += 1) {
          const t = (i / 12) * v.t;
          const px = ball.x + v.vx * t;
          const py = ball.y + v.vy * t + 0.5 * GRAVITY * t * t;
          ctx.beginPath();
          ctx.arc(px, py, 4 - i * 0.2, 0, TAU);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(212,255,63,0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(aim.x, aim.y, 16, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(aim.x - 24, aim.y);
        ctx.lineTo(aim.x + 24, aim.y);
        ctx.moveTo(aim.x, aim.y - 24);
        ctx.lineTo(aim.x, aim.y + 24);
        ctx.stroke();
      }

      for (let i = trail.length - 1; i >= 0; i -= 1) {
        const t = trail[i];
        const k = 1 - i / trail.length;
        ctx.globalAlpha = k * k * 0.35;
        ctx.fillStyle = '#ff9a3d';
        ctx.beginPath();
        ctx.arc(t.x, t.y, ball.r * (0.35 + k * 0.55), 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.translate(ball.x, ball.y);
      ctx.rotate(clock * 2 + ball.x * 0.01);
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 8;
      const grad = ctx.createRadialGradient(-8, -8, 4, 0, 0, ball.r);
      grad.addColorStop(0, '#ffb066');
      grad.addColorStop(1, '#d9621f');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, ball.r, 0, TAU);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#4a1c0a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-ball.r + 4, -6); ctx.quadraticCurveTo(0, -16, ball.r - 4, -6);
      ctx.moveTo(-ball.r + 3, 4); ctx.quadraticCurveTo(0, 14, ball.r - 3, 4);
      ctx.moveTo(0, -ball.r + 2); ctx.lineTo(0, ball.r - 2);
      ctx.stroke();
      ctx.restore();

      drawParticles(ctx, particles);
      if (flash > 0) {
        ctx.fillStyle = 'rgba(255, 230, 150, ' + (flash * 0.3) + ')';
        ctx.fillRect(0, 0, W, H);
        ctx.save();
        ctx.globalAlpha = Math.min(1, flash * 2.5);
        ctx.textAlign = 'center';
        ctx.font = '800 46px ' + DISPLAY;
        ctx.fillStyle = '#fff4c2';
        ctx.fillText('BUCKET!', hoopX, RIM_Y - 54);
        ctx.restore();
      }
      drawStat(ctx, 22, 20, 'SCORE', score, false);
      drawStat(ctx, W - 334, 20, 'BEST', best, false);
      drawStat(ctx, W - 178, 20, 'TIME', Math.ceil(timeLeft), true);
    }

    function onPointerMove(e) {
      const p = canvasPoint(canvas, e);
      aim.x = Core.clamp(p.x, 20, W - 20);
      aim.y = Core.clamp(p.y, 20, H - 20);
    }
    function onPointerDown(e) {
      e.preventDefault();
      onPointerMove(e);
      canvas.focus({ preventScroll: true });
      shoot();
    }
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    const keys = bindKeys({
      keys: [' ', 'enter'],
      onDown: function (k, e, already) { if (already) return; if (k === ' ' || k === 'enter') shoot(); }
    });

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Hop Road
     ========================================================================== */

  register('hoproad', function (root, api) {
    const made = makeCanvas(root, 'Hop Road. Use arrow keys, W A S D or swipe to hop across the traffic.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const ROWS_VISIBLE = 8;
    const ROW_H = 64;
    const BASE_Y = 92;
    const COLS = 10;
    const COL_W = 82;
    const X0 = 70;
    const CAR_COLORS = ['#ff6b4a', '#4de3ff', '#ffcf5c', '#a78bfa', '#ff6b9d', '#d4ff3f', '#f4f6f1'];
    let lanes = [];
    let playerRow = 0;
    let playerCol = 4;
    let cameraTop = 0;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let alive = true;
    let particles = [];
    let clock = 0;
    let swipe = null;

    function laneY(logicalRow) {
      return BASE_Y + (ROWS_VISIBLE - 1 - (logicalRow - cameraTop)) * ROW_H;
    }

    function playerX() { return X0 + playerCol * COL_W + COL_W / 2; }
    function playerY() { return laneY(playerRow) + ROW_H / 2; }

    function ensureLanes(upTo) {
      while (lanes.length <= upTo) {
        const row = lanes.length;
        const safe = row % 4 === 0;
        const lane = {
          row: row,
          safe: safe,
          dir: row % 2 === 0 ? 1 : -1,
          speed: 120 + (row * 47) % 110,
          cars: []
        };
        if (!safe) {
          for (let i = 0; i < 3; i += 1) {
            lane.cars.push({
              x: ((row * 211 + i * 370) % (W + 320)) - 160,
              len: 118 + (row + i) % 3 * 14,
              color: CAR_COLORS[(row + i) % CAR_COLORS.length]
            });
          }
        }
        lanes.push(lane);
      }
    }

    function reset() {
      clearOverlay(root);
      lanes = [];
      ensureLanes(12);
      playerRow = 0;
      playerCol = 4;
      cameraTop = 0;
      score = 0;
      alive = true;
      particles = [];
      clock = 0;
      swipe = null;
      draw();
    }

    function gameOver() {
      if (!alive) return;
      alive = false;
      burst(particles, playerX(), playerY(), '#fff7e2', 20, 240);
      api.submitScore(score);
      showOverlay(root, {
        title: 'Splat!',
        text: 'You hopped ' + score + ' row' + (score === 1 ? '' : 's') + '. Best: ' + best + '.',
        button: 'Hop again',
        onButton: reset
      });
    }

    function move(dx, dy) {
      if (!alive) return;
      if (dy > 0) playerRow += 1;
      else if (dy < 0) playerRow = Math.max(cameraTop, playerRow - 1);
      if (dx) playerCol = Core.clamp(playerCol + dx, 0, COLS - 1);
      cameraTop = Math.max(0, playerRow - 4);
      ensureLanes(cameraTop + ROWS_VISIBLE + 2);
      if (playerRow > score) {
        score = playerRow;
        if (score > best) best = score;
        api.submitScore(score);
      }
      checkHit();
    }

    function checkHit() {
      const lane = lanes[playerRow];
      if (!lane || lane.safe) return;
      const px = playerX();
      const py = playerY();
      const pw = 34;
      const ph = 34;
      const top = laneY(playerRow);
      for (let i = 0; i < lane.cars.length; i += 1) {
        const car = lane.cars[i];
        const cx = car.x;
        const cy = top + (ROW_H - 42) / 2;
        if (px + pw / 2 > cx && px - pw / 2 < cx + car.len && py + ph / 2 > cy && py - ph / 2 < cy + 42) {
          gameOver();
          return;
        }
      }
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 260);
      if (alive) {
        for (let i = 0; i < lanes.length; i += 1) {
          const lane = lanes[i];
          if (lane.safe) continue;
          for (let j = 0; j < lane.cars.length; j += 1) {
            const car = lane.cars[j];
            car.x += lane.dir * lane.speed * dt;
            if (lane.dir > 0 && car.x > W + 160) car.x = -car.len - 160;
            if (lane.dir < 0 && car.x < -car.len - 160) car.x = W + 160;
          }
        }
        checkHit();
      }
    }

    function drawCar(x, y, len, color, dir) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      fillRR(ctx, x, y, len, 42, 10, color);
      ctx.restore();
      fillRR(ctx, x + 14, y + 6, len * 0.26, 14, 4, 'rgba(12,18,28,0.55)');
      fillRR(ctx, x + len - 14 - len * 0.26, y + 6, len * 0.26, 14, 4, 'rgba(12,18,28,0.55)');
      const wheel = 8;
      ctx.fillStyle = '#0c1220';
      ctx.beginPath();
      ctx.arc(x + 24, y + 42, wheel, 0, TAU);
      ctx.arc(x + len - 24, y + 42, wheel, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff4c2';
      if (dir > 0) {
        ctx.beginPath(); ctx.arc(x + len - 6, y + 14, 4, 0, TAU); ctx.arc(x + len - 6, y + 28, 4, 0, TAU); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(x + 6, y + 14, 4, 0, TAU); ctx.arc(x + 6, y + 28, 4, 0, TAU); ctx.fill();
      }
    }

    function draw() {
      ctx.fillStyle = '#0b1712';
      ctx.fillRect(0, 0, W, H);
      for (let r = cameraTop; r <= cameraTop + ROWS_VISIBLE + 1; r += 1) {
        ensureLanes(r);
        const lane = lanes[r];
        const y = laneY(r);
        if (y < BASE_Y - ROW_H || y > H) continue;
        if (lane.safe) {
          ctx.fillStyle = r % 8 === 0 ? '#1b7a58' : '#17684c';
          ctx.fillRect(0, y, W, ROW_H);
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          for (let i = 0; i < 12; i += 1) ctx.fillRect((i * 91 + r * 17) % W, y + 8, 34, 4);
          for (let i = 0; i < 4; i += 1) {
            const bx = 46 + i * 246 + (r * 53) % 60;
            ctx.fillStyle = '#0f4f3a';
            ctx.beginPath();
            ctx.arc(bx, y + 26, 15, 0, TAU);
            ctx.arc(bx + 14, y + 30, 11, 0, TAU);
            ctx.fill();
          }
        } else {
          ctx.fillStyle = r % 2 === 0 ? '#1b2230' : '#181e2b';
          ctx.fillRect(0, y, W, ROW_H);
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.fillRect(0, y, W, 3);
          ctx.fillRect(0, y + ROW_H - 3, W, 3);
          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 3;
          ctx.setLineDash([20, 18]);
          ctx.beginPath();
          ctx.moveTo(0, y + ROW_H / 2);
          ctx.lineTo(W, y + ROW_H / 2);
          ctx.stroke();
          ctx.setLineDash([]);
          for (let i = 0; i < lane.cars.length; i += 1) {
            const car = lane.cars[i];
            drawCar(car.x, y + (ROW_H - 42) / 2, car.len, car.color, lane.dir);
          }
        }
      }

      const px = playerX();
      const py = playerY();
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(px, py + 22, 22, 8, 0, 0, TAU);
      ctx.fill();
      if (alive) {
        ctx.translate(px, py);
        ctx.shadowColor = 'rgba(0,0,0,0.4)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 5;
        fillRR(ctx, -17, -6, 34, 34, 13, '#fff7e2');
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = '#fff7e2';
        ctx.beginPath();
        ctx.arc(0, -10, 13, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.arc(-5, -12, 2.8, 0, TAU);
        ctx.arc(5, -12, 2.8, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ff9a3d';
        ctx.beginPath();
        ctx.moveTo(-4, -6); ctx.lineTo(4, -6); ctx.lineTo(0, 1);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffcf5c';
        ctx.beginPath();
        ctx.arc(-6, 28, 6, 0, TAU);
        ctx.arc(6, 28, 6, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      drawParticles(ctx, particles);
      ctx.fillStyle = 'rgba(7,10,15,0.55)';
      ctx.fillRect(0, 0, W, 72);
      drawStat(ctx, 22, 14, 'ROWS', score, false);
      drawStat(ctx, W - 178, 14, 'BEST', best, true);
    }

    const keyDirs = {
      arrowup: [0, 1], w: [0, 1],
      arrowdown: [0, -1], s: [0, -1],
      arrowleft: [-1, 0], a: [-1, 0],
      arrowright: [1, 0], d: [1, 0]
    };
    const keys = bindKeys({
      keys: Object.keys(keyDirs),
      onDown: function (k, e, already) {
        if (already) return;
        const d = keyDirs[k];
        if (d) move(d[0], d[1]);
      }
    });
    function onPointerDown(e) {
      swipe = { x: e.clientX, y: e.clientY, id: e.pointerId };
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
    }
    function onPointerUp(e) {
      if (!swipe || swipe.id !== e.pointerId) return;
      const dx = e.clientX - swipe.x;
      const dy = e.clientY - swipe.y;
      swipe = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1, 0);
      else move(0, dy < 0 ? 1 : -1);
    }
    function onPointerCancel() { swipe = null; }
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Chess — upgraded board, vector pieces, captures, move list, undo
     ========================================================================== */

  register('chess', function (root, api) {
    const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
    const SHAPES = {
      p: '<rect x="21" y="52" width="22" height="7" rx="3"/><path d="M25 52c0-8 2-14 4-20h6c2 6 4 12 4 20z"/><circle cx="32" cy="21" r="11"/>',
      r: '<rect x="19" y="52" width="26" height="7" rx="3"/><path d="M21 52c0-4 1-8 2-12V24h18v16c1 4 2 8 2 12z"/><path d="M20 24V15h6v6h5v-6h6v6h5v-6h6V24Z"/>',
      n: '<rect x="19" y="52" width="26" height="7" rx="3"/><path d="M23 52c-2-7 0-14 5-18-2-4-1-9 2-12l3-5 3 6c7 2 12 8 12 17 0 5-2 9-5 12z"/><path d="M35 17c5 4 8 10 9 16" fill="none" stroke-width="2"/><circle cx="40" cy="27" r="2" fill="rgba(255,255,255,.38)" stroke="none"/>',
      b: '<rect x="20" y="52" width="24" height="7" rx="3"/><path d="M23 52c0-9 4-16 9-24 5 8 9 15 9 24z"/><path d="M32 8c7 6 10 13 8 20-2 5-5 7-8 7s-6-2-8-7c-2-7 1-14 8-20z"/><circle cx="32" cy="9" r="3.5"/><path d="M32 18v10" fill="none" stroke-width="2"/>',
      q: '<rect x="18" y="52" width="28" height="7" rx="3"/><path d="M21 52c0-8 2-16 6-24h10c4 8 6 16 6 24z"/><path d="M18 28l-3-15 8 8 4-13 5 12 5-12 4 13 8-8-3 15z"/><circle cx="15" cy="13" r="3"/><circle cx="27" cy="9" r="3"/><circle cx="37" cy="9" r="3"/><circle cx="49" cy="13" r="3"/>',
      k: '<rect x="18" y="52" width="28" height="7" rx="3"/><path d="M21 52c0-8 2-16 6-24h10c4 8 6 16 6 24z"/><path d="M22 29c0-8 4-14 10-14s10 6 10 14z"/><path d="M30 5h4v5h5v4h-5v6h-4v-6h-5v-4h5z"/>'
    };
    const wrap = domGame(root);
    wrap.innerHTML = '<div class="ch">' +
      '<div class="ch-top">' +
        '<div class="ch-info"><span class="sd-chip">Wins <strong data-role="wins">0</strong></span><span class="sd-chip">Streak <strong data-role="streak">0</strong></span></div>' +
        '<span class="ch-status" data-role="status" aria-live="polite">Your move</span>' +
        '<div class="ch-tools"><button class="ch-btn" type="button" data-action="undo">Undo</button><button class="ch-btn" type="button" data-action="new">New game</button></div>' +
      '</div>' +
      '<div class="ch-main">' +
        '<div class="ch-board" data-role="board" role="grid" aria-label="Chess board"></div>' +
        '<aside class="ch-side">' +
          '<div class="ch-side-block"><h4>Your captures</h4><div class="ch-captured" data-role="captured-white"></div></div>' +
          '<div class="ch-side-block"><h4>CPU captures</h4><div class="ch-captured" data-role="captured-black"></div></div>' +
          '<div class="ch-side-block ch-moves-block"><h4>Moves</h4><ol class="ch-moves" data-role="moves"></ol></div>' +
        '</aside>' +
      '</div>' +
    '</div>';
    const boardEl = wrap.querySelector('[data-role="board"]');
    const statusEl = wrap.querySelector('[data-role="status"]');
    const winsEl = wrap.querySelector('[data-role="wins"]');
    const streakEl = wrap.querySelector('[data-role="streak"]');
    const movesEl = wrap.querySelector('[data-role="moves"]');
    const capWhiteEl = wrap.querySelector('[data-role="captured-white"]');
    const capBlackEl = wrap.querySelector('[data-role="captured-black"]');
    const undoBtn = wrap.querySelector('[data-action="undo"]');
    let state = Core.chessInitial();
    let timeline = [{ state: Core.chessClone(state), lastMove: null, moves: [], capturedWhite: [], capturedBlack: [] }];
    let selected = null;
    let legal = [];
    let lastMove = null;
    let over = false;
    let thinking = false;
    let wins = 0;
    let streak = 0;
    let cpuTimer = 0;

    function squareName(r, c) {
      return String.fromCharCode(97 + c) + (8 - r);
    }

    function pieceSvg(piece) {
      return '<svg viewBox="0 0 64 64" fill="currentColor" stroke="var(--ch-stroke, rgba(0,0,0,.4))" stroke-width="2" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (SHAPES[piece.toLowerCase()] || '') + '</svg>';
    }

    function capturePiece(stateBefore, move) {
      if (move.ep) return stateBefore.board[move.from[0]][move.to[1]] || '';
      return stateBefore.board[move.to[0]][move.to[1]] || '';
    }

    function notation(stateBefore, move, capturedPiece, status) {
      let base;
      if (move.castle === 'K') base = 'O-O';
      else if (move.castle === 'Q') base = 'O-O-O';
      else {
        const piece = stateBefore.board[move.from[0]][move.from[1]];
        const dest = squareName(move.to[0], move.to[1]);
        if (piece.toLowerCase() === 'p') base = capturedPiece ? String.fromCharCode(97 + move.from[1]) + 'x' + dest : dest;
        else base = piece.toUpperCase() + (capturedPiece ? 'x' : '') + dest;
      }
      if (move.ep) base += ' e.p.';
      if (status === 'checkmate') base += '#';
      else if (status === 'check') base += '+';
      return base;
    }

    function recordMove(move, beforeState, capturedPiece, status) {
      const prev = timeline[timeline.length - 1];
      const entry = {
        state: state,
        lastMove: move,
        moves: prev.moves.concat(notation(beforeState, move, capturedPiece, status)),
        capturedWhite: prev.capturedWhite.slice(),
        capturedBlack: prev.capturedBlack.slice()
      };
      if (capturedPiece) {
        if (beforeState.turn === 'w') entry.capturedWhite.push(capturedPiece);
        else entry.capturedBlack.push(capturedPiece);
      }
      timeline.push(entry);
    }

    function renderCaptured(el, pieces, isWhitePiece) {
      el.innerHTML = '';
      if (!pieces.length) {
        const dash = document.createElement('span');
        dash.className = 'ch-cap-empty';
        dash.textContent = '—';
        el.appendChild(dash);
        return;
      }
      for (let i = 0; i < pieces.length; i += 1) {
        const span = document.createElement('span');
        span.className = 'ch-cap ' + (isWhitePiece ? 'is-white' : 'is-black');
        span.innerHTML = pieceSvg(pieces[i]);
        el.appendChild(span);
      }
    }

    function renderSide() {
      const cur = timeline[timeline.length - 1];
      renderCaptured(capWhiteEl, cur.capturedWhite, false);
      renderCaptured(capBlackEl, cur.capturedBlack, true);
      movesEl.innerHTML = '';
      for (let i = 0; i < cur.moves.length; i += 1) {
        const li = document.createElement('li');
        li.textContent = cur.moves[i];
        movesEl.appendChild(li);
      }
      movesEl.scrollTop = movesEl.scrollHeight;
      undoBtn.disabled = timeline.length <= 1;
    }

    function render() {
      boardEl.innerHTML = '';
      const checkSide = Core.chessInCheck(state, state.turn) ? state.turn : '';
      for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c < 8; c += 1) {
          const piece = state.board[r][c];
          const cell = document.createElement('button');
          cell.type = 'button';
          cell.className = 'ch-cell ' + ((r + c) % 2 === 0 ? 'is-light' : 'is-dark');
          cell.dataset.r = String(r);
          cell.dataset.c = String(c);
          if (selected && selected[0] === r && selected[1] === c) cell.classList.add('is-selected');
          const targetMove = legal.filter(function (m) { return m.to[0] === r && m.to[1] === c; })[0];
          if (targetMove) {
            cell.classList.add('is-target');
            if (piece) cell.classList.add('is-capture');
          }
          if (lastMove && ((lastMove.from[0] === r && lastMove.from[1] === c) || (lastMove.to[0] === r && lastMove.to[1] === c))) {
            cell.classList.add('is-last');
          }
          if (piece) {
            const span = document.createElement('span');
            const isWhite = piece === piece.toUpperCase();
            span.className = 'ch-piece ' + (isWhite ? 'is-white' : 'is-black');
            span.innerHTML = pieceSvg(piece);
            if (checkSide && piece.toLowerCase() === 'k' && (isWhite ? 'w' : 'b') === checkSide) cell.classList.add('is-check');
            cell.appendChild(span);
            cell.setAttribute('aria-label', (isWhite ? 'White ' : 'Black ') + NAMES[piece.toLowerCase()] + ' on ' + squareName(r, c));
          } else {
            cell.setAttribute('aria-label', 'Empty square ' + squareName(r, c));
          }
          if (r === 7) {
            const file = document.createElement('span');
            file.className = 'ch-coord ch-file';
            file.textContent = String.fromCharCode(97 + c);
            cell.appendChild(file);
          }
          if (c === 0) {
            const rank = document.createElement('span');
            rank.className = 'ch-coord ch-rank';
            rank.textContent = String(8 - r);
            cell.appendChild(rank);
          }
          boardEl.appendChild(cell);
        }
      }
    }

    function finish(result) {
      over = true;
      thinking = false;
      if (cpuTimer) { clearTimeout(cpuTimer); cpuTimer = 0; }
      if (result === 'player') {
        wins += 1;
        streak += 1;
        winsEl.textContent = String(wins);
        streakEl.textContent = String(streak);
        api.submitScore(streak);
        statusEl.textContent = 'Checkmate — you win!';
        showOverlay(root, {
          title: 'Checkmate!',
          text: 'You beat the CPU. Win streak: ' + streak + '.',
          button: 'New game',
          onButton: reset
        });
      } else if (result === 'cpu') {
        streak = 0;
        streakEl.textContent = '0';
        statusEl.textContent = 'Checkmate — CPU wins';
        showOverlay(root, {
          title: 'Checkmate',
          text: 'The CPU got you this time. Rematch?',
          button: 'New game',
          onButton: reset
        });
      } else {
        streak = 0;
        streakEl.textContent = '0';
        statusEl.textContent = 'Stalemate — draw';
        showOverlay(root, {
          title: 'Stalemate',
          text: 'No legal moves left — it is a draw.',
          button: 'New game',
          onButton: reset
        });
      }
      renderSide();
    }

    function cpuTurn() {
      cpuTimer = 0;
      if (over) return;
      const before = state;
      const move = Core.chessBestMove(state, 2);
      if (!move) {
        thinking = false;
        const st = Core.chessStatus(state);
        finish(st === 'checkmate' ? 'player' : 'draw');
        return;
      }
      const captured = capturePiece(state, move);
      state = Core.chessApply(state, move);
      lastMove = move;
      const status = Core.chessStatus(state);
      recordMove(move, before, captured, status);
      thinking = false;
      render();
      renderSide();
      if (status === 'checkmate') { finish('cpu'); return; }
      if (status === 'stalemate') { finish('draw'); return; }
      statusEl.textContent = status === 'check' ? 'You are in check!' : 'Your move';
    }

    function playerMove(move) {
      const before = state;
      const captured = capturePiece(state, move);
      state = Core.chessApply(state, move);
      lastMove = move;
      selected = null;
      legal = [];
      const status = Core.chessStatus(state);
      recordMove(move, before, captured, status);
      render();
      renderSide();
      if (status === 'checkmate') { finish('player'); return; }
      if (status === 'stalemate') { finish('draw'); return; }
      thinking = true;
      statusEl.textContent = status === 'check' ? 'CPU is in check…' : 'CPU is thinking…';
      cpuTimer = setTimeout(cpuTurn, 220);
    }

    function onBoardClick(e) {
      const cell = e.target.closest('.ch-cell');
      if (!cell || over || thinking || state.turn !== 'w') return;
      const r = Number(cell.dataset.r);
      const c = Number(cell.dataset.c);
      const move = legal.filter(function (m) { return m.to[0] === r && m.to[1] === c; })[0];
      if (selected && move) { playerMove(move); return; }
      const piece = state.board[r][c];
      if (piece && piece === piece.toUpperCase()) {
        selected = [r, c];
        legal = Core.chessLegalMoves(state).filter(function (m) { return m.from[0] === r && m.from[1] === c; });
        statusEl.textContent = legal.length ? 'Pick a highlighted square' : 'That piece has no legal moves';
        render();
        return;
      }
      selected = null;
      legal = [];
      render();
    }

    function undo() {
      if (timeline.length <= 1) return;
      if (cpuTimer) { clearTimeout(cpuTimer); cpuTimer = 0; }
      thinking = false;
      over = false;
      clearOverlay(root);
      timeline.pop();
      if (timeline.length > 1 && timeline[timeline.length - 1].state.turn !== 'w') timeline.pop();
      const cur = timeline[timeline.length - 1];
      state = Core.chessClone(cur.state);
      lastMove = cur.lastMove;
      selected = null;
      legal = [];
      statusEl.textContent = 'Your move';
      render();
      renderSide();
    }

    function onWrapClick(e) {
      const action = e.target.closest('[data-action]');
      if (!action) return;
      if (action.dataset.action === 'undo') { undo(); return; }
      if (action.dataset.action === 'new') reset();
    }

    function reset() {
      if (cpuTimer) { clearTimeout(cpuTimer); cpuTimer = 0; }
      clearOverlay(root);
      state = Core.chessInitial();
      timeline = [{ state: Core.chessClone(state), lastMove: null, moves: [], capturedWhite: [], capturedBlack: [] }];
      selected = null;
      legal = [];
      lastMove = null;
      over = false;
      thinking = false;
      statusEl.textContent = 'Your move';
      render();
      renderSide();
    }

    boardEl.addEventListener('click', onBoardClick);
    wrap.addEventListener('click', onWrapClick);
    reset();

    return function destroy() {
      if (cpuTimer) { clearTimeout(cpuTimer); cpuTimer = 0; }
      boardEl.removeEventListener('click', onBoardClick);
      wrap.removeEventListener('click', onWrapClick);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Voxel Craft 3D — original first-person WebGL block sandbox
     ========================================================================== */

  register('voxel', function (root, api) {
    const wrap = domGame(root);
    wrap.innerHTML = '<div class="vx">' +
      '<div class="vx-stage">' +
        '<canvas class="vx-canvas" width="960" height="640" tabindex="0" role="application" aria-label="Voxel Craft 3D. WASD or arrows move, Space jumps, double-tap Space toggles fly mode, drag or move the mouse to look, click to mine, right-click or R places a block, and keys 1 to 9 pick a hotbar block. On touch, use the movement pad, drag to look, and tap Jump, Mine or Place."></canvas>' +
        '<canvas class="vx-hand" width="160" height="160" aria-hidden="true"></canvas>' +
        '<div class="vx-cross" aria-hidden="true"></div>' +
        '<div class="vx-top">' +
          '<span class="vx-chip">Placed <strong data-role="placed">0</strong></span>' +
          '<span class="vx-chip">Mined <strong data-role="mined">0</strong></span>' +
          '<span class="vx-chip">Mode <strong data-role="mode">Walk</strong></span>' +
          '<span class="vx-chip">Best <strong data-role="best">0</strong></span>' +
        '</div>' +
        '<span class="vx-status" data-role="status" aria-live="polite">Drag to look · WASD / pad move · Space jump · double-tap Space to fly</span>' +
        '<div class="vx-actions">' +
          '<button class="vx-btn vx-jump" type="button">Jump</button>' +
          '<button class="vx-btn vx-mine" type="button">Mine</button>' +
          '<button class="vx-btn vx-place" type="button">Place</button>' +
          '<button class="vx-btn vx-new" type="button">New world</button>' +
        '</div>' +
        '<div class="vx-pad" role="group" aria-label="Touch movement">' +
          '<button class="vx-btn vx-move vx-up" type="button" data-move="w" aria-label="Move forward">▲</button>' +
          '<button class="vx-btn vx-move vx-left" type="button" data-move="a" aria-label="Move left">◀</button>' +
          '<button class="vx-btn vx-move vx-down" type="button" data-move="s" aria-label="Move backward">▼</button>' +
          '<button class="vx-btn vx-move vx-right" type="button" data-move="d" aria-label="Move right">▶</button>' +
        '</div>' +
      '</div>' +
      '<div class="vx-hotbar" role="toolbar" aria-label="Block hotbar"></div>' +
    '</div>';
    const canvas = wrap.querySelector('.vx-canvas');
    const handCanvas = wrap.querySelector('.vx-hand');
    const hctx = handCanvas.getContext('2d');
    const statusEl = wrap.querySelector('[data-role="status"]');
    const placedEl = wrap.querySelector('[data-role="placed"]');
    const minedEl = wrap.querySelector('[data-role="mined"]');
    const modeEl = wrap.querySelector('[data-role="mode"]');
    const bestEl = wrap.querySelector('[data-role="best"]');
    const hotbarEl = wrap.querySelector('.vx-hotbar');
    const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true }) ||
      canvas.getContext('experimental-webgl', { preserveDrawingBuffer: true });
    if (!gl) {
      statusEl.textContent = 'WebGL is not available in this browser. Try a modern Chrome, Edge, Firefox or Safari.';
      return function destroy() { clearOverlay(root); };
    }

    const WX = 40;
    const WY = 24;
    const WZ = 40;
    const RAD = 0.3;
    const HEIGHT = 1.8;
    const EYE = 1.62;
    const GRAVITY = 22;
    const JUMP = 7.8;
    const WALK = 4.6;
    const SPRINT = 6.6;
    const SAVE_KEY = 'offgrid.voxel.world.v1';
    const HOTBAR = [
      { type: 1, name: 'Grass' },
      { type: 2, name: 'Dirt' },
      { type: 3, name: 'Stone' },
      { type: 4, name: 'Wood' },
      { type: 5, name: 'Leaves' },
      { type: 6, name: 'Planks' },
      { type: 7, name: 'Sand' },
      { type: 8, name: 'Brick' },
      { type: 11, name: 'Snow' }
    ];
    const BLOCK_COLORS = { 1: '#8fdd4b', 2: '#8b5a35', 3: '#7b8794', 4: '#7a4b29', 5: '#3f8f3a', 6: '#c99955', 7: '#e2cf8c', 8: '#b5533c', 9: '#2b2f3a', 11: '#eef7ff' };
    const BLOCK_NAMES = { 1: 'Grass', 2: 'Dirt', 3: 'Stone', 4: 'Wood', 5: 'Leaves', 6: 'Planks', 7: 'Sand', 8: 'Brick', 9: 'Bedrock', 11: 'Snow' };
    const HAND_TONES = {
      1: ['#9be55a', '#66b83c', '#3f7f25'],
      2: ['#a06c42', '#805231', '#5c3a21'],
      3: ['#9aa6b2', '#74818e', '#515b66'],
      4: ['#8c5a34', '#704323', '#4d2d17'],
      5: ['#63b84f', '#3f8f3a', '#286426'],
      6: ['#e0b675', '#c99955', '#94703b'],
      7: ['#f2e3b0', '#dfcd90', '#b6a266'],
      8: ['#d2755d', '#b5533c', '#80372a'],
      11: ['#ffffff', '#e3f1ff', '#b9d8ef']
    };
    const blocks = new Uint8Array(WX * WY * WZ);
    let edits = new Map();
    const FACES = [
      { dir: [1, 0, 0], corners: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]], shade: 0.82 },
      { dir: [-1, 0, 0], corners: [[0, 0, 1], [0, 0, 0], [0, 1, 0], [0, 1, 1]], shade: 0.68 },
      { dir: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0 },
      { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.5 },
      { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.9 },
      { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.75 }
    ];

    function idx(x, y, z) { return (y * WZ + z) * WX + x; }
    function getBlock(x, y, z) {
      if (x < 0 || x >= WX || z < 0 || z >= WZ || y < 0 || y >= WY) return 0;
      return blocks[idx(x, y, z)];
    }
    function setBlock(x, y, z, v) {
      if (x < 0 || x >= WX || z < 0 || z >= WZ || y < 0 || y >= WY) return;
      blocks[idx(x, y, z)] = v;
    }
    function persistEdits() {
      try {
        if (edits.size) localStorage.setItem(SAVE_KEY, JSON.stringify(Array.from(edits.entries())));
        else localStorage.removeItem(SAVE_KEY);
      } catch (err) { /* storage unavailable */ }
    }
    function applyEdit(x, y, z, v) {
      setBlock(x, y, z, v);
      edits.set(x + ',' + y + ',' + z, v);
      persistEdits();
    }
    function loadSavedEdits() {
      edits = new Map();
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return;
        const list = JSON.parse(raw);
        if (!Array.isArray(list)) return;
        for (let i = 0; i < list.length; i += 1) {
          const item = list[i];
          if (!Array.isArray(item) || item.length !== 2 || typeof item[0] !== 'string') continue;
          const p = item[0].split(',');
          if (p.length !== 3) continue;
          const x = Number(p[0]);
          const y = Number(p[1]);
          const z = Number(p[2]);
          const type = Number(item[1]);
          if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z) || x < 0 || x >= WX || y < 0 || y >= WY || z < 0 || z >= WZ) continue;
          if (!Number.isInteger(type) || type < 0 || type > 11) continue;
          setBlock(x, y, z, type);
          edits.set(item[0], type);
        }
      } catch (err) { edits = new Map(); }
    }
    function heightAt(x, z) {
      const dx = x - 19.5;
      const dz = z - 19.5;
      if (dx * dx + dz * dz < 64) return 10;
      let h = Math.round(10 + Math.sin(x * 0.31) * 2.0 + Math.cos(z * 0.27) * 1.8 + Math.sin((x + z) * 0.15) * 1.1 + Math.sin((x - z) * 0.21) * 0.6);
      const md = Math.hypot(x - 14, z - 6);
      if (md < 8.5) h = Math.max(h, Math.round(12 + (1 - md / 8.5) * 8));
      const pd = Math.hypot(x - 29, z - 12);
      if (pd < 3.6) h = 5;
      else if (pd < 5.1) h = Math.min(h, 6);
      return Core.clamp(h, 5, 17);
    }
    function tileFor(type, dir) {
      if (type === 1) return dir[1] === 1 ? 0 : (dir[1] === -1 ? 2 : 1);
      if (type === 2) return 2;
      if (type === 3) return 3;
      if (type === 4) return dir[1] !== 0 ? 8 : 4;
      if (type === 5) return 5;
      if (type === 6) return 6;
      if (type === 7) return 7;
      if (type === 8) return 9;
      if (type === 9) return 10;
      if (type === 11) return 11;
      return 2;
    }

    function makeWorld() {
      blocks.fill(0);
      for (let x = 0; x < WX; x += 1) {
        for (let z = 0; z < WZ; z += 1) {
          const h = heightAt(x, z);
          for (let y = 0; y < h; y += 1) {
            let type;
            if (y === h - 1) type = h >= 14 ? 11 : (h <= 6 ? 7 : 1);
            else if (y >= h - 3) type = h <= 6 ? 7 : 2;
            else type = 3;
            if (y === 0) type = 9;
            setBlock(x, y, z, type);
          }
        }
      }
      const trees = [[4, 4], [10, 16], [3, 26], [11, 35], [24, 34], [35, 31], [36, 19], [31, 4], [27, 25], [19, 36], [33, 38], [5, 36], [30, 29], [36, 8], [7, 29], [33, 14]];
      for (let ti = 0; ti < trees.length; ti += 1) {
        const tx = trees[ti][0];
        const tz = trees[ti][1];
        const base = heightAt(tx, tz);
        if (base <= 6 || base >= 14) continue;
        const trunk = 4 + (ti % 2);
        for (let y = base; y < base + trunk && y < WY; y += 1) setBlock(tx, y, tz, 4);
        const crown = Math.min(WY - 1, base + trunk + 1);
        for (let ly = base + trunk - 1; ly <= crown; ly += 1) {
          const rad = ly === crown ? 1 : 2;
          for (let dx = -rad; dx <= rad; dx += 1) {
            for (let dz = -rad; dz <= rad; dz += 1) {
              if (Math.abs(dx) + Math.abs(dz) > rad + 1) continue;
              const nx = tx + dx;
              const nz = tz + dz;
              if (getBlock(nx, ly, nz) === 0) setBlock(nx, ly, nz, 5);
            }
          }
        }
      }
    }

    function makeAtlas() {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const t = c.getContext('2d');
      function speckle(colors, n, seed) {
        let s = seed >>> 0;
        for (let i = 0; i < n; i += 1) {
          s = (s * 1664525 + 1013904223) >>> 0;
          const x = (s >>> 16) % 29;
          const y = (s >>> 8) % 29;
          const size = 1 + ((s >>> 4) % 3);
          t.fillStyle = colors[(s >>> 2) % colors.length];
          t.fillRect(x, y, size, size);
        }
      }
      function tileAt(i, fn) {
        const ox = (i % 4) * 32;
        const oy = Math.floor(i / 4) * 32;
        t.save();
        t.translate(ox, oy);
        t.beginPath();
        t.rect(0, 0, 32, 32);
        t.clip();
        fn();
        t.restore();
      }
      tileAt(0, function () { t.fillStyle = '#5aa832'; t.fillRect(0, 0, 32, 32); speckle(['#4d9a2b', '#6bc13f', '#3e8724'], 95, 11); });
      tileAt(1, function () {
        t.fillStyle = '#8b5a35'; t.fillRect(0, 0, 32, 32); speckle(['#7a4b29', '#9f6b42', '#6d4326'], 65, 23);
        t.fillStyle = '#5aa832'; t.fillRect(0, 0, 32, 8);
        t.fillStyle = '#6bc13f'; for (let x = 0; x < 32; x += 8) t.fillRect(x, 0, 4, 4);
        t.fillStyle = '#5aa832'; for (let x = 0; x < 32; x += 6) t.fillRect(x, 8, 2, 3);
      });
      tileAt(2, function () { t.fillStyle = '#8b5a35'; t.fillRect(0, 0, 32, 32); speckle(['#7a4b29', '#9f6b42', '#6d4326'], 85, 47); });
      tileAt(3, function () {
        t.fillStyle = '#7b8794'; t.fillRect(0, 0, 32, 32); speckle(['#6b7783', '#8d99a6', '#58636e'], 80, 59);
        t.strokeStyle = '#59636e'; t.lineWidth = 1.4; t.beginPath(); t.moveTo(5, 8); t.lineTo(14, 14); t.lineTo(11, 22); t.moveTo(20, 5); t.lineTo(26, 13); t.lineTo(23, 26); t.stroke();
      });
      tileAt(4, function () {
        t.fillStyle = '#7a4b29'; t.fillRect(0, 0, 32, 32); speckle(['#6b3f21', '#8c5a34'], 45, 67);
        for (let x = 3; x < 32; x += 7) { t.fillStyle = '#5c351b'; t.fillRect(x, 0, 2, 32); }
      });
      tileAt(5, function () { t.fillStyle = '#3f8f3a'; t.fillRect(0, 0, 32, 32); speckle(['#2e7a2b', '#56ab45', '#256622', '#6cc257'], 130, 79); });
      tileAt(6, function () {
        t.fillStyle = '#c99955'; t.fillRect(0, 0, 32, 32); speckle(['#b58645', '#d9ad6e'], 25, 83);
        for (let y = 7; y < 32; y += 8) { t.fillStyle = '#8f6632'; t.fillRect(0, y, 32, 2); }
        t.fillStyle = '#7c5628'; t.fillRect(4, 3, 2, 2); t.fillRect(26, 11, 2, 2); t.fillRect(4, 19, 2, 2);
      });
      tileAt(7, function () { t.fillStyle = '#e2cf8c'; t.fillRect(0, 0, 32, 32); speckle(['#d4bd72', '#f0e0a8', '#c9b268'], 70, 97); });
      tileAt(8, function () {
        t.fillStyle = '#a87746'; t.fillRect(0, 0, 32, 32);
        t.strokeStyle = '#7d532c'; t.lineWidth = 2;
        for (let r = 4; r <= 14; r += 5) { t.beginPath(); t.arc(16, 16, r, 0, TAU); t.stroke(); }
        t.fillStyle = '#c79a63'; t.beginPath(); t.arc(16, 16, 4, 0, TAU); t.fill();
      });
      tileAt(9, function () {
        t.fillStyle = '#b5533c'; t.fillRect(0, 0, 32, 32);
        t.fillStyle = '#8a3728';
        for (let y = 0; y < 32; y += 8) t.fillRect(0, y, 32, 2);
        for (let y = 0; y < 32; y += 16) {
          for (let x = 8; x < 32; x += 16) t.fillRect(x, y, 2, 8);
          for (let x = 0; x < 32; x += 16) t.fillRect(x, y + 8, 2, 8);
        }
        speckle(['#cf6a4f', '#9a4231', '#d67a60'], 18, 101);
      });
      tileAt(10, function () {
        t.fillStyle = '#262a35'; t.fillRect(0, 0, 32, 32);
        speckle(['#161922', '#3a4052', '#4c5368', '#0f1118'], 120, 113);
      });
      tileAt(11, function () {
        t.fillStyle = '#eef7ff'; t.fillRect(0, 0, 32, 32);
        speckle(['#d9ecfb', '#ffffff', '#c7e2f5', '#f8fcff'], 80, 127);
      });
      tileAt(12, function () {
        t.fillStyle = '#ffffff'; t.fillRect(0, 0, 32, 32);
        speckle(['#eef5ff', '#e4eefc', '#ffffff'], 35, 139);
      });
      return c;
    }

    function compileShader(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'Shader compile failed');
      return sh;
    }
    const program = gl.createProgram();
    gl.attachShader(program, compileShader(gl.VERTEX_SHADER,
      'attribute vec3 aPos;attribute vec2 aUV;attribute float aShade;uniform mat4 uProj;uniform mat4 uView;varying vec2 vUV;varying float vShade;varying vec3 vWorld;' +
      'void main(){vUV=aUV;vShade=aShade;vWorld=aPos;gl_Position=uProj*uView*vec4(aPos,1.0);}'));
    gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER,
      'precision mediump float;uniform sampler2D uTex;uniform vec3 uFog;uniform vec3 uCam;varying vec2 vUV;varying float vShade;varying vec3 vWorld;' +
      'void main(){vec4 c=texture2D(uTex,vUV);vec3 col=c.rgb*vShade;float f=smoothstep(20.0,44.0,distance(vWorld,uCam));gl_FragColor=vec4(mix(col,uFog,f),1.0);}'));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'Program link failed');
    const aPos = gl.getAttribLocation(program, 'aPos');
    const aUV = gl.getAttribLocation(program, 'aUV');
    const aShade = gl.getAttribLocation(program, 'aShade');
    const uProj = gl.getUniformLocation(program, 'uProj');
    const uView = gl.getUniformLocation(program, 'uView');
    const uTex = gl.getUniformLocation(program, 'uTex');
    const uFog = gl.getUniformLocation(program, 'uFog');
    const uCam = gl.getUniformLocation(program, 'uCam');

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeAtlas());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const vbo = gl.createBuffer();
    const cloudVbo = gl.createBuffer();
    let vertexCount = 0;
    let cloudVertexCount = 0;

    function bindGeometry(buffer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const stride = 24;
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(aUV);
      gl.vertexAttribPointer(aUV, 2, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(aShade);
      gl.vertexAttribPointer(aShade, 1, gl.FLOAT, false, stride, 20);
    }

    function buildClouds() {
      const data = [];
      const order = [0, 1, 2, 0, 2, 3];
      const tw = 0.25;
      const eps = 0.0015;
      const tile = 12;
      const tx = tile % 4;
      const ty = Math.floor(tile / 4);
      const u0 = tx * tw + eps;
      const u1 = (tx + 1) * tw - eps;
      const v0 = ty * tw + eps;
      const v1 = (ty + 1) * tw - eps;
      const uvs = [[u0, v1], [u1, v1], [u1, v0], [u0, v0]];
      let seed = 90210;
      function rnd() {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      }
      const boxes = [
        { x: 6, y: 17, z: 4, sx: 7, sy: 1, sz: 3 },
        { x: 9, y: 18, z: 5, sx: 4, sy: 1, sz: 2 },
        { x: 27, y: 16, z: 7, sx: 6, sy: 1, sz: 3 },
        { x: 22, y: 18, z: 1, sx: 8, sy: 1, sz: 3 },
        { x: 25, y: 19, z: 2, sx: 4, sy: 1, sz: 2 }
      ];
      for (let i = 0; i < 14; i += 1) {
        const bx = 1 + rnd() * (WX - 10);
        const bz = 1 + rnd() * (WZ - 10);
        const bw = 4 + Math.floor(rnd() * 5);
        const bd = 2 + Math.floor(rnd() * 4);
        const by = 19 + Math.floor(rnd() * 2);
        boxes.push({ x: bx, y: by, z: bz, sx: bw, sy: 1, sz: bd });
        if (i % 3 === 0) boxes.push({ x: bx + 2, y: by + 1, z: bz + 1, sx: Math.max(2, bw - 3), sy: 1, sz: Math.max(2, bd - 1) });
      }
      for (let bi = 0; bi < boxes.length; bi += 1) {
        const b = boxes[bi];
        for (let fi = 0; fi < FACES.length; fi += 1) {
          const f = FACES[fi];
          if (f.dir[1] === -1) continue;
          for (let k = 0; k < 6; k += 1) {
            const ci = order[k];
            const c = f.corners[ci];
            const uv = uvs[ci];
            data.push(b.x + c[0] * b.sx, b.y + c[1] * b.sy, b.z + c[2] * b.sz, uv[0], uv[1], 0.96);
          }
        }
      }
      cloudVertexCount = data.length / 6;
      gl.bindBuffer(gl.ARRAY_BUFFER, cloudVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    }

    function buildMesh() {
      const data = [];
      const tw = 0.25;
      const eps = 0.0015;
      const order = [0, 1, 2, 0, 2, 3];
      for (let y = 0; y < WY; y += 1) {
        for (let z = 0; z < WZ; z += 1) {
          for (let x = 0; x < WX; x += 1) {
            const type = getBlock(x, y, z);
            if (!type) continue;
            for (let fi = 0; fi < FACES.length; fi += 1) {
              const f = FACES[fi];
              const nx = x + f.dir[0];
              const ny = y + f.dir[1];
              const nz = z + f.dir[2];
              if (getBlock(nx, ny, nz) !== 0) continue;
              if (f.dir[1] === -1 && y === 0) continue;
              const tile = tileFor(type, f.dir);
              const tx = tile % 4;
              const ty = Math.floor(tile / 4);
              const u0 = tx * tw + eps;
              const u1 = (tx + 1) * tw - eps;
              const v0 = ty * tw + eps;
              const v1 = (ty + 1) * tw - eps;
              const uvs = [[u0, v1], [u1, v1], [u1, v0], [u0, v0]];
              for (let k = 0; k < 6; k += 1) {
                const ci = order[k];
                const c = f.corners[ci];
                const uv = uvs[ci];
                data.push(x + c[0], y + c[1], z + c[2], uv[0], uv[1], f.shade);
              }
            }
          }
        }
      }
      vertexCount = data.length / 6;
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    }

    function mat4Perspective(fov, aspect, near, far) {
      const f = 1 / Math.tan(fov / 2);
      return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) / (near - far), -1,
        0, 0, (2 * far * near) / (near - far), 0
      ]);
    }
    function mat4LookAt(eye, target, up) {
      let zx = eye[0] - target[0];
      let zy = eye[1] - target[1];
      let zz = eye[2] - target[2];
      let len = Math.hypot(zx, zy, zz) || 1;
      zx /= len; zy /= len; zz /= len;
      let xx = up[1] * zz - up[2] * zy;
      let xy = up[2] * zx - up[0] * zz;
      let xz = up[0] * zy - up[1] * zx;
      len = Math.hypot(xx, xy, xz) || 1;
      xx /= len; xy /= len; xz /= len;
      const yx = zy * xz - zz * xy;
      const yy = zz * xx - zx * xz;
      const yz = zx * xy - zy * xx;
      return new Float32Array([
        xx, yx, zx, 0,
        xy, yy, zy, 0,
        xz, yz, zz, 0,
        -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
        -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
        -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
        1
      ]);
    }

    let player = { x: 20.5, y: 10, z: 20.5, vy: 0, onGround: true };
    let yaw = 0;
    let pitch = -0.22;
    let inventory = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 24, 7: 0, 8: 16, 11: 0 };
    let selected = 5;
    let blocksPlaced = 0;
    let blocksMined = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let dragging = false;
    let dragMoved = 0;
    let dragStart = 0;
    let lastX = 0;
    let lastY = 0;
    let clock = 0;
    let fly = false;
    let lastSpaceTap = -9999;
    let swing = 0;

    function setStatus(msg) {
      statusEl.textContent = msg;
    }

    function viewDir() {
      const cp = Math.cos(pitch);
      return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: -Math.cos(yaw) * cp };
    }

    function raycast() {
      const dx = viewDir().x;
      const dy = viewDir().y;
      const dz = viewDir().z;
      let px = player.x + dx * 0.02;
      let py = player.y + EYE + dy * 0.02;
      let pz = player.z + dz * 0.02;
      let prev = null;
      const step = 0.04;
      for (let i = 0; i < 220; i += 1) {
        px += dx * step;
        py += dy * step;
        pz += dz * step;
        const bx = Math.floor(px);
        const by = Math.floor(py);
        const bz = Math.floor(pz);
        const type = getBlock(bx, by, bz);
        if (type !== 0) return { hit: { x: bx, y: by, z: bz, type: type }, prev: prev };
        prev = { x: bx, y: by, z: bz };
      }
      return null;
    }

    function collides(px, py, pz) {
      const minX = Math.floor(px - RAD);
      const maxX = Math.floor(px + RAD - 1e-5);
      const minY = Math.floor(py);
      const maxY = Math.floor(py + HEIGHT - 1e-5);
      const minZ = Math.floor(pz - RAD);
      const maxZ = Math.floor(pz + RAD - 1e-5);
      for (let by = minY; by <= maxY; by += 1) {
        for (let bz = minZ; bz <= maxZ; bz += 1) {
          for (let bx = minX; bx <= maxX; bx += 1) {
            if (getBlock(bx, by, bz) !== 0) return true;
          }
        }
      }
      return false;
    }

    function updateHud() {
      placedEl.textContent = String(blocksPlaced);
      minedEl.textContent = String(blocksMined);
      modeEl.textContent = fly ? 'Fly' : 'Walk';
      bestEl.textContent = String(best);
      const slots = hotbarEl.querySelectorAll('.vx-slot');
      for (let i = 0; i < slots.length; i += 1) {
        slots[i].classList.toggle('is-selected', i === selected);
        slots[i].setAttribute('aria-pressed', i === selected ? 'true' : 'false');
        const count = slots[i].querySelector('.vx-slot-count');
        if (count) count.textContent = String(inventory[HOTBAR[i].type] || 0);
      }
    }

    function selectSlot(i) {
      selected = Core.clamp(i, 0, HOTBAR.length - 1);
      setStatus('Holding ' + HOTBAR[selected].name.toLowerCase());
      updateHud();
    }

    function mine() {
      const target = raycast();
      if (!target) { setStatus('Look at a block within reach'); return; }
      if (target.hit.y === 0) { setStatus('Bedrock cannot be broken'); return; }
      const type = target.hit.type;
      applyEdit(target.hit.x, target.hit.y, target.hit.z, 0);
      inventory[type] = (inventory[type] || 0) + 1;
      blocksMined += 1;
      swing = 0.22;
      buildMesh();
      updateHud();
      setStatus('Mined ' + (BLOCK_NAMES[type] || 'block').toLowerCase());
    }

    function place() {
      const target = raycast();
      if (!target || !target.prev) { setStatus('Aim at the ground to place a block'); return; }
      const cell = target.prev;
      if (cell.y < 0 || cell.y >= WY) return;
      if (getBlock(cell.x, cell.y, cell.z) !== 0) return;
      const item = HOTBAR[selected];
      if ((inventory[item.type] || 0) <= 0) { setStatus('Out of ' + item.name.toLowerCase()); return; }
      const pMinX = player.x - RAD;
      const pMaxX = player.x + RAD;
      const pMinZ = player.z - RAD;
      const pMaxZ = player.z + RAD;
      if (cell.x + 1 > pMinX && cell.x < pMaxX && cell.y + 1 > player.y && cell.y < player.y + HEIGHT && cell.z + 1 > pMinZ && cell.z < pMaxZ) {
        setStatus('Step back to place there');
        return;
      }
      applyEdit(cell.x, cell.y, cell.z, item.type);
      inventory[item.type] -= 1;
      blocksPlaced += 1;
      swing = 0.22;
      if (blocksPlaced > best) {
        best = blocksPlaced;
        api.submitScore(best);
      }
      buildMesh();
      updateHud();
      setStatus('Placed ' + item.name.toLowerCase());
    }

    function jump() {
      const now = performance.now();
      if (now - lastSpaceTap < 320) {
        lastSpaceTap = -9999;
        fly = !fly;
        player.vy = 0;
        player.onGround = false;
        updateHud();
        setStatus(fly ? 'Fly mode on · hold Space to rise · Shift to sink · double-tap Space to land' : 'Fly mode off');
        return;
      }
      lastSpaceTap = now;
      if (fly) {
        player.vy = 4.2;
        player.onGround = false;
        return;
      }
      if (!player.onGround) return;
      player.vy = JUMP;
      player.onGround = false;
    }

    function update(dt) {
      clock += dt;
      if (swing > 0) swing = Math.max(0, swing - dt);
      const sprint = keys.pressed.has('shift');
      const speed = sprint ? SPRINT : WALK;
      const fwd = Core.clamp((((keys.pressed.has('w') || keys.pressed.has('arrowup')) ? 1 : 0) - ((keys.pressed.has('s') || keys.pressed.has('arrowdown')) ? 1 : 0)) + ((touchMove.has('w') ? 1 : 0) - (touchMove.has('s') ? 1 : 0)), -1, 1);
      const strafe = Core.clamp((((keys.pressed.has('d') || keys.pressed.has('arrowright')) ? 1 : 0) - ((keys.pressed.has('a') || keys.pressed.has('arrowleft')) ? 1 : 0)) + ((touchMove.has('d') ? 1 : 0) - (touchMove.has('a') ? 1 : 0)), -1, 1);
      const fx = Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = Math.sin(yaw);
      let mx = fx * fwd + rx * strafe;
      let mz = fz * fwd + rz * strafe;
      const mlen = Math.hypot(mx, mz);
      if (mlen > 0) {
        mx /= mlen;
        mz /= mlen;
        const nx = player.x + mx * speed * dt;
        if (!collides(nx, player.y, player.z)) player.x = Core.clamp(nx, 0.31, WX - 0.31);
        const nz = player.z + mz * speed * dt;
        if (!collides(player.x, player.y, nz)) player.z = Core.clamp(nz, 0.31, WZ - 0.31);
      }
      if (fly) {
        const up = keys.pressed.has(' ') ? 1 : 0;
        const down = keys.pressed.has('shift') ? 1 : 0;
        player.vy = (up - down) * 5.2;
      } else {
        player.vy -= GRAVITY * dt;
      }
      const ny = player.y + player.vy * dt;
      if (collides(player.x, ny, player.z)) {
        if (player.vy <= 0) {
          player.y = Math.floor(ny) + 1;
          player.onGround = true;
        } else {
          player.y = Math.floor(ny + HEIGHT) - HEIGHT - 0.001;
          player.onGround = false;
        }
        player.vy = 0;
      } else {
        player.y = ny;
        player.onGround = false;
      }
      if (player.y < -12) reset();
    }

    function render() {
      gl.viewport(0, 0, W, H);
      gl.clearColor(0.53, 0.78, 0.98, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!vertexCount) return;
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(uTex, 0);
      const d = viewDir();
      const eye = [player.x, player.y + EYE, player.z];
      const proj = mat4Perspective(1.22, W / H, 0.08, 80);
      const view = mat4LookAt(eye, [eye[0] + d.x, eye[1] + d.y, eye[2] + d.z], [0, 1, 0]);
      gl.uniformMatrix4fv(uProj, false, proj);
      gl.uniformMatrix4fv(uView, false, view);
      gl.uniform3f(uFog, 0.53, 0.78, 0.98);
      gl.uniform3f(uCam, eye[0], eye[1], eye[2]);
      bindGeometry(vbo);
      gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
      if (cloudVertexCount) {
        bindGeometry(cloudVbo);
        gl.drawArrays(gl.TRIANGLES, 0, cloudVertexCount);
      }
    }

    function drawHand() {
      hctx.clearRect(0, 0, 160, 160);
      const item = HOTBAR[selected];
      const tones = HAND_TONES[item.type] || ['#d8dee7', '#a7b0bc', '#707986'];
      const bob = Math.sin(clock * 2.4) * 3;
      const swingAmt = swing > 0 ? Math.sin((swing / 0.22) * Math.PI) * 22 : 0;
      const cx = 78 - swingAmt * 0.25;
      const cy = 94 + bob - swingAmt * 0.55;
      const s = 58;
      hctx.save();
      hctx.translate(cx, cy);
      hctx.rotate(-0.18 - swingAmt * 0.02);
      hctx.fillStyle = 'rgba(0,0,0,0.28)';
      hctx.beginPath();
      hctx.ellipse(0, s * 0.86, s * 0.7, s * 0.18, 0, 0, TAU);
      hctx.fill();
      hctx.fillStyle = tones[0];
      hctx.beginPath();
      hctx.moveTo(0, -s * 0.55); hctx.lineTo(s * 0.55, -s * 0.22); hctx.lineTo(0, s * 0.12); hctx.lineTo(-s * 0.55, -s * 0.22);
      hctx.closePath();
      hctx.fill();
      hctx.fillStyle = tones[1];
      hctx.beginPath();
      hctx.moveTo(-s * 0.55, -s * 0.22); hctx.lineTo(0, s * 0.12); hctx.lineTo(0, s * 0.84); hctx.lineTo(-s * 0.55, s * 0.5);
      hctx.closePath();
      hctx.fill();
      hctx.fillStyle = tones[2];
      hctx.beginPath();
      hctx.moveTo(0, s * 0.12); hctx.lineTo(s * 0.55, -s * 0.22); hctx.lineTo(s * 0.55, s * 0.5); hctx.lineTo(0, s * 0.84);
      hctx.closePath();
      hctx.fill();
      hctx.fillStyle = 'rgba(255,255,255,0.18)';
      hctx.fillRect(-s * 0.34, -s * 0.27, s * 0.18, s * 0.1);
      hctx.fillRect(-s * 0.38, s * 0.12, s * 0.18, s * 0.12);
      hctx.fillRect(s * 0.2, s * 0.24, s * 0.16, s * 0.12);
      hctx.strokeStyle = 'rgba(7,12,20,0.55)';
      hctx.lineWidth = 2;
      hctx.beginPath();
      hctx.moveTo(0, -s * 0.55); hctx.lineTo(s * 0.55, -s * 0.22); hctx.lineTo(s * 0.55, s * 0.5); hctx.lineTo(0, s * 0.84); hctx.lineTo(-s * 0.55, s * 0.5); hctx.lineTo(-s * 0.55, -s * 0.22);
      hctx.closePath();
      hctx.moveTo(-s * 0.55, -s * 0.22); hctx.lineTo(0, s * 0.12); hctx.lineTo(s * 0.55, -s * 0.22);
      hctx.moveTo(0, s * 0.12); hctx.lineTo(0, s * 0.84);
      hctx.stroke();
      hctx.restore();
    }

    function reset() {
      clearOverlay(root);
      makeWorld();
      loadSavedEdits();
      const startX = 20.5;
      const startZ = 20.5;
      player = { x: startX, y: heightAt(Math.floor(startX), Math.floor(startZ)), z: startZ, vy: 0, onGround: true };
      yaw = 0;
      pitch = -0.22;
      inventory = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 24, 7: 0, 8: 16, 11: 0 };
      selected = 5;
      blocksPlaced = 0;
      blocksMined = 0;
      fly = false;
      lastSpaceTap = -9999;
      swing = 0;
      dragging = false;
      if (document.pointerLockElement === canvas) {
        try { document.exitPointerLock(); } catch (err) { /* ignore */ }
      }
      buildMesh();
      updateHud();
      setStatus('Drag to look · WASD move · Space jump · double-tap Space to fly');
    }

    function newWorld() {
      edits = new Map();
      try { localStorage.removeItem(SAVE_KEY); } catch (err) { /* ignore */ }
      reset();
      setStatus('New world generated');
    }

    HOTBAR.forEach(function (item, i) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vx-slot';
      btn.dataset.slot = String(i);
      const swatch = document.createElement('span');
      swatch.className = 'vx-swatch';
      swatch.style.background = BLOCK_COLORS[item.type];
      const key = document.createElement('span');
      key.className = 'vx-slot-key';
      key.textContent = String(i + 1);
      const name = document.createElement('span');
      name.className = 'vx-slot-name';
      name.textContent = item.name;
      const count = document.createElement('span');
      count.className = 'vx-slot-count';
      count.textContent = '0';
      btn.appendChild(swatch);
      btn.appendChild(key);
      btn.appendChild(name);
      btn.appendChild(count);
      hotbarEl.appendChild(btn);
    });

    const mineBtn = wrap.querySelector('.vx-mine');
    const placeBtn = wrap.querySelector('.vx-place');
    const jumpBtn = wrap.querySelector('.vx-jump');
    const newBtn = wrap.querySelector('.vx-new');
    function onMineClick() { canvas.focus({ preventScroll: true }); mine(); }
    function onPlaceClick() { canvas.focus({ preventScroll: true }); place(); }
    function onJumpClick() { canvas.focus({ preventScroll: true }); jump(); }
    function onNewClick() { canvas.focus({ preventScroll: true }); newWorld(); }
    mineBtn.addEventListener('click', onMineClick);
    placeBtn.addEventListener('click', onPlaceClick);
    jumpBtn.addEventListener('click', onJumpClick);
    newBtn.addEventListener('click', onNewClick);
    function onHotbarClick(e) {
      const slot = e.target.closest('.vx-slot');
      if (!slot) return;
      selectSlot(Number(slot.dataset.slot));
    }
    hotbarEl.addEventListener('click', onHotbarClick);
    const moveBtns = wrap.querySelectorAll('.vx-move');
    const touchMove = new Set();
    const touchPointers = new Map();
    function syncTouchMove() {
      touchMove.clear();
      touchPointers.forEach(function (dir) { touchMove.add(dir); });
    }
    function onMoveDown(e) {
      e.preventDefault();
      const k = e.currentTarget.getAttribute('data-move');
      touchPointers.set(e.pointerId, k);
      syncTouchMove();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    function onMoveUp(e) {
      if (!touchPointers.has(e.pointerId)) return;
      touchPointers.delete(e.pointerId);
      syncTouchMove();
    }
    for (let i = 0; i < moveBtns.length; i += 1) {
      moveBtns[i].addEventListener('pointerdown', onMoveDown);
      moveBtns[i].addEventListener('pointerup', onMoveUp);
      moveBtns[i].addEventListener('pointercancel', onMoveUp);
      moveBtns[i].addEventListener('lostpointercapture', onMoveUp);
    }

    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      if (document.pointerLockElement === canvas) {
        if (e.button === 0) mine();
        else if (e.button === 2) place();
        return;
      }
      if (e.button === 2) { place(); return; }
      dragging = true;
      dragMoved = 0;
      dragStart = performance.now();
      lastX = e.clientX;
      lastY = e.clientY;
      if (e.pointerType === 'mouse' && e.button === 0 && typeof canvas.requestPointerLock === 'function') {
        try {
          const p = canvas.requestPointerLock();
          if (p && typeof p.catch === 'function') p.catch(function () { /* drag fallback */ });
        } catch (err) { /* drag fallback */ }
      }
    }
    function onPointerMove(e) {
      if (document.pointerLockElement === canvas) return;
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      dragMoved += Math.abs(dx) + Math.abs(dy);
      yaw += dx * 0.0042;
      pitch = Core.clamp(pitch - dy * 0.0042, -1.45, 1.45);
    }
    function onPointerUp(e) {
      if (!dragging) return;
      dragging = false;
      const elapsed = performance.now() - dragStart;
      if (document.pointerLockElement !== canvas && dragMoved < 8 && elapsed < 450) {
        if (e.button === 0) mine();
        else if (e.button === 2) place();
      }
    }
    function onPointerLeave() { dragging = false; }
    function onContextMenu(e) { e.preventDefault(); }
    function onDocMouseMove(e) {
      if (document.pointerLockElement !== canvas) return;
      yaw += (e.movementX || 0) * 0.0026;
      pitch = Core.clamp(pitch - (e.movementY || 0) * 0.0026, -1.45, 1.45);
    }
    function onLockChange() {
      if (document.pointerLockElement === canvas) setStatus('Mouse locked · left click mine · right click place · Esc releases');
    }
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('mousemove', onDocMouseMove);
    document.addEventListener('pointerlockchange', onLockChange);

    const keys = bindKeys({
      keys: ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'shift', 'f', 'r', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
      onDown: function (k, e, already) {
        if (already) return;
        if (k === ' ') { e.preventDefault(); jump(); }
        else if (k === 'f') { e.preventDefault(); mine(); }
        else if (k === 'r') { e.preventDefault(); place(); }
        else if (k >= '1' && k <= '9') selectSlot(Number(k) - 1);
      }
    });

    buildClouds();
    const stopLoop = startLoop(function (dt) {
      update(dt);
      render();
      drawHand();
    });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('mousemove', onDocMouseMove);
      document.removeEventListener('pointerlockchange', onLockChange);
      mineBtn.removeEventListener('click', onMineClick);
      placeBtn.removeEventListener('click', onPlaceClick);
      jumpBtn.removeEventListener('click', onJumpClick);
      newBtn.removeEventListener('click', onNewClick);
      hotbarEl.removeEventListener('click', onHotbarClick);
      touchPointers.clear();
      touchMove.clear();
      for (let i = 0; i < moveBtns.length; i += 1) {
        moveBtns[i].removeEventListener('pointerdown', onMoveDown);
        moveBtns[i].removeEventListener('pointerup', onMoveUp);
        moveBtns[i].removeEventListener('pointercancel', onMoveUp);
        moveBtns[i].removeEventListener('lostpointercapture', onMoveUp);
      }
      if (document.pointerLockElement === canvas) {
        try { document.exitPointerLock(); } catch (err) { /* ignore */ }
      }
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Klondike Solitaire
     ========================================================================== */

  register('solitaire', function (root, api) {
    const SUITS = ['S', 'H', 'D', 'C'];
    const GLYPH = { S: '\u2660', H: '\u2665', D: '\u2666', C: '\u2663' };
    const wrap = domGame(root);
    wrap.innerHTML = '<div class="sl">' +
      '<div class="sl-top">' +
        '<div class="sl-info"><span class="sd-chip">Moves <strong data-role="moves">0</strong></span><span class="sd-chip">Time <strong data-role="time">0:00</strong></span></div>' +
        '<span class="sl-status" data-role="status" aria-live="polite">Click the stock to draw</span>' +
        '<button class="sl-new" type="button" data-action="new">New deal</button>' +
      '</div>' +
      '<div class="sl-board" data-role="board">' +
        '<div class="sl-tops">' +
          '<button class="sl-slot sl-stock" type="button" data-pile="stock" aria-label="Stock pile"></button>' +
          '<button class="sl-slot sl-waste" type="button" data-pile="waste" aria-label="Waste pile"></button>' +
          '<span class="sl-gap" aria-hidden="true"></span>' +
          SUITS.map(function (s) { return '<button class="sl-slot sl-foundation" type="button" data-pile="foundation" data-suit="' + s + '" aria-label="' + s + ' foundation"></button>'; }).join('') +
        '</div>' +
        '<div class="sl-tableau" data-role="tableau"></div>' +
      '</div>' +
    '</div>';
    const boardEl = wrap.querySelector('[data-role="board"]');
    const tableauEl = wrap.querySelector('[data-role="tableau"]');
    const stockEl = wrap.querySelector('.sl-stock');
    const wasteEl = wrap.querySelector('.sl-waste');
    const movesEl = wrap.querySelector('[data-role="moves"]');
    const timeEl = wrap.querySelector('[data-role="time"]');
    const statusEl = wrap.querySelector('[data-role="status"]');
    const foundationEls = {};
    SUITS.forEach(function (s) { foundationEls[s] = wrap.querySelector('.sl-foundation[data-suit="' + s + '"]'); });
    let game = Core.solitaireDeal();
    let selected = null;
    let moves = 0;
    let elapsed = 0;
    let started = false;
    let won = false;
    let timerId = null;

    function fmtTime(total) {
      const m = Math.floor(total / 60);
      const s = total % 60;
      return m + ':' + String(s).padStart(2, '0');
    }

    function cardHeight() {
      const sl = wrap.querySelector('.sl');
      const raw = sl ? getComputedStyle(sl).getPropertyValue('--sl-card-h') : '';
      const n = parseFloat(raw);
      return Number.isFinite(n) && n > 0 ? n : 92;
    }

    function rankLabel(rank) {
      if (rank === 1) return 'A';
      if (rank === 11) return 'J';
      if (rank === 12) return 'Q';
      if (rank === 13) return 'K';
      return String(rank);
    }

    function makeCard(card, opts) {
      const el = document.createElement(opts && opts.button ? 'button' : 'span');
      if (opts && opts.button) el.type = 'button';
      el.className = 'sl-card ' + (card.faceUp ? 'is-up' : 'is-down');
      if (card.faceUp) {
        el.classList.add(Core.solitaireColor(card.suit) === 'red' ? 'is-red' : 'is-black');
        const rank = document.createElement('span');
        rank.className = 'sl-rank';
        rank.textContent = rankLabel(card.rank);
        const suit = document.createElement('span');
        suit.className = 'sl-suit';
        suit.textContent = GLYPH[card.suit];
        el.appendChild(rank);
        el.appendChild(suit);
      }
      if (opts) {
        if (opts.source) el.dataset.source = opts.source;
        if (opts.col !== undefined) el.dataset.col = String(opts.col);
        if (opts.index !== undefined) el.dataset.index = String(opts.index);
        if (opts.selected) el.classList.add('is-selected');
        if (opts.top !== undefined) el.style.top = opts.top + 'px';
      }
      return el;
    }

    function render() {
      stockEl.innerHTML = '';
      if (game.stock.length) {
        const back = document.createElement('span');
        back.className = 'sl-card is-down';
        stockEl.appendChild(back);
      } else {
        const recycle = document.createElement('span');
        recycle.className = 'sl-recycle';
        recycle.textContent = '\u21bb';
        stockEl.appendChild(recycle);
      }
      stockEl.setAttribute('aria-label', 'Stock pile, ' + game.stock.length + ' cards');

      wasteEl.innerHTML = '';
      if (game.waste.length) {
        const top = game.waste[game.waste.length - 1];
        const el = makeCard(top, {
          button: true, source: 'waste', index: game.waste.length - 1,
          selected: selected && selected.source === 'waste'
        });
        wasteEl.appendChild(el);
      }

      SUITS.forEach(function (suit) {
        const slot = foundationEls[suit];
        slot.innerHTML = '';
        const pile = game.foundations[suit];
        if (pile.length) {
          const el = makeCard(pile[pile.length - 1], {});
          el.classList.add('sl-slot-card');
          slot.appendChild(el);
        } else {
          const hint = document.createElement('span');
          hint.className = 'sl-suit-hint';
          hint.textContent = GLYPH[suit];
          slot.appendChild(hint);
        }
        slot.setAttribute('aria-label', suit + ' foundation, ' + pile.length + ' cards');
      });

      tableauEl.innerHTML = '';
      const ch = cardHeight();
      const downStep = ch > 75 ? 8 : 6;
      const upStep = ch > 75 ? 22 : 16;
      for (let col = 0; col < 7; col += 1) {
        const colEl = document.createElement('div');
        colEl.className = 'sl-col';
        colEl.dataset.col = String(col);
        const pile = game.tableau[col];
        if (!pile.length) {
          const empty = document.createElement('div');
          empty.className = 'sl-empty';
          empty.textContent = 'K';
          colEl.appendChild(empty);
          colEl.style.height = ch + 'px';
        } else {
          let top = 0;
          for (let i = 0; i < pile.length; i += 1) {
            const card = pile[i];
            const isSel = selected && selected.source === 'tableau' && selected.col === col && selected.index === i;
            const el = makeCard(card, {
              button: card.faceUp, source: card.faceUp ? 'tableau' : undefined,
              col: col, index: i, selected: isSel, top: top
            });
            if (!card.faceUp) el.style.pointerEvents = 'none';
            colEl.appendChild(el);
            top += card.faceUp ? upStep : downStep;
          }
          colEl.style.height = (top - (pile[pile.length - 1].faceUp ? upStep : downStep) + ch) + 'px';
        }
        tableauEl.appendChild(colEl);
      }
    }

    function startTimer() {
      if (started || won) return;
      started = true;
      timerId = setInterval(function () {
        elapsed += 1;
        timeEl.textContent = fmtTime(elapsed);
      }, 1000);
    }

    function stopTimer() {
      if (timerId) { clearInterval(timerId); timerId = null; }
    }

    function updateHud() {
      movesEl.textContent = String(moves);
      timeEl.textContent = fmtTime(elapsed);
    }

    function checkWin() {
      if (!Core.solitaireIsWon(game)) return;
      won = true;
      stopTimer();
      api.submitScore(moves);
      statusEl.textContent = 'You cleared the deck!';
      showOverlay(root, {
        title: 'You cleared the deck!',
        text: 'Solved in ' + moves + ' move' + (moves === 1 ? '' : 's') + ' and ' + fmtTime(elapsed) + '.',
        button: 'New deal',
        onButton: reset
      });
    }

    function drawStock() {
      if (won) return;
      startTimer();
      if (game.stock.length) {
        const card = game.stock.pop();
        card.faceUp = true;
        game.waste.push(card);
        moves += 1;
      } else if (game.waste.length) {
        while (game.waste.length) {
          const card = game.waste.pop();
          card.faceUp = false;
          game.stock.push(card);
        }
        moves += 1;
      } else {
        statusEl.textContent = 'No cards left to draw';
        return;
      }
      selected = null;
      statusEl.textContent = 'Keep building the foundations';
      updateHud();
      render();
    }

    function selectTableau(col, idx) {
      const pile = game.tableau[col];
      const card = pile[idx];
      if (!card || !card.faceUp) return;
      for (let i = idx; i < pile.length - 1; i += 1) {
        if (!Core.solitaireCanTableau(pile[i + 1], pile[i])) {
          selected = null;
          statusEl.textContent = 'That run cannot move together';
          render();
          return;
        }
      }
      selected = { source: 'tableau', col: col, index: idx };
      statusEl.textContent = 'Pick a destination pile';
      render();
    }

    function tryTableau(col) {
      if (!selected) return;
      const moving = selected.source === 'waste'
        ? [game.waste[game.waste.length - 1]]
        : game.tableau[selected.col].slice(selected.index);
      if (!moving.length) { selected = null; render(); return; }
      if (selected.source === 'tableau' && selected.col === col) { selected = null; render(); return; }
      const target = game.tableau[col];
      const destTop = target.length ? target[target.length - 1] : null;
      if (!Core.solitaireCanTableau(moving[0], destTop)) {
        statusEl.textContent = 'That move is not allowed';
        return;
      }
      startTimer();
      if (selected.source === 'waste') {
        game.waste.pop();
      } else {
        const src = game.tableau[selected.col];
        src.splice(selected.index);
        if (src.length && !src[src.length - 1].faceUp) src[src.length - 1].faceUp = true;
      }
      for (let i = 0; i < moving.length; i += 1) target.push(moving[i]);
      moves += 1;
      selected = null;
      statusEl.textContent = 'Nice move';
      updateHud();
      render();
      checkWin();
    }

    function tryFoundation(suit) {
      if (!selected) return;
      const moving = selected.source === 'waste'
        ? [game.waste[game.waste.length - 1]]
        : game.tableau[selected.col].slice(selected.index);
      if (moving.length !== 1) {
        statusEl.textContent = 'Only one card can go to a foundation';
        return;
      }
      const card = moving[0];
      const pile = game.foundations[suit];
      if (!Core.solitaireCanFoundation(card, pile)) {
        statusEl.textContent = 'That card cannot go there';
        return;
      }
      startTimer();
      if (selected.source === 'waste') {
        game.waste.pop();
      } else {
        const src = game.tableau[selected.col];
        src.pop();
        if (src.length && !src[src.length - 1].faceUp) src[src.length - 1].faceUp = true;
      }
      pile.push(card);
      moves += 1;
      selected = null;
      statusEl.textContent = 'Nice move';
      updateHud();
      render();
      checkWin();
    }

    function onWrapClick(e) {
      if (e.target.closest('[data-action="new"]')) { reset(); return; }
      if (won) return;
      const slot = e.target.closest('[data-pile]');
      if (slot) {
        const pile = slot.dataset.pile;
        if (pile === 'stock') { drawStock(); return; }
        if (pile === 'foundation') { tryFoundation(slot.dataset.suit); return; }
        if (pile === 'waste') {
          if (!game.waste.length) return;
          if (selected && selected.source === 'waste') { selected = null; render(); return; }
          selected = { source: 'waste' };
          statusEl.textContent = 'Pick a destination pile';
          render();
          return;
        }
      }
      const cardEl = e.target.closest('.sl-card[data-source="tableau"]');
      if (cardEl) {
        const col = Number(cardEl.dataset.col);
        const idx = Number(cardEl.dataset.index);
        if (selected && selected.source === 'tableau' && selected.col === col && selected.index === idx) {
          selected = null;
          render();
          return;
        }
        if (selected && !(selected.source === 'tableau' && selected.col === col)) {
          tryTableau(col);
          return;
        }
        selectTableau(col, idx);
        return;
      }
      const colEl = e.target.closest('.sl-col');
      if (colEl && selected) { tryTableau(Number(colEl.dataset.col)); return; }
      if (selected) { selected = null; render(); }
    }

    function reset() {
      stopTimer();
      clearOverlay(root);
      game = Core.solitaireDeal();
      selected = null;
      moves = 0;
      elapsed = 0;
      started = false;
      won = false;
      updateHud();
      statusEl.textContent = 'Click the stock to draw';
      render();
    }

    wrap.addEventListener('click', onWrapClick);
    reset();

    return function destroy() {
      stopTimer();
      wrap.removeEventListener('click', onWrapClick);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Bubble Shooter
     ========================================================================== */

  register('bubble', function (root, api) {
    const made = makeCanvas(root, 'Bubble Shooter. Move the pointer to aim and click or press Space to fire at matching bubbles.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const COLS = 12;
    const ROWS = 12;
    const CELL = 40;
    const R = 18;
    const LEFT = (W - COLS * CELL) / 2;
    const TOP = 72;
    const SHOOTER_X = W / 2;
    const SHOOTER_Y = 576;
    const SPEED = 820;
    const COLORS = ['#ff6b6b', '#4de3ff', '#ffcf5c', '#a78bfa', '#7bd88f', '#ff6b9d'];
    let grid = [];
    let current = COLORS[0];
    let next = COLORS[1];
    let projectile = null;
    let aim = { x: W / 2, y: 220 };
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let shots = 0;
    let particles = [];
    let clock = 0;
    let flash = 0;
    let over = false;

    function randColor() {
      return COLORS[Math.floor(Math.random() * COLORS.length)];
    }

    function countBubbles() {
      let n = 0;
      for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) if (grid[r][c]) n += 1;
      return n;
    }

    function cellCenter(r, c) {
      return { x: LEFT + c * CELL + CELL / 2, y: TOP + r * CELL + CELL / 2 };
    }

    function reset() {
      clearOverlay(root);
      grid = Array.from({ length: ROWS }, function () { return new Array(COLS).fill(null); });
      for (let r = 0; r < 5; r += 1) {
        for (let c = 0; c < COLS; c += 1) grid[r][c] = COLORS[Math.floor(Math.random() * COLORS.length)];
      }
      current = randColor();
      next = randColor();
      projectile = null;
      aim = { x: W / 2, y: 220 };
      score = 0;
      shots = 0;
      particles = [];
      clock = 0;
      flash = 0;
      over = false;
      draw();
    }

    function shoot() {
      if (over || projectile) return;
      const sx = SHOOTER_X;
      const sy = SHOOTER_Y;
      let dx = aim.x - sx;
      let dy = aim.y - sy;
      if (dy > -40) dy = -40;
      const len = Math.hypot(dx, dy) || 1;
      projectile = { x: sx, y: sy, vx: dx / len * SPEED, vy: dy / len * SPEED, color: current };
      current = next;
      next = randColor();
      shots += 1;
    }

    function addScore(points) {
      score += points;
      if (score > best) {
        best = score;
        api.submitScore(score);
      }
    }

    function attachProjectile() {
      if (!projectile) return;
      const proj = projectile;
      projectile = null;
      let bestCell = null;
      let bestDist = Infinity;
      for (let r = 0; r < ROWS; r += 1) {
        for (let c = 0; c < COLS; c += 1) {
          if (grid[r][c]) continue;
          let adjacent = r === 0;
          if (!adjacent) {
            if (r > 0 && grid[r - 1][c]) adjacent = true;
            if (r < ROWS - 1 && grid[r + 1][c]) adjacent = true;
            if (c > 0 && grid[r][c - 1]) adjacent = true;
            if (c < COLS - 1 && grid[r][c + 1]) adjacent = true;
          }
          if (!adjacent) continue;
          const p = cellCenter(r, c);
          const d = (p.x - proj.x) * (p.x - proj.x) + (p.y - proj.y) * (p.y - proj.y);
          if (d < bestDist) { bestDist = d; bestCell = { r: r, c: c }; }
        }
      }
      if (!bestCell) return;
      grid[bestCell.r][bestCell.c] = proj.color;
      const cluster = Core.bubbleCluster(grid, bestCell.r, bestCell.c);
      const clusterIndex = new Map();
      for (let i = 0; i < cluster.length; i += 1) clusterIndex.set(cluster[i].r + ':' + cluster[i].c, true);
      if (cluster.length >= 3) {
        for (let i = 0; i < cluster.length; i += 1) {
          const cell = cluster[i];
          const color = grid[cell.r][cell.c] || proj.color;
          grid[cell.r][cell.c] = null;
          const p = cellCenter(cell.r, cell.c);
          burst(particles, p.x, p.y, color, 8, 180);
        }
        addScore(cluster.length * 10);
        flash = 0.35;
        const floaters = Core.bubbleFloaters(grid);
        for (let i = 0; i < floaters.length; i += 1) {
          const cell = floaters[i];
          const color = grid[cell.r][cell.c] || '#fff';
          grid[cell.r][cell.c] = null;
          const p = cellCenter(cell.r, cell.c);
          burst(particles, p.x, p.y, color, 7, 150);
        }
        if (floaters.length) addScore(floaters.length * 20);
      }
      if (countBubbles() === 0) {
        over = true;
        api.submitScore(score);
        showOverlay(root, {
          title: 'Board cleared!',
          text: 'You popped every bubble and scored ' + score + ' points.',
          button: 'Play again',
          onButton: reset
        });
        return;
      }
      for (let c = 0; c < COLS; c += 1) {
        if (grid[ROWS - 1][c]) {
          over = true;
          api.submitScore(score);
          showOverlay(root, {
            title: 'Bubbles overflowed',
            text: 'You scored ' + score + ' points. Try again?',
            button: 'Play again',
            onButton: reset
          });
          return;
        }
      }
    }

    function update(dt) {
      clock += dt;
      if (flash > 0) flash = Math.max(0, flash - dt);
      updateParticles(particles, dt, 240);
      if (!projectile || over) return;
      const p = projectile;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < LEFT + R) { p.x = LEFT + R; p.vx = Math.abs(p.vx); }
      if (p.x > LEFT + COLS * CELL - R) { p.x = LEFT + COLS * CELL - R; p.vx = -Math.abs(p.vx); }
      if (p.y <= TOP + R) { p.y = TOP + R; attachProjectile(); return; }
      for (let r = 0; r < ROWS; r += 1) {
        for (let c = 0; c < COLS; c += 1) {
          if (!grid[r][c]) continue;
          const center = cellCenter(r, c);
          const dx = p.x - center.x;
          const dy = p.y - center.y;
          if (dx * dx + dy * dy < (R * 2 - 3) * (R * 2 - 3)) {
            attachProjectile();
            return;
          }
        }
      }
    }

    function drawBubble(x, y, color, radius) {
      const rad = radius || R;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, TAU);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x - rad * 0.32, y - rad * 0.36, rad * 0.25, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fill();
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#071b2e');
      bg.addColorStop(0.6, '#0e3550');
      bg.addColorStop(1, '#081722');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      fillRR(ctx, LEFT - 12, TOP - 12, COLS * CELL + 24, ROWS * CELL + 24, 20, 'rgba(4, 12, 22, 0.62)');
      strokeRR(ctx, LEFT - 12, TOP - 12, COLS * CELL + 24, ROWS * CELL + 24, 20, 'rgba(77, 227, 255, 0.24)', 2);

      ctx.save();
      ctx.beginPath();
      ctx.rect(LEFT - 4, TOP - 4, COLS * CELL + 8, ROWS * CELL + 8);
      ctx.clip();
      for (let r = 0; r < ROWS; r += 1) {
        for (let c = 0; c < COLS; c += 1) {
          const color = grid[r][c];
          if (!color) continue;
          const p = cellCenter(r, c);
          drawBubble(p.x, p.y, color);
        }
      }
      if (projectile) drawBubble(projectile.x, projectile.y, projectile.color);
      ctx.restore();

      ctx.setLineDash([8, 10]);
      ctx.strokeStyle = 'rgba(255, 107, 107, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(LEFT, TOP + (ROWS - 1) * CELL + CELL / 2);
      ctx.lineTo(LEFT + COLS * CELL, TOP + (ROWS - 1) * CELL + CELL / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const adx = aim.x - SHOOTER_X;
      const ady = Math.min(aim.y - SHOOTER_Y, -40);
      const alen = Math.hypot(adx, ady) || 1;
      const ndx = adx / alen;
      const ndy = ady / alen;
      for (let i = 1; i <= 12; i += 1) {
        const dx = SHOOTER_X + ndx * i * 26;
        const dy = SHOOTER_Y + ndy * i * 26;
        if (dy < TOP + 8) break;
        ctx.globalAlpha = 0.65 - i * 0.04;
        ctx.fillStyle = '#d4ff3f';
        ctx.beginPath();
        ctx.arc(dx, dy, 3, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.fillStyle = 'rgba(4, 8, 12, 0.72)';
      fillRR(ctx, SHOOTER_X - 46, SHOOTER_Y + 17, 92, 34, 14, 'rgba(4, 8, 12, 0.8)');
      strokeRR(ctx, SHOOTER_X - 46, SHOOTER_Y + 17, 92, 34, 14, 'rgba(255,255,255,0.16)', 1.5);
      drawBubble(SHOOTER_X, SHOOTER_Y, over ? '#667085' : current);
      drawParticles(ctx, particles);

      drawBubble(W - 92, H - 48, next, 15);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '700 11px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('NEXT', W - 92, H - 82);
      ctx.textAlign = 'left';

      drawStat(ctx, 22, 16, 'SCORE', score, false);
      drawStat(ctx, W - 178, 16, 'BEST', best, true);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('Aim with pointer · click or press SPACE to fire', W / 2, 36);
      ctx.textAlign = 'left';

      if (flash > 0) {
        ctx.globalAlpha = Math.min(1, flash * 2.4);
        ctx.strokeStyle = '#d4ff3f';
        ctx.lineWidth = 6;
        ctx.strokeRect(LEFT - 4, TOP - 4, COLS * CELL + 8, ROWS * CELL + 8);
        ctx.globalAlpha = 1;
      }
    }

    function setAim(e) {
      const p = canvasPoint(canvas, e);
      aim.x = Core.clamp(p.x, LEFT + 12, LEFT + COLS * CELL - 12);
      aim.y = Core.clamp(p.y, TOP + 10, SHOOTER_Y - 50);
    }
    function onPointerMove(e) { setAim(e); }
    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      setAim(e);
      shoot();
    }
    const keys = bindKeys({
      keys: [' ', 'enter'],
      onDown: function (k, e, already) {
        if (already) return;
        shoot();
      }
    });
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Turbo Racer
     ========================================================================== */

  register('racer', function (root, api) {
    const made = makeCanvas(root, 'Turbo Racer. Steer with A and D or the arrow keys, or drag the pointer. Avoid traffic and go as far as you can.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const ROAD_LEFT = 210;
    const ROAD_RIGHT = 750;
    const LANES = 4;
    const LANE_W = (ROAD_RIGHT - ROAD_LEFT) / LANES;
    const CAR_COLORS = ['#ff5a4f', '#ffcf5c', '#a78bfa', '#4de3ff', '#7bd88f', '#ff8fab'];
    let player = { x: ROAD_LEFT + LANE_W * 2.5 - 23, y: 500, w: 46, h: 82 };
    let cars = [];
    let particles = [];
    let speed = 320;
    let distance = 0;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let roadOffset = 0;
    let spawnTimer = 0.6;
    let clock = 0;
    let alive = true;
    let pointerTarget = null;

    function reset() {
      clearOverlay(root);
      player = { x: ROAD_LEFT + LANE_W * 2.5 - 23, y: 500, w: 46, h: 82 };
      cars = [];
      particles = [];
      speed = 320;
      distance = 0;
      score = 0;
      roadOffset = 0;
      spawnTimer = 0.6;
      clock = 0;
      alive = true;
      pointerTarget = null;
    }

    function spawnCar() {
      const lane = Math.floor(Math.random() * LANES);
      const cx = ROAD_LEFT + LANE_W * (lane + 0.5);
      for (let i = 0; i < cars.length; i += 1) {
        if (Math.abs(cars[i].x - (cx - 23)) < 40 && cars[i].y < 190) return;
      }
      cars.push({
        x: cx - 23,
        y: -110,
        w: 46,
        h: 82,
        lane: lane,
        laneCenter: cx,
        color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)],
        speed: 80 + Math.random() * 110
      });
    }

    function crash() {
      alive = false;
      api.submitScore(score);
      burst(particles, player.x + player.w / 2, player.y + player.h / 2, '#ff9a3d', 26, 260);
      burst(particles, player.x + player.w / 2, player.y + player.h / 2, '#fff7c2', 14, 190);
      showOverlay(root, {
        title: 'Crash!',
        text: 'You covered ' + score + ' m. Best: ' + best + ' m.',
        button: 'Drive again',
        onButton: reset
      });
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 160);
      if (!alive) return;
      speed = Math.min(720, 320 + distance * 0.013);
      distance += speed * dt;
      const newScore = Math.floor(distance / 10);
      if (newScore > score) {
        score = newScore;
        if (score > best) {
          best = score;
          api.submitScore(score);
        }
      }
      roadOffset += speed * dt;
      const left = keys.pressed.has('a') || keys.pressed.has('arrowleft');
      const right = keys.pressed.has('d') || keys.pressed.has('arrowright');
      if (left || right) {
        pointerTarget = null;
        player.x += ((right ? 1 : 0) - (left ? 1 : 0)) * 430 * dt;
      } else if (pointerTarget !== null) {
        const diff = pointerTarget - (player.x + player.w / 2);
        const step = 430 * dt;
        player.x += Core.clamp(diff, -step, step);
      }
      player.x = Core.clamp(player.x, ROAD_LEFT + 8, ROAD_RIGHT - player.w - 8);

      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnCar();
        spawnTimer = Math.max(0.32, 0.78 - distance * 0.00008) + Math.random() * 0.3;
      }
      const playerCenter = player.x + player.w / 2;
      for (let i = cars.length - 1; i >= 0; i -= 1) {
        const car = cars[i];
        car.y += (speed - car.speed) * dt;
        if (car.y > H + 130) { cars.splice(i, 1); continue; }
        const inLane = Math.abs(playerCenter - car.laneCenter) < LANE_W / 2 + 2;
        if (inLane && player.y + 5 < car.y + car.h - 5 && player.y + player.h - 5 > car.y + 5) {
          crash();
          return;
        }
      }
    }

    function drawCar(x, y, w, h, color, isPlayer) {
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      fillRR(ctx, x + 4, y + 8, w, h, 11, 'rgba(0,0,0,0.3)');
      fillRR(ctx, x, y, w, h, 11, color);
      fillRR(ctx, x + 7, y + 12, w - 14, 22, 6, 'rgba(10, 18, 30, 0.72)');
      fillRR(ctx, x + 6, y + h - 30, w - 12, 16, 5, 'rgba(10, 18, 30, 0.42)');
      fillRR(ctx, x + 5, y + 4, 10, 6, 3, isPlayer ? '#fff7c2' : '#ff7a6b');
      fillRR(ctx, x + w - 15, y + 4, 10, 6, 3, isPlayer ? '#fff7c2' : '#ff7a6b');
      fillRR(ctx, x + 5, y + h - 10, 10, 6, 3, isPlayer ? '#ff6b6b' : '#fff7c2');
      fillRR(ctx, x + w - 15, y + h - 10, 10, 6, 3, isPlayer ? '#ff6b6b' : '#fff7c2');
      if (isPlayer) {
        fillRR(ctx, x + w / 2 - 5, y - 2, 10, 5, 2, '#4de3ff');
      }
    }

    function draw() {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#071410');
      sky.addColorStop(0.5, '#0d241c');
      sky.addColorStop(1, '#0a1712');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      const scroll = roadOffset % (H + 200);
      for (let i = 0; i < 8; i += 1) {
        const y = ((i * 120 + scroll * 1.35) % (H + 220)) - 110;
        ctx.fillStyle = i % 2 === 0 ? '#143326' : '#10281f';
        ctx.fillRect(0, y, ROAD_LEFT - 26, 56);
        ctx.fillRect(ROAD_RIGHT + 26, y, W - ROAD_RIGHT - 26, 56);
        ctx.fillStyle = '#1e5c40';
        ctx.beginPath();
        ctx.arc(74, y + 22, 26, 0, TAU);
        ctx.arc(W - 74, y + 34, 30, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#2a7a55';
        ctx.beginPath();
        ctx.arc(98, y + 34, 18, 0, TAU);
        ctx.arc(W - 102, y + 20, 18, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#1a1f29';
      ctx.fillRect(ROAD_LEFT - 26, 0, ROAD_RIGHT - ROAD_LEFT + 52, H);
      ctx.fillStyle = '#232a36';
      ctx.fillRect(ROAD_LEFT, 0, ROAD_RIGHT - ROAD_LEFT, H);
      ctx.fillStyle = '#d4ff3f';
      ctx.fillRect(ROAD_LEFT - 5, 0, 5, H);
      ctx.fillRect(ROAD_RIGHT, 0, 5, H);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      for (let lane = 1; lane < LANES; lane += 1) {
        const lx = ROAD_LEFT + LANE_W * lane;
        for (let i = -1; i < 8; i += 1) {
          const ly = ((i * 100 + scroll) % (H + 200)) - 100;
          ctx.fillRect(lx - 3, ly, 6, 52);
        }
      }
      for (let i = 0; i < cars.length; i += 1) {
        const car = cars[i];
        drawCar(car.x, car.y, car.w, car.h, car.color, false);
      }
      if (alive) drawCar(player.x, player.y, player.w, player.h, '#4de3ff', true);
      drawParticles(ctx, particles);

      drawStat(ctx, 22, 16, 'DISTANCE', score + ' m', false);
      drawStat(ctx, W - 178, 16, 'BEST', best + ' m', true);
      ctx.fillStyle = 'rgba(4, 8, 12, 0.68)';
      fillRR(ctx, W / 2 - 76, 16, 152, 40, 12, 'rgba(4, 8, 12, 0.68)');
      ctx.fillStyle = '#d4ff3f';
      ctx.font = '700 14px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText(Math.round(speed / 4) + ' KM/H', W / 2, 42);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.fillText('A / D or arrows to steer · pointer drag also works', W / 2, 620);
      ctx.textAlign = 'left';
    }

    const keys = bindKeys({
      keys: ['a', 'd', 'arrowleft', 'arrowright']
    });
    function onPointerMove(e) {
      const p = canvasPoint(canvas, e);
      pointerTarget = Core.clamp(p.x, ROAD_LEFT + 20, ROAD_RIGHT - 20);
    }
    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      onPointerMove(e);
    }
    function onPointerLeave() { pointerTarget = null; }
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerleave', onPointerLeave);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Maze Muncher
     ========================================================================== */

  register('maze', function (root, api) {
    const made = makeCanvas(root, 'Maze Muncher. Use the arrow keys or W A S D to turn, or swipe. Eat every pellet while avoiding the ghosts.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const MAP = [
      '#############',
      '#...........#',
      '#.##.###.##.#',
      '#o##.###.##o#',
      '#...........#',
      '#.##.#.#.##.#',
      '#....#.#....#',
      '##.#.....#.##',
      '#...........#',
      '#...........#',
      '#############'
    ];
    const ROWS = MAP.length;
    const COLS = MAP[0].length;
    const CELL = 46;
    const MAZE_W = COLS * CELL;
    const MAZE_H = ROWS * CELL;
    const X0 = (W - MAZE_W) / 2;
    const Y0 = 74;
    const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const GHOST_HOMES = [[5, 6], [4, 1], [4, 11]];
    const GHOST_COLORS = ['#ff5a6e', '#ffb14d', '#4de3ff'];
    const START = [8, 6];
    let walls = [];
    let pellets = [];
    let remaining = 0;
    let player = null;
    let nextDir = [0, 0];
    let ghosts = [];
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let powerTimer = 0;
    let particles = [];
    let clock = 0;
    let over = false;
    let swipeStart = null;

    function walkable(r, c) {
      return r >= 0 && r < ROWS && c >= 0 && c < COLS && !walls[r][c];
    }

    function makeEntity(r, c) {
      return { r: r, c: c, fr: r, fc: c, tr: r, tc: c, p: 1, dir: [0, 0], wait: 0 };
    }

    function reset() {
      clearOverlay(root);
      walls = [];
      pellets = [];
      remaining = 0;
      for (let r = 0; r < ROWS; r += 1) {
        walls.push([]);
        pellets.push([]);
        for (let c = 0; c < COLS; c += 1) {
          const ch = MAP[r][c];
          walls[r].push(ch === '#');
          pellets[r].push(ch === '.' ? 1 : (ch === 'o' ? 2 : 0));
          if (ch === '.' || ch === 'o') remaining += 1;
        }
      }
      pellets[START[0]][START[1]] = 0;
      remaining -= 1;
      player = makeEntity(START[0], START[1]);
      nextDir = [0, 0];
      ghosts = GHOST_HOMES.map(function (home, i) {
        const g = makeEntity(home[0], home[1]);
        g.home = home;
        g.color = GHOST_COLORS[i];
        g.wait = 0;
        return g;
      });
      score = 0;
      powerTimer = 0;
      particles = [];
      clock = 0;
      over = false;
      swipeStart = null;
      draw();
    }

    function entityPixel(ent) {
      return {
        x: X0 + (ent.fc + (ent.tc - ent.fc) * ent.p + 0.5) * CELL,
        y: Y0 + (ent.fr + (ent.tr - ent.fr) * ent.p + 0.5) * CELL
      };
    }

    function choosePlayerDir(ent) {
      if (nextDir[0] || nextDir[1]) {
        if (walkable(ent.r + nextDir[0], ent.c + nextDir[1])) {
          ent.dir = nextDir;
          return nextDir;
        }
      }
      if (ent.dir[0] || ent.dir[1]) {
        if (walkable(ent.r + ent.dir[0], ent.c + ent.dir[1])) return ent.dir;
      }
      return null;
    }

    function chooseGhostDir(ent) {
      const options = [];
      for (let i = 0; i < DIRS.length; i += 1) {
        const d = DIRS[i];
        if (!walkable(ent.r + d[0], ent.c + d[1])) continue;
        const isReverse = (ent.dir[0] || ent.dir[1]) && d[0] === -ent.dir[0] && d[1] === -ent.dir[1];
        if (!isReverse) options.push(d);
      }
      if (!options.length) {
        for (let i = 0; i < DIRS.length; i += 1) {
          const d = DIRS[i];
          if (walkable(ent.r + d[0], ent.c + d[1])) options.push(d);
        }
      }
      if (!options.length) return null;
      if (powerTimer > 0) return options[Math.floor(Math.random() * options.length)];
      if (Math.random() < 0.12) return options[Math.floor(Math.random() * options.length)];
      let bestDir = options[0];
      let bestDist = Infinity;
      for (let i = 0; i < options.length; i += 1) {
        const d = options[i];
        const dist = Math.abs(ent.r + d[0] - player.r) + Math.abs(ent.c + d[1] - player.c);
        if (dist < bestDist) { bestDist = dist; bestDir = d; }
      }
      return bestDir;
    }

    function advance(ent, dt, speed, choose) {
      if (ent.wait > 0) { ent.wait -= dt; return; }
      if (ent.p >= 1) {
        ent.r = ent.tr;
        ent.c = ent.tc;
        ent.fr = ent.r;
        ent.fc = ent.c;
        const dir = choose(ent);
        if (dir) {
          const nr = ent.r + dir[0];
          const nc = ent.c + dir[1];
          if (walkable(nr, nc)) {
            ent.fr = ent.r;
            ent.fc = ent.c;
            ent.tr = nr;
            ent.tc = nc;
            ent.p = 0;
            ent.dir = dir;
          }
        } else {
          ent.dir = [0, 0];
        }
      }
      if (ent.p < 1) {
        ent.p = Math.min(1, ent.p + speed * dt);
        if (ent.p >= 1) {
          ent.r = ent.tr;
          ent.c = ent.tc;
          ent.fr = ent.r;
          ent.fc = ent.c;
        }
      }
    }

    function addScore(points) {
      score += points;
      if (score > best) {
        best = score;
        api.submitScore(score);
      }
    }

    function finish(win) {
      over = true;
      api.submitScore(score);
      showOverlay(root, {
        title: win ? 'Maze cleared!' : 'Caught!',
        text: win ? 'You gobbled every pellet and scored ' + score + ' points.' : 'The ghosts got you. You scored ' + score + ' points.',
        button: 'Play again',
        onButton: reset
      });
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 90);
      if (over) return;
      if (powerTimer > 0) powerTimer = Math.max(0, powerTimer - dt);
      advance(player, dt, 6.2, choosePlayerDir);
      if (player.p >= 1) {
        const pellet = pellets[player.r][player.c];
        if (pellet) {
          pellets[player.r][player.c] = 0;
          remaining -= 1;
          const p = entityPixel(player);
          if (pellet === 2) {
            addScore(50);
            powerTimer = 6;
            burst(particles, p.x, p.y, '#ffe066', 16, 170);
          } else {
            addScore(10);
            burst(particles, p.x, p.y, '#ffd98a', 4, 80);
          }
          if (remaining <= 0) { finish(true); return; }
        }
      }
      for (let i = 0; i < ghosts.length; i += 1) {
        advance(ghosts[i], dt, powerTimer > 0 ? 2.5 : 3.6, chooseGhostDir);
      }
      const pp = entityPixel(player);
      for (let i = 0; i < ghosts.length; i += 1) {
        const g = ghosts[i];
        if (g.wait > 0) continue;
        const gp = entityPixel(g);
        if (Math.hypot(gp.x - pp.x, gp.y - pp.y) < CELL * 0.56) {
          if (powerTimer > 0) {
            addScore(200);
            burst(particles, gp.x, gp.y, g.color, 18, 190);
            g.r = g.home[0];
            g.c = g.home[1];
            g.fr = g.r;
            g.fc = g.c;
            g.tr = g.r;
            g.tc = g.c;
            g.p = 1;
            g.dir = [0, 0];
            g.wait = 1.4;
          } else {
            finish(false);
            return;
          }
        }
      }
    }

    function drawGhost(g) {
      const p = entityPixel(g);
      const scared = powerTimer > 0;
      const flashWhite = scared && powerTimer < 2 && Math.floor(clock * 9) % 2 === 0;
      const color = scared ? (flashWhite ? '#f4f6f1' : '#2b4dff') : g.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, -3, 15, Math.PI, 0);
      ctx.lineTo(15, 12);
      ctx.lineTo(9, 7);
      ctx.lineTo(3, 12);
      ctx.lineTo(-3, 7);
      ctx.lineTo(-9, 12);
      ctx.lineTo(-15, 7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(-5.5, -4, 4.4, 0, TAU);
      ctx.arc(5.5, -4, 4.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = scared ? '#1f2a44' : '#1a2b80';
      const px = g.dir[0] === 0 ? 0 : g.dir[0] * 1.6;
      const py = g.dir[1] === 0 ? 0 : g.dir[1] * 1.6;
      ctx.beginPath();
      ctx.arc(-5.5 + px, -4 + py, 2.2, 0, TAU);
      ctx.arc(5.5 + px, -4 + py, 2.2, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function drawPlayer() {
      const p = entityPixel(player);
      const d = player.dir;
      let angle = 0;
      if (d[0] === 1) angle = Math.PI / 2;
      else if (d[0] === -1) angle = -Math.PI / 2;
      else if (d[1] === -1) angle = Math.PI;
      const mouth = 0.12 + Math.abs(Math.sin(clock * 13)) * 0.3;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 16, mouth, TAU - mouth);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1f2937';
      ctx.beginPath();
      ctx.arc(0, -8, 2.4, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#070b2b');
      bg.addColorStop(0.6, '#101b54');
      bg.addColorStop(1, '#1c0f3d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      fillRR(ctx, X0 - 14, Y0 - 14, MAZE_W + 28, MAZE_H + 28, 18, 'rgba(3, 6, 22, 0.6)');
      strokeRR(ctx, X0 - 14, Y0 - 14, MAZE_W + 28, MAZE_H + 28, 18, 'rgba(63, 107, 255, 0.35)', 2);

      for (let r = 0; r < ROWS; r += 1) {
        for (let c = 0; c < COLS; c += 1) {
          const x = X0 + c * CELL;
          const y = Y0 + r * CELL;
          if (walls[r][c]) {
            fillRR(ctx, x + 3, y + 3, CELL - 6, CELL - 6, 9, '#14246e');
            strokeRR(ctx, x + 4.5, y + 4.5, CELL - 9, CELL - 9, 8, '#3f6bff', 2);
            ctx.fillStyle = 'rgba(120, 160, 255, 0.22)';
            ctx.fillRect(x + 10, y + 9, CELL - 20, 3);
          } else {
            const pellet = pellets[r][c];
            const cx = x + CELL / 2;
            const cy = y + CELL / 2;
            if (pellet === 1) {
              ctx.fillStyle = '#ffd98a';
              ctx.beginPath();
              ctx.arc(cx, cy, 3.6, 0, TAU);
              ctx.fill();
            } else if (pellet === 2) {
              const pulse = 1 + Math.sin(clock * 6) * 0.18;
              ctx.fillStyle = '#ffe066';
              ctx.beginPath();
              ctx.arc(cx, cy, 7.5 * pulse, 0, TAU);
              ctx.fill();
            }
          }
        }
      }
      for (let i = 0; i < ghosts.length; i += 1) {
        if (ghosts[i].wait > 0) {
          ctx.globalAlpha = 0.45;
        }
        drawGhost(ghosts[i]);
        ctx.globalAlpha = 1;
      }
      drawPlayer();
      drawParticles(ctx, particles);

      drawStat(ctx, 22, 12, 'SCORE', score, false);
      drawStat(ctx, W - 178, 12, 'BEST', best, true);
      if (powerTimer > 0) {
        const barW = 180;
        const bx = W / 2 - barW / 2;
        fillRR(ctx, bx, 26, barW, 12, 6, 'rgba(4, 8, 12, 0.72)');
        fillRR(ctx, bx + 2, 28, (barW - 4) * Math.min(1, powerTimer / 6), 8, 4, '#4de3ff');
        ctx.fillStyle = '#dbe7f5';
        ctx.font = '700 11px ' + MONO;
        ctx.textAlign = 'center';
        ctx.fillText('POWER ' + powerTimer.toFixed(1) + 's', W / 2, 52);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('Arrows / WASD to turn · swipe on touch', W / 2, 618);
      ctx.textAlign = 'left';
    }

    const keys = bindKeys({
      keys: ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'],
      onDown: function (k) {
        if (k === 'arrowup' || k === 'w') nextDir = [-1, 0];
        else if (k === 'arrowdown' || k === 's') nextDir = [1, 0];
        else if (k === 'arrowleft' || k === 'a') nextDir = [0, -1];
        else if (k === 'arrowright' || k === 'd') nextDir = [0, 1];
      }
    });
    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      swipeStart = canvasPoint(canvas, e);
    }
    function onPointerUp(e) {
      if (!swipeStart) return;
      const p = canvasPoint(canvas, e);
      const dx = p.x - swipeStart.x;
      const dy = p.y - swipeStart.y;
      swipeStart = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
      if (Math.abs(dx) > Math.abs(dy)) nextDir = [0, dx > 0 ? 1 : -1];
      else nextDir = [dy > 0 ? 1 : -1, 0];
    }
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Bomber Blitz
     ========================================================================== */

  register('bomber', function (root, api) {
    const made = makeCanvas(root, 'Bomber Blitz. Move with arrows or WASD and press Space or tap to drop a bomb. Blast crates and enemies, grab power-ups, and clear the arena.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const COLS = 13;
    const ROWS = 11;
    const TILE = 48;
    const X0 = (W - COLS * TILE) / 2;
    const Y0 = 56;
    const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const ENEMY_SPAWNS = [[ROWS - 2, COLS - 2], [ROWS - 3, COLS - 2], [ROWS - 2, COLS - 3]];
    let walls = [];
    let crates = [];
    let bombs = [];
    let flames = [];
    let powerups = [];
    let enemies = [];
    let particles = [];
    let floaters = [];
    let player = null;
    let nextDir = [0, 0];
    let lives = 3;
    let range = 2;
    let maxBombs = 1;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let invuln = 0;
    let clock = 0;
    let over = false;
    let rngState = 4242;
    let swipeStart = null;

    function rnd() {
      rngState = (rngState * 1664525 + 1013904223) >>> 0;
      return rngState / 4294967296;
    }

    function makeMover(r, c) {
      return { r: r, c: c, fr: r, fc: c, tr: r, tc: c, p: 1, dir: [0, 0] };
    }

    function posOf(m) {
      return {
        x: X0 + (m.fc + (m.tc - m.fc) * m.p + 0.5) * TILE,
        y: Y0 + (m.fr + (m.tr - m.fr) * m.p + 0.5) * TILE
      };
    }

    function hasBombAt(r, c) {
      for (let i = 0; i < bombs.length; i += 1) if (bombs[i].r === r && bombs[i].c === c) return true;
      return false;
    }

    function walkable(r, c, forPlayer) {
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS || walls[r][c] || crates[r][c]) return false;
      if (hasBombAt(r, c)) return forPlayer ? false : false;
      return true;
    }

    function buildMap() {
      rngState = 4242;
      walls = [];
      crates = [];
      for (let r = 0; r < ROWS; r += 1) {
        walls.push([]);
        crates.push([]);
        for (let c = 0; c < COLS; c += 1) {
          const border = r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1;
          const pillar = r % 2 === 0 && c % 2 === 0;
          walls[r].push(border || pillar);
          crates[r].push(false);
        }
      }
      for (let r = 1; r < ROWS - 1; r += 1) {
        for (let c = 1; c < COLS - 1; c += 1) {
          if (walls[r][c]) continue;
          const nearPlayer = Math.abs(r - 1) + Math.abs(c - 1) <= 2;
          const nearEnemy = ENEMY_SPAWNS.some(function (e) { return Math.abs(r - e[0]) + Math.abs(c - e[1]) <= 1; });
          if (nearPlayer || nearEnemy) continue;
          if (rnd() < 0.46) crates[r][c] = true;
        }
      }
    }

    function addScore(points) {
      score += points;
      if (score > best) {
        best = score;
        api.submitScore(score);
      }
    }

    function floatText(x, y, text, color) {
      floaters.push({ x: x, y: y, text: text, color: color, life: 0.8 });
    }

    function reset() {
      clearOverlay(root);
      buildMap();
      bombs = [];
      flames = [];
      powerups = [];
      particles = [];
      floaters = [];
      player = makeMover(1, 1);
      nextDir = [0, 0];
      lives = 3;
      range = 2;
      maxBombs = 1;
      score = 0;
      invuln = 0;
      clock = 0;
      over = false;
      swipeStart = null;
      enemies = ENEMY_SPAWNS.map(function (pos, i) {
        const e = makeMover(pos[0], pos[1]);
        e.color = ['#ff5a6e', '#ffcf5c', '#a78bfa'][i];
        e.think = 0;
        return e;
      });
    }

    function choosePlayerDir(m) {
      if (nextDir[0] || nextDir[1]) {
        if (walkable(m.r + nextDir[0], m.c + nextDir[1], true)) { m.dir = nextDir; return nextDir; }
      }
      if ((m.dir[0] || m.dir[1]) && walkable(m.r + m.dir[0], m.c + m.dir[1], true)) return m.dir;
      return null;
    }

    function chooseEnemyDir(e) {
      const options = [];
      for (let i = 0; i < DIRS.length; i += 1) {
        const d = DIRS[i];
        if (!walkable(e.r + d[0], e.c + d[1], false)) continue;
        const reverse = (e.dir[0] || e.dir[1]) && d[0] === -e.dir[0] && d[1] === -e.dir[1];
        if (!reverse) options.push(d);
      }
      if (!options.length) {
        for (let i = 0; i < DIRS.length; i += 1) {
          const d = DIRS[i];
          if (walkable(e.r + d[0], e.c + d[1], false)) options.push(d);
        }
      }
      if (!options.length) return null;
      if (rnd() < 0.55) {
        let bestD = options[0];
        let bestDist = Infinity;
        for (let i = 0; i < options.length; i += 1) {
          const d = options[i];
          const dist = Math.abs(e.r + d[0] - player.tr) + Math.abs(e.c + d[1] - player.tc);
          if (dist < bestDist) { bestDist = dist; bestD = d; }
        }
        return bestD;
      }
      return options[Math.floor(rnd() * options.length)];
    }

    function advance(m, dt, speed, choose) {
      if (m.p >= 1) {
        m.r = m.tr;
        m.c = m.tc;
        m.fr = m.r;
        m.fc = m.c;
        const d = choose(m);
        if (d) {
          const nr = m.r + d[0];
          const nc = m.c + d[1];
          if (walkable(nr, nc, m === player)) {
            m.fr = m.r;
            m.fc = m.c;
            m.tr = nr;
            m.tc = nc;
            m.p = 0;
            m.dir = d;
          }
        } else {
          m.dir = [0, 0];
        }
      }
      if (m.p < 1) {
        m.p = Math.min(1, m.p + speed * dt);
        if (m.p >= 1) {
          m.r = m.tr;
          m.c = m.tc;
          m.fr = m.r;
          m.fc = m.c;
        }
      }
    }

    function placeBomb() {
      if (over || !player) return;
      if (bombs.length >= maxBombs) return;
      if (hasBombAt(player.tr, player.tc)) return;
      bombs.push({ r: player.tr, c: player.tc, timer: 1.9, range: range });
    }

    function killPlayer() {
      if (invuln > 0 || over) return;
      lives -= 1;
      const pp = posOf(player);
      burst(particles, pp.x, pp.y, '#4de3ff', 22, 220);
      if (lives <= 0) {
        over = true;
        api.submitScore(score);
        showOverlay(root, {
          title: 'Boom!',
          text: 'You scored ' + score + ' points. Try again?',
          button: 'Play again',
          onButton: reset
        });
        return;
      }
      player = makeMover(1, 1);
      nextDir = [0, 0];
      invuln = 2.4;
    }

    function explodeAt(r, c) {
      const cells = [{ r: r, c: c }];
      for (let di = 0; di < DIRS.length; di += 1) {
        const d = DIRS[di];
        for (let step = 1; step <= range; step += 1) {
          const nr = r + d[0] * step;
          const nc = c + d[1] * step;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || walls[nr][nc]) break;
          if (crates[nr][nc]) {
            crates[nr][nc] = false;
            cells.push({ r: nr, c: nc });
            addScore(10);
            const cx = X0 + (nc + 0.5) * TILE;
            const cy = Y0 + (nr + 0.5) * TILE;
            burst(particles, cx, cy, '#c99955', 14, 190);
            floatText(cx, cy, '+10', '#ffe066');
            if (rnd() < 0.38) {
              powerups.push({ r: nr, c: nc, type: rnd() < 0.55 ? 'fire' : 'bomb', t: 0 });
            }
            break;
          }
          cells.push({ r: nr, c: nc });
          for (let bi = 0; bi < bombs.length; bi += 1) {
            if (bombs[bi].r === nr && bombs[bi].c === nc && bombs[bi].timer > 0.06) bombs[bi].timer = 0.06;
          }
        }
      }
      flames.push({ cells: cells, timer: 0.44, max: 0.44 });
      burst(particles, X0 + (c + 0.5) * TILE, Y0 + (r + 0.5) * TILE, '#ff9a3d', 18, 230);
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 160);
      for (let fi = floaters.length - 1; fi >= 0; fi -= 1) {
        floaters[fi].life -= dt;
        floaters[fi].y -= 36 * dt;
        if (floaters[fi].life <= 0) floaters.splice(fi, 1);
      }
      if (over) return;
      if (invuln > 0) invuln = Math.max(0, invuln - dt);

      for (let i = 0; i < powerups.length; i += 1) powerups[i].t += dt;

      advance(player, dt, 5.1, choosePlayerDir);
      const pp = posOf(player);

      for (let pi = powerups.length - 1; pi >= 0; pi -= 1) {
        const pu = powerups[pi];
        const px = X0 + (pu.c + 0.5) * TILE;
        const py = Y0 + (pu.r + 0.5) * TILE;
        if (Math.hypot(px - pp.x, py - pp.y) < TILE * 0.62) {
          if (pu.type === 'fire') { range = Math.min(5, range + 1); floatText(px, py, 'FIRE +1', '#ff9a3d'); }
          else { maxBombs = Math.min(5, maxBombs + 1); floatText(px, py, 'BOMB +1', '#4de3ff'); }
          addScore(25);
          burst(particles, px, py, pu.type === 'fire' ? '#ff9a3d' : '#4de3ff', 12, 180);
          powerups.splice(pi, 1);
        }
      }

      for (let bi = bombs.length - 1; bi >= 0; bi -= 1) {
        bombs[bi].timer -= dt;
        if (bombs[bi].timer <= 0) {
          const b = bombs[bi];
          bombs.splice(bi, 1);
          explodeAt(b.r, b.c);
        }
      }

      for (let fi = flames.length - 1; fi >= 0; fi -= 1) {
        flames[fi].timer -= dt;
        if (flames[fi].timer <= 0) flames.splice(fi, 1);
      }

      for (let i = 0; i < enemies.length; i += 1) advance(enemies[i], dt, 2.25, chooseEnemyDir);
      for (let i = enemies.length - 1; i >= 0; i -= 1) {
        const ep = posOf(enemies[i]);
        if (Math.hypot(ep.x - pp.x, ep.y - pp.y) < TILE * 0.58) killPlayer();
        if (over) return;
      }

      for (let fi = 0; fi < flames.length; fi += 1) {
        const cells = flames[fi].cells;
        for (let ci = 0; ci < cells.length; ci += 1) {
          const fx = X0 + (cells[ci].c + 0.5) * TILE;
          const fy = Y0 + (cells[ci].r + 0.5) * TILE;
          if (Math.hypot(fx - pp.x, fy - pp.y) < TILE * 0.56) killPlayer();
          if (over) return;
          for (let ei = enemies.length - 1; ei >= 0; ei -= 1) {
            const ep = posOf(enemies[ei]);
            if (Math.hypot(fx - ep.x, fy - ep.y) < TILE * 0.6) {
              const ex = enemies[ei];
              burst(particles, ep.x, ep.y, ex.color, 20, 220);
              floatText(ep.x, ep.y, '+200', '#d4ff3f');
              addScore(200);
              enemies.splice(ei, 1);
            }
          }
        }
      }
      if (!enemies.length) {
        over = true;
        api.submitScore(score);
        showOverlay(root, {
          title: 'Arena cleared!',
          text: 'Every enemy is gone. Final score: ' + score + '.',
          button: 'Play again',
          onButton: reset
        });
      }
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0d1730');
      bg.addColorStop(1, '#070b16');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      for (let r = 0; r < ROWS; r += 1) {
        for (let c = 0; c < COLS; c += 1) {
          if ((r + c) % 2 === 0) ctx.fillRect(X0 + c * TILE, Y0 + r * TILE, TILE, TILE);
        }
      }
      for (let r = 0; r < ROWS; r += 1) {
        for (let c = 0; c < COLS; c += 1) {
          const x = X0 + c * TILE;
          const y = Y0 + r * TILE;
          if (walls[r][c]) {
            fillRR(ctx, x + 2, y + 2, TILE - 4, TILE - 4, 8, '#273a5c');
            fillRR(ctx, x + 6, y + 4, TILE - 12, 10, 5, 'rgba(160, 200, 255, 0.18)');
            strokeRR(ctx, x + 3, y + 3, TILE - 6, TILE - 6, 7, 'rgba(150, 190, 255, 0.22)', 1.5);
          } else if (crates[r][c]) {
            fillRR(ctx, x + 4, y + 4, TILE - 8, TILE - 8, 7, '#a36b38');
            strokeRR(ctx, x + 5, y + 5, TILE - 10, TILE - 10, 6, '#6f4420', 2.5);
            ctx.strokeStyle = '#7c4d24';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(x + 9, y + 9);
            ctx.lineTo(x + TILE - 9, y + TILE - 9);
            ctx.moveTo(x + TILE - 9, y + 9);
            ctx.lineTo(x + 9, y + TILE - 9);
            ctx.stroke();
            fillRR(ctx, x + 7, y + 7, TILE - 14, 5, 2, 'rgba(255, 220, 150, 0.22)');
          }
        }
      }
      for (let i = 0; i < powerups.length; i += 1) {
        const pu = powerups[i];
        const x = X0 + (pu.c + 0.5) * TILE;
        const y = Y0 + (pu.r + 0.5) * TILE + Math.sin(clock * 4 + i) * 2;
        const color = pu.type === 'fire' ? '#ff9a3d' : '#4de3ff';
        ctx.globalAlpha = 0.25 + Math.sin(clock * 6 + i) * 0.12;
        fillRR(ctx, x - 19, y - 19, 38, 38, 11, color);
        ctx.globalAlpha = 1;
        fillRR(ctx, x - 14, y - 14, 28, 28, 8, '#101b30');
        strokeRR(ctx, x - 14, y - 14, 28, 28, 8, color, 2.5);
        ctx.fillStyle = color;
        ctx.font = '800 11px ' + MONO;
        ctx.textAlign = 'center';
        ctx.fillText(pu.type === 'fire' ? '+R' : '+B', x, y + 4);
      }
      for (let i = 0; i < bombs.length; i += 1) {
        const b = bombs[i];
        const x = X0 + (b.c + 0.5) * TILE;
        const y = Y0 + (b.r + 0.5) * TILE;
        const pulse = b.timer < 0.6 ? 1 + Math.sin(clock * 26) * 0.09 : 1;
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.beginPath();
        ctx.ellipse(x, y + 14, 16, 6, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#151824';
        ctx.beginPath();
        ctx.arc(x, y, 15 * pulse, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#3f475c';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.18)';
        ctx.beginPath();
        ctx.arc(x - 5, y - 5, 4.5, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#c99855';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + 7, y - 10);
        ctx.quadraticCurveTo(x + 14, y - 18, x + 11, y - 23);
        ctx.stroke();
        ctx.fillStyle = b.timer < 0.6 && Math.floor(clock * 20) % 2 === 0 ? '#fff' : '#ffcf5c';
        ctx.beginPath();
        ctx.arc(x + 11, y - 24, 4.5, 0, TAU);
        ctx.fill();
      }
      for (let fi = 0; fi < flames.length; fi += 1) {
        const f = flames[fi];
        const a = Math.min(1, f.timer / f.max * 1.8);
        ctx.globalAlpha = a;
        for (let ci = 0; ci < f.cells.length; ci += 1) {
          const cell = f.cells[ci];
          const x = X0 + cell.c * TILE;
          const y = Y0 + cell.r * TILE;
          fillRR(ctx, x + 3, y + 3, TILE - 6, TILE - 6, 10, '#ff7a3d');
          fillRR(ctx, x + 9, y + 9, TILE - 18, TILE - 18, 7, '#ffe066');
          fillRR(ctx, x + 15, y + 15, TILE - 30, TILE - 30, 5, '#fff8dc');
        }
        ctx.globalAlpha = 1;
      }
      for (let i = 0; i < enemies.length; i += 1) {
        const e = enemies[i];
        const p = posOf(e);
        const bob = Math.sin(clock * 5 + i) * 2;
        ctx.fillStyle = 'rgba(0,0,0,.28)';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 16, 15, 5, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = e.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y + bob, 16, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(p.x - 5, p.y - 3 + bob, 4.5, 0, TAU);
        ctx.arc(p.x + 5, p.y - 3 + bob, 4.5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#1a1f33';
        ctx.beginPath();
        ctx.arc(p.x - 5 + e.dir[1] * 1.5, p.y - 3 + bob, 2.2, 0, TAU);
        ctx.arc(p.x + 5 + e.dir[1] * 1.5, p.y - 3 + bob, 2.2, 0, TAU);
        ctx.fill();
      }
      const pp = posOf(player);
      if (!(invuln > 0 && Math.floor(clock * 16) % 2 === 0)) {
        const bob = Math.sin(clock * 7) * 2;
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.beginPath();
        ctx.ellipse(pp.x, pp.y + 17, 16, 5, 0, 0, TAU);
        ctx.fill();
        fillRR(ctx, pp.x - 15, pp.y - 4 + bob, 30, 26, 10, '#f4f6f1');
        ctx.fillStyle = '#4de3ff';
        fillRR(ctx, pp.x - 17, pp.y - 14 + bob, 34, 13, 6, '#4de3ff');
        ctx.fillStyle = '#1f2937';
        ctx.beginPath();
        ctx.arc(pp.x - 6, pp.y + 4 + bob, 3.2, 0, TAU);
        ctx.arc(pp.x + 6, pp.y + 4 + bob, 3.2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ff9a3d';
        ctx.beginPath();
        ctx.arc(pp.x, pp.y + 14 + bob, 4, 0, TAU);
        ctx.fill();
      }
      drawParticles(ctx, particles);
      for (let i = 0; i < floaters.length; i += 1) {
        const fl = floaters[i];
        ctx.globalAlpha = Math.min(1, fl.life * 2);
        ctx.fillStyle = fl.color;
        ctx.font = '800 17px ' + DISPLAY;
        ctx.textAlign = 'center';
        ctx.fillText(fl.text, fl.x, fl.y);
      }
      ctx.globalAlpha = 1;
      drawStat(ctx, 22, 14, 'SCORE', score, false);
      drawStat(ctx, W - 178, 14, 'BEST', best, true);
      ctx.fillStyle = 'rgba(4, 8, 12, 0.68)';
      fillRR(ctx, W / 2 - 86, 14, 172, 40, 12, 'rgba(4, 8, 12, 0.68)');
      ctx.fillStyle = '#ffcf5c';
      ctx.font = '700 14px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('LIVES ' + '♥'.repeat(Math.max(0, lives)) + '  R' + range + '  B' + maxBombs, W / 2, 40);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.fillText('Arrows / WASD move · Space / Enter / tap places a bomb', W / 2, 618);
      ctx.textAlign = 'left';
    }

    const keys = bindKeys({
      keys: ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' ', 'enter'],
      onDown: function (k, e, already) {
        if (already) return;
        if (k === ' ' || k === 'enter') { e.preventDefault(); placeBomb(); }
        else if (k === 'arrowup' || k === 'w') nextDir = [-1, 0];
        else if (k === 'arrowdown' || k === 's') nextDir = [1, 0];
        else if (k === 'arrowleft' || k === 'a') nextDir = [0, -1];
        else if (k === 'arrowright' || k === 'd') nextDir = [0, 1];
      }
    });
    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      swipeStart = canvasPoint(canvas, e);
    }
    function onPointerUp(e) {
      if (!swipeStart) return;
      const p = canvasPoint(canvas, e);
      const dx = p.x - swipeStart.x;
      const dy = p.y - swipeStart.y;
      swipeStart = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) { placeBomb(); return; }
      if (Math.abs(dx) > Math.abs(dy)) nextDir = [0, dx > 0 ? 1 : -1];
      else nextDir = [dy > 0 ? 1 : -1, 0];
    }
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Blob Arena
     ========================================================================== */

  register('blob', function (root, api) {
    const made = makeCanvas(root, 'Blob Arena. Move with WASD, arrows, or the pointer to eat food and smaller blobs. Avoid bigger blobs and grow your mass.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const WORLD_W = 2200;
    const WORLD_H = 1600;
    const FOOD_COUNT = 170;
    const BOT_COUNT = 9;
    const BOT_COLORS = ['#ff6b6b', '#4de3ff', '#ffcf5c', '#a78bfa', '#ff8fab', '#ffb347', '#7bd88f', '#66d9ef', '#f472b6'];
    let player = null;
    let bots = [];
    let food = [];
    let particles = [];
    let camX = 0;
    let camY = 0;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let over = false;
    let clock = 0;
    let pointerScreen = null;
    let hasPointer = false;

    function randomPoint(minDistFromPlayer) {
      for (let tries = 0; tries < 30; tries += 1) {
        const x = 60 + Math.random() * (WORLD_W - 120);
        const y = 60 + Math.random() * (WORLD_H - 120);
        if (!player || Math.hypot(x - player.x, y - player.y) > (minDistFromPlayer || 0)) return { x: x, y: y };
      }
      return { x: 60 + Math.random() * (WORLD_W - 120), y: 60 + Math.random() * (WORLD_H - 120) };
    }

    function spawnFood(near) {
      const p = near ? { x: player.x + near.x, y: player.y + near.y } : randomPoint(0);
      return {
        x: Core.clamp(p.x, 20, WORLD_W - 20),
        y: Core.clamp(p.y, 20, WORLD_H - 20),
        r: 5 + Math.random() * 2,
        color: BOT_COLORS[Math.floor(Math.random() * BOT_COLORS.length)]
      };
    }

    function spawnBot(minDist, maxR) {
      const p = randomPoint(minDist || 300);
      const r = 12 + Math.random() * (maxR || 22);
      return {
        x: p.x,
        y: p.y,
        r: r,
        color: BOT_COLORS[Math.floor(Math.random() * BOT_COLORS.length)],
        dx: Math.cos(Math.random() * TAU),
        dy: Math.sin(Math.random() * TAU),
        retarget: 1 + Math.random() * 2,
        faceX: 1,
        faceY: 0
      };
    }

    function massOf(r) { return Math.floor(r * r / 10); }

    function reset() {
      clearOverlay(root);
      player = { x: WORLD_W / 2, y: WORLD_H / 2, r: 24, dx: 0, dy: 0, faceX: 1, faceY: 0, color: '#7bd88f' };
      score = massOf(player.r);
      bots = [];
      for (let i = 0; i < BOT_COUNT; i += 1) bots.push(spawnBot(i === 0 ? 520 : 320, i === 0 ? 30 : 28));
      food = [];
      for (let i = 0; i < FOOD_COUNT; i += 1) food.push(spawnFood());
      // Guaranteed nearby snacks so the arena starts lively.
      food.push(spawnFood({ x: 38, y: 0 }));
      food.push(spawnFood({ x: -32, y: 14 }));
      food.push(spawnFood({ x: 8, y: -34 }));
      particles = [];
      camX = Core.clamp(player.x - W / 2, 0, WORLD_W - W);
      camY = Core.clamp(player.y - H / 2, 0, WORLD_H - H);
      over = false;
      clock = 0;
      pointerScreen = null;
      hasPointer = false;
    }

    function addScore() {
      const next = massOf(player.r);
      if (next > score) score = next;
      if (score > best) {
        best = score;
        api.submitScore(score);
      }
    }

    function finish() {
      over = true;
      api.submitScore(score);
      showOverlay(root, {
        title: 'Swallowed!',
        text: 'A bigger blob got you. Final mass: ' + score + '.',
        button: 'Respawn',
        onButton: reset
      });
    }

    function eatFoodByPlayer(f, i) {
      player.r = Math.min(110, player.r + 0.6);
      addScore();
      burst(particles, f.x, f.y, f.color, 4, 80);
      food[i] = spawnFood();
    }

    function updateBot(bot, dt) {
      bot.retarget -= dt;
      if (bot.retarget <= 0) {
        bot.retarget = 1.4 + Math.random() * 2.2;
        const angle = Math.random() * TAU;
        bot.dx = Math.cos(angle);
        bot.dy = Math.sin(angle);
      }
      // Look for a snack that is close.
      let bestFood = null;
      let bestDist = 320;
      for (let i = 0; i < food.length; i += 1) {
        const d = Math.hypot(food[i].x - bot.x, food[i].y - bot.y);
        if (d < bestDist) { bestDist = d; bestFood = food[i]; }
      }
      if (bestFood) {
        const d = Math.hypot(bestFood.x - bot.x, bestFood.y - bot.y) || 1;
        bot.dx = (bestFood.x - bot.x) / d;
        bot.dy = (bestFood.y - bot.y) / d;
      }
      const speed = Math.max(46, 126 - bot.r * 0.85);
      bot.x = Core.clamp(bot.x + bot.dx * speed * dt, bot.r, WORLD_W - bot.r);
      bot.y = Core.clamp(bot.y + bot.dy * speed * dt, bot.r, WORLD_H - bot.r);
      if (bot.x <= bot.r + 1 || bot.x >= WORLD_W - bot.r - 1) bot.dx = -bot.dx;
      if (bot.y <= bot.r + 1 || bot.y >= WORLD_H - bot.r - 1) bot.dy = -bot.dy;
      bot.faceX = bot.dx;
      bot.faceY = bot.dy;
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 120);
      if (over) return;
      let kx = ((keys.pressed.has('d') || keys.pressed.has('arrowright')) ? 1 : 0) - ((keys.pressed.has('a') || keys.pressed.has('arrowleft')) ? 1 : 0);
      let ky = ((keys.pressed.has('s') || keys.pressed.has('arrowdown')) ? 1 : 0) - ((keys.pressed.has('w') || keys.pressed.has('arrowup')) ? 1 : 0);
      let dx = kx;
      let dy = ky;
      if (!kx && !ky && hasPointer && pointerScreen) {
        const tx = camX + pointerScreen.x;
        const ty = camY + pointerScreen.y;
        const ox = tx - player.x;
        const oy = ty - player.y;
        const dist = Math.hypot(ox, oy);
        if (dist > 5) { dx = ox / dist; dy = oy / dist; }
      }
      const dlen = Math.hypot(dx, dy);
      if (dlen > 0) {
        dx /= dlen;
        dy /= dlen;
        player.faceX = dx;
        player.faceY = dy;
        const speed = Math.max(72, 212 - player.r * 1.25);
        player.x = Core.clamp(player.x + dx * speed * dt, player.r, WORLD_W - player.r);
        player.y = Core.clamp(player.y + dy * speed * dt, player.r, WORLD_H - player.r);
      }
      camX = Core.clamp(player.x - W / 2, 0, WORLD_W - W);
      camY = Core.clamp(player.y - H / 2, 0, WORLD_H - H);

      for (let i = 0; i < food.length; i += 1) {
        const f = food[i];
        if (Math.hypot(f.x - player.x, f.y - player.y) < player.r) {
          eatFoodByPlayer(f, i);
          continue;
        }
        for (let bi = 0; bi < bots.length; bi += 1) {
          const bot = bots[bi];
          if (Math.hypot(f.x - bot.x, f.y - bot.y) < bot.r) {
            bot.r = Math.min(88, bot.r + 0.45);
            food[i] = spawnFood();
            break;
          }
        }
      }

      for (let i = 0; i < bots.length; i += 1) updateBot(bots[i], dt);
      for (let i = 0; i < bots.length; i += 1) {
        const bot = bots[i];
        for (let j = i + 1; j < bots.length; j += 1) {
          const other = bots[j];
          const dist = Math.hypot(bot.x - other.x, bot.y - other.y);
          if (bot.r > other.r * 1.15 && dist < bot.r - other.r * 0.25) {
            const grown = Math.sqrt(bot.r * bot.r + other.r * other.r * 0.7);
            bot.r = Math.min(92, Math.max(bot.r + 0.5, grown));
            burst(particles, other.x, other.y, other.color, 8, 110);
            const fresh = spawnBot(350, 24);
            bots[j] = fresh;
            break;
          } else if (other.r > bot.r * 1.15 && dist < other.r - bot.r * 0.25) {
            const grown = Math.sqrt(other.r * other.r + bot.r * bot.r * 0.7);
            other.r = Math.min(92, Math.max(other.r + 0.5, grown));
            burst(particles, bot.x, bot.y, bot.color, 8, 110);
            bots[i] = spawnBot(350, 24);
            break;
          }
        }
      }
      for (let i = 0; i < bots.length; i += 1) {
        const bot = bots[i];
        const dist = Math.hypot(bot.x - player.x, bot.y - player.y);
        if (bot.r > player.r * 1.13 && dist < bot.r - player.r * 0.25) { finish(); return; }
        if (player.r > bot.r * 1.13 && dist < player.r - bot.r * 0.25) {
          const grown = Math.sqrt(player.r * player.r + bot.r * bot.r * 0.85);
          player.r = Math.min(116, Math.max(player.r + 1.2, grown));
          burst(particles, bot.x, bot.y, bot.color, 18, 180);
          addScore();
          bots[i] = spawnBot(420, 24);
        }
      }
    }

    function drawBlob(x, y, r, color, faceX, faceY, ring) {
      const sx = x - camX;
      const sy = y - camY;
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + r * 0.75, r * 0.85, r * 0.32, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = ring || 'rgba(255,255,255,0.28)';
      ctx.lineWidth = ring ? 4 : 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath();
      ctx.arc(sx - r * 0.3, sy - r * 0.34, r * 0.36, 0, TAU);
      ctx.fill();
      const eyeR = Math.max(3, r * 0.22);
      const ox = faceX * r * 0.18;
      const oy = faceY * r * 0.18;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(sx - r * 0.28 + ox, sy - r * 0.1 + oy, eyeR, 0, TAU);
      ctx.arc(sx + r * 0.28 + ox, sy - r * 0.1 + oy, eyeR, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1b2238';
      ctx.beginPath();
      ctx.arc(sx - r * 0.28 + ox * 1.5, sy - r * 0.08 + oy * 1.5, eyeR * 0.5, 0, TAU);
      ctx.arc(sx + r * 0.28 + ox * 1.5, sy - r * 0.08 + oy * 1.5, eyeR * 0.5, 0, TAU);
      ctx.fill();
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#100a2c');
      bg.addColorStop(0.55, '#1c1650');
      bg.addColorStop(1, '#0a1d3d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      const grid = 100;
      const startX = Math.floor(camX / grid) * grid;
      const startY = Math.floor(camY / grid) * grid;
      for (let gx = startX; gx <= camX + W; gx += grid) {
        ctx.beginPath();
        ctx.moveTo(gx - camX, 0);
        ctx.lineTo(gx - camX, H);
        ctx.stroke();
      }
      for (let gy = startY; gy <= camY + H; gy += grid) {
        ctx.beginPath();
        ctx.moveTo(0, gy - camY);
        ctx.lineTo(W, gy - camY);
        ctx.stroke();
      }
      strokeRR(ctx, -camX + 6, -camY + 6, WORLD_W - 12, WORLD_H - 12, 30, 'rgba(120, 160, 255, 0.3)', 4);

      for (let i = 0; i < food.length; i += 1) {
        const f = food[i];
        const sx = f.x - camX;
        const sy = f.y - camY;
        if (sx < -20 || sx > W + 20 || sy < -20 || sy > H + 20) continue;
        ctx.fillStyle = f.color;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(sx, sy, f.r + Math.sin(clock * 5 + i) * 1.2, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      const all = bots.map(function (b) { return { x: b.x, y: b.y, r: b.r, color: b.color, faceX: b.faceX, faceY: b.faceY, ring: '' }; });
      all.push({ x: player.x, y: player.y, r: player.r, color: player.color, faceX: player.faceX, faceY: player.faceY, ring: '#d4ff3f' });
      all.sort(function (a, b) { return a.r - b.r; });
      for (let i = 0; i < all.length; i += 1) drawBlob(all[i].x, all[i].y, all[i].r, all[i].color, all[i].faceX, all[i].faceY, all[i].ring);
      drawParticles(ctx, particles);
      drawStat(ctx, 22, 16, 'MASS', score, false);
      drawStat(ctx, W - 178, 16, 'BEST', best, true);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '600 13px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('WASD / arrows or move pointer to steer · eat smaller blobs, dodge bigger ones', W / 2, 36);
      ctx.textAlign = 'left';
    }

    const keys = bindKeys({
      keys: ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'],
      onDown: function () { hasPointer = false; }
    });
    function onPointerMove(e) {
      pointerScreen = canvasPoint(canvas, e);
      hasPointer = true;
    }
    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      pointerScreen = canvasPoint(canvas, e);
      hasPointer = true;
    }
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });
    reset();

    function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      clearOverlay(root);
    }
    return destroy;
  });

  /* ==========================================================================
     Fruit Frenzy
     ========================================================================== */

  register('fruit', function (root, api) {
    const made = makeCanvas(root, 'Fruit Frenzy. Drag or swipe across flying fruit to slice it, avoid bombs, and chain combos before you run out of lives.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const GRAVITY = 1080;
    const FRUIT_COLORS = [
      { main: '#e84a5f', light: '#ff9aa2', dark: '#8f1d3b' },
      { main: '#ff9f43', light: '#ffd08a', dark: '#b56012' },
      { main: '#ffcf5c', light: '#fff0a8', dark: '#b58a1f' },
      { main: '#8bd450', light: '#d4ff9a', dark: '#3f7d24' },
      { main: '#a78bfa', light: '#d9cbff', dark: '#5b3bb5' },
      { main: '#ff6b9d', light: '#ffb8d0', dark: '#a52a5c' }
    ];
    let fruits = [];
    let bombs = [];
    let particles = [];
    let blade = [];
    let floaters = [];
    let lives = 3;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let combo = 0;
    let comboTimer = 0;
    let spawnTimer = 0.8;
    let clock = 0;
    let over = false;
    let slicing = false;
    let lastPoint = null;
    let flash = 0;

    function spawnFruit(initial) {
      if (initial) {
        fruits.push({ x: W / 2, y: 300, vx: 0, vy: -80, r: 40, rot: 0, vr: 0.4, type: 0, sliced: false });
        return;
      }
      const x = 110 + Math.random() * (W - 220);
      const type = Math.floor(Math.random() * FRUIT_COLORS.length);
      fruits.push({
        x: x,
        y: H + 50,
        vx: (W / 2 - x) * 0.24 + (Math.random() - 0.5) * 150,
        vy: -(780 + Math.random() * 180),
        r: 26 + Math.random() * 12,
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 2,
        type: type,
        sliced: false
      });
    }

    function spawnBomb(initial) {
      if (initial) return;
      const x = 140 + Math.random() * (W - 280);
      bombs.push({
        x: x,
        y: H + 50,
        vx: (W / 2 - x) * 0.2 + (Math.random() - 0.5) * 120,
        vy: -(740 + Math.random() * 150),
        r: 27,
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 2.4
      });
    }

    function addScore(points) {
      score += points;
      if (score > best) {
        best = score;
        api.submitScore(score);
      }
    }

    function finish() {
      over = true;
      api.submitScore(score);
      showOverlay(root, {
        title: 'Fruit Frenzy over',
        text: 'You scored ' + score + ' points. Slice again?',
        button: 'Play again',
        onButton: reset
      });
    }

    function loseLife() {
      if (over) return;
      lives -= 1;
      flash = 0.4;
      combo = 0;
      comboTimer = 0;
      if (lives <= 0) finish();
    }

    function floatText(x, y, text, color) {
      floaters.push({ x: x, y: y, text: text, color: color, life: 0.8 });
    }

    function sliceFruit(f, i) {
      combo += 1;
      comboTimer = 0.5;
      const mult = Math.min(5, combo);
      const points = 10 * mult;
      addScore(points);
      const col = FRUIT_COLORS[f.type];
      burst(particles, f.x, f.y, col.main, 14, 230);
      burst(particles, f.x, f.y, col.light, 8, 160);
      floatText(f.x, f.y - 20, '+' + points + (mult > 1 ? ' x' + mult : ''), combo > 1 ? '#d4ff3f' : '#fff7c2');
      fruits.splice(i, 1);
    }

    function hitBomb(b, i) {
      burst(particles, b.x, b.y, '#ff9a3d', 24, 280);
      burst(particles, b.x, b.y, '#fff7c2', 12, 200);
      bombs.splice(i, 1);
      loseLife();
    }

    function segmentDist(px, py, ax, ay, bx, by) {
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
      t = Core.clamp(t, 0, 1);
      const cx = ax + dx * t;
      const cy = ay + dy * t;
      return Math.hypot(px - cx, py - cy);
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 260);
      for (let i = floaters.length - 1; i >= 0; i -= 1) {
        floaters[i].life -= dt;
        floaters[i].y -= 42 * dt;
        if (floaters[i].life <= 0) floaters.splice(i, 1);
      }
      for (let i = blade.length - 1; i >= 0; i -= 1) {
        blade[i].life -= dt;
        if (blade[i].life <= 0) blade.splice(i, 1);
      }
      if (flash > 0) flash = Math.max(0, flash - dt);
      if (over) return;
      if (comboTimer > 0) {
        comboTimer -= dt;
        if (comboTimer <= 0) combo = 0;
      }
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnTimer = 0.72 + Math.random() * 0.45;
        if (Math.random() < 0.14 && clock > 3) spawnBomb(false);
        else spawnFruit(false);
      }
      for (let i = fruits.length - 1; i >= 0; i -= 1) {
        const f = fruits[i];
        f.vy += GRAVITY * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.rot += f.vr * dt;
        if (f.y > H + 80 && f.vy > 0) {
          fruits.splice(i, 1);
          loseLife();
          if (over) return;
        }
      }
      for (let i = bombs.length - 1; i >= 0; i -= 1) {
        const b = bombs[i];
        b.vy += GRAVITY * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rot += b.vr * dt;
        if (b.y > H + 80 && b.vy > 0) bombs.splice(i, 1);
      }
    }

    function addBladePoint(p) {
      if (lastPoint) {
        for (let i = fruits.length - 1; i >= 0; i -= 1) {
          const f = fruits[i];
          if (segmentDist(f.x, f.y, lastPoint.x, lastPoint.y, p.x, p.y) <= f.r * 0.92) {
            sliceFruit(f, i);
            if (over) break;
          }
        }
        for (let i = bombs.length - 1; i >= 0; i -= 1) {
          const b = bombs[i];
          if (segmentDist(b.x, b.y, lastPoint.x, lastPoint.y, p.x, p.y) <= b.r * 0.9) {
            hitBomb(b, i);
            if (over) break;
          }
        }
      }
      lastPoint = p;
      blade.push({ x: p.x, y: p.y, life: 0.22, max: 0.22 });
      if (blade.length > 26) blade.shift();
    }

    function drawFruit(f) {
      const col = FRUIT_COLORS[f.type];
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(4, f.r * 0.65, f.r * 0.8, f.r * 0.28, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = col.main;
      ctx.beginPath();
      ctx.arc(0, 0, f.r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = col.dark;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = col.light;
      ctx.beginPath();
      ctx.arc(-f.r * 0.3, -f.r * 0.32, f.r * 0.32, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#4fa83d';
      ctx.beginPath();
      ctx.ellipse(f.r * 0.28, -f.r * 0.9, f.r * 0.3, f.r * 0.13, -0.5, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#7a4b29';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(f.r * 0.05, -f.r * 0.82);
      ctx.lineTo(f.r * 0.1, -f.r * 1.05);
      ctx.stroke();
      ctx.restore();
    }

    function drawBomb(b) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      const pulse = 1 + Math.sin(clock * 12) * 0.04;
      ctx.fillStyle = '#141722';
      ctx.beginPath();
      ctx.arc(0, 0, b.r * pulse, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ff5a4f';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.16)';
      ctx.beginPath();
      ctx.arc(-b.r * 0.3, -b.r * 0.32, b.r * 0.28, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#d8a45c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(b.r * 0.4, -b.r * 0.7);
      ctx.quadraticCurveTo(b.r * 0.9, -b.r * 1.2, b.r * 0.65, -b.r * 1.5);
      ctx.stroke();
      ctx.fillStyle = Math.floor(clock * 16) % 2 === 0 ? '#fff' : '#ffcf5c';
      ctx.beginPath();
      ctx.arc(b.r * 0.65, -b.r * 1.55, 6, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#2a0b3d');
      bg.addColorStop(0.55, '#5b165a');
      bg.addColorStop(1, '#190b2e');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      const glow = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 520);
      glow.addColorStop(0, 'rgba(255, 107, 157, 0.14)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < fruits.length; i += 1) drawFruit(fruits[i]);
      for (let i = 0; i < bombs.length; i += 1) drawBomb(bombs[i]);

      if (blade.length > 1) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 1; i < blade.length; i += 1) {
          const a = blade[i - 1];
          const b = blade[i];
          const alpha = Math.max(0, b.life / b.max);
          ctx.strokeStyle = 'rgba(212, 255, 63, ' + (alpha * 0.4) + ')';
          ctx.lineWidth = 18 * alpha;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255, 255, 255, ' + (alpha * 0.9) + ')';
          ctx.lineWidth = 5 * alpha;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      drawParticles(ctx, particles);
      for (let i = 0; i < floaters.length; i += 1) {
        const fl = floaters[i];
        ctx.globalAlpha = Math.min(1, fl.life * 2);
        ctx.fillStyle = fl.color;
        ctx.font = '800 22px ' + DISPLAY;
        ctx.textAlign = 'center';
        ctx.fillText(fl.text, fl.x, fl.y);
      }
      ctx.globalAlpha = 1;

      drawStat(ctx, 22, 16, 'SCORE', score, false);
      drawStat(ctx, W - 178, 16, 'BEST', best, true);
      ctx.fillStyle = 'rgba(4, 8, 12, 0.66)';
      fillRR(ctx, W / 2 - 86, 16, 172, 42, 12, 'rgba(4, 8, 12, 0.66)');
      ctx.fillStyle = '#ff8a9e';
      ctx.font = '800 22px ' + DISPLAY;
      ctx.textAlign = 'center';
      ctx.fillText('♥'.repeat(Math.max(0, lives)), W / 2, 45);
      if (combo > 1) {
        ctx.fillStyle = '#d4ff3f';
        ctx.font = '800 18px ' + DISPLAY;
        ctx.fillText('COMBO x' + Math.min(5, combo), W / 2, 80);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.fillText('Click / drag across fruit to slice · avoid the bombs · misses cost a life', W / 2, 620);
      ctx.textAlign = 'left';

      if (flash > 0) {
        ctx.globalAlpha = Math.min(0.5, flash);
        ctx.fillStyle = '#ff3d5a';
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
      }
    }

    function reset() {
      clearOverlay(root);
      fruits = [];
      bombs = [];
      particles = [];
      blade = [];
      floaters = [];
      lives = 3;
      score = 0;
      combo = 0;
      comboTimer = 0;
      spawnTimer = 0.8;
      clock = 0;
      over = false;
      slicing = false;
      lastPoint = null;
      flash = 0;
      spawnFruit(true);
    }

    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      slicing = true;
      lastPoint = null;
      addBladePoint(canvasPoint(canvas, e));
    }
    function onPointerMove(e) {
      if (!slicing) return;
      addBladePoint(canvasPoint(canvas, e));
    }
    function onPointerUp() {
      slicing = false;
      lastPoint = null;
    }
    function onPointerLeave() {
      slicing = false;
      lastPoint = null;
    }
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });
    reset();

    return function destroy() {
      stopLoop();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Cave Chopper
     ========================================================================== */

  register('chopper', function (root, api) {
    const made = makeCanvas(root, 'Cave Chopper. Hold Space, W, ArrowUp, or the pointer to thrust upward and release to fall. Fly through the cave as far as you can.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const HELI_X = 200;
    const GRAVITY = 620;
    const THRUST = -1220;
    let heli = { y: 320, vy: 0 };
    let worldX = 0;
    let rocks = [];
    let nextRockX = 650;
    let particles = [];
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let alive = true;
    let clock = 0;
    let pointerThrust = false;

    function caveAt(wx) {
      return {
        top: 116 + Math.sin(wx * 0.006) * 48 + Math.sin(wx * 0.015 + 1.2) * 22,
        bottom: 518 + Math.sin(wx * 0.005 + 2.0) * 48 + Math.sin(wx * 0.013 + 0.5) * 22
      };
    }

    function crash() {
      if (!alive) return;
      alive = false;
      burst(particles, HELI_X, heli.y, '#ff9a3d', 26, 260);
      burst(particles, HELI_X, heli.y, '#fff7c2', 12, 180);
      api.submitScore(score);
      showOverlay(root, {
        title: 'Chopper down!',
        text: 'You flew ' + score + ' m through the cave. Best: ' + best + ' m.',
        button: 'Fly again',
        onButton: reset
      });
    }

    function reset() {
      clearOverlay(root);
      heli = { y: 320, vy: 0 };
      worldX = 0;
      rocks = [];
      nextRockX = 650;
      particles = [];
      score = 0;
      alive = true;
      clock = 0;
      pointerThrust = false;
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 130);
      if (!alive) return;
      const speed = 190 + Math.min(190, worldX * 0.022);
      worldX += speed * dt;
      const nextScore = Math.floor(worldX / 10);
      if (nextScore > score) {
        score = nextScore;
        if (score > best) {
          best = score;
          api.submitScore(score);
        }
      }
      const thrusting = pointerThrust || keys.pressed.has(' ') || keys.pressed.has('w') || keys.pressed.has('arrowup');
      heli.vy += (thrusting ? THRUST : 0) * dt + GRAVITY * dt;
      heli.vy = Core.clamp(heli.vy, -520, 520);
      heli.y += heli.vy * dt;
      if (Math.random() < 0.4) {
        burst(particles, HELI_X - 30, heli.y + 6, 'rgba(200,220,255,0.5)', 1, 30);
      }
      while (nextRockX < worldX + W + 120) {
        const wx = nextRockX;
        const cave = caveAt(wx);
        const gy = cave.top + 70 + Math.random() * (cave.bottom - cave.top - 140);
        const r = 14 + Math.random() * 16;
        rocks.push({ wx: wx, y: gy, r: r, spin: Math.random() * TAU });
        nextRockX += 360 + Math.random() * 320;
      }
      for (let i = rocks.length - 1; i >= 0; i -= 1) {
        if (rocks[i].wx - worldX < -100) rocks.splice(i, 1);
      }
      const here = caveAt(worldX + HELI_X);
      if (heli.y < here.top + 16 || heli.y > here.bottom - 16) { crash(); return; }
      for (let i = 0; i < rocks.length; i += 1) {
        const rock = rocks[i];
        if (Math.hypot(rock.wx - (worldX + HELI_X), rock.y - heli.y) < rock.r + 15) { crash(); return; }
      }
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#17102e');
      bg.addColorStop(0.45, '#3a1d4a');
      bg.addColorStop(0.65, '#1c1430');
      bg.addColorStop(1, '#0e0a1b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      const glow = ctx.createRadialGradient(W * 0.7, H * 0.45, 20, W * 0.7, H * 0.45, 360);
      glow.addColorStop(0, 'rgba(255, 170, 90, 0.22)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 26; i += 1) {
        const sx = ((i * 197 - worldX * 0.18) % (W + 60) + W + 60) % (W + 60) - 30;
        const sy = 60 + ((i * 91) % 460);
        const size = 1.5 + (i % 3);
        ctx.fillStyle = 'rgba(255, 230, 180, ' + (0.22 + (i % 4) * 0.1) + ')';
        ctx.beginPath();
        ctx.arc(sx, sy, size, 0, TAU);
        ctx.fill();
      }
      const step = 20;
      const topPts = [];
      const botPts = [];
      for (let sx = -step; sx <= W + step; sx += step) {
        const c = caveAt(worldX + sx);
        topPts.push({ x: sx, y: c.top });
        botPts.push({ x: sx, y: c.bottom });
      }
      ctx.beginPath();
      ctx.moveTo(-step, -20);
      for (let i = 0; i < topPts.length; i += 1) ctx.lineTo(topPts[i].x, topPts[i].y);
      ctx.lineTo(W + step, -20);
      ctx.closePath();
      const rockGrad = ctx.createLinearGradient(0, 0, 0, 260);
      rockGrad.addColorStop(0, '#241b3e');
      rockGrad.addColorStop(1, '#3a2858');
      ctx.fillStyle = rockGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(190, 170, 255, 0.32)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < topPts.length; i += 1) {
        if (i === 0) ctx.moveTo(topPts[i].x, topPts[i].y);
        else ctx.lineTo(topPts[i].x, topPts[i].y);
      }
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-step, H + 20);
      for (let i = 0; i < botPts.length; i += 1) ctx.lineTo(botPts[i].x, botPts[i].y);
      ctx.lineTo(W + step, H + 20);
      ctx.closePath();
      const floorGrad = ctx.createLinearGradient(0, 360, 0, H);
      floorGrad.addColorStop(0, '#3a2858');
      floorGrad.addColorStop(1, '#1c1530');
      ctx.fillStyle = floorGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(190, 170, 255, 0.32)';
      ctx.beginPath();
      for (let i = 0; i < botPts.length; i += 1) {
        if (i === 0) ctx.moveTo(botPts[i].x, botPts[i].y);
        else ctx.lineTo(botPts[i].x, botPts[i].y);
      }
      ctx.stroke();

      for (let i = 0; i < rocks.length; i += 1) {
        const rock = rocks[i];
        const sx = rock.wx - worldX;
        if (sx < -40 || sx > W + 40) continue;
        ctx.fillStyle = '#4a3a6e';
        ctx.beginPath();
        ctx.arc(sx, rock.y, rock.r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(210, 190, 255, 0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.arc(sx - rock.r * 0.3, rock.y - rock.r * 0.3, rock.r * 0.32, 0, TAU);
        ctx.fill();
      }

      if (alive) {
        const tilt = Core.clamp(heli.vy / 520, -0.7, 0.7) * 0.35;
        ctx.save();
        ctx.translate(HELI_X, heli.y);
        ctx.rotate(tilt);
        const spin = Math.abs(Math.sin(clock * 28));
        ctx.strokeStyle = '#c9d4e6';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-34 * (0.35 + spin * 0.65), -24);
        ctx.lineTo(34 * (0.35 + spin * 0.65), -24);
        ctx.stroke();
        ctx.fillStyle = '#8f9bb3';
        ctx.fillRect(-5, -24, 10, 14);
        fillRR(ctx, -24, -10, 48, 28, 12, '#4de3ff');
        fillRR(ctx, 18, -2, 26, 14, 7, '#d9fbff');
        fillRR(ctx, 30, 2, 12, 6, 3, '#4de3ff');
        fillRR(ctx, -16, -4, 18, 11, 5, '#10203a');
        ctx.fillStyle = '#ffcf5c';
        fillRR(ctx, -8, 16, 26, 6, 3, '#ffcf5c');
        ctx.strokeStyle = '#8f9bb3';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-16, 18);
        ctx.lineTo(-22, 28);
        ctx.moveTo(12, 18);
        ctx.lineTo(16, 28);
        ctx.stroke();
        ctx.fillStyle = '#ff6b4a';
        ctx.beginPath();
        ctx.arc(48, 5, 4, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      drawParticles(ctx, particles);
      drawStat(ctx, 22, 16, 'DISTANCE', score + ' m', false);
      drawStat(ctx, W - 178, 16, 'BEST', best + ' m', true);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('Hold Space / W / ArrowUp / pointer to thrust · release to fall', W / 2, 618);
      ctx.textAlign = 'left';
    }

    const keys = bindKeys({ keys: [' ', 'w', 'arrowup'] });
    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      pointerThrust = true;
    }
    function onPointerUp() { pointerThrust = false; }
    function onPointerLeave() { pointerThrust = false; }
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Air Hockey
     ========================================================================== */

  register('hockey', function (root, api) {
    const made = makeCanvas(root, 'Air Hockey. Move your mallet with the pointer, drag, A D, or arrow keys. First player to seven goals wins the match.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const RX0 = 180;
    const RX1 = 780;
    const RY0 = 64;
    const RY1 = 588;
    const MID = (RY0 + RY1) / 2;
    const GOAL_HALF = 78;
    const WIN_SCORE = 7;
    const MALLET_R = 30;
    const PUCK_R = 16;
    let playerMallet = { x: 480, y: 520, vx: 0, vy: 0, r: MALLET_R };
    let cpuMallet = { x: 480, y: 140, vx: 0, vy: 0, r: MALLET_R };
    let puck = { x: 480, y: MID, vx: 0, vy: 0, r: PUCK_R };
    let playerScore = 0;
    let cpuScore = 0;
    let serveDelay = 0;
    let pointerTarget = null;
    let particles = [];
    let clock = 0;
    let over = false;
    let wins = 0;
    let streak = 0;
    let flash = 0;

    function launchPuck(dir) {
      const angle = (Math.random() - 0.5) * 1.1;
      const speed = 260;
      puck.x = 480;
      puck.y = MID;
      puck.vx = Math.sin(angle) * speed;
      puck.vy = dir * Math.cos(angle) * speed;
    }

    function reset() {
      clearOverlay(root);
      playerMallet = { x: 480, y: 520, vx: 0, vy: 0, r: MALLET_R };
      cpuMallet = { x: 480, y: 140, vx: 0, vy: 0, r: MALLET_R };
      puck = { x: 480, y: MID, vx: 0, vy: 0, r: PUCK_R };
      playerScore = 0;
      cpuScore = 0;
      serveDelay = 0;
      pointerTarget = null;
      particles = [];
      clock = 0;
      over = false;
      flash = 0;
      launchPuck(1);
    }

    function finish(win) {
      over = true;
      if (win) {
        wins += 1;
        streak += 1;
        api.submitScore(streak);
        showOverlay(root, {
          title: 'You win!',
          text: 'Final score ' + playerScore + '-' + cpuScore + '. Win streak: ' + streak + '.',
          button: 'Play again',
          onButton: reset
        });
      } else {
        streak = 0;
        showOverlay(root, {
          title: 'CPU wins',
          text: 'Final score ' + playerScore + '-' + cpuScore + '. Rematch?',
          button: 'Play again',
          onButton: reset
        });
      }
    }

    function goal(byPlayer) {
      if (byPlayer) playerScore += 1;
      else cpuScore += 1;
      flash = 0.35;
      burst(particles, puck.x, puck.y, byPlayer ? '#d4ff3f' : '#ff5a4f', 18, 220);
      if (playerScore >= WIN_SCORE) { finish(true); return; }
      if (cpuScore >= WIN_SCORE) { finish(false); return; }
      puck.x = 480;
      puck.y = MID;
      puck.vx = 0;
      puck.vy = 0;
      serveDelay = 0.75;
    }

    function collideMallet(m) {
      const dx = puck.x - m.x;
      const dy = puck.y - m.y;
      const dist = Math.hypot(dx, dy);
      const minDist = m.r + puck.r;
      if (dist >= minDist) return;
      const nx = dist > 0.001 ? dx / dist : 0;
      const ny = dist > 0.001 ? dy / dist : 1;
      puck.x = m.x + nx * (minDist + 0.5);
      puck.y = m.y + ny * (minDist + 0.5);
      const speed = Math.max(320, Math.hypot(puck.vx, puck.vy) * 1.05);
      puck.vx = nx * speed + m.vx * 0.55;
      puck.vy = ny * speed + m.vy * 0.55;
      const maxSpeed = 1350;
      const total = Math.hypot(puck.vx, puck.vy);
      if (total > maxSpeed) {
        puck.vx = puck.vx / total * maxSpeed;
        puck.vy = puck.vy / total * maxSpeed;
      }
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 110);
      if (flash > 0) flash = Math.max(0, flash - dt);
      if (over) return;

      const left = keys.pressed.has('a') || keys.pressed.has('arrowleft');
      const right = keys.pressed.has('d') || keys.pressed.has('arrowright');
      const up = keys.pressed.has('w') || keys.pressed.has('arrowup');
      const down = keys.pressed.has('s') || keys.pressed.has('arrowdown');
      const oldPX = playerMallet.x;
      const oldPY = playerMallet.y;
      if (left || right || up || down) {
        pointerTarget = null;
        playerMallet.x += ((right ? 1 : 0) - (left ? 1 : 0)) * 560 * dt;
        playerMallet.y += ((down ? 1 : 0) - (up ? 1 : 0)) * 560 * dt;
      } else if (pointerTarget) {
        const dx = pointerTarget.x - playerMallet.x;
        const dy = pointerTarget.y - playerMallet.y;
        const dist = Math.hypot(dx, dy);
        const step = 640 * dt;
        if (dist > 0.5) {
          const move = Math.min(step, dist);
          playerMallet.x += dx / dist * move;
          playerMallet.y += dy / dist * move;
        }
      }
      playerMallet.x = Core.clamp(playerMallet.x, RX0 + MALLET_R, RX1 - MALLET_R);
      playerMallet.y = Core.clamp(playerMallet.y, MID + MALLET_R, RY1 - MALLET_R);
      playerMallet.vx = (playerMallet.x - oldPX) / Math.max(dt, 0.001);
      playerMallet.vy = (playerMallet.y - oldPY) / Math.max(dt, 0.001);

      const oldCX = cpuMallet.x;
      const oldCY = cpuMallet.y;
      const targetX = Core.clamp(puck.x, RX0 + MALLET_R, RX1 - MALLET_R);
      let targetY = 140;
      if (puck.y < MID + 120) targetY = Core.clamp(puck.y - 70, RY0 + MALLET_R, MID - MALLET_R);
      const cdx = targetX - cpuMallet.x;
      const cdy = targetY - cpuMallet.y;
      const cdist = Math.hypot(cdx, cdy);
      const cpuSpeed = 330;
      if (cdist > 0.5) {
        const move = Math.min(cpuSpeed * dt, cdist);
        cpuMallet.x += cdx / cdist * move;
        cpuMallet.y += cdy / cdist * move;
      }
      cpuMallet.x = Core.clamp(cpuMallet.x, RX0 + MALLET_R, RX1 - MALLET_R);
      cpuMallet.y = Core.clamp(cpuMallet.y, RY0 + MALLET_R, MID - MALLET_R);
      cpuMallet.vx = (cpuMallet.x - oldCX) / Math.max(dt, 0.001);
      cpuMallet.vy = (cpuMallet.y - oldCY) / Math.max(dt, 0.001);

      if (serveDelay > 0) {
        serveDelay -= dt;
        if (serveDelay <= 0) launchPuck(Math.random() < 0.5 ? -1 : 1);
      } else {
        puck.x += puck.vx * dt;
        puck.y += puck.vy * dt;
        const friction = Math.exp(-0.35 * dt);
        puck.vx *= friction;
        puck.vy *= friction;
        if (puck.x - puck.r < RX0) { puck.x = RX0 + puck.r; puck.vx = Math.abs(puck.vx) * 0.94; }
        if (puck.x + puck.r > RX1) { puck.x = RX1 - puck.r; puck.vx = -Math.abs(puck.vx) * 0.94; }
        if (puck.y - puck.r < RY0) {
          if (Math.abs(puck.x - 480) < GOAL_HALF) { goal(true); return; }
          puck.y = RY0 + puck.r;
          puck.vy = Math.abs(puck.vy) * 0.94;
        }
        if (puck.y + puck.r > RY1) {
          if (Math.abs(puck.x - 480) < GOAL_HALF) { goal(false); return; }
          puck.y = RY1 - puck.r;
          puck.vy = -Math.abs(puck.vy) * 0.94;
        }
        collideMallet(playerMallet);
        collideMallet(cpuMallet);
      }
    }

    function drawRink() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#071626');
      bg.addColorStop(0.55, '#0d2f52');
      bg.addColorStop(1, '#081422');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      fillRR(ctx, RX0 - 14, RY0 - 14, RX1 - RX0 + 28, RY1 - RY0 + 28, 24, '#0a1c30');
      fillRR(ctx, RX0, RY0, RX1 - RX0, RY1 - RY0, 18, '#0f3f66');
      strokeRR(ctx, RX0, RY0, RX1 - RX0, RY1 - RY0, 18, '#9fdcff', 5);
      ctx.strokeStyle = 'rgba(255,255,255,0.32)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(RX0, MID);
      ctx.lineTo(RX1, MID);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(480, MID, 58, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(480, MID, 14, 0, TAU);
      ctx.stroke();

      // Goals (top is player's target, bottom is CPU's target).
      ctx.fillStyle = 'rgba(212, 255, 63, 0.16)';
      ctx.fillRect(480 - GOAL_HALF, RY0 - 14, GOAL_HALF * 2, 30);
      strokeRR(ctx, 480 - GOAL_HALF, RY0 - 12, GOAL_HALF * 2, 24, 10, '#d4ff3f', 4);
      ctx.fillStyle = 'rgba(255, 90, 79, 0.16)';
      ctx.fillRect(480 - GOAL_HALF, RY1 - 16, GOAL_HALF * 2, 30);
      strokeRR(ctx, 480 - GOAL_HALF, RY1 - 12, GOAL_HALF * 2, 24, 10, '#ff5a4f', 4);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '700 11px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('YOUR GOAL', 480, RY0 + 22);
      ctx.fillText('DEFEND', 480, RY1 - 14);
    }

    function drawMallet(m, color, accent) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(m.x + 4, m.y + 8, m.r + 3, m.r * 0.8, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(m.x - m.r * 0.28, m.y - m.r * 0.3, m.r * 0.34, 0, TAU);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r * 0.34, 0, TAU);
      ctx.fill();
    }

    function draw() {
      drawRink();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(puck.x + 3, puck.y + 5, puck.r, puck.r * 0.8, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#f4f6f1';
      ctx.beginPath();
      ctx.arc(puck.x, puck.y, puck.r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#141a26';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#141a26';
      ctx.beginPath();
      ctx.arc(puck.x, puck.y, puck.r * 0.36, 0, TAU);
      ctx.fill();
      drawMallet(cpuMallet, '#1f6a8c', '#4de3ff');
      drawMallet(playerMallet, '#8f2f35', '#ff8a80');
      drawParticles(ctx, particles);

      drawStat(ctx, 22, 16, 'YOU', playerScore, false);
      drawStat(ctx, W - 178, 16, 'CPU', cpuScore, true);
      ctx.fillStyle = 'rgba(4, 8, 12, 0.68)';
      fillRR(ctx, W / 2 - 92, 16, 184, 40, 12, 'rgba(4, 8, 12, 0.68)');
      ctx.fillStyle = '#d4ff3f';
      ctx.font = '700 14px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('FIRST TO ' + WIN_SCORE + ' · STREAK ' + streak, W / 2, 41);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.fillText('Pointer / drag or WASD / arrows to move your mallet', W / 2, 630);
      ctx.textAlign = 'left';
      if (flash > 0) {
        ctx.globalAlpha = Math.min(0.4, flash);
        ctx.fillStyle = '#fff';
        ctx.fillRect(RX0, RY0, RX1 - RX0, RY1 - RY0);
        ctx.globalAlpha = 1;
      }
    }

    const keys = bindKeys({ keys: ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'] });
    function setTarget(e) {
      const p = canvasPoint(canvas, e);
      pointerTarget = {
        x: Core.clamp(p.x, RX0 + MALLET_R, RX1 - MALLET_R),
        y: Core.clamp(p.y, MID + MALLET_R, RY1 - MALLET_R)
      };
    }
    function onPointerMove(e) {
      if (pointerTarget) setTarget(e);
      else if (e.pointerType === 'mouse') setTarget(e);
    }
    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      setTarget(e);
    }
    function onPointerLeave() { pointerTarget = null; }
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerleave', onPointerLeave);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Castle Guard (tower defense)
     ========================================================================== */

  register('defense', function (root, api) {
    const made = makeCanvas(root, 'Castle Guard. Click an empty grass tile beside the path to build a tower for 50 gold. Defend your castle for five waves.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const COLS = 15;
    const ROWS = 9;
    const TILE = 48;
    const X0 = (W - COLS * TILE) / 2;
    const Y0 = 94;
    const WAY_POINTS = [[-1, 1], [11, 1], [11, 3], [3, 3], [3, 5], [12, 5], [12, 7], [15, 7]];
    const MAX_WAVES = 5;
    const TOWER_COST = 50;
    const TOWER_RANGE = 120;
    const TOWER_DAMAGE = 24;
    const TOWER_COOLDOWN = 0.78;
    let pathSet = {};
    let waypoints = [];
    let enemies = [];
    let towers = [];
    let shots = [];
    let particles = [];
    let gold = 130;
    let lives = 10;
    let wave = 0;
    let spawnLeft = 0;
    let spawnTimer = 0;
    let waveDelay = 0.9;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let over = false;
    let clock = 0;
    let hover = null;
    let notice = '';
    let noticeTimer = 0;

    function buildWaypoints() {
      waypoints = WAY_POINTS.map(function (p) {
        return { x: X0 + (p[0] + 0.5) * TILE, y: Y0 + (p[1] + 0.5) * TILE };
      });
      pathSet = {};
      for (let i = 0; i < WAY_POINTS.length - 1; i += 1) {
        let c = WAY_POINTS[i][0];
        let r = WAY_POINTS[i][1];
        const tc = WAY_POINTS[i + 1][0];
        const tr = WAY_POINTS[i + 1][1];
        const sc = Math.sign(tc - c);
        const sr = Math.sign(tr - r);
        let guard = 0;
        while (guard < 80) {
          guard += 1;
          if (c >= 0 && c < COLS && r >= 0 && r < ROWS) pathSet[c + ',' + r] = true;
          if (c === tc && r === tr) break;
          if (c !== tc) c += sc;
          else if (r !== tr) r += sr;
        }
      }
    }

    function addScore(points) {
      score += points;
      if (score > best) {
        best = score;
        api.submitScore(score);
      }
    }

    function setNotice(msg) {
      notice = msg;
      noticeTimer = 1.4;
    }

    function reset() {
      clearOverlay(root);
      buildWaypoints();
      enemies = [];
      towers = [];
      shots = [];
      particles = [];
      gold = 130;
      lives = 10;
      wave = 0;
      spawnLeft = 0;
      spawnTimer = 0;
      waveDelay = 0.9;
      score = 0;
      over = false;
      clock = 0;
      hover = null;
      notice = '';
      noticeTimer = 0;
    }

    function finish(win) {
      over = true;
      api.submitScore(score);
      showOverlay(root, {
        title: win ? 'Castle saved!' : 'Castle fallen!',
        text: win ? 'You held off all five waves and scored ' + score + ' points.' : 'The enemies broke through. You scored ' + score + ' points.',
        button: 'Play again',
        onButton: reset
      });
    }

    function spawnEnemy() {
      const hp = 26 + wave * 12;
      enemies.push({
        x: waypoints[0].x,
        y: waypoints[0].y,
        wp: 1,
        hp: hp,
        maxHp: hp,
        speed: 46 + wave * 4,
        reward: 10 + wave * 2,
        progress: 0,
        dead: false
      });
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 120);
      if (noticeTimer > 0) noticeTimer = Math.max(0, noticeTimer - dt);
      for (let i = shots.length - 1; i >= 0; i -= 1) {
        shots[i].life -= dt;
        if (shots[i].life <= 0) shots.splice(i, 1);
      }
      if (over) return;

      if (waveDelay > 0) {
        waveDelay -= dt;
        if (waveDelay <= 0) {
          if (wave >= MAX_WAVES) { finish(true); return; }
          wave += 1;
          spawnLeft = 5 + wave * 2;
          spawnTimer = 0;
        }
      }
      if (spawnLeft > 0) {
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnEnemy();
          spawnLeft -= 1;
          spawnTimer = 0.95;
        }
      }

      for (let i = enemies.length - 1; i >= 0; i -= 1) {
        const e = enemies[i];
        let remaining = e.speed * dt;
        let guard = 0;
        while (remaining > 0 && guard < 10) {
          guard += 1;
          const target = waypoints[e.wp];
          if (!target) {
            enemies.splice(i, 1);
            lives -= 1;
            if (lives <= 0) { finish(false); return; }
            break;
          }
          const dx = target.x - e.x;
          const dy = target.y - e.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= remaining) {
            e.x = target.x;
            e.y = target.y;
            e.progress += dist;
            remaining -= dist;
            e.wp += 1;
            if (e.wp >= waypoints.length) {
              enemies.splice(i, 1);
              lives -= 1;
              if (lives <= 0) { finish(false); return; }
              break;
            }
          } else {
            e.x += dx / dist * remaining;
            e.y += dy / dist * remaining;
            e.progress += remaining;
            remaining = 0;
          }
        }
      }

      for (let ti = 0; ti < towers.length; ti += 1) {
        const tower = towers[ti];
        tower.cd -= dt;
        if (tower.cd > 0) continue;
        let target = null;
        let bestProgress = -1;
        for (let i = 0; i < enemies.length; i += 1) {
          const e = enemies[i];
          if (e.dead) continue;
          if (Math.hypot(e.x - tower.x, e.y - tower.y) <= TOWER_RANGE && e.progress > bestProgress) {
            bestProgress = e.progress;
            target = e;
          }
        }
        if (!target) continue;
        tower.cd = TOWER_COOLDOWN;
        tower.angle = Math.atan2(target.y - tower.y, target.x - tower.x);
        shots.push({ x1: tower.x, y1: tower.y, x2: target.x, y2: target.y, life: 0.14, max: 0.14 });
        target.hp -= TOWER_DAMAGE;
        burst(particles, target.x, target.y, '#d4ff3f', 5, 110);
        if (target.hp <= 0) {
          target.dead = true;
          gold += target.reward;
          addScore(20);
          burst(particles, target.x, target.y, '#ff6b6b', 14, 190);
        }
      }
      for (let i = enemies.length - 1; i >= 0; i -= 1) {
        if (enemies[i].dead) enemies.splice(i, 1);
      }

      if (wave > 0 && spawnLeft === 0 && enemies.length === 0 && waveDelay <= 0) {
        if (wave >= MAX_WAVES) { finish(true); return; }
        waveDelay = 1.3;
        gold += 30 + wave * 5;
        addScore(50);
        setNotice('Wave ' + wave + ' cleared! +' + (30 + wave * 5) + ' gold');
      }
    }

    function cellFromEvent(e) {
      const p = canvasPoint(canvas, e);
      const c = Math.floor((p.x - X0) / TILE);
      const r = Math.floor((p.y - Y0) / TILE);
      if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return null;
      return { c: c, r: r };
    }

    function towerAt(c, r) {
      for (let i = 0; i < towers.length; i += 1) if (towers[i].c === c && towers[i].r === r) return towers[i];
      return null;
    }

    function tryBuild(cell) {
      if (!cell || over) return;
      if (pathSet[cell.c + ',' + cell.r]) { setNotice('The path is for enemies'); return; }
      if (towerAt(cell.c, cell.r)) { setNotice('Tower already here'); return; }
      if (gold < TOWER_COST) { setNotice('Not enough gold'); return; }
      gold -= TOWER_COST;
      towers.push({
        c: cell.c,
        r: cell.r,
        x: X0 + (cell.c + 0.5) * TILE,
        y: Y0 + (cell.r + 0.5) * TILE,
        cd: 0,
        angle: -Math.PI / 2
      });
      burst(particles, X0 + (cell.c + 0.5) * TILE, Y0 + (cell.r + 0.5) * TILE, '#4de3ff', 14, 170);
      setNotice('Tower built');
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0d2a20');
      bg.addColorStop(1, '#07150f');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      for (let r = 0; r < ROWS; r += 1) {
        for (let c = 0; c < COLS; c += 1) {
          const x = X0 + c * TILE;
          const y = Y0 + r * TILE;
          const isPath = Boolean(pathSet[c + ',' + r]);
          if (isPath) {
            fillRR(ctx, x + 1, y + 1, TILE - 2, TILE - 2, 5, '#b79a63');
            ctx.fillStyle = 'rgba(90, 70, 38, 0.28)';
            ctx.fillRect(x + 6, y + TILE - 9, TILE - 12, 3);
          } else {
            fillRR(ctx, x + 1, y + 1, TILE - 2, TILE - 2, 5, (r + c) % 2 === 0 ? 'rgba(60, 140, 90, 0.18)' : 'rgba(40, 110, 70, 0.14)');
            strokeRR(ctx, x + 1.5, y + 1.5, TILE - 3, TILE - 3, 5, 'rgba(160, 255, 190, 0.07)', 1);
          }
        }
      }
      if (hover) {
        const hx = X0 + hover.c * TILE;
        const hy = Y0 + hover.r * TILE;
        const blocked = pathSet[hover.c + ',' + hover.r] || towerAt(hover.c, hover.r);
        if (!blocked) {
          ctx.fillStyle = 'rgba(212, 255, 63, 0.18)';
          ctx.beginPath();
          ctx.arc(hx + TILE / 2, hy + TILE / 2, TOWER_RANGE, 0, TAU);
          ctx.fill();
          strokeRR(ctx, hx + 3, hy + 3, TILE - 6, TILE - 6, 6, '#d4ff3f', 2.5);
        }
      }
      for (let i = 0; i < towers.length; i += 1) {
        const t = towers[i];
        ctx.fillStyle = 'rgba(0,0,0,0.26)';
        ctx.beginPath();
        ctx.ellipse(t.x + 3, t.y + 8, 19, 8, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#1c3a56';
        ctx.beginPath();
        ctx.arc(t.x, t.y, 18, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#4de3ff';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.save();
        ctx.translate(t.x, t.y);
        ctx.rotate(t.angle);
        fillRR(ctx, 0, -4, 24, 8, 4, '#c9d6e8');
        fillRR(ctx, 18, -5, 8, 10, 3, '#4de3ff');
        ctx.restore();
        ctx.fillStyle = '#d4ff3f';
        ctx.beginPath();
        ctx.arc(t.x, t.y, 6, 0, TAU);
        ctx.fill();
      }
      for (let i = 0; i < enemies.length; i += 1) {
        const e = enemies[i];
        const hue = Core.clamp(1 - e.hp / e.maxHp, 0, 1);
        const color = hue > 0.5 ? '#ff6b6b' : '#a78bfa';
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath();
        ctx.ellipse(e.x + 2, e.y + 10, 12, 5, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 13, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.4)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(e.x - 4, e.y - 2, 3, 0, TAU);
        ctx.arc(e.x + 4, e.y - 2, 3, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#1f2937';
        ctx.beginPath();
        ctx.arc(e.x - 4, e.y - 2, 1.4, 0, TAU);
        ctx.arc(e.x + 4, e.y - 2, 1.4, 0, TAU);
        ctx.fill();
        fillRR(ctx, e.x - 15, e.y - 23, 30, 5, 2.5, 'rgba(0,0,0,0.5)');
        const pct = Core.clamp(e.hp / e.maxHp, 0, 1);
        fillRR(ctx, e.x - 15, e.y - 23, 30 * pct, 5, 2.5, pct > 0.4 ? '#7bd88f' : '#ff6b6b');
      }
      for (let i = 0; i < shots.length; i += 1) {
        const s = shots[i];
        ctx.globalAlpha = Core.clamp(s.life / s.max, 0, 1);
        ctx.strokeStyle = '#d4ff3f';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(s.x2, s.y2, 4, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      drawParticles(ctx, particles);

      drawStat(ctx, 22, 12, 'SCORE', score, false);
      drawStat(ctx, W - 178, 12, 'BEST', best, true);
      fillRR(ctx, W / 2 - 168, 14, 336, 40, 12, 'rgba(4, 8, 12, 0.68)');
      ctx.fillStyle = '#d4ff3f';
      ctx.font = '700 14px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('WAVE ' + Math.max(1, wave) + '/' + MAX_WAVES + '  ·  GOLD ' + gold + '  ·  LIVES ' + Math.max(0, lives), W / 2, 39);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.fillText('Click an empty grass tile near the path to build a tower (' + TOWER_COST + ' gold)', W / 2, 616);
      ctx.textAlign = 'left';
      if (noticeTimer > 0) {
        ctx.globalAlpha = Math.min(1, noticeTimer * 1.8);
        ctx.fillStyle = '#fff7c2';
        ctx.font = '800 19px ' + DISPLAY;
        ctx.textAlign = 'center';
        ctx.fillText(notice, W / 2, 84);
        ctx.globalAlpha = 1;
        ctx.textAlign = 'left';
      }
    }

    function onPointerMove(e) {
      hover = cellFromEvent(e);
    }
    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      const cell = cellFromEvent(e);
      hover = cell;
      tryBuild(cell);
    }
    function onPointerLeave() { hover = null; }
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerleave', onPointerLeave);

    const stopLoop = startLoop(function (dt) {
      update(dt);
      draw();
    });
    reset();

    return function destroy() {
      stopLoop();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Cube Dash — original rhythm auto-runner
     ========================================================================== */

  register('cubedash', function (root, api) {
    const made = makeCanvas(root, 'Cube Dash. Press Space, Up or tap to jump over spikes and tall blocks.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const GROUND = 512;
    const PX = 238;
    const SIZE = 42;
    let cubeY = GROUND - SIZE;
    let vy = 0;
    let onGround = true;
    let obstacles = [];
    let particles = [];
    let distance = 0;
    let speed = 290;
    let spawnIn = 340;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let over = false;
    let clock = 0;
    let jumpBuffer = 0;
    let crashFlash = 0;
    let gems = 0;
    let orbs = [];
    let orbTimer = 1.4;

    function reset() {
      clearOverlay(root);
      cubeY = GROUND - SIZE;
      vy = 0;
      onGround = true;
      obstacles = [];
      orbs = [];
      particles = [];
      distance = 0;
      speed = 290;
      spawnIn = 340;
      score = 0;
      over = false;
      clock = 0;
      jumpBuffer = 0;
      crashFlash = 0;
      gems = 0;
      orbTimer = 1.2;
    }

    function finish() {
      over = true;
      crashFlash = 0.5;
      api.submitScore(score);
      for (let i = 0; i < 18; i += 1) burst(particles, PX + SIZE / 2, cubeY + SIZE / 2, i % 2 ? '#4de3ff' : '#ff4f7a', 1, 220);
      showOverlay(root, {
        title: 'Cube crashed!',
        text: 'You dashed ' + score + ' points. Tap fast and jump the tall blocks.',
        button: 'Play again',
        onButton: reset
      });
    }

    function jump() {
      if (over) return;
      if (!onGround) {
        jumpBuffer = 0.14;
        return;
      }
      onGround = false;
      jumpBuffer = 0;
      vy = -680;
      burst(particles, PX + SIZE / 2, GROUND - 4, '#4de3ff', 9, 130);
    }

    function spawnObstacle() {
      const tall = Math.random() < 0.34;
      const floating = !tall && Math.random() < 0.18;
      obstacles.push({
        x: W + 40,
        w: tall ? 44 : 34,
        h: floating ? 30 : (tall ? 62 : 38),
        tall: tall,
        floating: floating,
        y: floating ? GROUND - 104 : GROUND - (tall ? 62 : 38)
      });
      spawnIn = speed * (0.78 + Math.random() * 0.48);
    }

    function update(dt) {
      clock += dt;
      if (crashFlash > 0) crashFlash = Math.max(0, crashFlash - dt);
      updateParticles(particles, dt, 500);
      if (over) return;
      if (jumpBuffer > 0) jumpBuffer = Math.max(0, jumpBuffer - dt);
      speed = 290 + Math.min(260, distance * 0.018);
      distance += speed * dt;
      const nextScore = Math.floor(distance / 12) + gems * 5;
      if (nextScore > score) {
        score = nextScore;
        if (score > best) { best = score; api.submitScore(score); }
      }
      vy += 1950 * dt;
      cubeY += vy * dt;
      if (cubeY >= GROUND - SIZE) {
        const landedHard = vy > 240;
        cubeY = GROUND - SIZE;
        vy = 0;
        if (!onGround && landedHard) burst(particles, PX + SIZE / 2, GROUND - 2, 'rgba(255,255,255,.55)', 6, 85);
        onGround = true;
        if (jumpBuffer > 0) {
          onGround = false;
          jumpBuffer = 0;
          vy = -680;
          burst(particles, PX + SIZE / 2, GROUND - 4, '#4de3ff', 8, 120);
        }
      }
      spawnIn -= speed * dt;
      if (spawnIn <= 0) spawnObstacle();
      orbTimer -= dt;
      if (orbTimer <= 0) {
        orbs.push({ x: W + 30, y: GROUND - 118, r: 14 });
        orbTimer = 2.1 + Math.random() * 2.2;
      }
      for (let i = orbs.length - 1; i >= 0; i -= 1) {
        const orb = orbs[i];
        orb.x -= speed * dt;
        if (orb.x < -30) { orbs.splice(i, 1); continue; }
        if (circleRectHit(orb.x, orb.y, orb.r + 3, PX + 3, cubeY + 3, SIZE - 6, SIZE - 6)) {
          orbs.splice(i, 1);
          gems += 1;
          burst(particles, orb.x, orb.y, '#ffcf5c', 14, 170);
        }
      }
      for (let i = obstacles.length - 1; i >= 0; i -= 1) {
        const o = obstacles[i];
        o.x -= speed * dt;
        if (o.x + o.w < -20) { obstacles.splice(i, 1); continue; }
        const hit = PX + SIZE - 5 > o.x && PX + 5 < o.x + o.w && cubeY + SIZE - 4 > o.y && cubeY + 4 < o.y + o.h;
        if (hit) {
          finish();
          break;
        }
      }
    }

    function draw() {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#080d24');
      sky.addColorStop(0.58, '#21104a');
      sky.addColorStop(1, '#0b1020');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.globalAlpha = 0.55;
      for (let i = 0; i < 24; i += 1) {
        const sx = (i * 157 - (distance * 0.06)) % (W + 80);
        const x = sx < -40 ? sx + W + 80 : sx;
        const y = 34 + (i * 53) % 330;
        ctx.fillStyle = i % 3 === 0 ? '#4de3ff' : '#d4ff3f';
        ctx.fillRect(x, y, i % 4 === 0 ? 4 : 2, i % 4 === 0 ? 4 : 2);
      }
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#ff4fd8';
      ctx.beginPath();
      ctx.arc(W - 170, 128, 54 + Math.sin(clock * 2) * 4, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#070b16';
      ctx.fillRect(0, GROUND, W, H - GROUND);
      ctx.strokeStyle = '#4de3ff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, GROUND);
      ctx.lineTo(W, GROUND);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(77, 227, 255, 0.2)';
      ctx.lineWidth = 2;
      const shift = distance % 80;
      for (let x = -shift; x < W; x += 80) {
        ctx.beginPath();
        ctx.moveTo(x, GROUND + 2);
        ctx.lineTo(x - 38, H);
        ctx.stroke();
      }
      for (let gx = 0; gx < 3; gx += 1) {
        ctx.beginPath();
        ctx.moveTo(0, GROUND + 32 + gx * 34);
        ctx.lineTo(W, GROUND + 32 + gx * 34);
        ctx.stroke();
      }
      ctx.save();
      ctx.globalAlpha = Math.min(0.35, Math.max(0, (speed - 360) / 900));
      ctx.strokeStyle = '#4de3ff';
      ctx.lineWidth = 2;
      for (let i = 0; i < 9; i += 1) {
        const y = 150 + i * 42;
        const lx = 60 + ((i * 97 + distance * 0.5) % 160);
        ctx.beginPath();
        ctx.moveTo(lx, y);
        ctx.lineTo(lx + 70 + (i % 3) * 35, y);
        ctx.stroke();
      }
      ctx.restore();
      for (let i = 0; i < orbs.length; i += 1) {
        const orb = orbs[i];
        ctx.save();
        ctx.translate(orb.x, orb.y + Math.sin(clock * 4 + i) * 4);
        ctx.rotate(Math.PI / 4 + clock * 1.6);
        ctx.fillStyle = 'rgba(255, 207, 92, .22)';
        ctx.fillRect(-21, -21, 42, 42);
        ctx.fillStyle = '#ffcf5c';
        ctx.fillRect(-10, -10, 20, 20);
        ctx.strokeStyle = '#fff4c2';
        ctx.lineWidth = 2;
        ctx.strokeRect(-10, -10, 20, 20);
        ctx.restore();
      }
      for (let i = 0; i < obstacles.length; i += 1) {
        const o = obstacles[i];
        if (o.tall) {
          fillRR(ctx, o.x, o.y, o.w, o.h, 8, '#ff4f7a');
          fillRR(ctx, o.x + 5, o.y + 5, o.w - 10, 12, 5, 'rgba(255,255,255,.35)');
          ctx.strokeStyle = '#ffd0dc';
          ctx.lineWidth = 2;
          rr(ctx, o.x, o.y, o.w, o.h, 8);
          ctx.stroke();
        } else if (o.floating) {
          fillRR(ctx, o.x, o.y, o.w, o.h, 9, '#ff4fd8');
          fillRR(ctx, o.x + 5, o.y + 5, o.w - 10, 8, 4, 'rgba(255,255,255,.4)');
          ctx.strokeStyle = '#ffd6ff';
          ctx.lineWidth = 2;
          rr(ctx, o.x, o.y, o.w, o.h, 9);
          ctx.stroke();
        } else {
          ctx.fillStyle = '#d4ff3f';
          ctx.beginPath();
          ctx.moveTo(o.x, GROUND);
          ctx.lineTo(o.x + o.w / 2, GROUND - o.h);
          ctx.lineTo(o.x + o.w, GROUND);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#f8ffd0';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
      const shadowScale = 1 - Math.max(0, Math.min(0.55, (GROUND - SIZE - cubeY) / 190));
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#4de3ff';
      ctx.beginPath();
      ctx.ellipse(PX + SIZE / 2, GROUND + 5, 26 * shadowScale, 7 * shadowScale, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(PX + SIZE / 2, cubeY + SIZE / 2);
      ctx.rotate(onGround ? 0 : Math.min(0.55, -vy / 1200));
      fillRR(ctx, -SIZE / 2, -SIZE / 2, SIZE, SIZE, 10, '#4de3ff');
      fillRR(ctx, -SIZE / 2 + 5, -SIZE / 2 + 5, SIZE - 10, 12, 5, 'rgba(255,255,255,.38)');
      ctx.fillStyle = '#07101f';
      ctx.fillRect(-11, -4, 7, 9);
      ctx.fillRect(5, -4, 7, 9);
      ctx.fillRect(-6, 11, 12, 3);
      ctx.restore();
      drawParticles(ctx, particles);
      if (crashFlash > 0) {
        ctx.fillStyle = 'rgba(255, 79, 122, ' + (crashFlash * 0.55).toFixed(3) + ')';
        ctx.fillRect(0, 0, W, H);
      }
      drawStat(ctx, 22, 12, 'SCORE', score, false);
      drawStat(ctx, W - 178, 12, 'BEST', best, true);
      fillRR(ctx, W / 2 - 96, 14, 192, 40, 12, 'rgba(4, 8, 12, 0.68)');
      ctx.fillStyle = '#ffcf5c';
      ctx.font = '700 14px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('ORBS ' + gems + '  ·  SPEED ' + Math.round(speed / 10), W / 2, 39);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.fillText('Space / Up / tap to jump  ·  grab gold orbs  ·  hop spikes and tall blocks, stay low under floating bars', W / 2, 618);
      ctx.textAlign = 'left';
    }

    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      jump();
    }
    const keys = bindKeys({
      keys: [' ', 'arrowup', 'w'],
      onDown: function (k, e, already) { if (already) return; if (k === ' ' || k === 'arrowup' || k === 'w') jump(); }
    });
    canvas.addEventListener('pointerdown', onPointerDown);
    const stopLoop = startLoop(function (dt) { update(dt); draw(); });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Doodle Ascent — original vertical platform jumper
     ========================================================================== */

  register('doodle', function (root, api) {
    const made = makeCanvas(root, 'Doodle Ascent. Use Left and Right or drag to steer, bounce up platforms and climb as high as you can.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const PW = 40;
    const PH = 40;
    const CAM_LINE = 400;
    let px = 460;
    let py = 480;
    let vy = -650;
    let platforms = [];
    let stars = [];
    let particles = [];
    let highestY = 0;
    let climb = 0;
    let starBonus = 0;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let over = false;
    let pointerX = null;
    let clock = 0;

    function addPlatform(x, y, w, kind) {
      const p = {
        x: x, y: y, w: w,
        kind: kind || 'normal',
        vx: kind === 'moving' ? (Math.random() < 0.5 ? -70 : 70) : 0,
        dead: false
      };
      platforms.push(p);
      if (y < highestY) highestY = y;
      return p;
    }

    function addStar(x, y) {
      if (stars.length > 18) return;
      stars.push({ x: x, y: y, phase: Math.random() * TAU });
    }

    function updateScore() {
      const nextScore = Math.floor(climb / 10) + starBonus * 5;
      if (nextScore > score) {
        score = nextScore;
        if (score > best) { best = score; api.submitScore(score); }
      }
    }

    function fillPlatforms() {
      let guard = 0;
      while (highestY > -80 && guard < 40) {
        guard += 1;
        const gap = 82 + Math.random() * 44;
        const y = highestY - gap;
        const w = 88 + Math.random() * 34;
        const r = Math.random();
        const kind = r < 0.16 ? 'moving' : (r < 0.28 ? 'fragile' : (r < 0.44 ? 'spring' : 'normal'));
        const p = addPlatform(36 + Math.random() * (W - 72 - w), y, w, kind);
        if (Math.random() < 0.38) addStar(p.x + p.w / 2, y - 46);
      }
    }

    function reset() {
      clearOverlay(root);
      platforms = [];
      stars = [];
      particles = [];
      px = 460;
      py = 480;
      vy = -650;
      highestY = 0;
      climb = 0;
      starBonus = 0;
      score = 0;
      over = false;
      pointerX = null;
      clock = 0;
      addPlatform(430, 520, 100, 'normal');
      addPlatform(400, 430, 110, 'normal');
      addPlatform(450, 340, 110, 'spring');
      addPlatform(380, 250, 120, 'moving');
      addPlatform(420, 160, 110, 'normal');
      highestY = 160;
      addStar(455, 430 - 48);
      addStar(505, 250 - 48);
      fillPlatforms();
    }

    function finish() {
      over = true;
      api.submitScore(score);
      showOverlay(root, {
        title: 'Down you go!',
        text: 'You scored ' + score + ' points. Keep hopping upward, grab gold stars and use springs for extra height.',
        button: 'Jump again',
        onButton: reset
      });
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 380);
      if (over) return;
      for (let i = platforms.length - 1; i >= 0; i -= 1) {
        const p = platforms[i];
        if (p.dead) { platforms.splice(i, 1); continue; }
        if (p.kind === 'moving') {
          p.x += p.vx * dt;
          if (p.x < 18 || p.x + p.w > W - 18) p.vx *= -1;
        }
        if (p.y > H + 80) platforms.splice(i, 1);
      }
      for (let i = stars.length - 1; i >= 0; i -= 1) {
        if (stars[i].y > H + 60) stars.splice(i, 1);
      }
      const left = keys.pressed.has('arrowleft') || keys.pressed.has('a');
      const right = keys.pressed.has('arrowright') || keys.pressed.has('d');
      if (left) { px -= 330 * dt; pointerX = null; }
      if (right) { px += 330 * dt; pointerX = null; }
      if (!left && !right && pointerX !== null) {
        const dx = pointerX - (px + PW / 2);
        if (Math.abs(dx) > 6) px += Math.sign(dx) * Math.min(340 * dt, Math.abs(dx));
      }
      if (px + PW < 0) px = W - 4;
      if (px > W) px = -PW + 4;
      const prevBottom = py + PH;
      vy += 1500 * dt;
      py += vy * dt;
      if (vy > 0) {
        const bottom = py + PH;
        for (let i = 0; i < platforms.length; i += 1) {
          const p = platforms[i];
          if (p.dead) continue;
          if (px + PW > p.x + 5 && px < p.x + p.w - 5 && bottom >= p.y && (prevBottom <= p.y + 6 || bottom <= p.y + 30)) {
            py = p.y - PH;
            if (p.kind === 'spring') {
              vy = -900;
              burst(particles, px + PW / 2, p.y, '#ffcf5c', 12, 150);
            } else {
              vy = -650;
              burst(particles, px + PW / 2, p.y, p.kind === 'fragile' ? '#ff6b6b' : '#4de3ff', 6, 100);
            }
            if (p.kind === 'fragile') p.dead = true;
            break;
          }
        }
      }
      for (let i = stars.length - 1; i >= 0; i -= 1) {
        const s = stars[i];
        if (px + PW > s.x - 15 && px < s.x + 15 && py + PH > s.y - 15 && py < s.y + 15) {
          stars.splice(i, 1);
          starBonus += 1;
          burst(particles, s.x, s.y, '#ffcf5c', 14, 170);
          updateScore();
        }
      }
      if (py < CAM_LINE) {
        const shift = CAM_LINE - py;
        py = CAM_LINE;
        climb += shift;
        for (let i = 0; i < platforms.length; i += 1) platforms[i].y += shift;
        for (let i = 0; i < stars.length; i += 1) stars[i].y += shift;
        for (let i = 0; i < particles.length; i += 1) particles[i].y += shift;
        highestY = 1e9;
        for (let i = 0; i < platforms.length; i += 1) {
          if (!platforms[i].dead) highestY = Math.min(highestY, platforms[i].y);
        }
        if (platforms.length === 0) highestY = -100;
        fillPlatforms();
        updateScore();
      }
      if (py > H + 80) finish();
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#101436');
      bg.addColorStop(0.55, '#241a5c');
      bg.addColorStop(1, '#130c2c');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.globalAlpha = 0.65;
      for (let i = 0; i < 36; i += 1) {
        const sx = (i * 131 + 40) % W;
        const sy = (i * 79) % H;
        ctx.fillStyle = i % 3 === 0 ? '#ffcf5c' : '#b9c8ff';
        ctx.fillRect(sx, sy, i % 5 === 0 ? 3 : 2, i % 5 === 0 ? 3 : 2);
      }
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#4de3ff';
      ctx.beginPath();
      ctx.arc(148, 156, 64 + Math.sin(clock * 1.4) * 5, 0, TAU);
      ctx.fill();
      fillRR(ctx, 60, 228, 190, 34, 17, 'rgba(255,255,255,.06)');
      fillRR(ctx, 700, 306, 170, 30, 15, 'rgba(255,255,255,.05)');
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,.06)';
      ctx.lineWidth = 2;
      const marker = -(climb % 140);
      for (let y = marker; y < H; y += 140) {
        ctx.beginPath();
        ctx.moveTo(24, y + 120);
        ctx.lineTo(52, y + 120);
        ctx.stroke();
      }
      for (let i = 0; i < platforms.length; i += 1) {
        const p = platforms[i];
        if (p.dead) continue;
        if (p.kind === 'moving') {
          fillRR(ctx, p.x, p.y, p.w, 17, 8, '#4de3ff');
          fillRR(ctx, p.x + 8, p.y + 4, p.w - 16, 4, 2, 'rgba(255,255,255,.5)');
        } else if (p.kind === 'fragile') {
          fillRR(ctx, p.x, p.y, p.w, 17, 8, '#ff8a5c');
          ctx.strokeStyle = '#7a2b12';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(p.x + p.w * 0.35, p.y + 2);
          ctx.lineTo(p.x + p.w * 0.48, p.y + 9);
          ctx.lineTo(p.x + p.w * 0.38, p.y + 15);
          ctx.moveTo(p.x + p.w * 0.68, p.y + 2);
          ctx.lineTo(p.x + p.w * 0.58, p.y + 9);
          ctx.stroke();
        } else if (p.kind === 'spring') {
          fillRR(ctx, p.x, p.y, p.w, 17, 8, '#ffcf5c');
          fillRR(ctx, p.x + 8, p.y + 4, p.w - 16, 4, 2, 'rgba(255,255,255,.55)');
          ctx.strokeStyle = '#fff2bd';
          ctx.lineWidth = 3;
          ctx.beginPath();
          for (let s = 0; s < 3; s += 1) {
            ctx.moveTo(p.x + p.w / 2 - 12, p.y - 3 - s * 4);
            ctx.lineTo(p.x + p.w / 2 + 12, p.y - 5 - s * 4);
          }
          ctx.stroke();
        } else {
          fillRR(ctx, p.x, p.y, p.w, 17, 8, '#8dff6a');
          fillRR(ctx, p.x + 8, p.y + 4, p.w - 16, 4, 2, 'rgba(255,255,255,.5)');
        }
      }
      for (let i = 0; i < stars.length; i += 1) {
        const s = stars[i];
        const pulse = 1 + Math.sin(clock * 4 + s.phase) * 0.14;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(Math.sin(clock * 2 + s.phase) * 0.25);
        ctx.scale(pulse, pulse);
        ctx.fillStyle = 'rgba(255, 207, 92, .22)';
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ffcf5c';
        ctx.beginPath();
        for (let k = 0; k < 8; k += 1) {
          const r = k % 2 === 0 ? 12 : 5.5;
          const a = k * Math.PI / 4;
          const sx = Math.cos(a) * r;
          const sy = Math.sin(a) * r;
          if (k === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#fff4c2';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(px + PW / 2, py + PH / 2);
      const squash = Math.max(-0.14, Math.min(0.16, vy / 4200));
      ctx.scale(1 - squash, 1 + squash);
      fillRR(ctx, -PW / 2, -PH / 2, PW, PH, 14, '#d4ff3f');
      fillRR(ctx, -PW / 2 + 5, -PH / 2 + 5, PW - 10, 11, 6, 'rgba(255,255,255,.45)');
      ctx.fillStyle = '#101426';
      ctx.beginPath();
      ctx.arc(-8, 0, 4.2, 0, TAU);
      ctx.arc(8, 0, 4.2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#101426';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 5, 8, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      ctx.restore();
      drawParticles(ctx, particles);
      drawStat(ctx, 22, 12, 'SCORE', score, false);
      drawStat(ctx, W - 178, 12, 'BEST', best, true);
      fillRR(ctx, W / 2 - 104, 14, 208, 40, 12, 'rgba(4, 8, 12, 0.68)');
      ctx.fillStyle = '#ffcf5c';
      ctx.font = '700 14px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('STARS ' + starBonus + '  ·  ' + Math.floor(climb / 10) + 'm', W / 2, 39);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.fillText('Left / Right or A / D  ·  green ledges, cyan movers, orange fragile, gold springs  ·  wrap left-right', W / 2, 618);
      ctx.textAlign = 'left';
    }

    function onPointerMove(e) {
      const p = canvasPoint(canvas, e);
      pointerX = p.x;
    }
    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      pointerX = canvasPoint(canvas, e).x;
    }
    const keys = bindKeys({ keys: ['arrowleft', 'arrowright', 'a', 'd', ' '] });
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    const stopLoop = startLoop(function (dt) { update(dt); draw(); });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Rail Rush — original three-lane endless runner
     ========================================================================== */

  register('railrush', function (root, api) {
    const made = makeCanvas(root, 'Rail Rush. Switch lanes with Left and Right and jump low barriers with Space or Up. Collect coins and switch lanes to dodge tall pink gates.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const LANES = [300, 480, 660];
    const RUN_Y = 522;
    let lane = 1;
    let px = LANES[1];
    let jumpY = 0;
    let jumpV = 0;
    let onGround = true;
    let obstacles = [];
    let coins = [];
    let particles = [];
    let distance = 0;
    let speed = 320;
    let spawnTimer = 1.0;
    let coinCounter = 0;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let over = false;
    let clock = 0;
    let jumpBuffer = 0;

    function reset() {
      clearOverlay(root);
      lane = 1;
      px = LANES[1];
      jumpY = 0;
      jumpV = 0;
      onGround = true;
      obstacles = [];
      coins = [];
      particles = [];
      distance = 0;
      speed = 320;
      spawnTimer = 1.0;
      coinCounter = 0;
      score = 0;
      over = false;
      clock = 0;
      jumpBuffer = 0;
    }

    function finish() {
      over = true;
      api.submitScore(score);
      showOverlay(root, {
        title: 'Rail crash!',
        text: 'You scored ' + score + ' with ' + coinCounter + ' coins. Change lanes early and hop the low barriers.',
        button: 'Ride again',
        onButton: reset
      });
    }

    function shiftLane(dir) {
      if (over) return;
      const next = Math.max(0, Math.min(2, lane + dir));
      if (next !== lane) {
        lane = next;
        burst(particles, px, RUN_Y - 20, '#4de3ff', 6, 90);
      }
    }

    function jump() {
      if (over) return;
      if (!onGround) { jumpBuffer = 0.13; return; }
      onGround = false;
      jumpBuffer = 0;
      jumpV = -700;
      burst(particles, px, RUN_Y, '#d4ff3f', 8, 110);
    }

    function spawnRow() {
      const obstacleLane = Math.floor(Math.random() * 3);
      const tall = Math.random() < 0.42;
      obstacles.push({ lane: obstacleLane, y: -110, w: 94, h: tall ? 92 : 34, tall: tall });
      const coinLane = (obstacleLane + 1 + Math.floor(Math.random() * 2)) % 3;
      if (Math.random() < 0.8) {
        for (let c = 0; c < 2; c += 1) coins.push({ lane: coinLane, y: -130 - c * 58, got: false });
      }
      spawnTimer = Math.max(0.62, 1.04 - distance * 0.000075);
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 420);
      if (over) return;
      if (jumpBuffer > 0) jumpBuffer = Math.max(0, jumpBuffer - dt);
      speed = 320 + Math.min(240, distance * 0.016);
      distance += speed * dt;
      const targetX = LANES[lane];
      px += (targetX - px) * Math.min(1, dt * 13);
      if (!onGround) {
        jumpV += 1900 * dt;
        jumpY -= jumpV * dt;
        if (jumpY <= 0) {
          jumpY = 0;
          jumpV = 0;
          onGround = true;
          burst(particles, px, RUN_Y, 'rgba(255,255,255,.5)', 5, 80);
          if (jumpBuffer > 0) {
            onGround = false;
            jumpBuffer = 0;
            jumpV = -700;
          }
        }
      }
      spawnTimer -= dt;
      if (spawnTimer <= 0) spawnRow();
      for (let i = obstacles.length - 1; i >= 0; i -= 1) {
        const o = obstacles[i];
        const prevBase = o.y + o.h;
        o.y += speed * dt;
        const base = o.y + o.h;
        if (o.y > H + 120) { obstacles.splice(i, 1); continue; }
        const lx = LANES[o.lane];
        const crossing = prevBase <= RUN_Y + 16 && base >= RUN_Y - 16;
        if (crossing && Math.abs(px - lx) < 58) {
          if (o.tall || jumpY < o.h + 6) {
            finish();
            return;
          }
        }
      }
      for (let i = coins.length - 1; i >= 0; i -= 1) {
        const c = coins[i];
        c.y += speed * dt;
        if (c.y > H + 40) { coins.splice(i, 1); continue; }
        if (!c.got && Math.abs(c.y - (RUN_Y - jumpY - 26)) < 42 && Math.abs(px - LANES[c.lane]) < 34) {
          c.got = true;
          coinCounter += 1;
          burst(particles, px, c.y, '#ffcf5c', 10, 130);
          coins.splice(i, 1);
        }
      }
      const nextScore = Math.floor(distance / 14) + coinCounter * 5;
      if (nextScore > score) {
        score = nextScore;
        if (score > best) { best = score; api.submitScore(score); }
      }
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#070b1c');
      bg.addColorStop(0.45, '#13183d');
      bg.addColorStop(1, '#070a14');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.globalAlpha = 0.38;
      ctx.fillStyle = '#ff4fd8';
      ctx.beginPath();
      ctx.arc(170, 120, 70, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#4de3ff';
      ctx.beginPath();
      ctx.arc(810, 170, 92, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,.06)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 18; i += 1) {
        const y = (i * 48 - (distance * 0.45) % 48 + H) % H;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      for (let l = 0; l < 3; l += 1) {
        const lx = LANES[l];
        const near = Math.max(0, 1 - Math.abs(px - lx) / 180);
        ctx.fillStyle = 'rgba(77, 227, 255, ' + (0.03 + near * 0.11).toFixed(3) + ')';
        ctx.fillRect(lx - 72, 76, 144, H - 76);
        ctx.strokeStyle = 'rgba(180, 205, 255, 0.32)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(lx - 58, 86);
        ctx.lineTo(lx - 76, H);
        ctx.moveTo(lx + 58, 86);
        ctx.lineTo(lx + 76, H);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.12)';
        ctx.lineWidth = 2;
        for (let s = 0; s < 7; s += 1) {
          const sy = ((s * 96 + (distance * 0.85)) % (H - 90)) + 86;
          ctx.beginPath();
          ctx.moveTo(lx - 62, sy);
          ctx.lineTo(lx + 62, sy);
          ctx.stroke();
        }
      }
      for (let i = 0; i < obstacles.length; i += 1) {
        const o = obstacles[i];
        const lx = LANES[o.lane];
        if (o.tall) {
          fillRR(ctx, lx - 48, o.y, 96, o.h, 10, '#ff4f7a');
          fillRR(ctx, lx - 40, o.y + 8, 80, 18, 6, 'rgba(255,255,255,.35)');
          ctx.fillStyle = '#ffe3ea';
          ctx.font = '800 13px ' + MONO;
          ctx.textAlign = 'center';
          ctx.fillText('SWITCH', lx, o.y + 54);
        } else {
          fillRR(ctx, lx - 48, o.y, 96, o.h, 8, '#d4ff3f');
          ctx.fillStyle = '#1b2404';
          for (let s = 0; s < 4; s += 1) ctx.fillRect(lx - 36 + s * 23, o.y + 8, 11, o.h - 16);
        }
      }
      for (let i = 0; i < coins.length; i += 1) {
        const c = coins[i];
        const lx = LANES[c.lane];
        ctx.save();
        ctx.translate(lx, c.y);
        ctx.scale(Math.max(0.35, Math.abs(Math.cos(clock * 5 + i))), 1);
        ctx.fillStyle = '#ffcf5c';
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#fff2bd';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }
      const bob = onGround ? Math.abs(Math.sin(clock * 13)) * 5 : 0;
      const py = RUN_Y - jumpY - bob;
      ctx.save();
      ctx.globalAlpha = Math.max(0.15, 0.4 - jumpY / 500);
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(px, RUN_Y + 5, 28 - Math.min(10, jumpY / 14), 7, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      fillRR(ctx, px - 20, py - 48, 40, 42, 12, '#4de3ff');
      fillRR(ctx, px - 13, py - 42, 26, 11, 6, 'rgba(255,255,255,.45)');
      fillRR(ctx, px - 14, py - 30, 28, 10, 5, '#07101f');
      ctx.fillStyle = '#d4ff3f';
      ctx.beginPath();
      ctx.arc(px - 6, py - 25, 3.6, 0, TAU);
      ctx.arc(px + 6, py - 25, 3.6, 0, TAU);
      ctx.fill();
      fillRR(ctx, px - 19, py - 7, 15, 7, 3, '#d4ff3f');
      fillRR(ctx, px + 4, py - 7, 15, 7, 3, '#d4ff3f');
      drawParticles(ctx, particles);
      drawStat(ctx, 22, 12, 'SCORE', score, false);
      drawStat(ctx, W - 178, 12, 'BEST', best, true);
      fillRR(ctx, W / 2 - 126, 14, 252, 40, 12, 'rgba(4, 8, 12, 0.68)');
      ctx.fillStyle = '#ffcf5c';
      ctx.font = '700 14px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('COINS ' + coinCounter + '  ·  LANE ' + (lane + 1) + '/3  ·  SPEED ' + Math.round(speed / 40), W / 2, 39);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.fillText('Left / Right change lane  ·  Space / Up jumps low barriers  ·  switch for tall pink gates', W / 2, 618);
      ctx.textAlign = 'left';
    }

    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      const p = canvasPoint(canvas, e);
      if (p.x < W * 0.34) shiftLane(-1);
      else if (p.x > W * 0.66) shiftLane(1);
      else jump();
    }
    const keys = bindKeys({
      keys: ['arrowleft', 'arrowright', 'a', 'd', 'arrowup', 'w', ' '],
      onDown: function (k, e, already) {
        if (already) return;
        if (k === 'arrowleft' || k === 'a') shiftLane(-1);
        else if (k === 'arrowright' || k === 'd') shiftLane(1);
        else jump();
      }
    });
    canvas.addEventListener('pointerdown', onPointerDown);
    const stopLoop = startLoop(function (dt) { update(dt); draw(); });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Moto Hill — original side-scrolling hill racer
     ========================================================================== */

  register('motohill', function (root, api) {
    const made = makeCanvas(root, 'Moto Hill. Your bike auto-cruises over rolling hills. Press Space, Up or tap to jump over rocks.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const PX = 282;
    function terrainAt(x) {
      return 438 + 56 * Math.sin(x * 0.0045) + 28 * Math.sin(x * 0.011 + 1.7) + 12 * Math.sin(x * 0.027);
    }
    let distance = 0;
    let speed = 260;
    let bikeY = 0;
    let vy = 0;
    let onGround = true;
    let rocks = [];
    let particles = [];
    let nextRockAt = 820;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let over = false;
    let clock = 0;
    let airTime = 0;
    let bonus = 0;
    let jumpBuffer = 0;

    function reset() {
      clearOverlay(root);
      distance = 400;
      speed = 260;
      bikeY = terrainAt(distance);
      vy = 0;
      onGround = true;
      rocks = [];
      particles = [];
      nextRockAt = 880;
      score = 0;
      over = false;
      clock = 0;
      airTime = 0;
      bonus = 0;
      jumpBuffer = 0;
      fillRocks();
    }

    function fillRocks() {
      while (nextRockAt < distance + 1500) {
        rocks.push({ x: nextRockAt, hit: false, size: 26 + Math.random() * 10 });
        nextRockAt += 470 + Math.random() * 420;
      }
    }

    function finish(rock) {
      over = true;
      api.submitScore(score);
      showOverlay(root, {
        title: 'Trail wipeout!',
        text: 'You rode ' + Math.floor(distance - 400) + ' m for ' + score + ' points. Hop rocks early and keep the throttle pinned.',
        button: 'Ride again',
        onButton: reset
      });
      burst(particles, PX, terrainAt(distance) - 20, '#ffcf5c', 18, 190);
      void rock;
    }

    function jump() {
      if (over) return;
      if (!onGround) { jumpBuffer = 0.13; return; }
      onGround = false;
      jumpBuffer = 0;
      vy = -630;
      burst(particles, PX - 10, terrainAt(distance), '#ffcf5c', 10, 120);
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 480);
      if (over) return;
      if (jumpBuffer > 0) jumpBuffer = Math.max(0, jumpBuffer - dt);
      speed = 260 + Math.min(190, (distance - 400) * 0.018);
      distance += speed * dt;
      fillRocks();
      const groundY = terrainAt(distance);
      if (onGround) {
        bikeY = groundY;
        if (Math.random() < dt * 12) burst(particles, PX - 24, groundY - 5, 'rgba(255,220,150,.55)', 1, 55);
      } else {
        airTime += dt;
        vy += 1720 * dt;
        bikeY += vy * dt;
        if (bikeY >= groundY && vy >= 0) {
          bikeY = groundY;
          vy = 0;
          onGround = true;
          if (airTime > 0.35) {
            const airBonus = Math.round(airTime * 10);
            bonus += airBonus;
            burst(particles, PX, groundY - 6, '#4de3ff', 12, 150);
          }
          airTime = 0;
          burst(particles, PX - 12, groundY, '#ffcf5c', 8, 130);
          if (jumpBuffer > 0) {
            onGround = false;
            jumpBuffer = 0;
            vy = -630;
          }
        }
      }
      for (let i = rocks.length - 1; i >= 0; i -= 1) {
        const r = rocks[i];
        if (r.hit) continue;
        if (r.x < distance - 160) { rocks.splice(i, 1); continue; }
        if (Math.abs(distance - r.x) < 34) {
          const rockGround = terrainAt(r.x);
          if (bikeY > rockGround - r.size - 4) {
            finish(r);
            return;
          }
        }
      }
      const nextScore = Math.floor((distance - 400) / 10) + bonus;
      if (nextScore > score) {
        score = nextScore;
        if (score > best) { best = score; api.submitScore(score); }
      }
    }

    function drawHillLayer(offset, base, amp, freq, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 32) {
        const wx = distance * offset + x;
        const y = base + Math.sin(wx * freq) * amp + Math.sin(wx * freq * 2.3 + 1) * amp * 0.35;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    }

    function draw() {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#16224a');
      sky.addColorStop(0.5, '#5d3a6e');
      sky.addColorStop(0.82, '#ff9868');
      sky.addColorStop(1, '#2a1730');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#ffcf5c';
      ctx.beginPath();
      ctx.arc(748, 156, 110 + Math.sin(clock * 1.5) * 6, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = '#ffe39a';
      ctx.beginPath();
      ctx.arc(748, 156, 62, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = '#ffe8f0';
      for (let i = 0; i < 4; i += 1) {
        const cx = ((i * 281 - distance * 0.06) % (W + 240) + W + 240) % (W + 240) - 120;
        const cy = 86 + (i % 2) * 52;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 72, 20, 0, 0, TAU);
        ctx.ellipse(cx + 42, cy - 12, 46, 17, 0, 0, TAU);
        ctx.ellipse(cx - 38, cy - 8, 36, 14, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      drawHillLayer(0.18, 340, 42, 0.0038, '#2a2b59');
      drawHillLayer(0.42, 392, 36, 0.006, '#23224b');
      ctx.fillStyle = '#101428';
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 16) {
        const wx = distance + (x - PX);
        ctx.lineTo(x, terrainAt(wx));
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#8dff6a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 12) {
        const wx = distance + (x - PX);
        const y = terrainAt(wx);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      for (let i = 0; i < rocks.length; i += 1) {
        const r = rocks[i];
        const sx = PX + (r.x - distance);
        if (sx < -60 || sx > W + 60) continue;
        const gy = terrainAt(r.x);
        ctx.save();
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.ellipse(sx, gy + 2, r.size + 8, 8, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
        const rg = ctx.createLinearGradient(0, gy - r.size, 0, gy);
        rg.addColorStop(0, '#9aa6c2');
        rg.addColorStop(1, '#4a5268');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.moveTo(sx - r.size, gy + 4);
        ctx.lineTo(sx - r.size * 0.55, gy - r.size * 0.7);
        ctx.lineTo(sx + r.size * 0.2, gy - r.size);
        ctx.lineTo(sx + r.size, gy + 4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#d6def2';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.35)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx - r.size * 0.3, gy - r.size * 0.48);
        ctx.lineTo(sx + r.size * 0.05, gy - r.size * 0.72);
        ctx.stroke();
      }
      if (!onGround) {
        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.strokeStyle = '#ffe39a';
        ctx.lineWidth = 2;
        for (let i = 0; i < 5; i += 1) {
          const ly = 180 + i * 58;
          const lx = 120 + ((i * 113 + clock * 900) % 300);
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx + 64, ly);
          ctx.stroke();
        }
        ctx.restore();
      }
      const groundY = bikeY;
      const slope = onGround ? Math.atan2(terrainAt(distance + 14) - terrainAt(distance - 14), 28) : Math.max(-0.35, Math.min(0.35, -vy / 1300));
      ctx.save();
      ctx.translate(PX, groundY);
      ctx.rotate(slope);
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(0, 2, 38, 7, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#b9c6e6';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-30, -22);
      ctx.lineTo(28, -22);
      ctx.moveTo(-12, -22);
      ctx.lineTo(-24, -46);
      ctx.lineTo(12, -46);
      ctx.lineTo(22, -24);
      ctx.stroke();
      ctx.strokeStyle = '#4de3ff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-18, -24);
      ctx.lineTo(-4, -40);
      ctx.lineTo(8, -26);
      ctx.stroke();
      fillRR(ctx, -26, -56, 32, 17, 7, '#d4ff3f');
      fillRR(ctx, -20, -52, 20, 5, 3, 'rgba(255,255,255,.55)');
      ctx.fillStyle = '#07101f';
      ctx.beginPath();
      ctx.arc(1, -46, 3.4, 0, TAU);
      ctx.fill();
      fillRR(ctx, -34, -40, 18, 10, 5, '#ff6b6b');
      ctx.fillStyle = '#ffcf5c';
      ctx.beginPath();
      ctx.arc(36, -28, 5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(-26, -12, 15, 0, TAU);
      ctx.arc(26, -12, 15, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#4de3ff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-26, -12, 15, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(26, -12, 15, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 2;
      const spin = distance * 0.09;
      for (let s = 0; s < 3; s += 1) {
        const a = spin + s * Math.PI / 3;
        ctx.beginPath();
        ctx.moveTo(-26 - Math.cos(a) * 11, -12 - Math.sin(a) * 11);
        ctx.lineTo(-26 + Math.cos(a) * 11, -12 + Math.sin(a) * 11);
        ctx.moveTo(26 - Math.cos(a) * 11, -12 - Math.sin(a) * 11);
        ctx.lineTo(26 + Math.cos(a) * 11, -12 + Math.sin(a) * 11);
        ctx.stroke();
      }
      ctx.restore();
      drawParticles(ctx, particles);
      drawStat(ctx, 22, 12, 'SCORE', score, false);
      drawStat(ctx, W - 178, 12, 'BEST', best, true);
      fillRR(ctx, W / 2 - 160, 14, 320, 40, 12, 'rgba(4, 8, 12, 0.62)');
      ctx.fillStyle = '#ffe39a';
      ctx.font = '700 14px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('DISTANCE ' + Math.floor(distance - 400) + 'm  ·  ' + (onGround ? 'CRUISING' : 'AIRBORNE ' + airTime.toFixed(1) + 's') + (bonus ? '  ·  AIR +' + bonus : ''), W / 2, 39);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.fillText('Auto-cruise  ·  Space / Up / tap to jump rocks  ·  long airtime earns bonus points', W / 2, 618);
      ctx.textAlign = 'left';
    }

    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      jump();
    }
    const keys = bindKeys({
      keys: [' ', 'arrowup', 'w'],
      onDown: function (k, e, already) { if (already) return; if (k === ' ' || k === 'arrowup' || k === 'w') jump(); }
    });
    canvas.addEventListener('pointerdown', onPointerDown);
    const stopLoop = startLoop(function (dt) { update(dt); draw(); });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Drift Circuit — original top-down drift arena
     ========================================================================== */

  register('drift', function (root, api) {
    const made = makeCanvas(root, 'Drift Circuit. Hold Up to accelerate, steer with Left and Right, and hold Space to handbrake-drift for points. Collect gold tokens and avoid orange cones.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    let carX = 480;
    let carY = 350;
    let angle = 0;
    let vx = 0;
    let vy = 0;
    let skids = [];
    let particles = [];
    let cones = [];
    let tokens = [];
    let scoreRaw = 0;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let combo = 0;
    let timer = 60;
    let over = false;
    let clock = 0;
    let skidTimer = 0;
    let pointerGas = false;
    let pointerSteer = 0;
    let pointerStartX = 0;
    let pointerHand = false;
    let tokensGot = 0;
    let shake = 0;
    const brakeBtn = document.createElement('button');
    brakeBtn.type = 'button';
    brakeBtn.className = 'drift-brake';
    brakeBtn.textContent = 'DRIFT';
    brakeBtn.setAttribute('aria-label', 'Hold to handbrake drift');
    root.appendChild(brakeBtn);

    function buildProps() {
      cones = [];
      for (let i = 0; i < 8; i += 1) {
        const a = i * TAU / 8 + 0.3;
        cones.push({ x: 480 + Math.cos(a) * 350, y: 340 + Math.sin(a) * 200, angle: a, down: 0 });
      }
      tokens = [
        { x: 300, y: 230, active: true, respawn: 0 },
        { x: 660, y: 230, active: true, respawn: 0 },
        { x: 300, y: 460, active: true, respawn: 0 },
        { x: 660, y: 460, active: true, respawn: 0 }
      ];
    }

    function updateScore() {
      const next = Math.floor(scoreRaw);
      if (next > score) {
        score = next;
        if (score > best) { best = score; api.submitScore(score); }
      }
    }

    function reset() {
      clearOverlay(root);
      carX = 480;
      carY = 350;
      angle = 0;
      vx = 0;
      vy = 0;
      skids = [];
      particles = [];
      buildProps();
      scoreRaw = 0;
      score = 0;
      combo = 0;
      timer = 60;
      over = false;
      clock = 0;
      skidTimer = 0;
      pointerGas = false;
      pointerSteer = 0;
      tokensGot = 0;
      shake = 0;
    }

    function finish() {
      over = true;
      api.submitScore(score);
      showOverlay(root, {
        title: "Time's up!",
        text: 'You banked ' + score + ' drift points. Chain long slides with Space and the handbrake to score more.',
        button: 'Drift again',
        onButton: reset
      });
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 120);
      if (shake > 0) shake = Math.max(0, shake - dt);
      for (let i = skids.length - 1; i >= 0; i -= 1) {
        skids[i].alpha -= dt * 0.24;
        if (skids[i].alpha <= 0) skids.splice(i, 1);
      }
      if (over) return;
      timer -= dt;
      if (timer <= 0) { timer = 0; finish(); return; }
      for (let i = 0; i < cones.length; i += 1) if (cones[i].down > 0) cones[i].down = Math.max(0, cones[i].down - dt);
      for (let i = 0; i < tokens.length; i += 1) {
        const t = tokens[i];
        if (!t.active) {
          t.respawn -= dt;
          if (t.respawn <= 0) t.active = true;
        } else if (Math.hypot(carX - t.x, carY - t.y) < 28) {
          t.active = false;
          t.respawn = 7;
          tokensGot += 1;
          scoreRaw += 25;
          burst(particles, t.x, t.y, '#ffcf5c', 14, 160);
          updateScore();
        }
      }
      const up = keys.pressed.has('arrowup') || keys.pressed.has('w') || pointerGas;
      const down = keys.pressed.has('arrowdown') || keys.pressed.has('s');
      const left = keys.pressed.has('arrowleft') || keys.pressed.has('a');
      const right = keys.pressed.has('arrowright') || keys.pressed.has('d');
      let steer = (right ? 1 : 0) - (left ? 1 : 0);
      if (!steer && pointerGas) steer = pointerSteer > 0.25 ? 1 : (pointerSteer < -0.25 ? -1 : 0);
      const hand = keys.pressed.has(' ') || pointerHand;
      let speed = Math.hypot(vx, vy);
      if (down) {
        vx *= Math.exp(-1.7 * dt);
        vy *= Math.exp(-1.7 * dt);
      }
      if (steer && speed > 14) {
        const turn = (hand ? 3.05 : 2.55) * Math.min(1, speed / 150 + 0.18);
        angle += steer * turn * dt;
      }
      const nfx = Math.cos(angle);
      const nfy = Math.sin(angle);
      if (up) {
        vx += nfx * 540 * dt;
        vy += nfy * 540 * dt;
      }
      let fwd = vx * nfx + vy * nfy;
      let lat = -vx * nfy + vy * nfx;
      const grip = Math.exp(-(hand ? 1.35 : 8.2) * dt);
      lat *= grip;
      fwd *= Math.exp(-(hand ? 0.62 : 0.4) * dt);
      const maxSpeed = 480;
      if (Math.abs(fwd) > maxSpeed) fwd = Math.sign(fwd) * maxSpeed;
      vx = nfx * fwd - nfy * lat;
      vy = nfy * fwd + nfx * lat;
      carX += vx * dt;
      carY += vy * dt;
      let bounced = false;
      if (carX < 70) { carX = 70; vx = Math.abs(vx) * 0.4; bounced = true; }
      if (carX > W - 70) { carX = W - 70; vx = -Math.abs(vx) * 0.4; bounced = true; }
      if (carY < 92) { carY = 92; vy = Math.abs(vy) * 0.4; bounced = true; }
      if (carY > H - 78) { carY = H - 78; vy = -Math.abs(vy) * 0.4; bounced = true; }
      if (bounced) {
        combo = 0;
        shake = 0.18;
        burst(particles, carX, carY, '#ffcf5c', 7, 110);
      }
      for (let i = 0; i < cones.length; i += 1) {
        const c = cones[i];
        if (c.down > 0) continue;
        if (Math.hypot(carX - c.x, carY - c.y) < 27) {
          c.down = 3.2;
          combo = 0;
          shake = 0.16;
          vx *= 0.5;
          vy *= 0.5;
          burst(particles, c.x, c.y, '#ff8a3d', 12, 150);
        }
      }
      const slip = Math.abs(lat);
      speed = Math.hypot(vx, vy);
      if (hand && slip > 14 && speed > 45) {
        combo += dt;
        const mult = 1 + Math.min(3, Math.floor(combo / 1.1));
        scoreRaw += (slip * 0.75 + speed * 0.08) * mult * dt;
        updateScore();
        skidTimer -= dt;
        if (skidTimer <= 0) {
          skidTimer = 0.025;
          skids.push({ x: carX, y: carY, angle: angle, alpha: 0.75 });
          if (skids.length > 260) skids.shift();
          if (Math.random() < 0.5) burst(particles, carX - nfx * 18, carY - nfy * 18, 'rgba(230,238,255,.55)', 1, 45);
        }
      } else {
        combo = Math.max(0, combo - dt * 1.2);
        skidTimer = 0;
      }
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0b1020');
      bg.addColorStop(0.55, '#151c34');
      bg.addColorStop(1, '#0a0e18');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,.055)';
      ctx.lineWidth = 1.5;
      for (let x = 40; x < W; x += 80) {
        ctx.beginPath();
        ctx.moveTo(x, 74);
        ctx.lineTo(x, H - 24);
        ctx.stroke();
      }
      for (let y = 94; y < H - 10; y += 80) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      ctx.restore();
      fillRR(ctx, 26, 72, W - 52, H - 120, 28, 'rgba(10, 13, 24, 0.15)');
      strokeRR(ctx, 26, 72, W - 52, H - 120, 28, shake > 0 ? 'rgba(255, 107, 107, 0.85)' : 'rgba(212, 255, 63, 0.5)', 4);
      ctx.save();
      ctx.strokeStyle = 'rgba(77, 227, 255, 0.16)';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.ellipse(480, 340, 250, 140, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.lineWidth = 3;
      ctx.setLineDash([18, 22]);
      ctx.beginPath();
      ctx.ellipse(480, 340, 250, 140, 0, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      for (let i = 0; i < tokens.length; i += 1) {
        const t = tokens[i];
        if (!t.active) continue;
        const pulse = 1 + Math.sin(clock * 4 + i) * 0.12;
        ctx.save();
        ctx.translate(t.x, t.y + Math.sin(clock * 2.4 + i) * 4);
        ctx.rotate(Math.PI / 4 + clock * 1.2);
        ctx.scale(pulse, pulse);
        ctx.fillStyle = 'rgba(255, 207, 92, .18)';
        ctx.fillRect(-22, -22, 44, 44);
        ctx.fillStyle = '#ffcf5c';
        ctx.fillRect(-11, -11, 22, 22);
        ctx.strokeStyle = '#fff4c2';
        ctx.lineWidth = 2;
        ctx.strokeRect(-11, -11, 22, 22);
        ctx.restore();
      }
      for (let i = 0; i < cones.length; i += 1) {
        const c = cones[i];
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.angle);
        if (c.down > 0) {
          ctx.globalAlpha = 0.22;
          ctx.translate(10, 8);
          ctx.rotate(1.1);
        }
        ctx.fillStyle = '#ff8a3d';
        ctx.beginPath();
        ctx.moveTo(0, -16);
        ctx.lineTo(12, 14);
        ctx.lineTo(-12, 14);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f4f6f1';
        ctx.fillRect(-8, -2, 16, 6);
        ctx.fillStyle = '#c95f1a';
        ctx.beginPath();
        ctx.ellipse(0, 15, 14, 5, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      for (let i = 0; i < skids.length; i += 1) {
        const s = skids[i];
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle);
        ctx.globalAlpha = Math.max(0, s.alpha);
        ctx.strokeStyle = '#05070d';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-28, -10);
        ctx.lineTo(-6, -10);
        ctx.moveTo(-28, 10);
        ctx.lineTo(-6, 10);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 207, 92, 0.3)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
      drawParticles(ctx, particles);
      ctx.save();
      ctx.translate(carX, carY);
      ctx.rotate(angle);
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      fillRR(ctx, -28, -12, 58, 32, 9, 'rgba(0,0,0,.28)');
      fillRR(ctx, -28, -16, 56, 32, 9, '#4de3ff');
      fillRR(ctx, -18, -12, 26, 24, 7, '#0b1b33');
      fillRR(ctx, -22, -14, 11, 6, 3, 'rgba(255,255,255,.6)');
      fillRR(ctx, -22, 8, 11, 6, 3, 'rgba(255,255,255,.35)');
      fillRR(ctx, 10, -13, 8, 26, 3, 'rgba(255,255,255,.25)');
      fillRR(ctx, 16, -13, 8, 7, 3, '#fff3bd');
      fillRR(ctx, 16, 6, 8, 7, 3, '#fff3bd');
      fillRR(ctx, -34, -13, 7, 9, 3, '#ff4f7a');
      fillRR(ctx, -34, 4, 7, 9, 3, '#ff4f7a');
      ctx.restore();
      drawStat(ctx, 22, 12, 'SCORE', score, false);
      drawStat(ctx, W - 178, 12, 'BEST', best, true);
      fillRR(ctx, W / 2 - 190, 14, 380, 40, 12, 'rgba(4, 8, 12, 0.68)');
      ctx.fillStyle = timer < 10 ? '#ff6b6b' : '#d4ff3f';
      ctx.font = '700 14px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('TIME ' + timer.toFixed(1) + 's  ·  COMBO x' + (1 + Math.min(3, Math.floor(combo / 1.1))) + '  ·  TOKENS ' + tokensGot, W / 2, 39);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.fillText('Up accelerate  ·  Left / Right steer  ·  hold Space to drift  ·  grab gold tokens, avoid cones', W / 2, 622);
      ctx.textAlign = 'left';
    }

    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      const p = canvasPoint(canvas, e);
      pointerGas = true;
      pointerStartX = p.x;
      pointerSteer = 0;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    function onPointerMove(e) {
      if (!pointerGas) return;
      const p = canvasPoint(canvas, e);
      pointerSteer = Math.max(-1, Math.min(1, (p.x - pointerStartX) / 95));
    }
    function onPointerUp() {
      pointerGas = false;
      pointerSteer = 0;
    }
    function onBrakeDown(e) {
      e.preventDefault();
      pointerHand = true;
      try { brakeBtn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    function onBrakeUp() {
      pointerHand = false;
    }
    const keys = bindKeys({ keys: ['arrowup', 'w', 'arrowdown', 's', 'arrowleft', 'a', 'arrowright', 'd', ' '] });
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('lostpointercapture', onPointerUp);
    brakeBtn.addEventListener('pointerdown', onBrakeDown);
    brakeBtn.addEventListener('pointerup', onBrakeUp);
    brakeBtn.addEventListener('pointercancel', onBrakeUp);
    brakeBtn.addEventListener('lostpointercapture', onBrakeUp);
    brakeBtn.addEventListener('pointerleave', onBrakeUp);
    const stopLoop = startLoop(function (dt) { update(dt); draw(); });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('lostpointercapture', onPointerUp);
      brakeBtn.removeEventListener('pointerdown', onBrakeDown);
      brakeBtn.removeEventListener('pointerup', onBrakeUp);
      brakeBtn.removeEventListener('pointercancel', onBrakeUp);
      brakeBtn.removeEventListener('lostpointercapture', onBrakeUp);
      brakeBtn.removeEventListener('pointerleave', onBrakeUp);
      if (brakeBtn.parentNode) brakeBtn.parentNode.removeChild(brakeBtn);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Balloon Defense — original pop-the-balloons turret game
     ========================================================================== */

  register('balloond', function (root, api) {
    const made = makeCanvas(root, 'Balloon Defense. Move the pointer or touch to aim, or rotate with Left and Right arrows. Click or press Space to pop balloons before they reach the bottom. Gold giant balloons take two hits.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const TX = 480;
    const TY = 552;
    const COLORS = ['#4de3ff', '#ff6b8a', '#ffcf5c', '#b58cff', '#8dff6a'];
    let balloons = [];
    let darts = [];
    let particles = [];
    let popups = [];
    let aim = -Math.PI / 2;
    let spawnTimer = 0.8;
    let cooldown = 0;
    let score = 0;
    let popped = 0;
    let combo = 0;
    let comboTimer = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let lives = 6;
    let over = false;
    let clock = 0;
    let flash = 0;
    let aimX = null;
    let aimY = null;

    function reset() {
      clearOverlay(root);
      balloons = [];
      darts = [];
      particles = [];
      popups = [];
      aim = -Math.PI / 2;
      spawnTimer = 0.85;
      cooldown = 0;
      score = 0;
      popped = 0;
      combo = 0;
      comboTimer = 0;
      lives = 6;
      over = false;
      clock = 0;
      flash = 0;
      aimX = null;
      aimY = null;
      balloons.push({ x: 480, y: 120, vy: 55, r: 24, color: COLORS[0], seed: 0, hp: 1, value: 10, kind: 'normal', hitFlash: 0 });
    }

    function finish() {
      over = true;
      api.submitScore(score);
      showOverlay(root, {
        title: 'Balloons broke through!',
        text: 'You popped ' + popped + ' balloons for ' + score + ' points. Aim carefully and fire fast — the swarm gets quicker.',
        button: 'Defend again',
        onButton: reset
      });
    }

    function spawnBalloon() {
      const level = 1 + Math.floor(clock / 14);
      const roll = Math.random();
      const kind = roll < 0.14 ? 'giant' : (roll < 0.36 ? 'swift' : 'normal');
      const r = kind === 'giant' ? 33 + Math.random() * 5 : (kind === 'swift' ? 16 + Math.random() * 3 : 21 + Math.random() * 6);
      const x = 90 + r + Math.random() * (W - 180 - r * 2);
      let vy = 46 + level * 6 + Math.random() * 20;
      if (kind === 'giant') vy *= 0.72;
      if (kind === 'swift') vy *= 1.38;
      balloons.push({
        x: x,
        y: -r - 20,
        vy: vy,
        r: r,
        color: kind === 'giant' ? '#ffcf5c' : COLORS[Math.floor(Math.random() * COLORS.length)],
        seed: Math.random() * 10 + 0.1,
        hp: kind === 'giant' ? 2 : 1,
        value: kind === 'giant' ? 25 : (kind === 'swift' ? 15 : 10),
        kind: kind,
        hitFlash: 0
      });
      spawnTimer = Math.max(0.42, 0.92 - clock * 0.012 - Math.random() * 0.16);
    }

    function shoot() {
      if (over || cooldown > 0) return;
      cooldown = 0.17;
      const speed = 800;
      darts.push({
        x: TX + Math.cos(aim) * 44,
        y: TY + Math.sin(aim) * 44,
        px: TX + Math.cos(aim) * 44,
        py: TY + Math.sin(aim) * 44,
        vx: Math.cos(aim) * speed,
        vy: Math.sin(aim) * speed,
        life: 1.6
      });
      burst(particles, TX + Math.cos(aim) * 44, TY + Math.sin(aim) * 44, '#ffe066', 5, 90);
    }

    function addScore(points, x, y) {
      score += points;
      if (score > best) { best = score; api.submitScore(score); }
      popups.push({ x: x, y: y, text: '+' + points, life: 0.75, color: '#ffe066' });
      if (popups.length > 16) popups.shift();
    }

    function segmentHitsBalloon(x1, y1, x2, y2, b) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len2 = dx * dx + dy * dy;
      let t = 0;
      if (len2 > 0) t = Math.max(0, Math.min(1, ((b.x - x1) * dx + (b.y - y1) * dy) / len2));
      const cx = x1 + dx * t;
      const cy = y1 + dy * t;
      const ex = b.x - cx;
      const ey = b.y - cy;
      const rr2 = (b.r + 5) * (b.r + 5);
      return ex * ex + ey * ey <= rr2;
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 190);
      if (flash > 0) flash = Math.max(0, flash - dt);
      for (let i = popups.length - 1; i >= 0; i -= 1) {
        popups[i].y -= 34 * dt;
        popups[i].life -= dt;
        if (popups[i].life <= 0) popups.splice(i, 1);
      }
      if (over) return;
      if (comboTimer > 0) {
        comboTimer -= dt;
        if (comboTimer <= 0) { combo = 0; comboTimer = 0; }
      }
      if (keys.pressed.has('arrowleft') || keys.pressed.has('a')) aim -= 2.1 * dt;
      if (keys.pressed.has('arrowright') || keys.pressed.has('d')) aim += 2.1 * dt;
      if (aim > -0.16) aim = -0.16;
      if (aim < -Math.PI + 0.16) aim = -Math.PI + 0.16;
      if (cooldown > 0) cooldown = Math.max(0, cooldown - dt);
      spawnTimer -= dt;
      if (spawnTimer <= 0) spawnBalloon();
      for (let i = balloons.length - 1; i >= 0; i -= 1) {
        const b = balloons[i];
        b.y += b.vy * dt;
        if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
        if (b.seed !== 0) b.x += Math.sin(clock * 1.6 + b.seed) * 16 * dt;
        if (b.y + b.r > 590) {
          balloons.splice(i, 1);
          lives -= 1;
          flash = 0.35;
          combo = 0;
          comboTimer = 0;
          burst(particles, b.x, 590, '#ff6b6b', 12, 140);
          if (lives <= 0) { finish(); return; }
        }
      }
      for (let i = darts.length - 1; i >= 0; i -= 1) {
        const d = darts[i];
        d.px = d.x;
        d.py = d.y;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.life -= dt;
        if (d.life <= 0 || d.x < -40 || d.x > W + 40 || d.y < -40 || d.y > H + 40) {
          darts.splice(i, 1);
          continue;
        }
        let hit = false;
        for (let j = balloons.length - 1; j >= 0; j -= 1) {
          const b = balloons[j];
          if (!segmentHitsBalloon(d.px, d.py, d.x, d.y, b)) continue;
          darts.splice(i, 1);
          b.hp -= 1;
          hit = true;
          if (b.hp > 0) {
            b.hitFlash = 0.18;
            burst(particles, d.x, d.y, '#ffffff', 7, 120);
          } else {
            balloons.splice(j, 1);
            popped += 1;
            combo = comboTimer > 0 ? combo + 1 : 1;
            comboTimer = 2.2;
            const mult = Math.min(4, 1 + Math.floor((combo - 1) / 2));
            addScore(b.value * mult, b.x, b.y);
            burst(particles, b.x, b.y, b.color, b.kind === 'giant' ? 24 : 16, b.kind === 'giant' ? 230 : 190);
          }
          break;
        }
        if (hit) continue;
      }
    }

    function drawBalloon(b) {
      ctx.save();
      if (b.kind === 'swift') {
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.ellipse(b.x, b.y - 16, b.r * 0.6, b.r * 0.7, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = 'rgba(255,255,255,.3)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y + b.r);
      ctx.quadraticCurveTo(b.x + Math.sin(clock * 2 + b.seed) * 8, b.y + b.r + 20, b.x + Math.sin(clock * 2 + b.seed) * 5, b.y + b.r + 36);
      ctx.stroke();
      ctx.fillStyle = b.hitFlash > 0 ? '#ffffff' : b.color;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, b.r * 0.88, b.r, 0, 0, TAU);
      ctx.fill();
      if (b.kind === 'giant') {
        ctx.strokeStyle = '#fff4c2';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath();
      ctx.ellipse(b.x - b.r * 0.3, b.y - b.r * 0.35, b.r * 0.22, b.r * 0.34, -0.5, 0, TAU);
      ctx.fill();
      if (b.hp > 1) {
        ctx.fillStyle = '#7a4b12';
        ctx.font = '800 14px ' + MONO;
        ctx.textAlign = 'center';
        ctx.fillText('2', b.x, b.y + 5);
      }
      ctx.fillStyle = b.hitFlash > 0 ? '#ffffff' : b.color;
      ctx.beginPath();
      ctx.moveTo(b.x - 5, b.y + b.r * 0.95);
      ctx.lineTo(b.x + 5, b.y + b.r * 0.95);
      ctx.lineTo(b.x, b.y + b.r + 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function draw() {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#0a1130');
      sky.addColorStop(0.55, '#1b2a6b');
      sky.addColorStop(1, '#2f3b76');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(180, 152, 108, 34, 0, 0, TAU);
      ctx.ellipse(260, 132, 74, 28, 0, 0, TAU);
      ctx.ellipse(790, 226, 122, 38, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#101b44';
      ctx.beginPath();
      ctx.moveTo(0, H);
      ctx.lineTo(0, 574);
      ctx.quadraticCurveTo(220, 520, 440, 568);
      ctx.quadraticCurveTo(680, 610, W, 552);
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
      let danger = false;
      for (let i = 0; i < balloons.length; i += 1) if (balloons[i].y + balloons[i].r > 520) danger = true;
      ctx.strokeStyle = danger ? 'rgba(255, 107, 107, ' + (0.55 + Math.sin(clock * 10) * 0.25).toFixed(3) + ')' : 'rgba(212, 255, 63, 0.28)';
      ctx.lineWidth = danger ? 4 : 3;
      ctx.beginPath();
      ctx.moveTo(0, 590);
      ctx.lineTo(W, 590);
      ctx.stroke();
      for (let i = 0; i < balloons.length; i += 1) drawBalloon(balloons[i]);
      for (let i = 0; i < darts.length; i += 1) {
        const d = darts[i];
        ctx.strokeStyle = '#ffe066';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(d.x - d.vx * 0.022, d.y - d.vy * 0.022);
        ctx.lineTo(d.x, d.y);
        ctx.stroke();
      }
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,.22)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 10]);
      ctx.beginPath();
      ctx.moveTo(TX + Math.cos(aim) * 50, TY + Math.sin(aim) * 50);
      ctx.lineTo(TX + Math.cos(aim) * 210, TY + Math.sin(aim) * 210);
      ctx.stroke();
      ctx.restore();
      fillRR(ctx, TX - 58, TY - 6, 116, 34, 14, '#14325e');
      fillRR(ctx, TX - 42, TY - 36, 84, 44, 20, '#1f5a91');
      ctx.save();
      ctx.translate(TX, TY);
      ctx.rotate(aim + Math.PI / 2);
      fillRR(ctx, -11, -64, 22, 74, 10, '#4de3ff');
      fillRR(ctx, -5, -74, 10, 20, 5, '#d4ff3f');
      ctx.restore();
      ctx.fillStyle = '#d4ff3f';
      ctx.beginPath();
      ctx.arc(TX, TY - 12, 14, 0, TAU);
      ctx.fill();
      if (aimX !== null) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 224, 102, .75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(aimX, aimY, 13, 0, TAU);
        ctx.moveTo(aimX - 19, aimY);
        ctx.lineTo(aimX - 6, aimY);
        ctx.moveTo(aimX + 6, aimY);
        ctx.lineTo(aimX + 19, aimY);
        ctx.moveTo(aimX, aimY - 19);
        ctx.lineTo(aimX, aimY - 6);
        ctx.moveTo(aimX, aimY + 6);
        ctx.lineTo(aimX, aimY + 19);
        ctx.stroke();
        ctx.restore();
      }
      drawParticles(ctx, particles);
      for (let i = 0; i < popups.length; i += 1) {
        const p = popups[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 0.35));
        ctx.fillStyle = p.color;
        ctx.font = '800 18px ' + MONO;
        ctx.textAlign = 'center';
        ctx.fillText(p.text, p.x, p.y);
        ctx.restore();
      }
      if (flash > 0) {
        ctx.fillStyle = 'rgba(255, 80, 90, ' + (flash * 0.35).toFixed(3) + ')';
        ctx.fillRect(0, 590, W, 50);
      }
      drawStat(ctx, 22, 12, 'SCORE', score, false);
      drawStat(ctx, W - 178, 12, 'BEST', best, true);
      fillRR(ctx, W / 2 - 164, 14, 328, 40, 12, 'rgba(4, 8, 12, 0.68)');
      ctx.fillStyle = lives > 2 ? '#d4ff3f' : '#ff6b6b';
      ctx.font = '700 14px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('POPPED ' + popped + '  ·  LIVES ' + Math.max(0, lives) + (combo > 1 ? '  ·  COMBO x' + combo : ''), W / 2, 39);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.fillText('Pointer / drag to aim (or Left / Right)  ·  click / Space to fire  ·  gold giants need two hits', W / 2, 618);
      ctx.textAlign = 'left';
    }

    function onPointerMove(e) {
      const p = canvasPoint(canvas, e);
      aimX = Math.max(8, Math.min(W - 8, p.x));
      aimY = Math.max(8, Math.min(H - 8, p.y));
      let a = Math.atan2(p.y - TY, p.x - TX);
      if (a > 0) a = p.x >= TX ? -0.16 : -Math.PI + 0.16;
      aim = a;
    }
    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      onPointerMove(e);
      shoot();
    }
    function onPointerLeave() {
      aimX = null;
      aimY = null;
    }
    const keys = bindKeys({
      keys: [' ', 'enter', 'arrowleft', 'arrowright', 'a', 'd'],
      onDown: function (k, e, already) { if (already) return; if (k === ' ' || k === 'enter') shoot(); }
    });
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerleave', onPointerLeave);
    const stopLoop = startLoop(function (dt) { update(dt); draw(); });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Elemental Temple — original two-hero switch puzzle
     ========================================================================== */

  register('elemental', function (root, api) {
    const wrap = domGame(root);
    wrap.innerHTML =
      '<div class="el">' +
        '<div class="el-stage">' +
          '<canvas class="el-canvas" width="960" height="640" tabindex="0" role="application" aria-label="Elemental Temple. Guide Fire and Water through three temple rooms to their matching doors. Collect gems, move with arrows, WASD, the on-screen D-pad or swipe, and switch heroes with Space, the Switch button or Q."></canvas>' +
        '</div>' +
        '<div class="el-foot">' +
          '<div class="el-dpad" role="group" aria-label="Move active hero">' +
            '<button class="el-btn el-dir el-up" type="button" data-dir="up" aria-label="Move up">&#9650;</button>' +
            '<button class="el-btn el-dir el-left" type="button" data-dir="left" aria-label="Move left">&#9664;</button>' +
            '<button class="el-btn el-dir el-down" type="button" data-dir="down" aria-label="Move down">&#9660;</button>' +
            '<button class="el-btn el-dir el-right" type="button" data-dir="right" aria-label="Move right">&#9654;</button>' +
          '</div>' +
          '<button class="el-btn el-switch" type="button">Switch hero (Space)</button>' +
          '<button class="el-btn el-reset" type="button">Restart room</button>' +
          '<span class="el-status" data-role="status" aria-live="polite">ROOM 1/3 · FIRE · MOVES 0 · GEMS 0/2</span>' +
        '</div>' +
      '</div>';
    const game = wrap.firstElementChild;
    const canvas = game.querySelector('.el-canvas');
    const ctx = canvas.getContext('2d');
    const statusEl = game.querySelector('[data-role="status"]');
    const switchBtn = game.querySelector('.el-switch');
    const resetBtn = game.querySelector('.el-reset');
    const dirBtns = game.querySelectorAll('.el-dir');
    const COLS = 12;
    const ROWS = 8;
    const CELL = 60;
    const BX = (W - COLS * CELL) / 2;
    const BY = 76;
    const ROOM_DEFS = [
      {
        name: 'First Steps',
        walls: ['3,3', '3,4', '7,3', '7,4'],
        lava: ['4,5', '5,5', '6,5'],
        water: ['4,2', '5,2', '6,2'],
        gems: [{ x: 5, y: 3 }, { x: 5, y: 4 }],
        fire: { x: 1, y: 5, ex: 10, ey: 5 },
        waterHero: { x: 1, y: 2, ex: 10, ey: 2 }
      },
      {
        name: 'Crossing',
        walls: ['5,2', '5,3', '5,4', '5,5', '3,1', '3,6', '8,1', '8,6'],
        lava: ['4,4', '4,5', '4,6'],
        water: ['7,1', '7,2', '7,3'],
        gems: [{ x: 4, y: 1 }, { x: 7, y: 5 }],
        fire: { x: 1, y: 6, ex: 10, ey: 1 },
        waterHero: { x: 1, y: 1, ex: 10, ey: 6 }
      },
      {
        name: 'Twin Rivers',
        walls: ['3,2', '3,3', '3,4', '7,3', '7,4', '7,5'],
        lava: ['5,4', '5,5', '5,6'],
        water: ['5,1', '5,2', '5,3'],
        gems: [{ x: 2, y: 5 }, { x: 8, y: 4 }, { x: 6, y: 1 }],
        fire: { x: 1, y: 5, ex: 10, ey: 5 },
        waterHero: { x: 1, y: 2, ex: 10, ey: 2 }
      }
    ];
    function toSet(list) {
      const set = {};
      for (let i = 0; i < list.length; i += 1) set[list[i]] = true;
      return set;
    }
    const ROOMS = ROOM_DEFS.map(function (def) {
      return {
        name: def.name,
        walls: toSet(def.walls),
        lava: toSet(def.lava),
        water: toSet(def.water),
        gems: def.gems,
        fire: def.fire,
        waterHero: def.waterHero
      };
    });
    let roomIndex = 0;
    let room = ROOMS[0];
    let fire = { x: 1, y: 5, ex: 10, ey: 5 };
    let water = { x: 1, y: 2, ex: 10, ey: 2 };
    let active = 'fire';
    let gems = [];
    let moves = 0;
    let totalMoves = 0;
    let totalGems = 0;
    let over = false;
    let clock = 0;
    let banner = 0;
    let inputLockUntil = 0;

    function loadRoom(index) {
      roomIndex = index;
      room = ROOMS[index];
      fire = { x: room.fire.x, y: room.fire.y, ex: room.fire.ex, ey: room.fire.ey };
      water = { x: room.waterHero.x, y: room.waterHero.y, ex: room.waterHero.ex, ey: room.waterHero.ey };
      active = 'fire';
      gems = room.gems.map(function (g) { return { x: g.x, y: g.y, got: false }; });
      moves = 0;
      inputLockUntil = 0;
      updateStatus();
    }

    function reset() {
      clearOverlay(root);
      totalMoves = 0;
      totalGems = 0;
      over = false;
      clock = 0;
      banner = 0;
      loadRoom(0);
    }

    function collectedCount() {
      let n = 0;
      for (let i = 0; i < gems.length; i += 1) if (gems[i].got) n += 1;
      return n;
    }

    function updateStatus() {
      const collected = collectedCount();
      statusEl.textContent = 'ROOM ' + (roomIndex + 1) + '/' + ROOMS.length + ' · ' + active.toUpperCase() + ' · MOVES ' + moves + ' · GEMS ' + collected + '/' + gems.length;
    }

    function finish() {
      over = true;
      totalMoves += moves;
      totalGems += collectedCount();
      const score = totalGems * 50 + Math.max(0, 1400 - totalMoves * 4);
      api.submitScore(score);
      showOverlay(root, {
        title: 'Temple solved!',
        text: 'All three rooms cleared in ' + totalMoves + ' moves with ' + totalGems + ' gems. Score: ' + score + '.',
        button: 'Play again',
        onButton: reset
      });
    }

    function tryMove(dx, dy) {
      if (over) return;
      if (inputLockUntil && performance.now() < inputLockUntil) return;
      const who = active === 'fire' ? fire : water;
      const nx = who.x + dx;
      const ny = who.y + dy;
      if (nx < 1 || nx > COLS - 2 || ny < 1 || ny > ROWS - 2) return;
      const key = nx + ',' + ny;
      if (room.walls[key]) return;
      if (active === 'fire' && room.water[key]) return;
      if (active === 'water' && room.lava[key]) return;
      who.x = nx;
      who.y = ny;
      moves += 1;
      for (let i = 0; i < gems.length; i += 1) {
        if (!gems[i].got && gems[i].x === nx && gems[i].y === ny) gems[i].got = true;
      }
      updateStatus();
      if (fire.x === fire.ex && fire.y === fire.ey && water.x === water.ex && water.y === water.ey) {
        if (roomIndex < ROOMS.length - 1) {
          totalMoves += moves;
          totalGems += collectedCount();
          loadRoom(roomIndex + 1);
          banner = 1.4;
          inputLockUntil = performance.now() + 450;
        } else {
          finish();
        }
      }
    }

    function toggleHero() {
      if (over) return;
      active = active === 'fire' ? 'water' : 'fire';
      updateStatus();
    }

    function drawTileDecor(x, y, key) {
      const px = BX + x * CELL;
      const py = BY + y * CELL;
      if (room.lava[key] || room.water[key] || room.walls[key]) return;
      ctx.strokeStyle = 'rgba(255,255,255,.045)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 4, py + 4, CELL - 8, CELL - 8);
      if ((x + y) % 3 === 0) {
        ctx.fillStyle = 'rgba(255, 207, 92, .08)';
        ctx.beginPath();
        ctx.arc(px + CELL - 14, py + 14, 3, 0, TAU);
        ctx.fill();
      }
    }

    function drawHero(c, color, label, isActive, isFire) {
      const cx = BX + c.x * CELL + CELL / 2;
      const cy = BY + c.y * CELL + CELL / 2;
      ctx.save();
      if (isActive) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, 26 + Math.sin(clock * 5) * 2, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = color;
      if (isFire) {
        ctx.beginPath();
        ctx.moveTo(cx, cy - 22);
        ctx.quadraticCurveTo(cx + 22, cy - 4, cx + 15, cy + 16);
        ctx.quadraticCurveTo(cx, cy + 26, cx - 15, cy + 16);
        ctx.quadraticCurveTo(cx - 22, cy - 4, cx, cy - 22);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(cx, cy - 24);
        ctx.quadraticCurveTo(cx + 22, cy + 2, cx + 14, cy + 18);
        ctx.quadraticCurveTo(cx, cy + 25, cx - 14, cy + 18);
        ctx.quadraticCurveTo(cx - 22, cy + 2, cx, cy - 24);
        ctx.fill();
      }
      ctx.fillStyle = '#08101f';
      ctx.beginPath();
      ctx.arc(cx - 7, cy, 3.8, 0, TAU);
      ctx.arc(cx + 7, cy, 3.8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(cx - 8, cy - 1, 1.2, 0, TAU);
      ctx.arc(cx + 6, cy - 1, 1.2, 0, TAU);
      ctx.fill();
      if (isActive) {
        ctx.fillStyle = '#fff4c2';
        ctx.beginPath();
        ctx.moveTo(cx - 6, cy - 33);
        ctx.lineTo(cx + 6, cy - 33);
        ctx.lineTo(cx, cy - 24);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.font = '700 10px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, cy + 38);
      ctx.restore();
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#170f22');
      bg.addColorStop(0.55, '#25183a');
      bg.addColorStop(1, '#10131f');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#f4f6f1';
      ctx.font = '800 20px ' + DISPLAY;
      ctx.textAlign = 'left';
      ctx.fillText('ELEMENTAL TEMPLE  ·  ROOM ' + (roomIndex + 1) + '/' + ROOMS.length + ' — ' + room.name.toUpperCase(), BX, 34);
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.font = '600 12px ' + MONO;
      ctx.fillText('FIRE IMMUNE TO LAVA  ·  WATER IMMUNE TO WATER  ·  BOTH MUST REACH THEIR DOORS', BX, 56);
      fillRR(ctx, BX - 12, BY - 12, COLS * CELL + 24, ROWS * CELL + 24, 18, '#0c0a16');
      strokeRR(ctx, BX - 12, BY - 12, COLS * CELL + 24, ROWS * CELL + 24, 18, 'rgba(255, 207, 92, .35)', 3);
      for (let y = 0; y < ROWS; y += 1) {
        for (let x = 0; x < COLS; x += 1) {
          const key = x + ',' + y;
          const px = BX + x * CELL;
          const py = BY + y * CELL;
          const border = x === 0 || x === COLS - 1 || y === 0 || y === ROWS - 1;
          if (border || room.walls[key]) {
            fillRR(ctx, px + 2, py + 2, CELL - 4, CELL - 4, 8, border ? '#3b2a4e' : '#513a6d');
            fillRR(ctx, px + 7, py + 7, CELL - 14, 8, 4, 'rgba(255,255,255,.1)');
            if (!border) {
              ctx.strokeStyle = 'rgba(255, 207, 92, .26)';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(px + 20, py + 32);
              ctx.lineTo(px + 30, py + 46);
              ctx.lineTo(px + 40, py + 32);
              ctx.stroke();
            }
          } else if (room.lava[key]) {
            const pulse = 0.65 + Math.sin(clock * 4 + x) * 0.2;
            fillRR(ctx, px + 2, py + 2, CELL - 4, CELL - 4, 8, '#4a150f');
            fillRR(ctx, px + 7, py + 8 + Math.sin(clock * 3 + x) * 2, CELL - 14, CELL - 18, 6, 'rgba(255, 107, 59, ' + pulse.toFixed(2) + ')');
            fillRR(ctx, px + 14, py + 14, CELL - 28, 10, 5, 'rgba(255, 220, 120, .55)');
          } else if (room.water[key]) {
            const pulse = 0.55 + Math.sin(clock * 3 + y) * 0.18;
            fillRR(ctx, px + 2, py + 2, CELL - 4, CELL - 4, 8, '#102a4a');
            fillRR(ctx, px + 7, py + 8 + Math.sin(clock * 2.4 + x) * 2, CELL - 14, CELL - 18, 6, 'rgba(77, 180, 255, ' + pulse.toFixed(2) + ')');
            fillRR(ctx, px + 14, py + 14, CELL - 28, 8, 4, 'rgba(255, 255, 255, .35)');
          } else {
            fillRR(ctx, px + 1, py + 1, CELL - 2, CELL - 2, 5, (x + y) % 2 === 0 ? '#211632' : '#1b1229');
            drawTileDecor(x, y, key);
          }
        }
      }
      for (let i = 0; i < gems.length; i += 1) {
        const g = gems[i];
        if (g.got) continue;
        const cx = BX + g.x * CELL + CELL / 2;
        const cy = BY + g.y * CELL + CELL / 2 + Math.sin(clock * 3 + i) * 3;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.sin(clock * 2 + i) * 0.2);
        ctx.fillStyle = 'rgba(212, 255, 63, .18)';
        ctx.beginPath();
        ctx.arc(0, 0, 21, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#d4ff3f';
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(12, 0);
        ctx.lineTo(0, 14);
        ctx.lineTo(-12, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#f8ffd0';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      function drawDoor(bx, by, color, label, heroAtDoor) {
        const px = BX + bx * CELL;
        const py = BY + by * CELL;
        fillRR(ctx, px + 9, py + 8, CELL - 18, CELL - 16, 9, color);
        fillRR(ctx, px + 16, py + 17, CELL - 32, CELL - 34, 6, heroAtDoor ? 'rgba(255, 255, 255, .35)' : 'rgba(7, 12, 22, .55)');
        ctx.fillStyle = '#f4f6f1';
        ctx.font = '700 10px ' + MONO;
        ctx.textAlign = 'center';
        ctx.fillText(label, px + CELL / 2, py + CELL - 14);
      }
      drawDoor(fire.ex, fire.ey, '#ff6b59', 'FIRE', fire.x === fire.ex && fire.y === fire.ey);
      drawDoor(water.ex, water.ey, '#4de3ff', 'WATER', water.x === water.ex && water.y === water.ey);
      drawHero(fire, '#ff6b59', 'FIRE', active === 'fire', true);
      drawHero(water, '#4de3ff', 'WATER', active === 'water', false);
      if (banner > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, banner * 1.6);
        fillRR(ctx, W / 2 - 190, 270, 380, 94, 18, 'rgba(8, 12, 22, 0.88)');
        strokeRR(ctx, W / 2 - 190, 270, 380, 94, 18, 'rgba(212, 255, 63, 0.55)', 3);
        ctx.fillStyle = '#d4ff3f';
        ctx.font = '800 26px ' + DISPLAY;
        ctx.textAlign = 'center';
        ctx.fillText('ROOM ' + roomIndex + ' CLEAR!', W / 2, 316);
        ctx.fillStyle = 'rgba(255,255,255,.7)';
        ctx.font = '600 13px ' + MONO;
        ctx.fillText('Next: Room ' + (roomIndex + 1) + ' — ' + room.name.toUpperCase(), W / 2, 342);
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.font = '600 12.5px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('Arrows / WASD / D-pad / swipe move  ·  Space or Switch swaps heroes  ·  collect gems for bonus points', W / 2, 626);
      ctx.textAlign = 'left';
    }

    let swipeStart = null;
    function onCanvasDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      const p = canvasPoint(canvas, e);
      swipeStart = { x: p.x, y: p.y, id: e.pointerId };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    function onCanvasUp(e) {
      if (!swipeStart) return;
      const p = canvasPoint(canvas, e);
      const dx = p.x - swipeStart.x;
      const dy = p.y - swipeStart.y;
      swipeStart = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      if (Math.abs(dx) > Math.abs(dy)) tryMove(dx > 0 ? 1 : -1, 0);
      else tryMove(0, dy > 0 ? 1 : -1);
    }
    function onCanvasCancel() { swipeStart = null; }
    const keys = bindKeys({
      keys: ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', ' ', 'q'],
      onDown: function (k, e, already) {
        if (already) return;
        if (k === 'arrowleft' || k === 'a') tryMove(-1, 0);
        else if (k === 'arrowright' || k === 'd') tryMove(1, 0);
        else if (k === 'arrowup' || k === 'w') tryMove(0, -1);
        else if (k === 'arrowdown' || k === 's') tryMove(0, 1);
        else if (k === ' ' || k === 'q') toggleHero();
      }
    });
    function onSwitchClick() { toggleHero(); canvas.focus({ preventScroll: true }); }
    function onResetClick() { reset(); canvas.focus({ preventScroll: true }); }
    function onDirClick(e) {
      const dir = e.currentTarget.getAttribute('data-dir');
      if (dir === 'up') tryMove(0, -1);
      else if (dir === 'down') tryMove(0, 1);
      else if (dir === 'left') tryMove(-1, 0);
      else if (dir === 'right') tryMove(1, 0);
      canvas.focus({ preventScroll: true });
    }
    canvas.addEventListener('pointerdown', onCanvasDown);
    canvas.addEventListener('pointerup', onCanvasUp);
    canvas.addEventListener('pointercancel', onCanvasCancel);
    switchBtn.addEventListener('click', onSwitchClick);
    resetBtn.addEventListener('click', onResetClick);
    for (let i = 0; i < dirBtns.length; i += 1) dirBtns[i].addEventListener('click', onDirClick);
    const stopLoop = startLoop(function (dt) {
      clock += dt;
      if (banner > 0) banner = Math.max(0, banner - dt);
      draw();
    });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onCanvasDown);
      canvas.removeEventListener('pointerup', onCanvasUp);
      canvas.removeEventListener('pointercancel', onCanvasCancel);
      switchBtn.removeEventListener('click', onSwitchClick);
      resetBtn.removeEventListener('click', onResetClick);
      for (let i = 0; i < dirBtns.length; i += 1) dirBtns[i].removeEventListener('click', onDirClick);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Block Burst — original 8x8 block-fit puzzle
     ========================================================================== */

  register('blockburst', function (root, api) {
    const made = makeCanvas(root, 'Block Burst. Pick one of three block shapes from the tray, then click a cell on the 8 by 8 board to place it and clear full rows or columns.');
    const canvas = made.canvas;
    const ctx = made.ctx;
    const N = 8;
    const CELL = 52;
    const BX = (W - N * CELL) / 2;
    const BY = 86;
    const COLORS = ['#4de3ff', '#d4ff3f', '#ff6b8a', '#ffcf5c', '#b58cff', '#8dff6a'];
    const SHAPES = [
      [[0, 0]],
      [[0, 0], [1, 0]],
      [[0, 0], [0, 1]],
      [[0, 0], [1, 0], [2, 0]],
      [[0, 0], [0, 1], [0, 2]],
      [[0, 0], [1, 0], [0, 1], [1, 1]],
      [[0, 0], [0, 1], [1, 1]],
      [[1, 0], [0, 1], [1, 1]],
      [[0, 0], [1, 0], [2, 0], [1, 1]],
      [[0, 0], [1, 0], [2, 0], [0, 1]],
      [[0, 0], [1, 0], [1, 1], [2, 1]],
      [[0, 0], [0, 1], [0, 2], [1, 2]],
      [[1, 0], [1, 1], [1, 2], [0, 2]]
    ];
    let board = [];
    let hand = [];
    let selected = 0;
    let score = 0;
    let best = Number.isFinite(api.best) ? api.best : 0;
    let particles = [];
    let over = false;
    let clock = 0;
    let notice = '';
    let noticeTimer = 0;
    let hover = null;
    let cursor = { col: 3, row: 3 };
    let clearFx = [];
    let streak = 0;

    function emptyBoard() {
      board = [];
      for (let i = 0; i < N * N; i += 1) board.push(null);
    }

    function makePiece() {
      const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
      return {
        shape: shape,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        used: false
      };
    }

    function newHand() {
      hand = [makePiece(), makePiece(), makePiece()];
      selected = 0;
    }

    function reset() {
      clearOverlay(root);
      emptyBoard();
      newHand();
      score = 0;
      particles = [];
      over = false;
      clock = 0;
      notice = '';
      noticeTimer = 0;
      hover = null;
      cursor = { col: 3, row: 3 };
      clearFx = [];
      streak = 0;
    }

    function finish() {
      over = true;
      api.submitScore(score);
      showOverlay(root, {
        title: 'No moves left!',
        text: 'You scored ' + score + ' points. Plan around full rows and columns to keep the board open.',
        button: 'Play again',
        onButton: reset
      });
    }

    function fits(piece, col, row) {
      for (let i = 0; i < piece.shape.length; i += 1) {
        const x = col + piece.shape[i][0];
        const y = row + piece.shape[i][1];
        if (x < 0 || x >= N || y < 0 || y >= N) return false;
        if (board[y * N + x]) return false;
      }
      return true;
    }

    function anyFit(piece) {
      for (let y = 0; y < N; y += 1) {
        for (let x = 0; x < N; x += 1) {
          if (fits(piece, x, y)) return true;
        }
      }
      return false;
    }

    function checkGameOver() {
      for (let i = 0; i < hand.length; i += 1) {
        if (!hand[i].used && anyFit(hand[i])) return false;
      }
      finish();
      return true;
    }

    function addScore(points) {
      score += points;
      if (score > best) { best = score; api.submitScore(score); }
    }

    function placeAt(col, row) {
      if (over) return;
      let piece = hand[selected];
      if (!piece || piece.used) {
        piece = null;
        for (let i = 0; i < hand.length; i += 1) {
          if (!hand[i].used) { selected = i; piece = hand[i]; break; }
        }
      }
      if (!piece) return;
      if (!fits(piece, col, row)) {
        notice = 'Does not fit there';
        noticeTimer = 0.9;
        return;
      }
      for (let i = 0; i < piece.shape.length; i += 1) {
        const x = col + piece.shape[i][0];
        const y = row + piece.shape[i][1];
        board[y * N + x] = piece.color;
      }
      addScore(piece.shape.length);
      piece.used = true;
      const fullRows = [];
      const fullCols = [];
      for (let y = 0; y < N; y += 1) {
        let full = true;
        for (let x = 0; x < N; x += 1) if (!board[y * N + x]) { full = false; break; }
        if (full) fullRows.push(y);
      }
      for (let x = 0; x < N; x += 1) {
        let full = true;
        for (let y = 0; y < N; y += 1) if (!board[y * N + x]) { full = false; break; }
        if (full) fullCols.push(x);
      }
      if (fullRows.length || fullCols.length) {
        const cleared = {};
        const lineCount = fullRows.length + fullCols.length;
        streak += 1;
        for (let r = 0; r < fullRows.length; r += 1) {
          for (let x = 0; x < N; x += 1) {
            const idx = fullRows[r] * N + x;
            cleared[idx] = true;
            clearFx.push({ x: BX + (x + 0.5) * CELL, y: BY + (fullRows[r] + 0.5) * CELL, color: board[idx] || '#fff', life: 0.36 });
            burst(particles, BX + (x + 0.5) * CELL, BY + (fullRows[r] + 0.5) * CELL, board[idx] || '#fff', 4, 110);
          }
        }
        for (let c = 0; c < fullCols.length; c += 1) {
          for (let y = 0; y < N; y += 1) {
            const idx = y * N + fullCols[c];
            if (!cleared[idx]) {
              clearFx.push({ x: BX + (fullCols[c] + 0.5) * CELL, y: BY + (y + 0.5) * CELL, color: board[idx] || '#fff', life: 0.36 });
              burst(particles, BX + (fullCols[c] + 0.5) * CELL, BY + (y + 0.5) * CELL, board[idx] || '#fff', 4, 110);
            }
            cleared[idx] = true;
          }
        }
        const keys = Object.keys(cleared);
        for (let k = 0; k < keys.length; k += 1) board[Number(keys[k])] = null;
        const gained = keys.length * 4 + (lineCount - 1) * 15 + Math.min(30, (streak - 1) * 10);
        addScore(gained);
        notice = 'Line clear' + (lineCount > 1 ? ' x' + lineCount : '') + (streak > 1 ? ' streak ' + streak : '') + '! +' + gained;
        noticeTimer = 1.25;
      } else {
        streak = 0;
      }
      let anyUnused = false;
      for (let i = 0; i < hand.length; i += 1) if (!hand[i].used) anyUnused = true;
      if (!anyUnused) newHand();
      else if (hand[selected].used) {
        for (let i = 0; i < hand.length; i += 1) if (!hand[i].used) { selected = i; break; }
      }
      checkGameOver();
    }

    function selectSlot(idx) {
      if (over) return;
      if (idx < 0 || idx > 2 || !hand[idx] || hand[idx].used) return;
      selected = idx;
    }

    function drawPiecePreview(piece, cx, cy, cell, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha === undefined ? 1 : alpha;
      let maxX = 0;
      let maxY = 0;
      for (let i = 0; i < piece.shape.length; i += 1) {
        maxX = Math.max(maxX, piece.shape[i][0]);
        maxY = Math.max(maxY, piece.shape[i][1]);
      }
      const ox = cx - ((maxX + 1) * cell) / 2;
      const oy = cy - ((maxY + 1) * cell) / 2;
      for (let i = 0; i < piece.shape.length; i += 1) {
        const px = ox + piece.shape[i][0] * cell;
        const py = oy + piece.shape[i][1] * cell;
        fillRR(ctx, px + 1, py + 1, cell - 2, cell - 2, Math.max(3, cell * 0.2), piece.color);
        fillRR(ctx, px + 4, py + 4, cell - 8, Math.max(3, cell * 0.2), 3, 'rgba(255,255,255,.3)');
      }
      ctx.restore();
    }

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0b1020');
      bg.addColorStop(0.55, '#151b34');
      bg.addColorStop(1, '#090d18');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      fillRR(ctx, BX - 12, BY - 12, N * CELL + 24, N * CELL + 24, 20, '#0b0f1d');
      strokeRR(ctx, BX - 12, BY - 12, N * CELL + 24, N * CELL + 24, 20, 'rgba(77, 227, 255, .35)', 3);
      for (let y = 0; y < N; y += 1) {
        for (let x = 0; x < N; x += 1) {
          const px = BX + x * CELL;
          const py = BY + y * CELL;
          fillRR(ctx, px + 2, py + 2, CELL - 4, CELL - 4, 8, (x + y) % 2 === 0 ? '#141b30' : '#11172a');
          const val = board[y * N + x];
          if (val) {
            fillRR(ctx, px + 3, py + 3, CELL - 6, CELL - 6, 9, val);
            fillRR(ctx, px + 8, py + 8, CELL - 16, 9, 4, 'rgba(255,255,255,.34)');
          }
        }
      }
      const activePiece = hand[selected] && !hand[selected].used ? hand[selected] : null;
      if (activePiece) {
        const anchor = hover || cursor;
        const ok = fits(activePiece, anchor.col, anchor.row);
        const ghostCol = ok ? activePiece.color : '#ff5f6d';
        for (let i = 0; i < activePiece.shape.length; i += 1) {
          const gx = anchor.col + activePiece.shape[i][0];
          const gy = anchor.row + activePiece.shape[i][1];
          if (gx < 0 || gx >= N || gy < 0 || gy >= N) continue;
          const px = BX + gx * CELL;
          const py = BY + gy * CELL;
          ctx.save();
          ctx.globalAlpha = ok ? 0.5 : 0.28;
          fillRR(ctx, px + 4, py + 4, CELL - 8, CELL - 8, 8, ghostCol);
          ctx.restore();
          strokeRR(ctx, px + 4, py + 4, CELL - 8, CELL - 8, 8, ok ? 'rgba(255,255,255,.65)' : 'rgba(255,95,109,.8)', 2);
        }
        const ax = BX + anchor.col * CELL;
        const ay = BY + anchor.row * CELL;
        ctx.save();
        ctx.strokeStyle = ok ? '#fff7c2' : '#ff5f6d';
        ctx.lineWidth = 3;
        ctx.strokeRect(ax + 3, ay + 3, CELL - 6, CELL - 6);
        ctx.fillStyle = ok ? '#fff7c2' : '#ff5f6d';
        ctx.beginPath();
        ctx.arc(ax + 12, ay + 12, 3.5, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      for (let i = 0; i < clearFx.length; i += 1) {
        const f = clearFx[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0, f.life / 0.36);
        fillRR(ctx, f.x - CELL / 2 + 2, f.y - CELL / 2 + 2, CELL - 4, CELL - 4, 8, f.color);
        fillRR(ctx, f.x - CELL / 2 + 6, f.y - CELL / 2 + 6, CELL - 12, 8, 4, 'rgba(255,255,255,.7)');
        ctx.restore();
      }
      const slotCenters = [292, 480, 668];
      for (let i = 0; i < 3; i += 1) {
        const cx = slotCenters[i];
        const isSel = i === selected && hand[i] && !hand[i].used;
        fillRR(ctx, cx - 76, 532, 152, 76, 14, isSel ? 'rgba(212, 255, 63, .14)' : 'rgba(255,255,255,.035)');
        strokeRR(ctx, cx - 76, 532, 152, 76, 14, isSel ? '#d4ff3f' : 'rgba(255,255,255,.12)', isSel ? 3 : 2);
        if (hand[i]) drawPiecePreview(hand[i], cx, 570, 17, hand[i].used ? 0.2 : (isSel ? 1 : 0.72));
        ctx.fillStyle = isSel ? '#d4ff3f' : 'rgba(255,255,255,.45)';
        ctx.font = '700 11px ' + MONO;
        ctx.textAlign = 'center';
        ctx.fillText(String(i + 1), cx - 64, 552);
      }
      drawParticles(ctx, particles);
      drawStat(ctx, 22, 12, 'SCORE', score, false);
      drawStat(ctx, W - 178, 12, 'BEST', best, true);
      ctx.textAlign = 'center';
      if (noticeTimer > 0) {
        ctx.globalAlpha = Math.min(1, noticeTimer * 1.8);
        ctx.fillStyle = '#fff7c2';
        ctx.font = '800 18px ' + DISPLAY;
        ctx.fillText(notice, W / 2, 48);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 13px ' + MONO;
      ctx.fillText('Click / tap or arrows + Enter to place  ·  1 / 2 / 3 pick a shape  ·  fill rows or columns to clear', W / 2, 626);
      ctx.textAlign = 'left';
    }

    function update(dt) {
      clock += dt;
      updateParticles(particles, dt, 180);
      if (noticeTimer > 0) noticeTimer = Math.max(0, noticeTimer - dt);
      for (let i = clearFx.length - 1; i >= 0; i -= 1) {
        clearFx[i].life -= dt;
        if (clearFx[i].life <= 0) clearFx.splice(i, 1);
      }
    }

    function boardCellAt(p) {
      if (p.x < BX || p.x >= BX + N * CELL || p.y < BY || p.y >= BY + N * CELL) return null;
      return { col: Math.floor((p.x - BX) / CELL), row: Math.floor((p.y - BY) / CELL) };
    }
    function onPointerDown(e) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      const p = canvasPoint(canvas, e);
      if (p.y > 520) {
        if (p.x < 386) selectSlot(0);
        else if (p.x < 574) selectSlot(1);
        else selectSlot(2);
        return;
      }
      const cell = boardCellAt(p);
      if (cell) {
        cursor = cell;
        placeAt(cell.col, cell.row);
      }
    }
    function onPointerMove(e) {
      const p = canvasPoint(canvas, e);
      hover = boardCellAt(p);
    }
    function onPointerLeave() { hover = null; }
    function onPointerCancel() { hover = null; }
    const keys = bindKeys({
      keys: ['1', '2', '3', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', ' ', 'enter'],
      onDown: function (k, e, already) {
        if (already) return;
        if (k >= '1' && k <= '3') { selectSlot(Number(k) - 1); return; }
        if (k === 'arrowleft' || k === 'a') cursor = { col: Math.max(0, cursor.col - 1), row: cursor.row };
        else if (k === 'arrowright' || k === 'd') cursor = { col: Math.min(N - 1, cursor.col + 1), row: cursor.row };
        else if (k === 'arrowup' || k === 'w') cursor = { col: cursor.col, row: Math.max(0, cursor.row - 1) };
        else if (k === 'arrowdown' || k === 's') cursor = { col: cursor.col, row: Math.min(N - 1, cursor.row + 1) };
        else if (k === ' ' || k === 'enter') { placeAt(cursor.col, cursor.row); return; }
        hover = null;
      }
    });
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('pointercancel', onPointerCancel);
    const stopLoop = startLoop(function (dt) { update(dt); draw(); });
    reset();

    return function destroy() {
      stopLoop();
      keys.destroy();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      clearOverlay(root);
    };
  });

  /* ==========================================================================
     Eaglercraft launcher (official external integration)
     ========================================================================== */

  register('eaglercraft', function (root) {
    const wrap = domGame(root);
    wrap.innerHTML =
      '<div class="eg">' +
        '<div class="eg-bar">' +
          '<span class="eg-badge">Real EaglercraftX 1.8.8 · self-hosted</span>' +
          '<div class="eg-tools">' +
            '<a class="eg-tool eg-fallback" href="#play/voxel">Voxel fallback</a>' +
            '<button class="eg-tool eg-reload" type="button">Reload client</button>' +
            '<a class="eg-tool" data-open="full" href="eaglercraft/eaglercraft-1.8.8.html" target="_blank" rel="noopener noreferrer">Open full tab <span aria-hidden="true">↗</span></a>' +
          '</div>' +
        '</div>' +
        '<div class="eg-stage">' +
          '<span class="eg-load" role="status" aria-live="polite">Loading EaglercraftX 1.8.8…</span>' +
          '<iframe class="eg-frame" src="eaglercraft/eaglercraft-1.8.8.html" title="EaglercraftX 1.8.8 playable offline in your browser" allow="autoplay; fullscreen; gamepad; pointer-lock"></iframe>' +
        '</div>' +
        '<p class="eg-lede eg-note">The real EaglercraftX 1.8.8 offline build now runs right here from a copy bundled with Offgrid Arcade, so it still launches when eaglercraft.com is blocked. Wait for the short boot screen, then click inside the game to capture your mouse. If anything stalls, use <strong>Open full tab</strong> or the Voxel fallback below.</p>' +
        '<div class="eg-actions">' +
          '<a class="eg-btn eg-primary" data-launch="offline" href="#play/voxel">Play Offline Voxel Craft 3D (fallback)</a>' +
          '<a class="eg-btn" data-launch="latest" href="https://eaglercraft.com/play?launch=1" target="_blank" rel="noopener noreferrer">Official site 26.4 <span aria-hidden="true">↗</span></a>' +
          '<a class="eg-btn" data-launch="legacy" href="https://eaglercraft.com/play?version=1.8.8" target="_blank" rel="noopener noreferrer">Official 1.8.8</a>' +
          '<a class="eg-btn" data-launch="servers" href="https://eaglercraft.com/servers" target="_blank" rel="noopener noreferrer">Official server list</a>' +
        '</div>' +
        '<details class="eg-more">' +
          '<summary>About this bundled client &amp; fallback</summary>' +
          '<ul class="eg-notes">' +
            '<li><strong>Real client, bundled copy:</strong> <code>eaglercraft-1.8.8.html</code> is the official offline download from eaglercraft.com/downloads, kept unmodified (see <code>eaglercraft/NOTICE.txt</code>). It is third-party software, not original Offgrid Arcade code.</li>' +
            '<li><strong>Works without eaglercraft.com:</strong> the embedded client loads from this same site, so blocking the official domain does not stop singleplayer. It needs a WebGL-capable browser and is not affiliated with Mojang or Microsoft.</li>' +
            '<li><strong>Official links are optional:</strong> the three eaglercraft.com anchors open the independent third-party site in a new tab only when clicked; Voxel Craft 3D remains our original offline fallback.</li>' +
          '</ul>' +
        '</details>' +
      '</div>';
    const frame = wrap.querySelector('.eg-frame');
    const stage = wrap.querySelector('.eg-stage');
    const loadMsg = wrap.querySelector('.eg-load');
    const reloadBtn = wrap.querySelector('.eg-reload');
    let loadTimer = 0;
    let slowPoll = 0;
    let loaded = false;
    let frameWin = null;
    const FRAME_SRC = frame ? frame.getAttribute('src') : '';
    function clearSlowPoll() {
      if (slowPoll) {
        clearInterval(slowPoll);
        slowPoll = 0;
      }
    }
    function hasFrameCanvas() {
      try {
        return Boolean(frame && frame.contentDocument && frame.contentDocument.querySelector('canvas'));
      } catch (err) {
        return true;
      }
    }
    function armLoadTimer(delay, message) {
      clearTimeout(loadTimer);
      clearSlowPoll();
      loadTimer = setTimeout(function () {
        if (loaded && hasFrameCanvas()) return;
        if (stage) stage.classList.add('is-slow');
        if (loadMsg) {
          loadMsg.textContent = message;
          loadMsg.setAttribute('aria-hidden', 'false');
        }
        if (loaded) {
          slowPoll = setInterval(function () {
            if (!loaded || !hasFrameCanvas()) return;
            clearSlowPoll();
            if (stage) stage.classList.remove('is-slow');
          }, 1200);
        }
      }, delay);
    }
    function setLoading() {
      loaded = false;
      clearSlowPoll();
      if (stage) {
        stage.classList.remove('is-ready');
        stage.classList.remove('is-error');
        stage.classList.remove('is-slow');
      }
      if (loadMsg) {
        loadMsg.textContent = 'Loading EaglercraftX 1.8.8…';
        loadMsg.setAttribute('aria-hidden', 'false');
      }
      armLoadTimer(18000, 'Still loading the 34 MB client… If it does not appear, use Open full tab or the Voxel fallback below.');
    }
    function onFrameKey(e) {
      if (e && e.key === 'Escape') {
        try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } catch (err) { /* ignore */ }
      }
    }
    function detachFrameKeys() {
      if (!frameWin) return;
      try { frameWin.removeEventListener('keydown', onFrameKey); } catch (err) { /* ignore */ }
      frameWin = null;
    }
    function attachFrameKeys() {
      detachFrameKeys();
      try {
        if (frame && frame.contentWindow) {
          frameWin = frame.contentWindow;
          frameWin.addEventListener('keydown', onFrameKey);
        }
      } catch (err) {
        frameWin = null;
      }
    }
    function onFrameLoad() {
      loaded = true;
      clearTimeout(loadTimer);
      clearSlowPoll();
      if (stage) {
        stage.classList.remove('is-error');
        stage.classList.remove('is-slow');
        stage.classList.add('is-ready');
      }
      if (loadMsg) loadMsg.setAttribute('aria-hidden', 'true');
      attachFrameKeys();
      armLoadTimer(15000, 'Still booting? Use Open full tab or the Voxel fallback below.');
    }
    function onFrameError() {
      loaded = true;
      clearTimeout(loadTimer);
      clearSlowPoll();
      detachFrameKeys();
      if (stage) {
        stage.classList.remove('is-ready');
        stage.classList.remove('is-slow');
        stage.classList.add('is-error');
      }
      if (loadMsg) {
        loadMsg.textContent = 'Eaglercraft could not load here. Use Open full tab or the Voxel fallback below.';
        loadMsg.setAttribute('aria-hidden', 'false');
      }
    }
    function onReload() {
      if (!frame) return;
      detachFrameKeys();
      setLoading();
      try {
        if (frame.contentWindow) frame.contentWindow.location.reload();
        else frame.src = FRAME_SRC;
      } catch (err) {
        frame.src = FRAME_SRC;
      }
    }
    if (frame) {
      frame.addEventListener('load', onFrameLoad);
      frame.addEventListener('error', onFrameError);
    }
    if (reloadBtn) reloadBtn.addEventListener('click', onReload);
    setLoading();
    return function destroy() {
      clearTimeout(loadTimer);
      clearSlowPoll();
      detachFrameKeys();
      if (frame) {
        frame.removeEventListener('load', onFrameLoad);
        frame.removeEventListener('error', onFrameError);
      }
      if (reloadBtn) reloadBtn.removeEventListener('click', onReload);
      clearOverlay(root);
    };
  });

  global.ArcadeGames = Games;
})(typeof window !== 'undefined' ? window : globalThis);
