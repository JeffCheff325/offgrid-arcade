/* Offgrid Arcade — browser smoke test. Driven by tests/run-tests.ps1 through Chrome DevTools Protocol. */
(function (global) {
  'use strict';

  const sleep = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };
  const catalog = global.ArcadeCatalog || [];
  const artifacts = {};

  function $(selector, root) { return (root || document).querySelector(selector); }
  function $$(selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }

  function makeReport() {
    return { total: 0, passed: 0, failed: 0, results: [] };
  }

  function record(report, pass, name, detail) {
    report.total += 1;
    if (pass) report.passed += 1;
    else report.failed += 1;
    report.results.push({ pass: Boolean(pass), name: name, detail: detail === undefined ? '' : String(detail) });
  }

  function key(k, type, target) {
    const t = target || document.activeElement || document.body;
    const ev = new KeyboardEvent(type || 'keydown', { key: k, bubbles: true, cancelable: true });
    t.dispatchEvent(ev);
    return ev;
  }

  function press(k) {
    key(k, 'keydown');
    key(k, 'keyup');
  }

  function pointer(canvas, type, fx, fy) {
    const r = canvas.getBoundingClientRect();
    const ev = new PointerEvent(type, {
      bubbles: true, cancelable: true,
      clientX: r.left + r.width * fx, clientY: r.top + r.height * fy,
      pointerId: 1, pointerType: 'mouse', isPrimary: true
    });
    canvas.dispatchEvent(ev);
  }

  function cards() { return $$('#game-grid .game-card'); }
  function cardTitles() { return cards().map(function (c) { return $('.card-title', c).textContent; }); }

  function setSearch(value) {
    const input = $('#game-search');
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function clickFilter(id) {
    const btn = $('#filters [data-filter="' + id + '"]');
    if (!btn) throw new Error('Missing filter ' + id);
    btn.click();
  }

  function openCard(id) {
    const btn = $('#game-grid [data-play="' + id + '"]');
    if (!btn) throw new Error('Missing card for ' + id);
    btn.click();
  }

  async function closeViaBack() {
    if (!$('#player').hidden) $('#player-back').click();
    await sleep(40);
  }

  async function waitCanvasChange(canvas, before, tries) {
    for (let w = 0; w < (tries || 14); w += 1) {
      await sleep(70);
      if (canvas.toDataURL() !== before) return true;
    }
    return false;
  }

  async function runOffgridE2E() {
    const report = makeReport();
    const canvasOf = function () { return $('#player-stage canvas'); };
    const overlay = function () { return $('#player-stage .game-overlay'); };

    /* ---------- Library, search, filters, favorites ---------- */

    try {
      record(report, catalog.length === 41 && cards().length === 41, 'library: renders all 41 cards (40 original games + Eaglercraft client)', 'cards=' + cards().length);
      record(report, $('#result-count').textContent === '41 of 41 games', 'library: result count starts at 41 of 41', $('#result-count').textContent);
      record(report, $$('#filters .filter-btn').length === 7, 'library: filter chips include All, 5 categories and Favorites', 'chips=' + $$('#filters .filter-btn').length);
      record(report, $$('.game-card .card-art svg').length === 41, 'library: every card has self-contained SVG cover art');

      setSearch('snake'); await sleep(40);
      record(report, cards().length === 1 && cardTitles()[0] === 'Snake', 'search: title match returns Snake', cardTitles().join(', '));
      setSearch('space blaster'); await sleep(40);
      record(report, cards().length === 1 && cardTitles()[0] === 'Star Blaster', 'search: matches tags and multiple words', cardTitles().join(', '));
      setSearch('zzzz'); await sleep(40);
      record(report, cards().length === 0 && !$('#empty-state').hidden && $('#game-grid').hidden, 'search: no-results state appears', $('#empty-title').textContent);
      $('#clear-filters').click(); await sleep(40);
      record(report, cards().length === 41 && $('#game-search').value === '' && $('#empty-state').hidden, 'search: clear button restores all 41 cards');

      key('/', 'keydown', document.body); await sleep(30);
      record(report, document.activeElement === $('#game-search'), 'search: "/" shortcut focuses the search input', document.activeElement && document.activeElement.id);
      $('#game-search').blur();

      clickFilter('Puzzle'); await sleep(40);
      record(report, JSON.stringify(cardTitles()) === JSON.stringify(['2048', 'Block Drop', 'Minesweeper', 'Lights Out', 'Sudoku', 'Elemental Temple', 'Block Burst']), 'filters: Puzzle returns seven games', cardTitles().join(', '));
      record(report, $('#filters [data-filter="Puzzle"]').getAttribute('aria-pressed') === 'true', 'filters: active chip sets aria-pressed');
      clickFilter('favorites'); await sleep(40);
      record(report, cards().length === 0 && $('#empty-title').textContent === 'No favorites yet', 'filters: Favorites empty state', $('#empty-title').textContent);
      clickFilter('all'); await sleep(40);
      record(report, cards().length === 41, 'filters: All restores 41 cards', 'cards=' + cards().length);

      $('.main-nav a[data-nav-cat="Arcade"]').click(); await sleep(70);
      record(report, cards().length === 24 && $('#filters [data-filter="Arcade"]').getAttribute('aria-pressed') === 'true', 'nav: Arcade link filters the library', 'cards=' + cards().length);
      clickFilter('all'); await sleep(40);

      const favBtn = $('.fav-btn[data-fav="snake"]');
      favBtn.click(); await sleep(40);
      const favStore = JSON.parse(localStorage.getItem('offgrid.favorites.v1') || '[]');
      record(report, favBtn.getAttribute('aria-pressed') === 'true' && favStore.indexOf('snake') !== -1, 'favorites: heart saves game to localStorage');
      record(report, $('#filters [data-filter="favorites"] .count').textContent === '1', 'favorites: filter count updates', $('#filters [data-filter="favorites"] .count').textContent);
      clickFilter('favorites'); await sleep(40);
      record(report, cards().length === 1 && cardTitles()[0] === 'Snake', 'favorites: Favorites filter shows the saved game', cardTitles().join(', '));
      clickFilter('all'); await sleep(40);

      $('#random-btn').click(); await sleep(180);
      const randomTitle = $('#player-title').textContent;
      record(report, !$('#player').hidden && catalog.some(function (g) { return g.title === randomTitle; }), 'random: Surprise me opens a valid game', randomTitle);
      await closeViaBack();
      record(report, $('#player').hidden && location.hash === '', 'player: back button closes modal and clears hash', location.hash);

      openCard('snake'); await sleep(160);
      history.back(); await sleep(240);
      record(report, $('#player').hidden && location.hash === '', 'player: browser Back closes the open game', 'hidden=' + $('#player').hidden + ' hash=' + location.hash);

      openCard('pong'); await sleep(180);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(70);
      record(report, $('#player').hidden && !document.body.classList.contains('player-open'), 'player: Escape closes the modal');

      location.hash = '#play/not-a-game'; await sleep(80);
      record(report, $('#player').hidden && cards().length === 41, 'hash: invalid deep link is ignored');
      location.hash = '#play/tictactoe'; await sleep(200);
      record(report, !$('#player').hidden && $('#player-title').textContent === 'Tic-Tac-Toe', 'hash: valid deep link opens the game', $('#player-title').textContent);
      await closeViaBack();

      openCard('pong'); await sleep(160);
      location.hash = '#play/not-a-game'; await sleep(140);
      record(report, $('#player').hidden && !document.body.classList.contains('player-open'), 'hash: unknown deep link while playing closes the old game');
      try { history.replaceState(null, '', location.pathname + location.search); } catch (err) { /* ignore */ }

      openCard('snake'); await sleep(140);
      $('#player-fullscreen').click(); await sleep(320);
      const fsFirst = Boolean(document.fullscreenElement) || $('#player-panel').classList.contains('is-theater');
      record(report, fsFirst, 'fullscreen: button enters fullscreen or theater fallback');
      $('#player-fullscreen').click(); await sleep(320);
      const fsSecond = Boolean(document.fullscreenElement) || $('#player-panel').classList.contains('is-theater');
      record(report, !fsSecond, 'fullscreen: second click exits fullscreen');
      await closeViaBack();
      record(report, $('#player').hidden, 'player: closes cleanly after fullscreen toggle');
    } catch (err) {
      record(report, false, 'library: unexpected exception', String(err && err.stack || err));
      if (!$('#player').hidden) await closeViaBack();
    }

    /* ---------- Each game in turn ---------- */

    for (let gi = 0; gi < catalog.length; gi += 1) {
      const game = catalog[gi];
      const id = game.id;
      try {
        openCard(id);
        await sleep(160);
        const root = $('#player-stage .game-root');
        const opened = !$('#player').hidden && $('#player-title').textContent === game.title && Boolean(root) && !$('.game-load-error');
        record(report, opened, id + ': opens in the player', $('#player-title').textContent);
        if (!opened) throw new Error('game did not open cleanly');

        if (id === 'eaglercraft') {
          const eg = $('#player-stage .eg');
          const frame = $('#player-stage .eg-frame');
          const full = $('#player-stage a[href="eaglercraft/eaglercraft-1.8.8.html"]');
          const reload = $('#player-stage .eg-reload');
          const links = $$('#player-stage .eg-actions a.eg-btn');
          const offline = $('#player-stage .eg-actions a.eg-btn[href="#play/voxel"]');
          const external = links.filter(function (a) { return (a.getAttribute('href') || '').indexOf('https://eaglercraft.com/') === 0; });
          const hrefsOk = external.length === 3 && external.every(function (a) {
            return a.getAttribute('target') === '_blank' && (a.getAttribute('rel') || '').indexOf('noopener') !== -1 && (a.getAttribute('rel') || '').indexOf('noreferrer') !== -1;
          });
          const frameSrc = frame ? frame.getAttribute('src') : '';
          const fullRel = full ? (full.getAttribute('rel') || '') : '';
          record(report, Boolean(eg) && Boolean(frame) && frameSrc === 'eaglercraft/eaglercraft-1.8.8.html' && Boolean(full) && full.getAttribute('target') === '_blank' && fullRel.indexOf('noopener') !== -1 && fullRel.indexOf('noreferrer') !== -1, 'eaglercraft: real bundled 1.8.8 client mounts in a same-origin iframe with a safe full-tab link', 'src=' + frameSrc);
          record(report, Boolean(offline) && external.length === 3 && hrefsOk, 'eaglercraft: Voxel fallback plus three safe official links opening in a new tab', 'external=' + external.length);
          record(report, frameSrc.indexOf('http') !== 0 && $('#player-stage [data-role="status"]') === null && !overlay() && $('#player-stage .eg-notes').textContent.indexOf('NOTICE.txt') !== -1, 'eaglercraft: embedded client stays local with attribution and no error overlay');
          const egStage = $('#player-stage .eg-stage');
          const egLoad = $('#player-stage .eg-load');
          record(report, Boolean(egLoad) && egLoad.getAttribute('role') === 'status' && egLoad.getAttribute('aria-live') === 'polite' && egLoad.textContent.indexOf('Loading EaglercraftX 1.8.8') !== -1, 'eaglercraft: boot status note is announced politely while the client loads', egLoad ? egLoad.textContent : 'missing');
          if (frame && egStage && egLoad) {
            frame.dispatchEvent(new Event('error')); await sleep(30);
            record(report, egStage.classList.contains('is-error') && egLoad.textContent.indexOf('could not load') !== -1, 'eaglercraft: iframe error shows a clear fallback message', egLoad.textContent);
          }
          if (reload) {
            reload.click(); await sleep(80);
            const frameAfter = $('#player-stage .eg-frame');
            record(report, Boolean(frameAfter) && frameAfter.getAttribute('src') === 'eaglercraft/eaglercraft-1.8.8.html' && !overlay() && Boolean(egStage) && !egStage.classList.contains('is-error'), 'eaglercraft: Reload client keeps the local embed mounted and clears any error state');
          }
          record(report, Boolean($('.hero-cta a[href="#play/eaglercraft"]')), 'eaglercraft: hero shortcut opens the real Eaglercraft client');
          if (offline) {
            offline.click(); await sleep(240);
            record(report, $('#player-title').textContent === 'Voxel Craft 3D' && Boolean($('#player-stage .vx')) && !overlay(), 'eaglercraft: fallback button opens Voxel Craft 3D in the same tab', $('#player-title').textContent);
          }
        } else if (id === 'merge2048') {
          const before = $('#player-stage .g2048-board').textContent;
          const dirs = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'];
          for (let i = 0; i < dirs.length; i += 1) { press(dirs[i]); await sleep(35); }
          const after = $('#player-stage .g2048-board').textContent;
          record(report, after !== before, 'merge2048: arrow keys slide tiles');
          const filled = $$('#player-stage .g2048-cell').filter(function (c) { return c.dataset.v !== '0'; }).length;
          record(report, $$('#player-stage .g2048-cell').length === 16 && filled >= 2, 'merge2048: board has 16 cells and at least two tiles', 'filled=' + filled);
          const boardEl = $('#player-stage .g2048-board');
          pointer(boardEl, 'pointerdown', 0.5, 0.5);
          pointer(boardEl, 'pointerup', 0.78, 0.5); await sleep(40);
          pointer(boardEl, 'pointerdown', 0.5, 0.5);
          pointer(boardEl, 'pointerup', 0.5, 0.22); await sleep(40);
          pointer(boardEl, 'pointerdown', 0.5, 0.5);
          pointer(boardEl, 'pointercancel', 0.5, 0.5);
          const swipeTiles = $$('#player-stage .g2048-cell').filter(function (c) { return c.dataset.v !== '0'; }).length;
          record(report, swipeTiles >= 2, 'merge2048: swipe gestures keep a valid board', 'filled=' + swipeTiles);
        } else if (id === 'snake') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          press('ArrowUp'); await sleep(220);
          press('ArrowLeft'); await sleep(180);
          record(report, canvas.toDataURL() !== before, 'snake: board animates after steering');
          record(report, !overlay(), 'snake: still alive after early steering', overlay() ? overlay().textContent : '');
          pointer(canvas, 'pointerdown', 0.5, 0.5);
          pointer(canvas, 'pointerup', 0.5, 0.28); await sleep(40);
          pointer(canvas, 'pointerdown', 0.5, 0.5);
          pointer(canvas, 'pointercancel', 0.5, 0.5);
          let snakeWait = 0;
          while (!overlay() && snakeWait < 6000) { await sleep(100); snakeWait += 100; }
          const snakeOver = overlay();
          record(report, Boolean(snakeOver), 'snake: running into a wall shows the Game over overlay', snakeOver ? snakeOver.querySelector('h3').textContent : 'timeout');
          if (snakeOver) {
            const btn = snakeOver.querySelector('button');
            if (btn) { btn.click(); await sleep(70); record(report, !overlay(), 'snake: Play again restarts the run'); }
          }
        } else if (id === 'breakout') {
          const canvas = canvasOf();
          pointer(canvas, 'pointermove', 0.3, 0.9); await sleep(60);
          const before = canvas.toDataURL();
          press(' '); await sleep(520);
          record(report, canvas.toDataURL() !== before, 'breakout: Space launches and animates the ball');
          record(report, !overlay(), 'breakout: round is still live after launch');
          key('ArrowLeft', 'keydown'); await sleep(90); key('ArrowLeft', 'keyup');
          key('ArrowRight', 'keydown'); await sleep(90); key('ArrowRight', 'keyup');
          await sleep(1700);
          record(report, !overlay(), 'breakout: rally continues after hitting bricks', overlay() ? overlay().textContent : '');
        } else if (id === 'flappy') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          press(' '); await sleep(140);
          press(' '); await sleep(140);
          press(' '); await sleep(140);
          record(report, canvas.toDataURL() !== before, 'flappy: flapping starts and animates the scene');
          record(report, !overlay(), 'flappy: bird stays alive through opening flaps', overlay() ? overlay().textContent : '');
          let flappyWait = 0;
          while (!overlay() && flappyWait < 6000) { await sleep(100); flappyWait += 100; }
          const flappyOver = overlay();
          record(report, Boolean(flappyOver), 'flappy: falling to the ground ends the run', flappyOver ? flappyOver.querySelector('h3').textContent : 'timeout');
          if (flappyOver) {
            const btn = flappyOver.querySelector('button');
            if (btn) { btn.click(); await sleep(70); record(report, !overlay(), 'flappy: Try again restarts the flight'); }
          }
        } else if (id === 'skyhop') {
          const canvas = canvasOf();
          await sleep(360);
          const before = canvas.toDataURL();
          key('ArrowRight', 'keydown'); await sleep(90); key('ArrowRight', 'keyup');
          key('ArrowLeft', 'keydown'); await sleep(90); key('ArrowLeft', 'keyup');
          let skyChanged = false;
          for (let w = 0; w < 16 && !skyChanged; w += 1) { await sleep(70); skyChanged = canvas.toDataURL() !== before; }
          record(report, skyChanged, 'skyhop: bounces and responds to steering');
          record(report, !overlay(), 'skyhop: still alive during the opening bounces', overlay() ? overlay().textContent : '');
          const beforePtr = canvas.toDataURL();
          pointer(canvas, 'pointerdown', 0.6, 0.5);
          pointer(canvas, 'pointermove', 0.55, 0.5);
          pointer(canvas, 'pointermove', 0.5, 0.5);
          pointer(canvas, 'pointerup', 0.5, 0.5);
          pointer(canvas, 'pointerleave', 0.5, 0.5);
          pointer(canvas, 'pointercancel', 0.5, 0.5);
          let skyPtrChanged = false;
          for (let w = 0; w < 16 && !skyPtrChanged; w += 1) { await sleep(70); skyPtrChanged = canvas.toDataURL() !== beforePtr; }
          record(report, skyPtrChanged, 'skyhop: drag steering keeps the climb animating');
        } else if (id === 'blockdrop') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          const touchBefore = canvas.toDataURL();
          pointer(canvas, 'pointerdown', 0.5, 0.32);
          pointer(canvas, 'pointermove', 0.5, 0.55);
          pointer(canvas, 'pointermove', 0.5, 0.82);
          pointer(canvas, 'pointerup', 0.5, 0.82);
          const touchDropped = await waitCanvasChange(canvas, touchBefore, 10);
          const touchBest = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
          record(report, touchDropped && typeof touchBest.blockdrop === 'number' && touchBest.blockdrop > 0, 'blockdrop: swipe down hard-drops the piece on touch', 'saved=' + touchBest.blockdrop);
          press(' '); await sleep(120);
          press('ArrowLeft'); await sleep(60);
          press('ArrowUp'); await sleep(60);
          press('ArrowDown'); await sleep(100);
          record(report, canvas.toDataURL() !== before, 'blockdrop: hard drop, rotate and shift update the board');
          const stored = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
          record(report, typeof stored.blockdrop === 'number' && stored.blockdrop > 0, 'blockdrop: hard drop saves a best score', 'saved=' + stored.blockdrop);
          record(report, $('#player-best').textContent !== '—', 'blockdrop: best score appears in the player footer', $('#player-best').textContent);
          for (let d = 0; d < 45 && !overlay(); d += 1) { press(' '); await sleep(30); }
          const bdOver = overlay();
          if (bdOver) {
            const btn = bdOver.querySelector('button');
            if (btn) { btn.click(); await sleep(80); record(report, !overlay(), 'blockdrop: stacked-out overlay restarts cleanly'); }
          }
          const finalBestStore = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
          artifacts.blockdropBest = finalBestStore.blockdrop;
        } else if (id === 'minesweeper') {
          const cells = $$('#player-stage .ms-cell');
          cells[40].click(); await sleep(80);
          record(report, $$('#player-stage .ms-cell.is-revealed').length > 0 && !overlay(), 'minesweeper: first click is safe and reveals cells');
          const flagBtn = $('#player-stage [data-role="flagmode"]');
          flagBtn.click();
          const hiddenCell = $$('#player-stage .ms-cell').filter(function (c) { return !c.classList.contains('is-revealed'); })[0];
          hiddenCell.click(); await sleep(30);
          record(report, Boolean(hiddenCell) && hiddenCell.classList.contains('is-flag') && flagBtn.getAttribute('aria-pressed') === 'true', 'minesweeper: flag mode marks a hidden cell');
          flagBtn.click();
          $('#player-stage [data-role="face"]').click(); await sleep(40);
          record(report, $$('#player-stage .ms-cell.is-revealed').length === 0 && $('#player-stage [data-role="mines"]').textContent === '010', 'minesweeper: face button resets the board');
          const rc = $$('#player-stage .ms-cell')[0];
          rc.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
          await sleep(30);
          record(report, rc.classList.contains('is-flag'), 'minesweeper: right-click plants a flag');
        } else if (id === 'connect4') {
          $$('#player-stage .c4-cell')[3].click(); await sleep(1300);
          record(report, $$('#player-stage .c4-cell[data-p="1"]').length === 1 && $$('#player-stage .c4-cell[data-p="2"]').length === 1, 'connect4: player drop and CPU reply land on the board');
          $('#player-restart').click(); await sleep(180);
          record(report, $$('#player-stage .c4-cell[data-p="1"]').length === 0 && $$('#player-stage .c4-cell[data-p="2"]').length === 0, 'connect4: Restart clears the board');
        } else if (id === 'tictactoe') {
          $$('#player-stage .ttt-cell')[4].click(); await sleep(520);
          record(report, $$('#player-stage .ttt-cell[data-mark="X"]').length === 1 && $$('#player-stage .ttt-cell[data-mark="O"]').length === 1, 'tictactoe: player move gets a CPU reply');
          const empty = $$('#player-stage .ttt-cell').filter(function (c) { return !c.disabled && !c.textContent; })[0];
          if (empty) empty.click();
          await sleep(540);
          record(report, $$('#player-stage .ttt-cell[data-mark="X"]').length === 2 && $$('#player-stage .ttt-cell[data-mark="O"]').length === 2, 'tictactoe: second round of moves completes');
          let tttGuard = 0;
          while (!overlay() && tttGuard < 6) {
            const nextCell = $$('#player-stage .ttt-cell').filter(function (c) { return !c.disabled && !c.textContent; })[0];
            if (!nextCell) break;
            nextCell.click(); await sleep(480);
            tttGuard += 1;
          }
          const tttOver = overlay();
          record(report, Boolean(tttOver), 'tictactoe: a finished game shows the result overlay', tttOver ? tttOver.querySelector('h3').textContent : 'timeout');
          if (tttOver) {
            const btn = tttOver.querySelector('button');
            if (btn) {
              btn.click(); await sleep(70);
              record(report, !overlay() && $$('#player-stage .ttt-cell[data-mark]').length === 0, 'tictactoe: Play again resets the board');
            }
          }
        } else if (id === 'memory') {
          const cardsEls = $$('#player-stage .mem-card');
          const symbols = $$('#player-stage .mem-front').map(function (el) { return el.textContent; });
          const pairIdx = [];
          for (let i = 0; i < symbols.length; i += 1) if (symbols[i] === symbols[0]) pairIdx.push(i);
          cardsEls[pairIdx[0]].click(); await sleep(40);
          cardsEls[pairIdx[1]].click(); await sleep(420);
          record(report, $$('#player-stage .mem-card.is-matched').length === 2 && $('#player-stage [data-role="moves"]').textContent === '1', 'memory: matching pair locks both cards and counts one move', 'matched=' + $$('#player-stage .mem-card.is-matched').length);
          const leftCards = $$('#player-stage .mem-card').filter(function (c) { return !c.classList.contains('is-matched'); });
          const symOf = function (card) { return $('.mem-front', card).textContent; };
          const firstLeft = leftCards[0];
          const otherLeft = leftCards.filter(function (c) { return symOf(c) !== symOf(firstLeft); })[0];
          firstLeft.click(); await sleep(35);
          otherLeft.click(); await sleep(50);
          record(report, $('#player-stage [data-role="moves"]').textContent === '2', 'memory: mismatched pair counts a move');
          let memWait = 0;
          while ($$('#player-stage .mem-card.is-flipped:not(.is-matched)').length > 0 && memWait < 2500) { await sleep(80); memWait += 80; }
          record(report, $$('#player-stage .mem-card.is-flipped:not(.is-matched)').length === 0, 'memory: mismatched pair flips back', 'waited=' + memWait);
          let memGuard = 0;
          while (!overlay() && memGuard < 12) {
            const remaining = $$('#player-stage .mem-card').filter(function (c) { return !c.classList.contains('is-matched'); });
            if (!remaining.length) break;
            const a = remaining[0];
            const b = remaining.filter(function (c) { return c !== a && symOf(c) === symOf(a); })[0];
            if (!b) break;
            a.click(); await sleep(30);
            b.click(); await sleep(45);
            memGuard += 1;
          }
          const memOver = overlay();
          record(report, Boolean(memOver), 'memory: matching every pair shows the win overlay', memOver ? memOver.querySelector('h3').textContent : 'timeout');
          if (memOver) {
            const btn = memOver.querySelector('button');
            if (btn) {
              btn.click(); await sleep(70);
              record(report, !overlay() && $('#player-stage [data-role="moves"]').textContent === '0' && $$('#player-stage .mem-card.is-matched').length === 0, 'memory: Play again deals a fresh board');
            }
          }
        } else if (id === 'blaster') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          pointer(canvas, 'pointermove', 0.25, 0.82); await sleep(700);
          record(report, canvas.toDataURL() !== before, 'blaster: ship moves and auto-fires');
          record(report, !overlay(), 'blaster: alive during the opening seconds');
          key('ArrowLeft', 'keydown'); await sleep(140); key('ArrowLeft', 'keyup');
          pointer(canvas, 'pointerdown', 0.7, 0.85); await sleep(40);
          pointer(canvas, 'pointerup', 0.7, 0.85);
          const beforeLong = canvas.toDataURL();
          await sleep(3200);
          record(report, canvas.toDataURL() !== beforeLong, 'blaster: extended run keeps animating enemies and bullets');
          const blasterOver = overlay();
          if (blasterOver) {
            const btn = blasterOver.querySelector('button');
            if (btn) { btn.click(); await sleep(100); record(report, !overlay(), 'blaster: Fly again restarts after losing the ship'); }
          }
        } else if (id === 'pong') {
          const canvas = canvasOf();
          await sleep(1280);
          const before = canvas.toDataURL();
          pointer(canvas, 'pointermove', 0.5, 0.22); await sleep(360);
          record(report, canvas.toDataURL() !== before, 'pong: serve and paddle movement animate the court');
          record(report, !overlay(), 'pong: no early game end');
          pointer(canvas, 'pointerdown', 0.5, 0.2); await sleep(30);
          key('ArrowUp', 'keydown'); await sleep(70); key('ArrowUp', 'keyup'); await sleep(30);
          key('ArrowDown', 'keydown'); await sleep(70); key('ArrowDown', 'keyup');
          const beforeRally = canvas.toDataURL();
          await sleep(3200);
          record(report, canvas.toDataURL() !== beforeRally && !overlay(), 'pong: rally continues through the first serve cycle', overlay() ? overlay().textContent : '');
        } else if (id === 'dino') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          key(' ', 'keydown'); await sleep(80); key(' ', 'keyup'); await sleep(130);
          key(' ', 'keydown'); await sleep(80); key(' ', 'keyup'); await sleep(90);
          record(report, canvas.toDataURL() !== before, 'dino: jump starts the run and animates');
          record(report, !overlay(), 'dino: still running after two early jumps', overlay() ? overlay().textContent : '');
          let dinoWait = 0;
          while (!overlay() && dinoWait < 18000) { await sleep(120); dinoWait += 120; }
          const dinoOver = overlay();
          record(report, Boolean(dinoOver), 'dino: hitting an obstacle shows the run-over overlay', dinoOver ? dinoOver.querySelector('h3').textContent : 'timeout');
          if (dinoOver) {
            const btn = dinoOver.querySelector('button');
            if (btn) { btn.click(); await sleep(80); record(report, !overlay(), 'dino: Run again restarts the run'); }
          }
        } else if (id === 'lightsout') {
          const cells = $$('#player-stage .lo-cell');
          const litBefore = $('#player-stage [data-role="lit"]').textContent;
          const cell = cells[12];
          const wasOn = cell.dataset.on === 'true';
          cell.click(); await sleep(50);
          record(report, $('#player-stage [data-role="moves"]').textContent === '1' && cell.dataset.on !== String(wasOn), 'lightsout: tapping a light flips it and counts a move');
          record(report, $('#player-stage [data-role="lit"]').textContent !== litBefore, 'lightsout: lit counter updates after the flip', litBefore + ' -> ' + $('#player-stage [data-role="lit"]').textContent);
        } else if (id === 'sudoku') {
          const cells = $$('#player-stage .sd-cell');
          record(report, cells.length === 81 && cells.filter(function (c) { return c.classList.contains('is-given'); }).length > 0, 'sudoku: renders an 81-cell board with given clues');
          const empty = cells.filter(function (c) { return !c.classList.contains('is-given'); })[0];
          empty.click(); await sleep(30);
          record(report, empty.classList.contains('is-selected'), 'sudoku: clicking an empty cell selects it');
          $('#player-stage [data-num="1"]').click(); await sleep(30);
          record(report, empty.textContent === '1' && empty.classList.contains('is-user'), 'sudoku: number pad fills the selected cell');
          record(report, $('#player-stage [data-role="status"]').textContent !== 'Pick a cell, then a number', 'sudoku: status updates after placing a number');
          $('#player-stage [data-action="erase"]').click(); await sleep(30);
          record(report, empty.textContent === '', 'sudoku: Erase clears a user entry');
          const empty2 = $$('#player-stage .sd-cell').filter(function (c) { return !c.classList.contains('is-given'); })[0];
          empty2.click(); await sleep(20);
          press('5'); await sleep(30);
          record(report, empty2.textContent === '5', 'sudoku: keyboard number keys fill the selected cell');
          press('5'); await sleep(30);
          record(report, empty2.textContent === '5' && empty2.classList.contains('is-user'), 'sudoku: pressing the same digit again keeps the entry instead of erasing it');
          const selectedBefore = $('#player-stage .sd-cell.is-selected').dataset.i;
          press('ArrowRight'); await sleep(30);
          const selectedAfter = $('#player-stage .sd-cell.is-selected').dataset.i;
          record(report, selectedBefore !== selectedAfter, 'sudoku: arrow keys move the selection');
          $('#player-stage [data-action="new"]').click(); await sleep(80);
          record(report, $$('#player-stage .sd-cell').length === 81 && $$('#player-stage .sd-cell.is-user').length === 0 && $('#player-stage [data-role="mistakes"]').textContent === '0', 'sudoku: New puzzle builds a fresh board');
        } else if (id === 'wordguess') {
          record(report, $$('#player-stage .wg-tile').length === 30 && $$('#player-stage .wg-key').length === 28, 'wordguess: renders six rows and a full keyboard');
          press('a'); await sleep(20);
          record(report, $$('#player-stage .wg-tile.is-filled').length === 1, 'wordguess: typing fills a tile');
          press('Backspace'); await sleep(20);
          record(report, $$('#player-stage .wg-tile.is-filled').length === 0, 'wordguess: Backspace clears a tile');
          for (let i = 0; i < 5; i += 1) { press('z'); await sleep(10); }
          press('Enter'); await sleep(30);
          record(report, $('#player-stage [data-role="status"]').textContent === 'Not in the word list' && $$('#player-stage .wg-tile[data-state]').length === 0, 'wordguess: rejects words outside the list');
          for (let i = 0; i < 5; i += 1) { press('Backspace'); await sleep(10); }
          const guessesToTry = ['about', 'above', 'actor', 'admit', 'adopt', 'adult'];
          for (let wi = 0; wi < guessesToTry.length && !overlay(); wi += 1) {
            const word = guessesToTry[wi];
            for (let ci = 0; ci < word.length; ci += 1) { press(word[ci]); await sleep(8); }
            press('Enter'); await sleep(40);
          }
          record(report, $$('#player-stage .wg-tile[data-state]').length > 0 && $$('#player-stage .wg-key[data-state]').length > 0, 'wordguess: submitted guesses paint tile and key feedback');
          const wgOver = overlay();
          record(report, Boolean(wgOver), 'wordguess: a win or sixth miss shows the result overlay', wgOver ? wgOver.querySelector('h3').textContent : 'timeout');
          if (wgOver) {
            const btn = wgOver.querySelector('button');
            if (btn) {
              btn.click(); await sleep(70);
              record(report, !overlay() && $$('#player-stage .wg-tile.is-filled').length === 0 && $$('#player-stage .wg-key[data-state]').length === 0, 'wordguess: Play again clears the board and keyboard');
            }
          }
        } else if (id === 'checkers') {
          record(report, $$('#player-stage .ck-cell').length === 64 && $$('#player-stage .ck-piece.is-p1').length === 12 && $$('#player-stage .ck-piece.is-p2').length === 12, 'checkers: renders an 8x8 board with 12 pieces each');
          const p1Cells = $$('#player-stage .ck-cell').filter(function (c) { return $('.ck-piece.is-p1', c); });
          let foundMoves = false;
          for (let i = 0; i < p1Cells.length && !foundMoves; i += 1) {
            p1Cells[i].click(); await sleep(20);
            foundMoves = $$('#player-stage .ck-cell.is-target').length > 0;
          }
          record(report, foundMoves, 'checkers: selecting a player piece highlights legal moves');
          const targetCell = $('#player-stage .ck-cell.is-target');
          if (targetCell) { targetCell.click(); await sleep(80); }
          record(report, $('#player-stage [data-role="status"]').textContent === 'CPU is thinking…', 'checkers: moving a piece hands the turn to the CPU');
          let ckWait = 0;
          while (!overlay() && $('#player-stage [data-role="status"]').textContent !== 'Your move' && ckWait < 5000) { await sleep(80); ckWait += 80; }
          record(report, !overlay() && $('#player-stage [data-role="status"]').textContent === 'Your move' && $$('#player-stage .ck-cell.is-last').length === 2 && $$('#player-stage .ck-piece').length === 24, 'checkers: CPU replies with a legal move and returns the turn', 'waited=' + ckWait);
          $('#player-restart').click(); await sleep(120);
          record(report, $$('#player-stage .ck-cell.is-last').length === 0 && $$('#player-stage .ck-piece').length === 24 && $('#player-stage [data-role="status"]').textContent === 'Your move', 'checkers: Restart resets the board');
        } else if (id === 'stack') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          press(' ');
          press(' ');
          const stackDropped = await waitCanvasChange(canvas, before, 12);
          record(report, stackDropped && canvas.toDataURL() !== before, 'stack: dropping blocks animates the tower');
          const stackOver = overlay();
          record(report, Boolean(stackOver), 'stack: a missed drop ends the stack', stackOver ? stackOver.querySelector('h3').textContent : 'timeout');
          const storedStack = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
          record(report, typeof storedStack.stack === 'number' && storedStack.stack >= 1, 'stack: placed blocks save a best height', 'saved=' + storedStack.stack);
          if (stackOver) {
            const btn = stackOver.querySelector('button');
            if (btn) { btn.click(); await sleep(80); record(report, !overlay(), 'stack: Stack again restarts the tower'); }
          }
        } else if (id === 'hoop') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          pointer(canvas, 'pointermove', 0.84, 0.42);
          pointer(canvas, 'pointerdown', 0.84, 0.42);
          let hoopChanged = false;
          for (let w = 0; w < 14 && !hoopChanged; w += 1) { await sleep(70); hoopChanged = canvas.toDataURL() !== before; }
          record(report, hoopChanged, 'hoop: aiming and shooting launches the ball');
          record(report, !overlay(), 'hoop: shot clock still running');
          await sleep(1400);
          pointer(canvas, 'pointermove', 0.80, 0.36);
          pointer(canvas, 'pointerdown', 0.80, 0.36);
          await sleep(140);
          record(report, !overlay(), 'hoop: second shot fires without ending the round');
          press(' '); await sleep(80);
          record(report, !overlay(), 'hoop: Space key is wired to the shot');
        } else if (id === 'hoproad') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          press('ArrowLeft'); await sleep(110);
          press('ArrowRight'); await sleep(110);
          let hopLaneChanged = false;
          for (let w = 0; w < 14 && !hopLaneChanged; w += 1) { await sleep(70); hopLaneChanged = canvas.toDataURL() !== before; }
          record(report, hopLaneChanged, 'hoproad: steering animates the lanes');
          record(report, !overlay(), 'hoproad: starting grass row is safe');
          const beforeUp = canvas.toDataURL();
          press('ArrowUp');
          let hopUpChanged = false;
          for (let w = 0; w < 14 && !hopUpChanged; w += 1) { await sleep(70); hopUpChanged = canvas.toDataURL() !== beforeUp; }
          record(report, hopUpChanged, 'hoproad: ArrowUp hops onto the road');
          const hopOver = overlay();
          if (hopOver) {
            const btn = hopOver.querySelector('button');
            if (btn) { btn.click(); await sleep(90); record(report, !overlay(), 'hoproad: crash overlay restarts cleanly'); }
          }
          const beforeSwipe = canvas.toDataURL();
          let sawDown = false;
          let sawUp = false;
          const downProbe = function () { sawDown = true; };
          const upProbe = function () { sawUp = true; };
          canvas.addEventListener('pointerdown', downProbe);
          canvas.addEventListener('pointerup', upProbe);
          pointer(canvas, 'pointerdown', 0.5, 0.5);
          pointer(canvas, 'pointermove', 0.5, 0.34);
          pointer(canvas, 'pointerup', 0.5, 0.34);
          let swipeChanged = false;
          for (let w = 0; w < 12 && !swipeChanged; w += 1) {
            await sleep(60);
            swipeChanged = canvas.toDataURL() !== beforeSwipe;
          }
          canvas.removeEventListener('pointerdown', downProbe);
          canvas.removeEventListener('pointerup', upProbe);
          record(report, swipeChanged, 'hoproad: swipe gesture moves the hopper', 'down=' + sawDown + ' up=' + sawUp + ' rect=' + Math.round(canvas.getBoundingClientRect().height) + ' overlay=' + Boolean(overlay()));
          const hopOver2 = overlay();
          if (hopOver2) {
            const btn = hopOver2.querySelector('button');
            if (btn) { btn.click(); await sleep(90); record(report, !overlay(), 'hoproad: swipe crash restarts cleanly'); }
          }
        } else if (id === 'chess') {
          record(report, $$('#player-stage .ch-cell').length === 64 && $$('#player-stage .ch-piece').length === 32 && $$('#player-stage .ch-piece svg').length === 32 && $$('#player-stage .ch-piece.is-white').length === 16 && $$('#player-stage .ch-piece.is-black').length === 16, 'chess: renders 64 squares and 32 custom SVG pieces');
          record(report, $$('#player-stage .ch-coord.ch-file').length === 8 && $$('#player-stage .ch-coord.ch-rank').length === 8 && Boolean($('#player-stage [data-role="captured-white"]')) && Boolean($('#player-stage [data-role="captured-black"]')) && Boolean($('#player-stage .ch-moves')), 'chess: board coordinates, capture trays and move list are present');
          const pawnCell = $('#player-stage .ch-cell[data-r="6"][data-c="4"]');
          pawnCell.click(); await sleep(30);
          const chTargets = $$('#player-stage .ch-cell.is-target');
          record(report, chTargets.length === 2 && $$('#player-stage .ch-cell.is-selected').length === 1, 'chess: selecting a pawn highlights its legal moves', 'targets=' + chTargets.length);
          const doubleTarget = $('#player-stage .ch-cell[data-r="4"][data-c="4"]');
          if (doubleTarget) { doubleTarget.click(); await sleep(40); }
          record(report, $('#player-stage [data-role="status"]').textContent === 'CPU is thinking…', 'chess: moving a pawn hands the turn to the CPU');
          let chWait = 0;
          while (!overlay() && $('#player-stage [data-role="status"]').textContent === 'CPU is thinking…' && chWait < 6000) { await sleep(80); chWait += 80; }
          record(report, !overlay() && $('#player-stage [data-role="status"]').textContent !== 'CPU is thinking…' && $$('#player-stage .ch-cell.is-last').length === 2 && $$('#player-stage .ch-piece').length === 32 && $$('#player-stage .ch-moves li').length >= 2, 'chess: CPU replies and both plies appear in the move list', 'waited=' + chWait + ' moves=' + $$('#player-stage .ch-moves li').length + ' status=' + $('#player-stage [data-role="status"]').textContent);
          const undoBtn = $('#player-stage [data-action="undo"]');
          undoBtn.click(); await sleep(60);
          record(report, $$('#player-stage .ch-moves li').length === 0 && $('#player-stage [data-role="status"]').textContent === 'Your move' && !overlay() && $$('#player-stage .ch-piece').length === 32, 'chess: Undo rolls back the round and returns the turn', 'moves=' + $$('#player-stage .ch-moves li').length);
          $('#player-stage [data-action="new"]').click(); await sleep(80);
          record(report, $$('#player-stage .ch-cell').length === 64 && $$('#player-stage .ch-piece').length === 32 && $$('#player-stage .ch-cell.is-last').length === 0 && $$('#player-stage .ch-moves li').length === 0 && $('#player-stage [data-role="status"]').textContent === 'Your move', 'chess: New game resets board, moves and status');
          $('#player-restart').click(); await sleep(100);
          record(report, $$('#player-stage .ch-piece').length === 32 && $('#player-stage [data-role="status"]').textContent === 'Your move', 'chess: Restart resets the board');
        } else if (id === 'voxel') {
          const canvas = $('#player-stage .vx-canvas');
          if (!canvas) throw new Error('missing voxel canvas');
          record(report, Boolean($('#player-stage .vx')) && Boolean($('#player-stage .vx-hand')) && Boolean($('#player-stage .vx-new')) && $$('#player-stage .vx-slot').length === 9 && $$('#player-stage .vx-slot.is-selected').length === 1 && $('#player-stage [data-role="mode"]').textContent === 'Walk' && !overlay(), 'voxel: 3D canvas, held-block overlay, nine-slot hotbar, mode HUD and New world button mount');
          record(report, $$('#player-stage .vx-move').length === 4 && Boolean($('#player-stage .vx-pad')), 'voxel: touch movement pad mounts with four direction buttons');
          const before = canvas.toDataURL();
          $('#player-stage .vx-place').click();
          let voxelChanged = false;
          for (let w = 0; w < 16 && !voxelChanged; w += 1) { await sleep(70); voxelChanged = canvas.toDataURL() !== before; }
          const placed = $('#player-stage [data-role="placed"]').textContent;
          const storedVoxel = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
          let worldList = [];
          try { worldList = JSON.parse(localStorage.getItem('offgrid.voxel.world.v1') || '[]'); } catch (err) { worldList = []; }
          record(report, placed === '1' && typeof storedVoxel.voxel === 'number' && storedVoxel.voxel >= 1 && voxelChanged && Array.isArray(worldList) && worldList.length >= 1, 'voxel: placing a block updates HUD, WebGL view, saved best and saved world', 'placed=' + placed + ' saved=' + storedVoxel.voxel + ' edits=' + worldList.length);
          $('#player-stage .vx-mine').click(); await sleep(120);
          record(report, $('#player-stage [data-role="mined"]').textContent === '1', 'voxel: mining a block updates the mined counter', $('#player-stage [data-role="mined"]').textContent);
          $('#player-stage .vx-slot[data-slot="0"]').click(); await sleep(40);
          record(report, $('#player-stage .vx-slot[data-slot="0"]').classList.contains('is-selected') && $$('#player-stage .vx-slot.is-selected').length === 1, 'voxel: clicking a hotbar slot selects that block');
          press('2'); await sleep(30);
          record(report, $('#player-stage .vx-slot[data-slot="1"]').classList.contains('is-selected'), 'voxel: number keys pick hotbar blocks');
          press('9'); await sleep(30);
          record(report, $('#player-stage .vx-slot[data-slot="8"]').classList.contains('is-selected'), 'voxel: number key 9 selects the snow slot');
          press('6'); await sleep(30);
          const beforeMove = canvas.toDataURL();
          key('d', 'keydown'); await sleep(170); key('d', 'keyup'); await sleep(60);
          key(' ', 'keydown'); await sleep(60); key(' ', 'keyup'); await sleep(380);
          record(report, canvas.toDataURL() !== beforeMove, 'voxel: walking and jumping moves the first-person view');
          press(' '); await sleep(50); press(' '); await sleep(100);
          const modeFly = $('#player-stage [data-role="mode"]').textContent;
          record(report, modeFly === 'Fly', 'voxel: double-tap Space toggles fly mode', modeFly);
          key(' ', 'keydown'); await sleep(170); key(' ', 'keyup'); await sleep(420);
          press(' '); await sleep(50); press(' '); await sleep(110);
          const modeWalk = $('#player-stage [data-role="mode"]').textContent;
          record(report, modeWalk === 'Walk', 'voxel: double-tap Space lands and returns to walk mode', modeWalk);
          const beforePad = canvas.toDataURL();
          const padUp = $('#player-stage .vx-move[data-move="w"]');
          if (padUp) {
            padUp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 7 }));
            await sleep(240);
            padUp.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 7 }));
            await sleep(50);
          }
          record(report, Boolean(padUp) && canvas.toDataURL() !== beforePad, 'voxel: holding the touch movement pad walks the first-person camera');
          const beforeNew = canvas.toDataURL();
          $('#player-stage .vx-new').click();
          let newChanged = false;
          for (let w = 0; w < 16 && !newChanged; w += 1) { await sleep(70); newChanged = canvas.toDataURL() !== beforeNew; }
          record(report, localStorage.getItem('offgrid.voxel.world.v1') === null && $('#player-stage [data-role="placed"]').textContent === '0' && $('#player-stage [data-role="mined"]').textContent === '0' && newChanged && $('#player-stage [data-role="status"]').textContent === 'New world generated', 'voxel: New world clears saved edits, resets counters and regenerates the view', 'status=' + $('#player-stage [data-role="status"]').textContent);
          record(report, !overlay() && $('#player-stage [data-role="status"]').textContent.length > 0, 'voxel: sandbox stays live with no fail overlay');
        } else if (id === 'bomber') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          press(' ');
          let bombChanged = false;
          for (let w = 0; w < 14 && !bombChanged; w += 1) { await sleep(70); bombChanged = canvas.toDataURL() !== before; }
          record(report, bombChanged, 'bomber: placing a bomb draws the bomb and starts the fuse');
          key('ArrowDown', 'keydown'); await sleep(520); key('ArrowDown', 'keyup');
          await sleep(1850);
          record(report, canvas.toDataURL() !== before, 'bomber: bombs explode into flames on the arena');
          record(report, !overlay(), 'bomber: first blast does not end the run', overlay() ? overlay().textContent : '');
        } else if (id === 'blob') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          pointer(canvas, 'pointermove', 0.72, 0.5); await sleep(650);
          let storedBlob = {};
          let blobWait = 0;
          while (blobWait < 2500) {
            storedBlob = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
            if (typeof storedBlob.blob === 'number' && storedBlob.blob >= 1) break;
            await sleep(70);
            blobWait += 70;
          }
          record(report, canvas.toDataURL() !== before, 'blob: steering toward food pans the arena and grows the blob');
          record(report, typeof storedBlob.blob === 'number' && storedBlob.blob >= 1, 'blob: eating food updates and saves mass', 'saved=' + storedBlob.blob + ' waited=' + blobWait);
          record(report, !overlay(), 'blob: early arena run stays live', overlay() ? overlay().textContent : '');
        } else if (id === 'fruit') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          pointer(canvas, 'pointerdown', 0.2, 0.5);
          pointer(canvas, 'pointermove', 0.5, 0.5);
          pointer(canvas, 'pointermove', 0.8, 0.5);
          pointer(canvas, 'pointerup', 0.8, 0.5);
          const fruitChanged = await waitCanvasChange(canvas, before, 16);
          const storedFruit = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
          record(report, fruitChanged, 'fruit: slicing draws the blade trail and burst particles');
          record(report, typeof storedFruit.fruit === 'number' && storedFruit.fruit >= 10, 'fruit: slicing the opening fruit scores and saves the best', 'saved=' + storedFruit.fruit);
          record(report, !overlay(), 'fruit: early slices keep the game running', overlay() ? overlay().textContent : '');
        } else if (id === 'chopper') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          key(' ', 'keydown'); await sleep(220); key(' ', 'keyup');
          const chopperChanged = await waitCanvasChange(canvas, before, 14);
          let storedChopper = {};
          let chopperWait = 0;
          while (chopperWait < 2000) {
            storedChopper = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
            if (typeof storedChopper.chopper === 'number' && storedChopper.chopper >= 1) break;
            await sleep(70);
            chopperWait += 70;
          }
          record(report, chopperChanged, 'chopper: thrusting scrolls the cave and animates the helicopter');
          record(report, typeof storedChopper.chopper === 'number' && storedChopper.chopper >= 1, 'chopper: distance is tracked and saved as best', 'saved=' + storedChopper.chopper + ' waited=' + chopperWait);
          record(report, !overlay(), 'chopper: early flight stays airborne', overlay() ? overlay().textContent : '');
        } else if (id === 'hockey') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          pointer(canvas, 'pointermove', 0.52, 0.82); await sleep(120);
          pointer(canvas, 'pointerdown', 0.36, 0.78);
          const hockeyChanged = await waitCanvasChange(canvas, before, 14);
          record(report, hockeyChanged, 'hockey: the mallet follows the pointer and the puck moves');
          record(report, !overlay(), 'hockey: opening rally stays live', overlay() ? overlay().textContent : '');
          const beforeKeys = canvas.toDataURL();
          key('ArrowLeft', 'keydown'); await sleep(140); key('ArrowLeft', 'keyup');
          pointer(canvas, 'pointermove', 0.62, 0.82);
          const hockeyKeys = await waitCanvasChange(canvas, beforeKeys, 14);
          record(report, hockeyKeys && !overlay(), 'hockey: keyboard and pointer controls both move the mallet');
        } else if (id === 'defense') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          await sleep(120);
          pointer(canvas, 'pointermove', 192 / 960, 118 / 640);
          pointer(canvas, 'pointerdown', 192 / 960, 118 / 640);
          pointer(canvas, 'pointerup', 192 / 960, 118 / 640);
          let defChanged = false;
          for (let w = 0; w < 14 && !defChanged; w += 1) { await sleep(70); defChanged = canvas.toDataURL() !== before; }
          record(report, defChanged, 'defense: clicking a grass tile builds a tower');
          let storedDefense = {};
          let defenseWait = 0;
          while (defenseWait < 10000) {
            storedDefense = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
            if (typeof storedDefense.defense === 'number' && storedDefense.defense >= 10) break;
            await sleep(100);
            defenseWait += 100;
          }
          record(report, typeof storedDefense.defense === 'number' && storedDefense.defense >= 10, 'defense: towers defeat the first wave and save a best score', 'saved=' + storedDefense.defense + ' waited=' + defenseWait);
          record(report, !overlay(), 'defense: opening wave stays live', overlay() ? overlay().textContent : '');
        } else if (id === 'solitaire') {
          record(report, $$('#player-stage .sl-col').length === 7 && $$('#player-stage .sl-card.is-up').length === 7 && $$('#player-stage .sl-card.is-down').length === 22, 'solitaire: deals 7 tableau piles with 24 stock cards', 'cols=' + $$('#player-stage .sl-col').length + ' up=' + $$('#player-stage .sl-card.is-up').length + ' down=' + $$('#player-stage .sl-card.is-down').length);
          const stockSlot = $('#player-stage .sl-stock');
          stockSlot.click(); await sleep(30);
          stockSlot.click(); await sleep(30);
          record(report, $$('#player-stage .sl-waste .sl-card').length === 1 && $('#player-stage [data-role="moves"]').textContent === '2', 'solitaire: clicking the stock draws cards to the waste');
          for (let si = 0; si < 22; si += 1) { stockSlot.click(); await sleep(12); }
          record(report, Boolean($('#player-stage .sl-recycle')) && $('#player-stage [data-role="moves"]').textContent === '24', 'solitaire: stock empties into the waste', 'moves=' + $('#player-stage [data-role="moves"]').textContent);
          stockSlot.click(); await sleep(30);
          record(report, !$('#player-stage .sl-recycle') && $$('#player-stage .sl-waste .sl-card').length === 0 && $$('#player-stage .sl-stock .sl-card.is-down').length === 1 && $('#player-stage [data-role="moves"]').textContent === '25', 'solitaire: clicking an empty stock recycles the waste');
          const topCard = $('#player-stage .sl-col .sl-card.is-up');
          topCard.click(); await sleep(40);
          record(report, $$('#player-stage .sl-card.is-selected').length === 1 && $('#player-stage [data-role="status"]').textContent === 'Pick a destination pile', 'solitaire: clicking a face-up card selects it');
          $('#player-stage .sl-new').click(); await sleep(60);
          record(report, $$('#player-stage .sl-card.is-down').length === 22 && $$('#player-stage .sl-card.is-up').length === 7 && $('#player-stage [data-role="moves"]').textContent === '0' && $$('#player-stage .sl-card.is-selected').length === 0, 'solitaire: New deal resets the board');
        } else if (id === 'bubble') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          pointer(canvas, 'pointermove', 0.5, 0.25); await sleep(30);
          pointer(canvas, 'pointerdown', 0.5, 0.25); await sleep(800);
          record(report, canvas.toDataURL() !== before, 'bubble: aiming and firing launches a bubble');
          record(report, !overlay(), 'bubble: early shots do not end the game', overlay() ? overlay().textContent : '');
          const before2 = canvas.toDataURL();
          pointer(canvas, 'pointermove', 0.44, 0.28);
          press(' '); await sleep(800);
          record(report, canvas.toDataURL() !== before2 && !overlay(), 'bubble: Space fires another bubble and the board stays live');
        } else if (id === 'racer') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          key('ArrowLeft', 'keydown'); await sleep(120); key('ArrowLeft', 'keyup');
          key('ArrowRight', 'keydown'); await sleep(120); key('ArrowRight', 'keyup');
          pointer(canvas, 'pointermove', 0.64, 0.7); await sleep(260);
          record(report, canvas.toDataURL() !== before, 'racer: steering moves the car and scrolls the road');
          record(report, !overlay(), 'racer: no crash in the opening seconds', overlay() ? overlay().textContent : '');
          await sleep(420);
          press('ArrowLeft'); await sleep(80);
          const storedRacer = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
          record(report, typeof storedRacer.racer === 'number' && storedRacer.racer >= 1, 'racer: distance is tracked and saved as best', 'saved=' + storedRacer.racer);
        } else if (id === 'maze') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          press('ArrowLeft');
          let mazeMoved = false;
          for (let w = 0; w < 14 && !mazeMoved; w += 1) { await sleep(70); mazeMoved = canvas.toDataURL() !== before; }
          record(report, mazeMoved, 'maze: arrow keys start the muncher moving');
          press('ArrowUp'); await sleep(80);
          record(report, !overlay(), 'maze: opening moves avoid the ghosts', overlay() ? overlay().textContent : '');
          pointer(canvas, 'pointerdown', 0.5, 0.55);
          pointer(canvas, 'pointermove', 0.5, 0.35);
          pointer(canvas, 'pointerup', 0.5, 0.35);
          await sleep(80);
          record(report, canvas.toDataURL() !== before && !overlay(), 'maze: swipe gesture is wired and the run stays live');
          let storedMaze = {};
          let mazeWait = 0;
          while (mazeWait < 4000) {
            storedMaze = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
            if (typeof storedMaze.maze === 'number' && storedMaze.maze >= 10) break;
            await sleep(60);
            mazeWait += 60;
          }
          record(report, typeof storedMaze.maze === 'number' && storedMaze.maze >= 10, 'maze: eating pellets saves a best score', 'saved=' + storedMaze.maze + ' waited=' + mazeWait);
        } else if (id === 'cubedash') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          press(' '); await sleep(140);
          const jumped = await waitCanvasChange(canvas, before, 10);
          record(report, jumped, 'cubedash: Space jumps the cube and the neon world scrolls');
          let storedCube = {};
          let cubeWait = 0;
          while (cubeWait < 3000) {
            storedCube = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
            if (typeof storedCube.cubedash === 'number' && storedCube.cubedash >= 1) break;
            await sleep(70);
            cubeWait += 70;
          }
          record(report, typeof storedCube.cubedash === 'number' && storedCube.cubedash >= 1, 'cubedash: distance saves a best score', 'saved=' + storedCube.cubedash);
          record(report, !overlay(), 'cubedash: opening dash stays live', overlay() ? overlay().textContent : '');
        } else if (id === 'doodle') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          key('ArrowRight', 'keydown'); await sleep(220); key('ArrowRight', 'keyup');
          const moved = await waitCanvasChange(canvas, before, 10);
          record(report, moved, 'doodle: steering moves the jumper and platforms scroll');
          let storedDoodle = {};
          let doodleWait = 0;
          while (doodleWait < 3000) {
            storedDoodle = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
            if (typeof storedDoodle.doodle === 'number' && storedDoodle.doodle >= 1) break;
            await sleep(70);
            doodleWait += 70;
          }
          record(report, typeof storedDoodle.doodle === 'number' && storedDoodle.doodle >= 1, 'doodle: climbing saves a best height score', 'saved=' + storedDoodle.doodle);
          record(report, !overlay(), 'doodle: opening climb stays live', overlay() ? overlay().textContent : '');
        } else if (id === 'railrush') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          key('ArrowLeft', 'keydown'); key('ArrowLeft', 'keyup'); await sleep(90);
          key('ArrowRight', 'keydown'); key('ArrowRight', 'keyup'); await sleep(90);
          press(' '); await sleep(120);
          record(report, canvas.toDataURL() !== before, 'railrush: lane switches and jump move the runner');
          let storedRail = {};
          let railWait = 0;
          while (railWait < 2500) {
            storedRail = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
            if (typeof storedRail.railrush === 'number' && storedRail.railrush >= 1) break;
            await sleep(70);
            railWait += 70;
          }
          record(report, typeof storedRail.railrush === 'number' && storedRail.railrush >= 1, 'railrush: distance saves a best score', 'saved=' + storedRail.railrush);
          record(report, !overlay(), 'railrush: opening run stays live', overlay() ? overlay().textContent : '');
        } else if (id === 'motohill') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          press(' '); await sleep(140);
          const changedMoto = await waitCanvasChange(canvas, before, 10);
          record(report, changedMoto, 'motohill: jump and auto-cruise move the bike');
          let storedMoto = {};
          let motoWait = 0;
          while (motoWait < 2500) {
            storedMoto = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
            if (typeof storedMoto.motohill === 'number' && storedMoto.motohill >= 1) break;
            await sleep(70);
            motoWait += 70;
          }
          record(report, typeof storedMoto.motohill === 'number' && storedMoto.motohill >= 1, 'motohill: distance saves a best score', 'saved=' + storedMoto.motohill);
          record(report, !overlay(), 'motohill: opening ride stays live', overlay() ? overlay().textContent : '');
        } else if (id === 'drift') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          key('ArrowUp', 'keydown'); key('ArrowRight', 'keydown'); key(' ', 'keydown');
          let storedDrift = {};
          let driftWait = 0;
          while (driftWait < 4500) {
            storedDrift = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
            if (typeof storedDrift.drift === 'number' && storedDrift.drift >= 1) break;
            await sleep(100);
            driftWait += 100;
          }
          key('ArrowUp', 'keyup'); key('ArrowRight', 'keyup'); key(' ', 'keyup');
          await sleep(60);
          record(report, canvas.toDataURL() !== before, 'drift: throttle, steering and handbrake draw a slide');
          record(report, typeof storedDrift.drift === 'number' && storedDrift.drift >= 1, 'drift: drift score saves a best', 'saved=' + storedDrift.drift + ' waited=' + driftWait);
          record(report, Boolean($('#player-stage .drift-brake')), 'drift: touch DRIFT brake control mounts');
          record(report, !overlay(), 'drift: opening drift arena stays live', overlay() ? overlay().textContent : '');
        } else if (id === 'balloond') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          pointer(canvas, 'pointermove', 0.5, 0.35); await sleep(30);
          press(' '); await sleep(70);
          const dartChanged = await waitCanvasChange(canvas, before, 10);
          record(report, dartChanged, 'balloond: aiming and firing launches a dart');
          let storedBalloon = {};
          let balloonWait = 0;
          while (balloonWait < 2500) {
            storedBalloon = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
            if (typeof storedBalloon.balloond === 'number' && storedBalloon.balloond >= 10) break;
            await sleep(70);
            balloonWait += 70;
          }
          record(report, typeof storedBalloon.balloond === 'number' && storedBalloon.balloond >= 10, 'balloond: popping a balloon saves a best score', 'saved=' + storedBalloon.balloond);
          record(report, !overlay(), 'balloond: opening defense stays live', overlay() ? overlay().textContent : '');
        } else if (id === 'elemental') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          const statusEl = $('#player-stage .el-status');
          const initialStatus = 'ROOM 1/3 · FIRE · MOVES 0 · GEMS 0/2';
          record(report, Boolean(statusEl) && statusEl.textContent === initialStatus && Boolean($('#player-stage .el-switch')) && $$('#player-stage .el-dir').length === 4, 'elemental: room starts with Fire active, a Switch control and a D-pad', statusEl ? statusEl.textContent : 'missing');
          press('ArrowRight'); await sleep(70);
          const movedFire = await waitCanvasChange(canvas, before, 8);
          record(report, movedFire && statusEl.textContent === 'ROOM 1/3 · FIRE · MOVES 1 · GEMS 0/2', 'elemental: arrow keys move the active Fire hero', statusEl.textContent);
          const beforeDpad = canvas.toDataURL();
          $('#player-stage .el-dir[data-dir="right"]').click(); await sleep(70);
          const movedDpad = await waitCanvasChange(canvas, beforeDpad, 8);
          record(report, movedDpad && statusEl.textContent === 'ROOM 1/3 · FIRE · MOVES 2 · GEMS 0/2', 'elemental: D-pad moves the active hero on touch screens', statusEl.textContent);
          $('#player-stage .el-switch').click(); await sleep(40);
          press('ArrowRight'); await sleep(70);
          record(report, statusEl.textContent === 'ROOM 1/3 · WATER · MOVES 3 · GEMS 0/2', 'elemental: Switch swaps to Water and Water moves', statusEl.textContent);
          const beforeSwipe = canvas.toDataURL();
          pointer(canvas, 'pointerdown', 0.5, 0.5);
          pointer(canvas, 'pointermove', 0.64, 0.5);
          pointer(canvas, 'pointerup', 0.64, 0.5);
          const swipeMoved = await waitCanvasChange(canvas, beforeSwipe, 8);
          record(report, swipeMoved && statusEl.textContent === 'ROOM 1/3 · WATER · MOVES 4 · GEMS 0/2', 'elemental: swipe gesture moves the active hero', statusEl.textContent);
          $('#player-stage .el-reset').click(); await sleep(60);
          record(report, statusEl.textContent === initialStatus && !overlay(), 'elemental: Restart room resets the puzzle and keeps it live', statusEl.textContent);
          const dirNames = { u: 'up', d: 'down', l: 'left', r: 'right' };
          const clickDir = function (dir) {
            const b = $('#player-stage .el-dir[data-dir="' + (dirNames[dir] || dir) + '"]');
            if (b) b.click();
          };
          const runMoves = function (seq) {
            for (let i = 0; i < seq.length; i += 1) clickDir(seq[i]);
          };
          const switchHero = function () { $('#player-stage .el-switch').click(); };
          runMoves('rrrruudd' + 'rrrrr');
          switchHero();
          runMoves('rrrrrrrrr');
          const room2Status = statusEl.textContent;
          record(report, room2Status === 'ROOM 2/3 · FIRE · MOVES 0 · GEMS 0/2' && !overlay(), 'elemental: solving room one advances to room two', room2Status);
          await sleep(1600);
          runMoves('urrrdrr' + 'ruu' + 'rrr' + 'uuu');
          switchHero();
          runMoves('drrrurrr' + 'dddrrr' + 'dd');
          const room3Status = statusEl.textContent;
          record(report, room3Status === 'ROOM 3/3 · FIRE · MOVES 0 · GEMS 0/3' && !overlay(), 'elemental: solving room two advances to room three', room3Status);
          await sleep(1600);
          runMoves('rdrrrrrr' + 'uurrd');
          switchHero();
          runMoves('urrrrr' + 'rrdrr');
          const templeOver = overlay();
          const storedTemple = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
          record(report, Boolean(templeOver) && templeOver.textContent.indexOf('Temple solved!') !== -1 && typeof storedTemple.elemental === 'number' && storedTemple.elemental >= 1000, 'elemental: clearing all three rooms wins, scores gems and saves a best', 'best=' + storedTemple.elemental + ' overlay=' + (templeOver ? templeOver.querySelector('h3').textContent : 'none'));
          if (templeOver) {
            const again = templeOver.querySelector('button');
            if (again) { again.click(); await sleep(60); record(report, statusEl.textContent === initialStatus && !overlay(), 'elemental: Play again returns to room one'); }
          }
        } else if (id === 'blockburst') {
          const canvas = canvasOf();
          const before = canvas.toDataURL();
          pointer(canvas, 'pointerdown', 0.32, 0.3); await sleep(120);
          const placed = await waitCanvasChange(canvas, before, 10);
          record(report, placed, 'blockburst: clicking a board cell places the selected shape');
          let storedBlock = {};
          let blockWait = 0;
          while (blockWait < 1500) {
            storedBlock = JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}');
            if (typeof storedBlock.blockburst === 'number' && storedBlock.blockburst >= 1) break;
            await sleep(70);
            blockWait += 70;
          }
          record(report, typeof storedBlock.blockburst === 'number' && storedBlock.blockburst >= 1, 'blockburst: placing blocks saves a best score', 'saved=' + storedBlock.blockburst);
          const beforeSlot = canvas.toDataURL();
          pointer(canvas, 'pointerdown', 0.696, 0.9); await sleep(60);
          const slotChanged = await waitCanvasChange(canvas, beforeSlot, 10);
          record(report, slotChanged && !overlay(), 'blockburst: clicking the tray selects another shape and stays live');
          const beforeKeyBest = Number((JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}')).blockburst || 0);
          press('ArrowRight'); press('ArrowRight'); press('ArrowRight'); press('ArrowRight'); press('ArrowDown'); press('ArrowDown'); await sleep(40);
          press('Enter'); await sleep(80);
          let afterKeyBest = beforeKeyBest;
          let keyWait = 0;
          while (keyWait < 1800) {
            afterKeyBest = Number((JSON.parse(localStorage.getItem('offgrid.best.v1') || '{}')).blockburst || 0);
            if (afterKeyBest > beforeKeyBest) break;
            await sleep(70);
            keyWait += 70;
          }
          record(report, afterKeyBest > beforeKeyBest && !overlay(), 'blockburst: arrow keys move the cursor and Enter places a shape', 'best ' + beforeKeyBest + ' -> ' + afterKeyBest);
        } else {
          record(report, false, id + ': no smoke test defined');
        }
      } catch (err) {
        record(report, false, id + ': test threw an exception', String(err && err.message || err));
      } finally {
        if (!$('#player').hidden) await closeViaBack();
        if (!$('#player').hidden) record(report, false, id + ': player failed to close');
      }
    }

    report.artifacts = artifacts;
    return report;
  }

  async function runOffgridPersistence(artifactsArg) {
    const report = makeReport();
    try {
      record(report, cards().length === 41, 'persistence: library reloads with 41 cards', 'cards=' + cards().length);
      const favs = JSON.parse(localStorage.getItem('offgrid.favorites.v1') || '[]');
      record(report, favs.indexOf('snake') !== -1 && $('#filters [data-filter="favorites"] .count').textContent === '1', 'persistence: favorite survives reload');
      clickFilter('favorites'); await sleep(50);
      record(report, cards().length === 1 && cardTitles()[0] === 'Snake', 'persistence: Favorites filter works after reload', cardTitles().join(', '));
      clickFilter('all'); await sleep(50);

      if (artifactsArg && typeof artifactsArg.blockdropBest === 'number') {
        openCard('blockdrop'); await sleep(220);
        const shown = $('#player-best').textContent;
        record(report, shown === String(artifactsArg.blockdropBest), 'persistence: Block Drop best survives reload', 'shown=' + shown + ', saved=' + artifactsArg.blockdropBest);
        await closeViaBack();
      } else {
        record(report, false, 'persistence: Block Drop best artifact missing');
      }

      location.hash = '#play/tictactoe'; await sleep(200);
      record(report, !$('#player').hidden && $('#player-title').textContent === 'Tic-Tac-Toe', 'persistence: deep link opens after reload', $('#player-title').textContent);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(70);
      record(report, $('#player').hidden && !document.body.classList.contains('player-open'), 'persistence: Escape closes the deep-linked game');
    } catch (err) {
      record(report, false, 'persistence: unexpected exception', String(err && err.stack || err));
    }
    return report;
  }

  global.runOffgridE2E = runOffgridE2E;
  global.runOffgridPersistence = runOffgridPersistence;
})(window);
