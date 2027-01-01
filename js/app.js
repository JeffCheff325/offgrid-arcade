/* Offgrid Arcade — library UI, filters, favorites, modal player and local score storage. */
(function () {
  'use strict';

  const CATALOG = Array.isArray(window.ArcadeCatalog) ? window.ArcadeCatalog : [];
  const GAMES = window.ArcadeGames || {};
  const byId = new Map(CATALOG.map(function (game) { return [game.id, game]; }));

  const STORE = {
    favorites: 'offgrid.favorites.v1',
    best: 'offgrid.best.v1'
  };

  const HEART_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1L12 21l7.7-7.6 1.1-1a5.5 5.5 0 0 0 0-7.8Z"/></svg>';

  function safeGet(key) {
    try { return window.localStorage.getItem(key); } catch (err) { return null; }
  }

  function safeSet(key, value) {
    try { window.localStorage.setItem(key, value); return true; } catch (err) { return false; }
  }

  function loadFavorites() {
    const raw = safeGet(STORE.favorites);
    if (!raw) return new Set();
    try {
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return new Set();
      return new Set(arr.filter(function (id) { return typeof id === 'string' && byId.has(id); }));
    } catch (err) {
      return new Set();
    }
  }

  function loadBestMap() {
    const raw = safeGet(STORE.best);
    if (!raw) return {};
    try {
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
      const out = {};
      Object.keys(obj).forEach(function (id) {
        const value = obj[id];
        if (byId.has(id) && typeof value === 'number' && Number.isFinite(value) && value >= 0) out[id] = value;
      });
      return out;
    } catch (err) {
      return {};
    }
  }

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  const els = {
    grid: document.getElementById('game-grid'),
    filters: document.getElementById('filters'),
    search: document.getElementById('game-search'),
    count: document.getElementById('result-count'),
    empty: document.getElementById('empty-state'),
    emptyTitle: document.getElementById('empty-title'),
    emptyCopy: document.getElementById('empty-copy'),
    clearFilters: document.getElementById('clear-filters'),
    randomBtn: document.getElementById('random-btn'),
    heroRandom: document.getElementById('hero-random'),
    feature: document.querySelector('.feature-card[data-play]'),
    library: document.getElementById('library'),
    player: document.getElementById('player'),
    panel: document.getElementById('player-panel'),
    back: document.getElementById('player-back'),
    title: document.getElementById('player-title'),
    cat: document.getElementById('player-cat'),
    controls: document.getElementById('player-controls'),
    favBtn: document.getElementById('player-fav'),
    restart: document.getElementById('player-restart'),
    fsBtn: document.getElementById('player-fullscreen'),
    stage: document.getElementById('player-stage'),
    bestLabel: document.getElementById('player-best-label'),
    bestVal: document.getElementById('player-best'),
    toast: document.getElementById('toast')
  };

  const categories = [];
  CATALOG.forEach(function (game) {
    if (categories.indexOf(game.cat) === -1) categories.push(game.cat);
  });
  const FILTERS = [{ id: 'all', label: 'All games' }]
    .concat(categories.map(function (cat) { return { id: cat, label: cat }; }))
    .concat([{ id: 'favorites', label: 'Favorites', fav: true }]);

  const state = {
    filter: 'all',
    query: '',
    favorites: loadFavorites(),
    bestMap: loadBestMap(),
    current: null,
    cleanup: null,
    lastFocus: null,
    toastTimer: 0,
    bestToastAt: 0
  };

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function getBest(id) {
    return Object.prototype.hasOwnProperty.call(state.bestMap, id) ? state.bestMap[id] : null;
  }

  function saveBest(id, value) {
    state.bestMap[id] = value;
    return safeSet(STORE.best, JSON.stringify(state.bestMap));
  }

  function formatBest(game, value) {
    if (value === null || value === undefined) return '—';
    return typeof game.formatBest === 'function' ? game.formatBest(value) : String(value);
  }

  function showToast(message) {
    els.toast.textContent = String(message);
    els.toast.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { els.toast.classList.remove('show'); }, 1900);
  }

  /* ---------- Library ---------- */

  function cardHTML(game, index) {
    const fav = state.favorites.has(game.id);
    return '<article class="game-card" style="--i:' + index + '" data-id="' + esc(game.id) + '">' +
      '<button class="card-main" type="button" data-play="' + esc(game.id) + '" aria-label="Play ' + esc(game.title) + ', ' + esc(game.cat) + ' game">' +
        '<span class="card-art" aria-hidden="true">' + game.art + '</span>' +
        '<span class="cat-badge">' + esc(game.cat) + '</span>' +
        '<span class="card-play" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v13.72a1 1 0 0 0 1.54.84l10.3-6.86a1 1 0 0 0 0-1.68L9.54 4.3A1 1 0 0 0 8 5.14Z"/></svg>Play</span>' +
        '<span class="card-body">' +
          '<span class="card-title-row"><span class="card-title" role="heading" aria-level="3">' + esc(game.title) + '</span></span>' +
          '<span class="card-desc">' + esc(game.blurb) + '</span>' +
          '<span class="card-foot"><span>' + esc(game.short) + '</span><span class="card-arrow" aria-hidden="true">↗</span></span>' +
        '</span>' +
      '</button>' +
      '<button class="fav-btn' + (fav ? ' is-fav' : '') + '" type="button" data-fav="' + esc(game.id) + '" aria-pressed="' + fav + '" aria-label="' + (fav ? 'Remove ' : 'Add ') + esc(game.title) + (fav ? ' from' : ' to') + ' favorites">' + HEART_SVG + '</button>' +
    '</article>';
  }

  function visibleGames() {
    const q = state.query.trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    return CATALOG.filter(function (game) {
      if (state.filter === 'favorites') {
        if (!state.favorites.has(game.id)) return false;
      } else if (state.filter !== 'all' && game.cat !== state.filter) {
        return false;
      }
      if (!terms.length) return true;
      const hay = [game.title, game.cat, game.blurb, game.short, (game.tags || []).join(' ')].join(' ').toLowerCase();
      return terms.every(function (term) { return hay.indexOf(term) !== -1; });
    });
  }

  function buildFilters() {
    els.filters.innerHTML = FILTERS.map(function (filter) {
      return '<button class="filter-btn' + (filter.fav ? ' fav-filter' : '') + '" type="button" data-filter="' + esc(filter.id) + '" aria-pressed="false">' +
        '<span>' + (filter.fav ? '<span class="heart" aria-hidden="true">♥</span> ' : '') + esc(filter.label) + '</span>' +
        '<span class="count" data-count="' + esc(filter.id) + '">0</span>' +
      '</button>';
    }).join('');
  }

  function updateFilterStates() {
    const buttons = els.filters.querySelectorAll('.filter-btn');
    for (let i = 0; i < buttons.length; i += 1) {
      const btn = buttons[i];
      const id = btn.dataset.filter;
      btn.setAttribute('aria-pressed', String(state.filter === id));
      const countEl = btn.querySelector('.count');
      let n = 0;
      if (id === 'all') n = CATALOG.length;
      else if (id === 'favorites') n = state.favorites.size;
      else n = CATALOG.filter(function (game) { return game.cat === id; }).length;
      countEl.textContent = String(n);
    }
    const navLinks = document.querySelectorAll('.main-nav a[data-nav-cat]');
    for (let i = 0; i < navLinks.length; i += 1) {
      navLinks[i].classList.toggle('is-active', navLinks[i].dataset.navCat === state.filter);
    }
  }

  function renderGrid() {
    const list = visibleGames();
    els.grid.innerHTML = list.map(function (game, index) { return cardHTML(game, index); }).join('');
    els.grid.hidden = list.length === 0;
    els.empty.hidden = list.length !== 0;
    els.count.textContent = list.length + ' of ' + CATALOG.length + ' games';
    if (!list.length) {
      if (state.query.trim()) {
        els.emptyTitle.textContent = 'No matches for “' + state.query.trim() + '”';
        els.emptyCopy.textContent = 'Try a shorter search term or show all games.';
      } else if (state.filter === 'favorites') {
        els.emptyTitle.textContent = 'No favorites yet';
        els.emptyCopy.textContent = 'Tap the heart on any game card to save it here.';
      } else {
        els.emptyTitle.textContent = 'Nothing in this category';
        els.emptyCopy.textContent = 'Try another category or show all games.';
      }
    }
  }

  function setFilter(filter, opts) {
    const options = opts || {};
    if (!FILTERS.some(function (f) { return f.id === filter; })) return;
    state.filter = filter;
    if (options.clearSearch) {
      state.query = '';
      els.search.value = '';
    }
    renderGrid();
    updateFilterStates();
    if (options.scroll) {
      els.library.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function syncPlayerFav() {
    if (!state.current) return;
    const game = byId.get(state.current);
    if (!game) return;
    const on = state.favorites.has(state.current);
    els.favBtn.classList.toggle('is-fav', on);
    els.favBtn.setAttribute('aria-pressed', String(on));
    els.favBtn.setAttribute('aria-label', (on ? 'Remove ' : 'Add ') + game.title + (on ? ' from' : ' to') + ' favorites');
  }

  function syncFavButtons() {
    const buttons = els.grid.querySelectorAll('.fav-btn[data-fav]');
    for (let i = 0; i < buttons.length; i += 1) {
      const btn = buttons[i];
      const id = btn.dataset.fav;
      const game = byId.get(id);
      if (!game) continue;
      const on = state.favorites.has(id);
      btn.classList.toggle('is-fav', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', (on ? 'Remove ' : 'Add ') + game.title + (on ? ' from' : ' to') + ' favorites');
    }
    syncPlayerFav();
  }

  function toggleFavorite(id) {
    const game = byId.get(id);
    if (!game) return;
    const wasFav = state.favorites.has(id);
    if (wasFav) state.favorites.delete(id);
    else state.favorites.add(id);
    const stored = safeSet(STORE.favorites, JSON.stringify(Array.from(state.favorites)));
    syncFavButtons();
    if (state.filter === 'favorites') {
      renderGrid();
      if (wasFav) {
        const nextTarget = els.grid.querySelector('.card-main') || els.filters.querySelector('[data-filter="all"]');
        if (nextTarget && typeof nextTarget.focus === 'function') {
          try { nextTarget.focus({ preventScroll: true }); } catch (err) { nextTarget.focus(); }
        }
      }
    }
    updateFilterStates();
    if (!stored) showToast('Favorites updated for this visit (storage blocked)');
    else showToast((wasFav ? 'Removed ' : 'Saved ') + game.title + (wasFav ? ' from favorites' : ' to favorites'));
  }

  function updateBestUI(game, value) {
    els.bestLabel.textContent = game.bestLabel || 'Best';
    els.bestVal.textContent = formatBest(game, value);
  }

  function submitScore(id, value) {
    const game = byId.get(id);
    if (!game || !game.bestMode || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return false;
    const prev = getBest(id);
    const better = prev === null || (game.bestMode === 'lower' ? value < prev : value > prev);
    if (!better) return false;
    const stored = saveBest(id, value);
    if (state.current === id) updateBestUI(game, value);
    if (!stored) {
      showToast('Best updated for this visit (storage blocked)');
    } else if (prev === null) {
      showToast('Score saved!');
    } else {
      const now = Date.now();
      if (!state.bestToastAt || now - state.bestToastAt > 1800) {
        state.bestToastAt = now;
        showToast('New best!');
      }
    }
    return true;
  }

  /* ---------- Player ---------- */

  function cleanupGame() {
    if (state.cleanup) {
      try { state.cleanup(); } catch (err) { console.error('Game cleanup failed:', err); }
      state.cleanup = null;
    }
  }

  function openGame(id) {
    const game = byId.get(id);
    if (!game) return;
    const wasOpen = !els.player.hidden;
    if (!wasOpen) {
      state.lastFocus = document.activeElement && typeof document.activeElement.focus === 'function' ? document.activeElement : null;
    }
    cleanupGame();
    state.current = id;
    els.stage.innerHTML = '';
    els.player.hidden = false;
    els.player.setAttribute('aria-hidden', 'false');
    document.body.classList.add('player-open');
    els.title.textContent = game.title;
    els.cat.textContent = game.cat;
    els.controls.textContent = game.controls;
    syncPlayerFav();
    updateBestUI(game, getBest(id));

    const root = document.createElement('div');
    root.className = 'game-root';
    root.tabIndex = -1;
    root.dataset.game = id;
    els.stage.appendChild(root);

    const api = {
      best: getBest(id),
      submitScore: function (value) { return submitScore(id, value); },
      toast: function (message) { showToast(message); }
    };

    try {
      const factory = GAMES[id];
      if (typeof factory !== 'function') throw new Error('No game registered for ' + id);
      const cleanup = factory(root, api);
      state.cleanup = typeof cleanup === 'function' ? cleanup : null;
    } catch (err) {
      console.error('Game failed to start:', err);
      state.cleanup = null;
      root.innerHTML = '';
      const errEl = document.createElement('p');
      errEl.className = 'game-load-error';
      errEl.textContent = 'This game could not start. Press Restart or pick another game.';
      root.appendChild(errEl);
    }

    const targetHash = '#play/' + encodeURIComponent(id);
    if (window.location.hash !== targetHash) {
      try { history.pushState({ play: id }, '', targetHash); } catch (err) { /* ignore */ }
    }

    const target = root.querySelector('canvas') || root;
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
    }
  }

  function restartGame() {
    if (!state.current) return;
    openGame(state.current);
  }

  function closePlayer(fromHistory) {
    if (els.player.hidden) return;
    const lastId = state.current;
    cleanupGame();
    state.current = null;
    els.player.hidden = true;
    els.player.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('player-open');
    els.stage.innerHTML = '';
    if (document.fullscreenElement) {
      try { document.exitFullscreen().catch(function () {}); } catch (err) { /* ignore */ }
    }
    els.panel.classList.remove('is-theater');
    updateFullscreenBtn();
    if (!fromHistory) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (err) { /* ignore */ }
    }

    let focusTarget = state.lastFocus;
    if (!focusTarget || !document.contains(focusTarget) || focusTarget === document.body) {
      focusTarget = lastId ? els.grid.querySelector('[data-play="' + lastId + '"]') : null;
    }
    if (!focusTarget) focusTarget = els.randomBtn;
    if (focusTarget && typeof focusTarget.focus === 'function') {
      try { focusTarget.focus({ preventScroll: true }); } catch (err) { focusTarget.focus(); }
    }
  }

  function randomGame() {
    if (!CATALOG.length) return;
    let pool = CATALOG.filter(function (game) { return game.id !== state.current; });
    if (!pool.length) pool = CATALOG;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    openGame(pick.id);
  }

  function updateFullscreenBtn() {
    const active = Boolean(document.fullscreenElement) || els.panel.classList.contains('is-theater');
    els.fsBtn.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
    els.fsBtn.setAttribute('aria-pressed', String(active));
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement) {
      try { await document.exitFullscreen(); } catch (err) { /* ignore */ }
    } else if (els.panel.classList.contains('is-theater')) {
      els.panel.classList.remove('is-theater');
    } else if (typeof els.panel.requestFullscreen === 'function') {
      try {
        await els.panel.requestFullscreen();
      } catch (err) {
        els.panel.classList.add('is-theater');
      }
    } else {
      els.panel.classList.add('is-theater');
    }
    updateFullscreenBtn();
  }

  function handleHash() {
    const match = /^#play\/([A-Za-z0-9_-]+)$/.exec(window.location.hash);
    if (match) {
      const id = match[1];
      if (byId.has(id)) {
        if (els.player.hidden || state.current !== id) openGame(id);
      } else if (!els.player.hidden) {
        closePlayer(true);
      }
    } else if (!els.player.hidden) {
      closePlayer(true);
    }
  }

  /* ---------- Events ---------- */

  els.filters.addEventListener('click', function (e) {
    const btn = e.target.closest('.filter-btn');
    if (btn) setFilter(btn.dataset.filter);
  });

  els.search.addEventListener('input', function () {
    state.query = els.search.value;
    renderGrid();
  });

  els.clearFilters.addEventListener('click', function () {
    setFilter('all', { clearSearch: true });
    const allBtn = els.filters.querySelector('[data-filter="all"]');
    if (allBtn) allBtn.focus();
  });

  els.grid.addEventListener('click', function (e) {
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      toggleFavorite(fav.dataset.fav);
      return;
    }
    const play = e.target.closest('[data-play]');
    if (play) openGame(play.dataset.play);
  });

  if (els.feature) {
    els.feature.addEventListener('click', function () { openGame(els.feature.dataset.play); });
  }

  const navLinks = document.querySelectorAll('.main-nav a[data-nav-cat]');
  for (let i = 0; i < navLinks.length; i += 1) {
    navLinks[i].addEventListener('click', function (e) {
      e.preventDefault();
      setFilter(navLinks[i].dataset.navCat, { clearSearch: true, scroll: true });
    });
  }

  els.randomBtn.addEventListener('click', randomGame);
  els.heroRandom.addEventListener('click', randomGame);
  els.back.addEventListener('click', function () { closePlayer(); });
  els.restart.addEventListener('click', restartGame);
  els.fsBtn.addEventListener('click', toggleFullscreen);
  els.favBtn.addEventListener('click', function () { if (state.current) toggleFavorite(state.current); });
  const backdrop = els.player.querySelector('[data-close-player]');
  if (backdrop) backdrop.addEventListener('click', function () { closePlayer(); });

  document.addEventListener('fullscreenchange', updateFullscreenBtn);

  document.addEventListener('keydown', function (e) {
    const active = document.activeElement;
    const typing = Boolean(active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT'));

    if (!els.player.hidden) {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) return;
        if (els.panel.classList.contains('is-theater')) {
          els.panel.classList.remove('is-theater');
          updateFullscreenBtn();
          return;
        }
        closePlayer();
        return;
      }
      if (e.key === 'Tab') {
        const focusables = Array.prototype.slice.call(
          els.player.querySelectorAll('button, [href], input, select, textarea, iframe, summary, [contenteditable="true"], [tabindex]:not([tabindex="-1"])')
        ).filter(function (el) { return !el.disabled && el.getClientRects().length > 0; });
        if (focusables.length) {
          const idx = focusables.indexOf(active);
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (e.shiftKey) {
            if (idx <= 0) { e.preventDefault(); last.focus(); }
          } else if (idx === -1 || idx === focusables.length - 1) {
            e.preventDefault();
            first.focus();
          }
        }
      }
      return;
    }

    if (e.key === '/' && !typing) {
      e.preventDefault();
      els.search.focus();
      els.search.select();
      return;
    }
    if (e.key === 'Escape' && active === els.search && els.search.value) {
      els.search.value = '';
      state.query = '';
      renderGrid();
    }
  });

  window.addEventListener('hashchange', handleHash);
  window.addEventListener('popstate', handleHash);

  buildFilters();
  renderGrid();
  updateFilterStates();
  updateFullscreenBtn();
  handleHash();
})();
