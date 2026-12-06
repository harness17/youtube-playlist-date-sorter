(function () {
  const sorter = window.__YT_PDS__;
  const i18n = window.__YT_PDS_I18N__;
  const layout = window.__YT_PDS_LAYOUT__;
  if (!sorter || !i18n || !layout) return;

  const MAX_ITEMS = 300;
  const FETCH_CONCURRENCY = 4;
  const LOAD_ALL_TIMEOUT_MS = 20000;
  const LOAD_ALL_STABLE_TICKS = 8;
  const LOAD_ALL_STEP_MS = 400;
  const REORDER_THRASH_WINDOW_MS = 3000;
  const REORDER_THRASH_LIMIT = 5;
  const CACHED_APPLY_TIMEOUT_MS = 30000;
  const CACHED_APPLY_STEP_MS = 500;
  const SETTINGS_KEY = 'ytpds:settings';
  // How long to wait for YouTube to render the playlist header before falling
  // back to the floating icon; avoids a float-then-embed flash on page load.
  const EMBED_GRACE_MS = 3000;
  const EMBED_SYNC_DEBOUNCE_MS = 200;
  const DRAG_THRESHOLD_PX = 4;
  const PLAYLIST_ROW_SELECTOR =
    'ytd-playlist-panel-video-renderer, ytd-playlist-panel-video-wrapper-renderer, ytd-playlist-video-renderer, ytd-rich-item-renderer, yt-lockup-view-model';
  const state = {
    order: 'asc',
    language: 'ja',
    panelCollapsed: false,
    panelPlacement: 'float',
    panelPosition: null,
    settingsLoaded: false,
    autoAdvance: true,
    sortedItems: [],
    dateByVideoId: Object.create(null),
    viewsByVideoId: Object.create(null),
    fetchStats: { ok: 0, httpError: 0, noDate: 0, noViews: 0, networkError: 0 },
    lastFetchDebug: '',
    loading: false,
    progress: { current: 0, total: 0, phaseKey: '' },
    panel: null,
    lastUrl: location.href,
    lastPathname: location.pathname,
    playlistId: sorter.getPlaylistIdFromUrl(location.href),
    visualObserver: null,
    visualObserverRoot: null,
    visualApplyTimer: 0,
    cachedApplyTimer: 0,
    cachedApplyDeadline: 0,
    cachedApplyReason: '',
    savedOrderApplyTimers: [],
    applyingVisualOrder: false,
    restoredPlaylistId: '',
    badgesEnabled: false,
    visualMode: 'idle',
    forceOrderWithoutBadges: false,
    statusRenderer: null,
    panelObserver: null,
    panelRemovalTimer: 0,
    trigger: null,
    embedActive: false,
    embedPending: true,
    embedGraceUntil: Date.now() + EMBED_GRACE_MS,
    embedSyncTimer: 0,
    popoverOpen: false,
    fallbackExpanded: false,
    drag: null,
    suppressClick: false,
    reorderTimestamps: [],
    reorderGaveUp: false,
    navigatingNext: false,
    truncatedTo: 0,
  };

  function isPlaylistWatchPage() {
    return Boolean(sorter.getVideoIdFromUrl(location.href) && sorter.getPlaylistIdFromUrl(location.href));
  }

  // YouTube plays pre-roll/mid-roll ads in the same <video> element as the
  // main content. The ended/timeupdate events fire for ads too, so we must
  // skip our advance logic while an ad is on screen.
  function isAdShowing() {
    const player = document.querySelector('#movie_player');
    return Boolean(player && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting')));
  }

  // A live stream's duration keeps growing while playback sits at the live
  // edge, so the "under 1.5 s left" check holds constantly and would pause or
  // advance mid-broadcast. `.ytp-live-badge` exists (hidden) on VODs too, so
  // only the time display's `ytp-live` class identifies a live stream.
  function isLiveNow() {
    return Boolean(document.querySelector('#movie_player .ytp-time-display.ytp-live'));
  }

  // Auto-advance only follows an order the user actually applied. Sorting on
  // `ended` while unsorted takes seconds; YouTube's native advance moves on
  // meanwhile, and our late navigation then reloads (or skips past) that video.
  function hasActiveSort() {
    return state.sortedItems.length > 0 && state.order !== 'native';
  }

  function isSupportedPlaylistPage() {
    const playlistId = sorter.getPlaylistIdFromUrl(location.href);
    return Boolean(playlistId && (location.pathname === '/watch' || location.pathname === '/playlist'));
  }

  function t(key, ...args) {
    return i18n.translate(state.language, key, ...args);
  }

  function renderStatus() {
    const node = state.panel && state.panel.querySelector('[data-ytpds-status]');
    if (node) node.textContent = state.statusRenderer ? state.statusRenderer() : t('ready');
    renderDebug();
    refreshIndicators();
  }

  // The dot on the compact icon / embedded trigger is the only hint left once
  // the panel is out of sight, so it tracks "a sort is applied on this page".
  function refreshIndicators() {
    const active = state.badgesEnabled && hasActiveSort();
    const icon = state.panel && state.panel.querySelector('[data-ytpds-icon]');
    if (icon) icon.classList.toggle('ytpds-indicator-on', active);
    if (state.trigger) state.trigger.classList.toggle('ytpds-indicator-on', active);
  }

  function setStatusKey(key, ...args) {
    state.statusRenderer = () => t(key, ...args);
    renderStatus();
  }

  function setSummaryStatus() {
    state.statusRenderer = () => buildSummaryText();
    renderStatus();
  }

  function isDebugEnabled() {
    try {
      return localStorage.getItem('ytpds:debug') === '1';
    } catch (_error) {
      return false;
    }
  }

  function debugLog(message, details) {
    if (!isDebugEnabled()) return;
    console.info('[ytpds]', message, details || '');
  }

  function setDebug(message, details) {
    state.lastFetchDebug = message;
    debugLog(message, details);
    renderDebug();
  }

  function renderDebug() {
    const node = state.panel && state.panel.querySelector('[data-ytpds-debug]');
    if (!node) return;
    const enabled = isDebugEnabled();
    node.hidden = !enabled;
    if (!enabled) return;
    const rows = getPlaylistRows();
    const badgeCount = document.querySelectorAll('.ytpds-date-badge').length;
    node.textContent = [
      state.lastFetchDebug || 'debug ready',
      `badges=${badgeCount}`,
      `rows=${rows.length}`,
      `enabled=${state.badgesEnabled}`,
      `mode=${state.visualMode}`,
    ].join(' | ');
  }

  function refreshPanelText() {
    if (!state.panel) return;
    const title = state.panel.querySelector('[data-ytpds-title]');
    const collapseButton = state.panel.querySelector('[data-ytpds-collapse]');
    const order = state.panel.querySelector('[data-ytpds-order]');
    const sortButton = state.panel.querySelector('[data-ytpds-sort]');
    const nextButton = state.panel.querySelector('[data-ytpds-next]');
    const autoButton = state.panel.querySelector('[data-ytpds-auto]');
    const iconButton = state.panel.querySelector('[data-ytpds-icon]');
    const header = state.panel.querySelector('[data-ytpds-drag]');
    if (title) title.textContent = t('title');
    if (collapseButton) {
      const label = state.embedActive ? t('close') : isFloatCollapsed() ? t('expand') : t('minimize');
      collapseButton.textContent = label;
      collapseButton.setAttribute('aria-label', label);
      collapseButton.setAttribute('aria-expanded', String(!isFloatCollapsed()));
    }
    if (iconButton) {
      iconButton.setAttribute('aria-label', t('openPanel'));
      iconButton.title = `${t('openPanel')} / ${t('dragHint')}`;
    }
    if (header) header.title = state.embedActive ? '' : t('dragHint');
    if (state.trigger) {
      state.trigger.setAttribute('aria-label', t('openPanel'));
      state.trigger.title = t('openPanel');
    }
    if (order) {
      order.setAttribute('aria-label', t('orderLabel'));
      const native = order.querySelector('option[value="native"]');
      const asc = order.querySelector('option[value="asc"]');
      const desc = order.querySelector('option[value="desc"]');
      const titleAsc = order.querySelector('option[value="title-asc"]');
      const titleDesc = order.querySelector('option[value="title-desc"]');
      if (native) native.textContent = t('normalOrder');
      if (asc) asc.textContent = t('oldestFirst');
      if (desc) desc.textContent = t('newestFirst');
      if (titleAsc) titleAsc.textContent = t('titleAsc');
      if (titleDesc) titleDesc.textContent = t('titleDesc');
      const durationAsc = order.querySelector('option[value="duration-asc"]');
      const durationDesc = order.querySelector('option[value="duration-desc"]');
      if (durationAsc) durationAsc.textContent = t('durationAsc');
      if (durationDesc) durationDesc.textContent = t('durationDesc');
      const viewsDesc = order.querySelector('option[value="views-desc"]');
      const viewsAsc = order.querySelector('option[value="views-asc"]');
      if (viewsDesc) viewsDesc.textContent = t('viewsDesc');
      if (viewsAsc) viewsAsc.textContent = t('viewsAsc');
      if (order.value !== state.order) order.value = state.order;
    }
    if (sortButton) sortButton.textContent = state.loading ? t('sorting') : t('sort');
    if (nextButton) nextButton.textContent = t('next');
    if (autoButton) autoButton.textContent = t('auto', state.autoAdvance);
    updateLoadingUi();
    renderStatus();
  }

  function ensurePanel() {
    if (!isSupportedPlaylistPage()) {
      if (state.panel && document.contains(state.panel) && !state.panelRemovalTimer) {
        state.panelRemovalTimer = setTimeout(() => {
          state.panelRemovalTimer = 0;
          if (!isSupportedPlaylistPage()) {
            if (state.panel) state.panel.remove();
            state.panel = null;
            removeTrigger();
            state.popoverOpen = false;
            state.embedActive = false;
          }
        }, 1000);
      } else if (state.panel && !document.contains(state.panel)) {
        state.panel = null;
      }
      return;
    }

    if (state.panelRemovalTimer) {
      clearTimeout(state.panelRemovalTimer);
      state.panelRemovalTimer = 0;
    }

    if (state.panel && document.contains(state.panel)) return;

    if (state.panel) {
      state.panel = null;
    }

    // A freshly created panel waits for the header again, so returning to a
    // playlist page does not flash the floating icon before the trigger mounts.
    if (state.panelPlacement === 'embedded' && !state.embedActive) {
      state.embedPending = true;
      state.embedGraceUntil = Date.now() + EMBED_GRACE_MS;
    }
    const panel = document.createElement('section');
    panel.className = 'ytpds-panel';
    panel.innerHTML = `
      <div class="ytpds-header" data-ytpds-drag>
        <button class="ytpds-icon-button" type="button" data-ytpds-icon hidden>
          <span class="ytpds-dot"></span>
        </button>
        <p class="ytpds-title" data-ytpds-title></p>
        <button class="ytpds-collapse" type="button" data-ytpds-collapse></button>
      </div>
      <div class="ytpds-body" data-ytpds-body>
        <select class="ytpds-select" data-ytpds-order>
          <option value="native"></option>
          <option value="asc"></option>
          <option value="desc"></option>
          <option value="title-asc"></option>
          <option value="title-desc"></option>
          <option value="duration-asc"></option>
          <option value="duration-desc"></option>
          <option value="views-desc"></option>
          <option value="views-asc"></option>
        </select>
        <div class="ytpds-row">
          <button class="ytpds-button" type="button" data-ytpds-sort></button>
          <button class="ytpds-button ytpds-button-primary" type="button" data-ytpds-next></button>
        </div>
        <div class="ytpds-row">
          <button class="ytpds-button" type="button" data-ytpds-auto></button>
        </div>
        <div class="ytpds-progress" data-ytpds-progress hidden>
          <div class="ytpds-progress-track">
            <div class="ytpds-progress-bar" data-ytpds-progress-bar></div>
          </div>
          <div class="ytpds-progress-label" data-ytpds-progress-label></div>
        </div>
        <div class="ytpds-status" data-ytpds-status></div>
        <div class="ytpds-debug" data-ytpds-debug hidden></div>
      </div>
    `;

    panel.querySelector('[data-ytpds-collapse]').addEventListener('click', () => {
      if (state.embedActive) {
        setPopoverOpen(false);
        return;
      }
      setFloatCollapsed(true);
    });
    panel.querySelector('[data-ytpds-icon]').addEventListener('click', () => setFloatCollapsed(false));
    attachDragHandlers(panel);
    panel.querySelector('[data-ytpds-order]').addEventListener('change', (event) => {
      const nextOrder = sorter.normalizeSortOrder(event.target.value);
      state.order = nextOrder;
      if (nextOrder === 'native') {
        restoreNativeOrder();
        clearSortState();
        return;
      }
      if (state.sortedItems.length > 0) {
        state.reorderGaveUp = false;
        state.reorderTimestamps = [];
        clearSavedOrderRetries();
        if (needsVideoMetadataForCurrentItems()) {
          refreshSortedItems();
          return;
        }
        state.sortedItems = sortWithCachedMetadata(state.sortedItems);
        applyCachedSortVisualOrder('selected order');
        saveSortState();
        setSummaryStatus();
      }
    });
    panel.querySelector('[data-ytpds-sort]').addEventListener('click', () => refreshSortedItems());
    panel.querySelector('[data-ytpds-next]').addEventListener('click', () => goNextByPublishDate());
    panel.querySelector('[data-ytpds-auto]').addEventListener('click', (event) => {
      state.autoAdvance = !state.autoAdvance;
      event.currentTarget.textContent = t('auto', state.autoAdvance);
      saveSettings();
      attachEndedHandler();
    });

    document.documentElement.appendChild(panel);
    state.panel = panel;
    updatePanelCollapsedUi();
    refreshPanelText();
    updateLoadingUi();
    scheduleEmbedSync(0);
  }

  // Three presentations share one panel element:
  // - embedded: hidden until the in-header trigger opens it as a popover
  // - floating expanded: the full panel at the saved corner offset
  // - floating collapsed: just the round icon at that offset
  // In embedded mode the floating icon is only a fallback (e.g. the user just
  // collapsed YouTube's playlist panel), so it starts as the icon regardless of
  // the saved float preference and expands only for this page view.
  function isFloatCollapsed() {
    if (state.embedActive) return false;
    if (state.panelPlacement === 'embedded') return !state.fallbackExpanded;
    return state.panelCollapsed;
  }

  function updatePanelCollapsedUi() {
    if (!state.panel) return;
    const panel = state.panel;
    const collapsed = isFloatCollapsed();
    panel.classList.toggle('ytpds-panel-collapsed', collapsed);
    panel.classList.toggle('ytpds-panel-popover', state.embedActive);
    // Stay hidden until the saved placement is known, otherwise an embedded-mode
    // user sees the floating default flash before settings arrive.
    panel.hidden =
      !state.settingsLoaded || state.embedPending || (state.embedActive && !state.popoverOpen);
    const body = panel.querySelector('[data-ytpds-body]');
    if (body) body.hidden = collapsed;
    const title = panel.querySelector('[data-ytpds-title]');
    if (title) title.hidden = collapsed;
    const collapseButton = panel.querySelector('[data-ytpds-collapse]');
    if (collapseButton) collapseButton.hidden = collapsed;
    const iconButton = panel.querySelector('[data-ytpds-icon]');
    if (iconButton) iconButton.hidden = !collapsed;
    if (state.trigger) state.trigger.setAttribute('aria-expanded', String(state.popoverOpen));
    refreshPanelText();
    positionPanel();
  }

  function setFloatCollapsed(collapsed) {
    if (state.panelPlacement === 'embedded') {
      state.fallbackExpanded = !collapsed;
      updatePanelCollapsedUi();
      return;
    }
    state.panelCollapsed = collapsed;
    updatePanelCollapsedUi();
    saveSettings();
  }

  function viewportSize() {
    const root = document.documentElement;
    return {
      width: (root && root.clientWidth) || window.innerWidth,
      height: (root && root.clientHeight) || window.innerHeight,
    };
  }

  function positionPanel() {
    const panel = state.panel;
    if (!panel || panel.hidden || state.drag) return;
    const viewport = viewportSize();
    if (state.embedActive) {
      if (!state.trigger || !state.trigger.isConnected) return;
      const pos = layout.popoverPosition(
        state.trigger.getBoundingClientRect(),
        panel.offsetWidth,
        panel.offsetHeight,
        viewport.width,
        viewport.height
      );
      Object.assign(panel.style, { left: `${pos.left}px`, top: `${pos.top}px`, right: 'auto', bottom: 'auto' });
      return;
    }
    Object.assign(
      panel.style,
      layout.floatStyle(state.panelPosition, panel.offsetWidth, panel.offsetHeight, viewport.width, viewport.height)
    );
  }

  function isRendered(element) {
    if (!element || !element.isConnected) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function ensureTrigger() {
    if (state.trigger) return state.trigger;
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'ytpds-trigger';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.innerHTML = '<span class="ytpds-dot"></span>';
    trigger.addEventListener('click', (event) => {
      // Clicks inside the watch-page playlist header bubble up to YouTube's
      // own handler, which would collapse/expand the playlist panel.
      event.preventDefault();
      event.stopPropagation();
      setPopoverOpen(!state.popoverOpen);
    });
    state.trigger = trigger;
    refreshPanelText();
    refreshIndicators();
    return trigger;
  }

  function removeTrigger() {
    if (state.trigger) state.trigger.remove();
  }

  function setPopoverOpen(open) {
    const next = Boolean(open && state.embedActive);
    if (next === state.popoverOpen) return;
    state.popoverOpen = next;
    updatePanelCollapsedUi();
    if (!next && state.trigger && state.panel && state.panel.contains(document.activeElement)) {
      state.trigger.focus();
    }
  }

  function scheduleEmbedSync(delay = EMBED_SYNC_DEBOUNCE_MS) {
    if (state.embedSyncTimer) return;
    state.embedSyncTimer = setTimeout(() => {
      state.embedSyncTimer = 0;
      syncEmbed();
    }, delay);
  }

  // Keeps exactly one trigger in the visible playlist header, or falls back to
  // the floating icon when no header can host it (layout change, collapsed
  // panel, YouTube DOM update), so the controls never become unreachable.
  function syncEmbed() {
    if (!state.panel || !isSupportedPlaylistPage()) return;
    const wantEmbed = state.panelPlacement === 'embedded';
    if (wantEmbed && state.embedActive && isRendered(state.trigger)) {
      if (state.popoverOpen) positionPanel();
      return;
    }
    const anchor = wantEmbed ? layout.findEmbedAnchor(document, location.pathname, isRendered) : null;
    if (anchor) {
      const trigger = ensureTrigger();
      const misplaced =
        trigger.parentElement !== anchor.parent || (anchor.before && trigger.nextSibling !== anchor.before);
      if (misplaced) anchor.parent.insertBefore(trigger, anchor.before);
      trigger.classList.toggle('ytpds-trigger-playlist', anchor.kind === 'playlist');
    } else {
      removeTrigger();
      // Losing the header mid-session is usually an SPA re-render; give it the
      // same grace as a fresh load before showing the floating icon.
      if (wantEmbed && state.embedActive) state.embedGraceUntil = Date.now() + EMBED_GRACE_MS;
    }
    const nextActive = Boolean(anchor);
    const nextPending = wantEmbed && !anchor && Date.now() < state.embedGraceUntil;
    if (nextActive !== state.embedActive || nextPending !== state.embedPending) {
      state.embedActive = nextActive;
      state.embedPending = nextPending;
      if (!nextActive) state.popoverOpen = false;
      if (nextActive) state.fallbackExpanded = false;
      updatePanelCollapsedUi();
    }
    if (nextPending) scheduleEmbedSync(300);
  }

  function attachDragHandlers(panel) {
    panel.addEventListener('pointerdown', (event) => {
      if (state.embedActive || event.button !== 0) return;
      const handle = event.target.closest('[data-ytpds-drag]');
      if (!handle) return;
      // The minimize button keeps its click; the collapsed icon is both the
      // drag handle and the expand button, told apart by DRAG_THRESHOLD_PX.
      if (event.target.closest('button, select') && !event.target.closest('[data-ytpds-icon]')) return;
      const rect = panel.getBoundingClientRect();
      // Capture on the grabbed element, not the panel: capturing on the panel
      // retargets the follow-up click to it and the icon never expands.
      const captureTarget = event.target.closest('[data-ytpds-icon]') || handle;
      state.drag = {
        captureTarget,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        left: rect.left,
        top: rect.top,
        moved: false,
      };
      // Without this the browser starts a native drag on the icon button and
      // ends our gesture with pointercancel instead of pointerup.
      event.preventDefault();
      captureTarget.setPointerCapture(event.pointerId);
    });
    panel.addEventListener('dragstart', (event) => {
      if (!state.embedActive) event.preventDefault();
    });
    const followPointer = (drag, event) => {
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      panel.classList.add('ytpds-dragging');
      const viewport = viewportSize();
      const left = Math.min(Math.max(drag.left + dx, 0), Math.max(0, viewport.width - panel.offsetWidth));
      const top = Math.min(Math.max(drag.top + dy, 0), Math.max(0, viewport.height - panel.offsetHeight));
      Object.assign(panel.style, { left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto' });
    };
    panel.addEventListener('pointermove', (event) => {
      const drag = state.drag;
      if (!drag || drag.pointerId !== event.pointerId) return;
      followPointer(drag, event);
    });
    const endDrag = (event) => {
      const drag = state.drag;
      if (!drag || drag.pointerId !== event.pointerId) return;
      // Coalesced or sparse pointermove events can leave the panel short of
      // where the pointer was released, so settle on the release point.
      if (event.type === 'pointerup') followPointer(drag, event);
      state.drag = null;
      panel.classList.remove('ytpds-dragging');
      if (drag.captureTarget.hasPointerCapture(event.pointerId)) {
        drag.captureTarget.releasePointerCapture(event.pointerId);
      }
      if (!drag.moved) return;
      const viewport = viewportSize();
      state.panelPosition = layout.positionFromRect(panel.getBoundingClientRect(), viewport.width, viewport.height);
      // The click that follows a drag must not toggle the panel.
      state.suppressClick = true;
      setTimeout(() => {
        state.suppressClick = false;
      }, 0);
      positionPanel();
      saveSettings();
    };
    panel.addEventListener('pointerup', endDrag);
    panel.addEventListener('pointercancel', endDrag);
    panel.addEventListener(
      'click',
      (event) => {
        if (!state.suppressClick) return;
        state.suppressClick = false;
        event.preventDefault();
        event.stopPropagation();
      },
      true
    );
  }

  function attachPopoverDismissHandlers() {
    document.addEventListener(
      'pointerdown',
      (event) => {
        if (!state.popoverOpen) return;
        const target = event.target;
        if (state.panel && state.panel.contains(target)) return;
        if (state.trigger && state.trigger.contains(target)) return;
        setPopoverOpen(false);
      },
      true
    );
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && state.popoverOpen) setPopoverOpen(false);
    });
    window.addEventListener('resize', () => positionPanel());
    window.addEventListener(
      'scroll',
      () => {
        if (state.popoverOpen) positionPanel();
      },
      { capture: true, passive: true }
    );
  }

  function ensurePanelObserver() {
    if (state.panelObserver || !document.documentElement) return;
    state.panelObserver = new MutationObserver(() => {
      if (!isSupportedPlaylistPage()) return;
      if (!state.panel || !document.contains(state.panel)) {
        state.panel = null;
        ensurePanel();
      }
      // YouTube mutates the DOM constantly; the debounce plus syncEmbed's fast
      // path keep this to one rect read per window while the trigger is live.
      scheduleEmbedSync();
    });
    state.panelObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  function setLoading(isLoading, phaseKey, current, total) {
    state.loading = isLoading;
    state.progress = {
      phaseKey: phaseKey || '',
      current: Number.isFinite(current) ? current : 0,
      total: Number.isFinite(total) ? total : 0,
    };
    updateLoadingUi();
  }

  function updateProgress(phaseKey, current, total) {
    state.progress = {
      phaseKey: phaseKey || state.progress.phaseKey,
      current: Number.isFinite(current) ? current : state.progress.current,
      total: Number.isFinite(total) ? total : state.progress.total,
    };
    updateLoadingUi();
  }

  function updateLoadingUi() {
    if (!state.panel) return;
    const sortButton = state.panel.querySelector('[data-ytpds-sort]');
    const nextButton = state.panel.querySelector('[data-ytpds-next]');
    const progress = state.panel.querySelector('[data-ytpds-progress]');
    const bar = state.panel.querySelector('[data-ytpds-progress-bar]');
    const label = state.panel.querySelector('[data-ytpds-progress-label]');
    if (sortButton) {
      sortButton.disabled = state.loading;
      sortButton.textContent = state.loading ? t('sorting') : t('sort');
    }
    if (nextButton) {
      nextButton.disabled = state.loading;
    }
    if (progress) {
      progress.hidden = !state.loading;
    }
    if (bar) {
      const ratio =
        state.progress.total > 0
          ? Math.max(0, Math.min(1, state.progress.current / state.progress.total))
          : 0.2;
      bar.style.width = `${Math.round(ratio * 100)}%`;
    }
    if (label) {
      const count =
        state.progress.total > 0
          ? ` ${state.progress.current}/${state.progress.total}`
          : '';
      const phase = state.progress.phaseKey ? t(state.progress.phaseKey) : t('defaultProgress');
      label.textContent = `${phase}${count}`;
    }
  }

  function buildSummaryText() {
    const sortKind = sorter.getSortKind(state.order);
    let known = state.sortedItems.length;
    if (sortKind === 'publish') {
      known = state.sortedItems.filter((item) => state.dateByVideoId[item.videoId]).length;
    } else if (sortKind === 'views') {
      known = state.sortedItems.filter((item) => Number.isFinite(state.viewsByVideoId[item.videoId])).length;
    }
    const missing = sortKind === 'views' ? state.fetchStats.noViews : state.fetchStats.noDate;
    const failed = state.fetchStats.httpError + missing + state.fetchStats.networkError;
    const debug =
      state.lastFetchDebug && failed && !state.lastFetchDebug.startsWith('visual ')
        ? state.lastFetchDebug
        : '';
    const base = t(
      'summary',
      state.sortedItems.length,
      state.order,
      sortKind,
      known,
      failed,
      state.fetchStats,
      debug
    );
    return state.truncatedTo ? `${base}${t('truncated', state.truncatedTo)}` : base;
  }

  async function refreshSortedItems() {
    if (state.loading) return;
    if (state.order === 'native') {
      restoreNativeOrder();
      await clearSortState();
      return;
    }
    debugLog('sort clicked', {
      url: location.href,
      playlistId: sorter.getPlaylistIdFromUrl(location.href),
      rows: getPlaylistRows().length,
    });
    ensurePanel();

    state.reorderGaveUp = false;
    state.reorderTimestamps = [];
    clearCachedSortApply();

    setLoading(true, 'loadingPhase', 0, 0);
    setStatusKey('loadingStatus');
    const restoreLoadedScroll = await loadAllPlaylistRows(MAX_ITEMS);

    setLoading(true, 'waitingPhase', 0, 0);
    setStatusKey('waitingStatus');

    let allItems = [];
    try {
      allItems = await waitForPlaylistItems();
    } finally {
      restoreLoadedScroll();
    }
    state.truncatedTo = allItems.length > MAX_ITEMS ? MAX_ITEMS : 0;
    const items = allItems.slice(0, MAX_ITEMS);
    if (items.length === 0) {
      setStatusKey('noItems');
      setLoading(false);
      return;
    }

    state.lastFetchDebug = '';
    state.fetchStats = { ok: 0, httpError: 0, noDate: 0, noViews: 0, networkError: 0 };
    if (requiresVideoMetadata()) {
      const viewsSort = sorter.getSortKind(state.order) === 'views';
      const phaseKey = viewsSort ? 'fetchingViewsPhase' : 'fetchingPhase';
      const statusKey = viewsSort ? 'fetchingViewsStatus' : 'fetchingStatus';
      updateProgress(phaseKey, 0, items.length);
      state.statusRenderer = () => t(statusKey, items.length);
      renderStatus();
      // View counts keep growing, so an explicit "Sort" in views order always
      // refetches them; publish dates never change and stay cached.
      await fetchVideoMetadata(items, { refreshViews: viewsSort, phaseKey, statusKey });
    }
    updateProgress('sortingPhase', items.length, items.length);
    state.sortedItems = sortWithCachedMetadata(items);
    state.badgesEnabled = true;
    clearSavedOrderRetries();
    state.visualMode = 'sorted';
    applyVisualOrder();
    state.visualMode = 'badges';
    ensureVisualObserver();
    await saveSortState();
    setLoading(false);
    setSummaryStatus();
    renderDebug();
  }

  async function waitForPlaylistItems() {
    const deadline = Date.now() + 6000;
    let lastItems = [];
    while (Date.now() < deadline) {
      lastItems = extractItemsFromRows();
      if (lastItems.length > 0) return lastItems;
      await delay(200);
    }
    return lastItems;
  }

  // Build the sortable item list from the SAME row set that applyVisualOrder
  // reorders (getPlaylistRows). Using a different selector path here
  // (sorter.extractPlaylistItemsFromDocument) drifted and yielded fewer items
  // than getPlaylistRows, leaving rows beyond the matched set unsorted.
  function extractItemsFromRows() {
    const seen = new Set();
    const items = [];
    for (const row of getPlaylistRows()) {
      const videoId = getVideoIdFromRow(row);
      if (!videoId || seen.has(videoId)) continue;
      seen.add(videoId);
      const titleNode =
        (row.querySelector && (row.querySelector('#video-title') || row.querySelector('h3[title]') || row.querySelector('span[title]'))) ||
        null;
      const rawTitle =
        (titleNode &&
          ((titleNode.getAttribute && titleNode.getAttribute('title')) ||
            (titleNode.textContent || '').trim())) ||
        videoId;
      const durationNode =
        (row.querySelector &&
          (row.querySelector('ytd-thumbnail-overlay-time-status-renderer #text') ||
            row.querySelector('span.ytd-thumbnail-overlay-time-status-renderer') ||
            row.querySelector('badge-shape'))) ||
        null;
      const duration = (durationNode && (durationNode.textContent || '').replace(/\s+/g, '').trim()) || '';
      items.push({
        videoId,
        title: String(rawTitle).replace(/\s+/g, ' ').trim(),
        duration,
        originalIndex: items.length,
      });
    }
    return items;
  }

  function requiresVideoMetadata() {
    const kind = sorter.getSortKind(state.order);
    return kind === 'publish' || kind === 'views';
  }

  function needsVideoMetadataForCurrentItems() {
    const kind = sorter.getSortKind(state.order);
    if (kind === 'publish') return state.sortedItems.some((item) => !state.dateByVideoId[item.videoId]);
    if (kind === 'views') {
      return state.sortedItems.some((item) => !Number.isFinite(state.viewsByVideoId[item.videoId]));
    }
    return false;
  }

  function sortWithCachedMetadata(items) {
    return sorter.sortItems(items, state.dateByVideoId, state.order, state.viewsByVideoId);
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // YouTube renders playlist rows lazily (~100 at a time). Scroll the last row
  // into view repeatedly so the continuation loads every row into the DOM
  // before extraction; otherwise items beyond the first batch are never sorted.
  async function loadAllPlaylistRows(maxItems) {
    const deadline = Date.now() + LOAD_ALL_TIMEOUT_MS;
    const restoreScrollY = window.scrollY;
    const restoreElementScrollTops = new Map();
    let lastCount = -1;
    let stableTicks = 0;
    let restored = false;
    function restoreScroll() {
      if (restored) return;
      restored = true;
      for (const [element, scrollTop] of restoreElementScrollTops) {
        if (document.contains(element)) element.scrollTop = scrollTop;
      }
      window.scrollTo(0, restoreScrollY);
    }

    try {
      while (Date.now() < deadline) {
        const rows = getPlaylistRows();
        const count = rows.length;
        updateProgress('loadingPhase', count, maxItems);
        if (count >= maxItems) break;
        if (count === lastCount) {
          stableTicks += 1;
          if (stableTicks >= LOAD_ALL_STABLE_TICKS) break;
        } else {
          stableTicks = 0;
          lastCount = count;
        }
        const lastRow = rows[rows.length - 1];
        scrollPlaylistRowsTowardEnd(lastRow, restoreElementScrollTops);
        await delay(LOAD_ALL_STEP_MS);
      }
    } catch (error) {
      restoreScroll();
      throw error;
    }
    debugLog('loaded all rows', { rows: getPlaylistRows().length, maxItems, stableTicks });
    return restoreScroll;
  }

  function scrollPlaylistRowsTowardEnd(lastRow, restoreElementScrollTops) {
    if (!lastRow) return;
    for (const target of getPlaylistScrollTargets(lastRow)) {
      if (!restoreElementScrollTops.has(target)) {
        restoreElementScrollTops.set(target, target.scrollTop);
      }
      target.scrollTop = Math.max(
        target.scrollTop + Math.max(target.clientHeight * 0.9, 600),
        target.scrollHeight - target.clientHeight
      );
    }
    if (lastRow.scrollIntoView) {
      lastRow.scrollIntoView({ block: 'end', inline: 'nearest' });
    }
    window.scrollBy(0, Math.max(window.innerHeight * 0.8, 600));
  }

  function getPlaylistScrollTargets(lastRow) {
    const targets = [];
    const seen = new Set();
    function add(element) {
      if (!element || seen.has(element) || !isScrollableElement(element)) return;
      seen.add(element);
      targets.push(element);
    }

    const playlistRoot =
      lastRow.closest &&
      lastRow.closest('ytd-playlist-video-list-renderer, ytd-playlist-panel-renderer, yt-section-list-renderer, yt-item-section-renderer');
    if (playlistRoot) {
      add(playlistRoot);
      for (const selector of ['#contents', '#items']) {
        add(playlistRoot.querySelector(selector));
      }
    }

    let current = lastRow.parentElement;
    while (current && current !== document.documentElement) {
      add(current);
      current = current.parentElement;
    }
    add(document.scrollingElement || document.documentElement);
    return targets;
  }

  function isScrollableElement(element) {
    return Boolean(element && element.scrollHeight > element.clientHeight + 20);
  }

  // One watch-page fetch yields both the publish date and the view count, so
  // switching between date and views order later needs no extra requests.
  async function fetchVideoMetadata(items, options) {
    const { refreshViews, phaseKey, statusKey } = options;
    let cursor = 0;
    let completed = 0;
    async function worker() {
      while (cursor < items.length) {
        const item = items[cursor++];
        const hasDate = Boolean(state.dateByVideoId[item.videoId]);
        if (!hasDate || refreshViews) {
          const metadata = await fetchWatchMetadata(item.videoId);
          if (metadata.date) state.dateByVideoId[item.videoId] = metadata.date;
          else if (!hasDate) state.dateByVideoId[item.videoId] = null;
          if (Number.isFinite(metadata.views)) state.viewsByVideoId[item.videoId] = metadata.views;
        }
        completed += 1;
        updateProgress(phaseKey, completed, items.length);
        state.statusRenderer = () => t(statusKey, items.length, completed);
        renderStatus();
      }
    }
    await Promise.all(Array.from({ length: FETCH_CONCURRENCY }, () => worker()));
  }

  async function fetchWatchMetadata(videoId) {
    const url = new URL('/watch', location.origin);
    url.searchParams.set('v', videoId);
    url.searchParams.set('hl', 'en');
    url.searchParams.set('persist_hl', '1');
    url.searchParams.set('bpctr', '9999999999');
    url.searchParams.set('has_verified', '1');

    try {
      const response = await fetch(url.toString(), {
        cache: 'no-store',
        credentials: 'include',
      });
      if (!response.ok) {
        state.fetchStats.httpError += 1;
        state.lastFetchDebug = `${videoId} HTTP ${response.status}`;
        return { date: null, views: null };
      }
      const html = await response.text();
      const date = sorter.extractPublishDateFromHtml(html);
      const views = sorter.extractViewCountFromHtml(html);
      if (date) {
        state.fetchStats.ok += 1;
      } else {
        state.fetchStats.noDate += 1;
        state.lastFetchDebug = `${videoId} no date, ${html.length} bytes, title=${extractHtmlTitle(html)}`;
      }
      if (!Number.isFinite(views)) {
        state.fetchStats.noViews += 1;
        if (date) state.lastFetchDebug = `${videoId} no view count, ${html.length} bytes`;
      }
      return { date, views };
    } catch (error) {
      state.fetchStats.networkError += 1;
      state.lastFetchDebug = `${videoId} ${error && error.name ? error.name : 'network error'}`;
      return { date: null, views: null };
    }
  }

  function extractHtmlTitle(html) {
    const match = String(html).match(/<title[^>]*>([^<]*)<\/title>/i);
    return match ? match[1].trim().slice(0, 40) : 'none';
  }

  function getPlaylistRows() {
    const selectors =
      location.pathname === '/playlist'
        ? [
            'ytd-playlist-video-renderer',
            'ytd-playlist-video-list-renderer ytd-playlist-video-renderer',
            // 2025+ YouTube DOM: playlist items are yt-lockup-view-model inside yt-item-section-renderer
            'yt-item-section-renderer yt-lockup-view-model',
          ]
        : [
            'ytd-playlist-panel-video-renderer',
            'ytd-playlist-panel-video-wrapper-renderer',
            'ytd-playlist-panel-renderer a[href*="/watch"][href*="v="]',
            'ytd-playlist-video-renderer',
          ];
    const rows = [];
    const seen = new Set();
    for (const selector of selectors) {
      for (const candidate of document.querySelectorAll(selector)) {
        const row = normalizePlaylistRow(candidate);
        if (!row || seen.has(row)) continue;
        if (!getVideoIdFromRow(row)) continue;
        seen.add(row);
        rows.push(row);
      }
    }
    return rows;
  }

  function normalizePlaylistRow(candidate) {
    return sorter.normalizePlaylistRow(candidate);
  }

  function getVideoIdFromRow(row) {
    if (!row || !row.querySelector) return '';
    const anchor =
      row.matches && row.matches('a[href*="/watch"][href*="v="]')
        ? row
        : row.querySelector('a[href*="/watch"][href*="v="]');
    if (!anchor) return '';
    return sorter.getVideoIdFromUrl(anchor.href || anchor.getAttribute('href') || '');
  }

  function applyVisualOrder() {
    if (state.applyingVisualOrder || state.sortedItems.length === 0 || state.order === 'native') return;

    const rows = getPlaylistRows();
    if (rows.length === 0) return;

    const rowByVideoId = new Map();
    for (const row of rows) {
      const videoId = getVideoIdFromRow(row);
      if (videoId && !rowByVideoId.has(videoId)) {
        rowByVideoId.set(videoId, row);
      }
    }

    const sortedRows = state.sortedItems
      .map((item) => rowByVideoId.get(item.videoId))
      .filter(Boolean);
    if (sortedRows.length === 0) {
      setDebug(`visual rows=${rows.length}, matched=0`, {
        desired: state.sortedItems.map((item) => item.videoId).slice(0, 10),
        actual: rows.map((row) => getVideoIdFromRow(row)).slice(0, 10),
      });
      setSummaryStatus();
      return;
    }

    const parent = sortedRows[0].parentElement;
    if (!parent || sortedRows.some((row) => row.parentElement !== parent)) {
      if (state.badgesEnabled) {
        decorateRows(rowByVideoId);
        setDebug(`visual rows=${rows.length}, matched=${sortedRows.length}, mixed parents, decorated`, {
          badgeCount: document.querySelectorAll('.ytpds-date-badge').length,
        });
      } else {
        setDebug(`visual rows=${rows.length}, matched=${sortedRows.length}, mixed parents`);
      }
      setSummaryStatus();
      return;
    }

    const desiredOrder = state.sortedItems
      .filter((item) => rowByVideoId.has(item.videoId))
      .map((item) => item.videoId);
    if (sortedRows.every(isLockupWrapperRow)) {
      applyLockupCssOrder(parent, desiredOrder, rowByVideoId);
      state.reorderTimestamps = [];
      state.reorderGaveUp = false;
      if (state.badgesEnabled) {
        decorateRows(rowByVideoId);
      }
      setDebug(`visual rows=${rows.length}, matched=${sortedRows.length}, css sorted`, {
        badgeCount: document.querySelectorAll('.ytpds-date-badge').length,
      });
      return;
    }
    // Compare only the sorted videos' relative order. Rows that are not part of
    // the sorted set (duplicates, unfetchable, lazily added) must be excluded,
    // otherwise the length mismatch makes sameOrder() never converge and the
    // 1.5s interval reorders forever -> thumbnail flicker.
    const desiredSet = new Set(desiredOrder);
    const currentOrder = Array.from(parent.children)
      .filter((node) => desiredSet.has(getVideoIdFromRow(node)))
      .map((node) => getVideoIdFromRow(node));
    if (sameOrder(currentOrder, desiredOrder)) {
      state.reorderTimestamps = [];
      if (state.badgesEnabled) {
        decorateRows(rowByVideoId);
      }
      setDebug(`visual rows=${rows.length}, matched=${sortedRows.length}, already sorted`, {
        badgeCount: document.querySelectorAll('.ytpds-date-badge').length,
      });
      return;
    }

    if (!state.badgesEnabled && state.visualMode !== 'sorted' && !state.forceOrderWithoutBadges) {
      state.badgesEnabled = false;
      setDebug(`visual rows=${rows.length}, matched=${sortedRows.length}, native order detected`);
      setSummaryStatus();
      return;
    }

    // Reordering rows moves thumbnail <img> nodes; if YouTube keeps re-rendering
    // the list (large playlists) we never converge and the thumbnails flicker.
    // Detect repeated reorders in a short window and stop moving the DOM, keeping
    // only the order-number badges (playback order still works via Next/auto).
    if (state.reorderGaveUp) {
      if (state.badgesEnabled) decorateRows(rowByVideoId);
      setDebug(`visual rows=${rows.length}, matched=${sortedRows.length}, reorder paused`, {
        badgeCount: document.querySelectorAll('.ytpds-date-badge').length,
      });
      return;
    }
    const reorderNow = Date.now();
    state.reorderTimestamps = state.reorderTimestamps.filter(
      (ts) => reorderNow - ts < REORDER_THRASH_WINDOW_MS
    );
    state.reorderTimestamps.push(reorderNow);
    if (state.reorderTimestamps.length > REORDER_THRASH_LIMIT) {
      state.reorderGaveUp = true;
      if (state.badgesEnabled) decorateRows(rowByVideoId);
      setDebug(`visual rows=${rows.length}, matched=${sortedRows.length}, reorder gave up (thrash)`, {
        badgeCount: document.querySelectorAll('.ytpds-date-badge').length,
      });
      return;
    }

    state.applyingVisualOrder = true;
    try {
      const marker = document.createComment('ytpds-order-marker');
      parent.insertBefore(marker, sortedRows[0]);
      for (let i = desiredOrder.length - 1; i >= 0; i -= 1) {
        const row = rowByVideoId.get(desiredOrder[i]);
        if (row && row.parentElement === parent) {
          parent.insertBefore(row, marker.nextSibling);
        }
      }
      marker.remove();
      decorateRows(rowByVideoId);
      setDebug(`visual rows=${rows.length}, matched=${sortedRows.length}, sorted`, {
        badgeCount: document.querySelectorAll('.ytpds-date-badge').length,
      });
    } finally {
      setTimeout(() => {
        state.applyingVisualOrder = false;
      }, 300);
    }
  }

  function isLockupWrapperRow(row) {
    return Boolean(
      row &&
        row.firstElementChild &&
        row.firstElementChild.matches &&
        row.firstElementChild.matches('yt-lockup-view-model')
    );
  }

  function applyLockupCssOrder(parent, desiredOrder, rowByVideoId) {
    const orderByVideoId = new Map(
      desiredOrder.map((videoId, index) => [videoId, index])
    );
    parent.classList.add('ytpds-lockup-list');
    let unmatchedIndex = desiredOrder.length;
    for (const row of Array.from(parent.children)) {
      if (!isLockupWrapperRow(row)) continue;
      const videoId = getVideoIdFromRow(row);
      const order = orderByVideoId.has(videoId)
        ? orderByVideoId.get(videoId)
        : unmatchedIndex++;
      row.classList.add('ytpds-lockup-row');
      row.style.setProperty('--ytpds-order', String(order));
    }
  }

  function clearLockupCssOrder() {
    for (const parent of document.querySelectorAll('.ytpds-lockup-list')) {
      parent.classList.remove('ytpds-lockup-list');
      for (const row of parent.querySelectorAll('.ytpds-lockup-row')) {
        row.classList.remove('ytpds-lockup-row');
        row.style.removeProperty('--ytpds-order');
      }
    }
  }

  function getCurrentVisualOrder(parent, desiredSet) {
    const rows = Array.from(parent.children).filter((node) =>
      desiredSet.has(getVideoIdFromRow(node))
    );
    if (parent.classList.contains('ytpds-lockup-list')) {
      rows.sort((left, right) => {
        const leftOrder = Number(left.style.getPropertyValue('--ytpds-order'));
        const rightOrder = Number(right.style.getPropertyValue('--ytpds-order'));
        return leftOrder - rightOrder;
      });
    }
    return rows.map((node) => getVideoIdFromRow(node));
  }

  function sameOrder(left, right) {
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i += 1) {
      if (left[i] !== right[i]) return false;
    }
    return true;
  }

  function decorateRows(rowByVideoId) {
    if (!state.badgesEnabled) {
      clearDecorations();
      return;
    }
    const currentVideoId = sorter.getVideoIdFromUrl(location.href);
    const desiredVideoIds = new Set(state.sortedItems.map((item) => item.videoId));
    const decoratedVideoIds = new Set();
    let attempted = 0;
    for (const row of getPlaylistRows()) {
      const videoId = getVideoIdFromRow(row);
      if (!desiredVideoIds.has(videoId) && row.dataset.ytpdsSorted === '1') {
        row.classList.remove('ytpds-current-video');
        delete row.dataset.ytpdsSorted;
        delete row.dataset.ytpdsSortIndex;
        const badge = row.querySelector('.ytpds-date-badge');
        if (badge) badge.remove();
      }
    }
    state.sortedItems.forEach((item, index) => {
      const row = rowByVideoId.get(item.videoId);
      if (!row) return;
      decoratedVideoIds.add(item.videoId);
      attempted += 1;

      const isCurrent = item.videoId === currentVideoId;
      if (row.classList.contains('ytpds-current-video') !== isCurrent) {
        row.classList.toggle('ytpds-current-video', isCurrent);
      }
      if (row.dataset.ytpdsSorted !== '1') {
        row.dataset.ytpdsSorted = '1';
      }
      const sortIndex = String(index + 1);
      if (row.dataset.ytpdsSortIndex !== sortIndex) {
        row.dataset.ytpdsSortIndex = sortIndex;
      }

      const badge = ensureBadge(row);
      const badgeText = t(
        'badge',
        index + 1,
        getBadgeDetail(item),
        state.order
      );
      if (badge.textContent !== badgeText) {
        badge.textContent = badgeText;
      }
    });
    const beforePrune = document.querySelectorAll('.ytpds-date-badge').length;
    pruneOrphanBadges(decoratedVideoIds);
    debugLog('decorate rows', {
      attempted,
      decoratedVideoIds: decoratedVideoIds.size,
      beforePrune,
      afterPrune: document.querySelectorAll('.ytpds-date-badge').length,
    });
  }

  function safelyDecorateRows(rowByVideoId) {
    if (state.applyingVisualOrder) return;
    state.applyingVisualOrder = true;
    try {
      decorateRows(rowByVideoId);
    } finally {
      setTimeout(() => {
        state.applyingVisualOrder = false;
      }, 150);
    }
  }

  function clearDecorations() {
    for (const row of getPlaylistRows()) {
      row.classList.remove('ytpds-current-video');
      row.classList.remove('ytpds-badge-overlay');
      if (row.dataset.ytpdsSorted) {
        delete row.dataset.ytpdsSorted;
      }
      if (row.dataset.ytpdsSortIndex) {
        delete row.dataset.ytpdsSortIndex;
      }
    }
    for (const badge of document.querySelectorAll('.ytpds-date-badge')) {
      badge.remove();
    }
  }

  function restoreNativeOrder() {
    state.badgesEnabled = false;
    clearCachedSortApply();
    clearSavedOrderRetries();
    state.visualMode = 'idle';
    // Modern playlist rows keep their native DOM order and are sorted only by
    // CSS, so removing these properties restores YouTube's order immediately.
    clearLockupCssOrder();
    applyOrderByItems(
      [...state.sortedItems].sort((left, right) => left.originalIndex - right.originalIndex),
      'native order'
    );
    clearDecorations();
    setStatusKey('nativeRestored');
  }

  function applyOrderByItems(items, reason) {
    if (state.applyingVisualOrder || items.length === 0) return false;
    const rows = getPlaylistRows();
    if (rows.length === 0) return false;

    const rowByVideoId = new Map();
    for (const row of rows) {
      const videoId = getVideoIdFromRow(row);
      if (videoId && !rowByVideoId.has(videoId)) {
        rowByVideoId.set(videoId, row);
      }
    }

    const desiredOrder = items
      .map((item) => item.videoId)
      .filter((videoId) => rowByVideoId.has(videoId));
    if (desiredOrder.length === 0) return false;

    const sortedRows = desiredOrder.map((videoId) => rowByVideoId.get(videoId)).filter(Boolean);
    const parent = sortedRows[0] && sortedRows[0].parentElement;
    if (!parent || sortedRows.some((row) => row.parentElement !== parent)) {
      debugLog(`${reason} skipped`, {
        rows: rows.length,
        matched: sortedRows.length,
        cause: 'mixed parents',
      });
      return false;
    }

    const desiredSet = new Set(desiredOrder);
    const currentOrder = getCurrentVisualOrder(parent, desiredSet);
    if (sameOrder(currentOrder, desiredOrder)) {
      debugLog(`${reason} already applied`, {
        rows: rows.length,
        matched: sortedRows.length,
      });
      return true;
    }

    state.applyingVisualOrder = true;
    try {
      const marker = document.createComment('ytpds-native-order-marker');
      parent.insertBefore(marker, sortedRows[0]);
      for (let i = desiredOrder.length - 1; i >= 0; i -= 1) {
        const row = rowByVideoId.get(desiredOrder[i]);
        if (row && row.parentElement === parent) {
          parent.insertBefore(row, marker.nextSibling);
        }
      }
      marker.remove();
      debugLog(`${reason} applied`, {
        rows: rows.length,
        matched: sortedRows.length,
      });
      return true;
    } finally {
      setTimeout(() => {
        state.applyingVisualOrder = false;
      }, 300);
    }
  }

  function pruneOrphanBadges(decoratedVideoIds) {
    for (const badge of document.querySelectorAll('.ytpds-date-badge')) {
      const row = badge.closest(
        'ytd-playlist-panel-video-renderer, ytd-playlist-panel-video-wrapper-renderer, ytd-playlist-video-renderer, ytd-rich-item-renderer, yt-lockup-view-model, a[href*="/watch"][href*="v="]'
      );
      const videoId = getVideoIdFromRow(row);
      if (!row || !decoratedVideoIds.has(videoId)) {
        if (row) row.classList.remove('ytpds-badge-overlay');
        badge.remove();
      }
    }
  }

  function ensureBadge(row) {
    let badge = row.querySelector('.ytpds-date-badge');
    const badgeTarget = getBadgeTarget(row);

    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'ytpds-date-badge';
    }
    row.classList.toggle('ytpds-badge-overlay', badgeTarget.overlay);
    if (badge.parentElement !== badgeTarget.target) {
      badgeTarget.target.appendChild(badge);
    }
    return badge;
  }

  function getBadgeTarget(row) {
    const isWatchPanelRow =
      row.matches &&
      row.matches('ytd-playlist-panel-video-renderer, ytd-playlist-panel-video-wrapper-renderer');
    const isLockupRow =
      (row.matches && row.matches('yt-lockup-view-model')) ||
      Boolean(row.querySelector && row.querySelector('yt-lockup-view-model'));
    const target = row.querySelector(
      isWatchPanelRow
        ? '#meta, .metadata-wrapper, .metadata-info, #byline-container, #byline, #video-info, #details, .metadata'
        : isLockupRow
          ? '.ytLockupMetadataViewModelTextContainer, yt-lockup-metadata-view-model, #meta, #byline-container, #video-info'
          : '#meta, #byline-container, #video-info, .metadata, #video-title'
    );

    if (target) {
      return { target, overlay: false };
    }
    return { target: row, overlay: isWatchPanelRow };
  }

  function ensureVisualObserver() {
    const root =
      document.querySelector('ytd-playlist-panel-renderer') ||
      document.querySelector('ytd-playlist-video-list-renderer') ||
      document.querySelector('yt-item-section-renderer') ||
      document;
    if (state.visualObserver && state.visualObserverRoot === root) return;
    if (state.visualObserver) {
      state.visualObserver.disconnect();
    }

    const observer = new MutationObserver((mutations) => {
      if (state.applyingVisualOrder || state.sortedItems.length === 0) return;
      // During load/fetch the rows grow as we auto-scroll; reordering the stale
      // sorted set here would burn the thrash budget before the real sort runs.
      if (state.loading) return;
      if (!mutations.some(shouldReapplyForMutation)) return;
      clearTimeout(state.visualApplyTimer);
      state.visualApplyTimer = setTimeout(() => {
        if (!state.badgesEnabled) {
          applySavedOrderWithoutBadges();
        } else {
          applyVisualOrder();
        }
      }, 120);
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
    });
    state.visualObserver = observer;
    state.visualObserverRoot = root;
  }

  function isOwnVisualMutation(mutation) {
    if (mutation.type === 'attributes') {
      if (mutation.target.closest && mutation.target.closest('.ytpds-date-badge')) return true;
      if (
        mutation.attributeName === 'data-ytpds-sorted' ||
        mutation.attributeName === 'data-ytpds-sort-index'
      ) {
        return true;
      }
      if (mutation.attributeName === 'class') {
        return onlyClassTokenChanged(
          mutation.oldValue || '',
          mutation.target.getAttribute('class') || '',
          ['ytpds-current-video']
        );
      }
    }
    if (mutation.type === 'childList') {
      const nodes = Array.from(mutation.addedNodes).concat(Array.from(mutation.removedNodes));
      return nodes.length > 0 && nodes.every(isYtpdsArtifactNode);
    }
    return false;
  }

  function isYtpdsArtifactNode(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
    return (
      node.classList.contains('ytpds-date-badge') ||
      Boolean(node.querySelector && node.querySelector('.ytpds-date-badge'))
    );
  }

  function shouldReapplyForMutation(mutation) {
    if (isOwnVisualMutation(mutation)) return false;
    if (mutation.type !== 'childList') return false;
    const nodes = Array.from(mutation.addedNodes).concat(Array.from(mutation.removedNodes));
    return nodes.some(isPlaylistStructureNode);
  }

  function isPlaylistStructureNode(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
    return (
      (node.matches && node.matches(PLAYLIST_ROW_SELECTOR)) ||
      Boolean(node.querySelector && node.querySelector(PLAYLIST_ROW_SELECTOR))
    );
  }

  function onlyClassTokenChanged(oldValue, newValue, allowedTokens) {
    const before = new Set(String(oldValue).split(/\s+/).filter(Boolean));
    const after = new Set(String(newValue).split(/\s+/).filter(Boolean));
    const changed = [];
    for (const token of before) {
      if (!after.has(token)) changed.push(token);
    }
    for (const token of after) {
      if (!before.has(token)) changed.push(token);
    }
    return changed.length > 0 && changed.every((token) => allowedTokens.includes(token));
  }

  function hasDesiredDomOrder() {
    if (state.sortedItems.length === 0) return true;
    const snapshot = getVisualOrderSnapshot();
    return Boolean(snapshot && snapshot.orderMatches);
  }

  function getVisualOrderSnapshot() {
    const rows = getPlaylistRows();
    if (rows.length === 0) return null;

    const rowByVideoId = new Map();
    for (const row of rows) {
      const videoId = getVideoIdFromRow(row);
      if (videoId && !rowByVideoId.has(videoId)) rowByVideoId.set(videoId, row);
    }

    const desiredOrder = state.sortedItems
      .filter((item) => rowByVideoId.has(item.videoId))
      .map((item) => item.videoId);
    if (desiredOrder.length === 0) return null;

    const sortedRows = desiredOrder.map((videoId) => rowByVideoId.get(videoId)).filter(Boolean);
    const parent = sortedRows[0] && sortedRows[0].parentElement;
    if (!parent || sortedRows.some((row) => row.parentElement !== parent)) {
      return {
        rows,
        rowByVideoId,
        desiredOrder,
        currentOrder: [],
        matchedCount: desiredOrder.length,
        allVisibleMatched: desiredOrder.length === rows.length,
        orderMatches: false,
      };
    }

    const desiredSet = new Set(desiredOrder);
    const currentOrder = getCurrentVisualOrder(parent, desiredSet);

    return {
      rows,
      rowByVideoId,
      desiredOrder,
      currentOrder,
      matchedCount: desiredOrder.length,
      allVisibleMatched: desiredOrder.length === rows.length,
      orderMatches: sameOrder(currentOrder, desiredOrder),
    };
  }

  function tryAutoEnableSavedBadges(reason) {
    if (state.badgesEnabled || state.sortedItems.length === 0) return false;
    const snapshot = getVisualOrderSnapshot();
    if (!snapshot || !snapshot.allVisibleMatched || !snapshot.orderMatches) {
      debugLog('auto badges skipped', {
        reason,
        rows: snapshot ? snapshot.rows.length : 0,
        matched: snapshot ? snapshot.matchedCount : 0,
        orderMatches: Boolean(snapshot && snapshot.orderMatches),
      });
      return false;
    }

    state.badgesEnabled = true;
    state.visualMode = 'badges';
    decorateRows(snapshot.rowByVideoId);
    setDebug(`auto badges enabled (${reason})`, {
      rows: snapshot.rows.length,
      matched: snapshot.matchedCount,
      badgeCount: document.querySelectorAll('.ytpds-date-badge').length,
    });
    setSummaryStatus();
    return true;
  }

  function storageKeyForPlaylist(playlistId) {
    return `ytpds:${playlistId}`;
  }

  function canUseChromeStorage() {
    return Boolean(
      typeof chrome !== 'undefined' &&
        chrome.storage &&
        chrome.storage.local &&
        chrome.storage.local.get &&
        chrome.storage.local.set
    );
  }

  function storageGet(key) {
    if (!canUseChromeStorage()) return Promise.resolve(null);
    return new Promise((resolve) => {
      chrome.storage.local.get(key, (result) => {
        resolve(result && result[key] ? result[key] : null);
      });
    });
  }

  function storageSet(key, value) {
    if (!canUseChromeStorage()) return Promise.resolve();
    return new Promise((resolve) => {
      chrome.storage.local.set({ [key]: value }, () => resolve());
    });
  }

  function storageRemove(key) {
    if (!canUseChromeStorage()) return Promise.resolve();
    return new Promise((resolve) => {
      chrome.storage.local.remove(key, () => resolve());
    });
  }

  async function restoreSettings() {
    const saved = await storageGet(SETTINGS_KEY);
    state.language = i18n.normalizeLanguage(saved && saved.language);
    state.panelCollapsed = Boolean(saved && saved.panelCollapsed);
    state.panelPlacement = layout.normalizePlacement(saved && saved.panelPlacement);
    state.panelPosition = layout.normalizePosition(saved && saved.panelPosition);
    state.autoAdvance =
      !saved || typeof saved.autoAdvance !== 'boolean' ? true : saved.autoAdvance;
    state.settingsLoaded = true;
    ensurePanel();
    syncEmbed();
    updatePanelCollapsedUi();
    refreshPanelText();
    if (state.badgesEnabled && state.sortedItems.length > 0) {
      applyVisualOrder();
    }
  }

  async function saveSettings() {
    // Merge into what is stored so keys written by the popup (or a newer
    // version) are not dropped by this tab's copy of the settings.
    const saved = await storageGet(SETTINGS_KEY);
    await storageSet(SETTINGS_KEY, {
      ...(saved || {}),
      language: state.language,
      panelCollapsed: state.panelCollapsed,
      autoAdvance: state.autoAdvance,
      panelPlacement: state.panelPlacement,
      panelPosition: state.panelPosition,
    });
  }

  function attachSettingsChangeHandler() {
    if (
      typeof chrome === 'undefined' ||
      !chrome.storage ||
      !chrome.storage.onChanged ||
      !chrome.storage.onChanged.addListener
    ) {
      return;
    }

    chrome.storage.onChanged.addListener((changes, areaName) => {
      const changed = changes && changes[SETTINGS_KEY];
      if (areaName !== 'local' || !changed || !changed.newValue) return;
      const nextLanguage = i18n.normalizeLanguage(changed.newValue.language);
      const nextPanelCollapsed = Boolean(changed.newValue.panelCollapsed);
      const nextAutoAdvance =
        typeof changed.newValue.autoAdvance !== 'boolean'
          ? true
          : changed.newValue.autoAdvance;
      const nextPlacement = layout.normalizePlacement(changed.newValue.panelPlacement);
      const nextPosition = layout.normalizePosition(changed.newValue.panelPosition);
      const languageChanged = nextLanguage !== state.language;
      const collapsedChanged = nextPanelCollapsed !== state.panelCollapsed;
      const autoAdvanceChanged = nextAutoAdvance !== state.autoAdvance;
      const placementChanged = nextPlacement !== state.panelPlacement;
      const positionChanged = !layout.samePosition(nextPosition, state.panelPosition);
      if (
        !languageChanged &&
        !collapsedChanged &&
        !autoAdvanceChanged &&
        !placementChanged &&
        !positionChanged
      ) {
        return;
      }
      state.language = nextLanguage;
      state.panelCollapsed = nextPanelCollapsed;
      state.autoAdvance = nextAutoAdvance;
      state.panelPlacement = nextPlacement;
      state.panelPosition = nextPosition;
      ensurePanel();
      if (placementChanged) syncEmbed();
      updatePanelCollapsedUi();
      refreshPanelText();
      if (state.badgesEnabled && state.sortedItems.length > 0) {
        applyVisualOrder();
      }
    });
  }

  async function saveSortState() {
    const playlistId = sorter.getPlaylistIdFromUrl(location.href);
    if (!playlistId || state.sortedItems.length === 0 || state.order === 'native') return;
    await storageSet(storageKeyForPlaylist(playlistId), {
      playlistId,
      order: state.order,
      sortedItems: state.sortedItems,
      dateByVideoId: Object.assign({}, state.dateByVideoId),
      viewsByVideoId: Object.assign({}, state.viewsByVideoId),
      savedAt: Date.now(),
    });
  }

  async function clearSortState() {
    const playlistId = sorter.getPlaylistIdFromUrl(location.href);
    if (!playlistId) return;
    state.restoredPlaylistId = '';
    clearCachedSortApply();
    clearSavedOrderRetries();
    await storageRemove(storageKeyForPlaylist(playlistId));
  }

  function getBadgeDetail(item) {
    const sortKind = sorter.getSortKind(state.order);
    if (sortKind === 'title') return item.title || item.videoId;
    if (sortKind === 'duration') return '';
    if (sortKind === 'views') {
      const views = state.viewsByVideoId[item.videoId];
      return Number.isFinite(views) ? t('viewCount', views) : t('unknownViews');
    }
    return state.dateByVideoId[item.videoId] || t('unknownDate');
  }

  function applyCachedSortVisualOrder(reason) {
    if (state.sortedItems.length === 0 || state.order === 'native') return;
    clearCachedSortApply();
    clearSavedOrderRetries();
    state.badgesEnabled = true;
    state.forceOrderWithoutBadges = false;
    state.cachedApplyDeadline = Date.now() + CACHED_APPLY_TIMEOUT_MS;
    state.cachedApplyReason = reason;
    runCachedSortApplyLoop(reason);
  }

  function runCachedSortApplyLoop(reason) {
    if (state.cachedApplyTimer) {
      clearTimeout(state.cachedApplyTimer);
      state.cachedApplyTimer = 0;
    }
    if (
      state.sortedItems.length === 0 ||
      state.order === 'native' ||
      reason !== state.cachedApplyReason
    ) {
      return;
    }

    state.badgesEnabled = true;
    state.forceOrderWithoutBadges = false;
    state.visualMode = 'sorted';
    applyVisualOrder();
    state.visualMode = 'badges';
    ensureVisualObserver();
    highlightCurrentVideo();

    const snapshot = getVisualOrderSnapshot();
    const matched = snapshot ? snapshot.matchedCount : 0;
    const rows = snapshot ? snapshot.rows.length : getPlaylistRows().length;
    if (matched > 0 && (snapshot.orderMatches || state.reorderGaveUp)) {
      debugLog(`${reason} applied after playlist load`, {
        rows,
        matched,
        order: state.order,
        items: state.sortedItems.length,
      });
      clearCachedSortApply();
      return;
    }

    if (Date.now() >= state.cachedApplyDeadline) {
      debugLog(`${reason} apply timeout`, {
        rows,
        matched,
        order: state.order,
        items: state.sortedItems.length,
      });
      clearCachedSortApply();
      return;
    }

    state.cachedApplyTimer = setTimeout(
      () => runCachedSortApplyLoop(reason),
      CACHED_APPLY_STEP_MS
    );
    debugLog(`${reason} waiting for playlist rows`, {
      rows,
      matched,
      order: state.order,
      items: state.sortedItems.length,
      url: location.href,
    });
  }

  function clearCachedSortApply() {
    if (state.cachedApplyTimer) {
      clearTimeout(state.cachedApplyTimer);
      state.cachedApplyTimer = 0;
    }
    state.cachedApplyDeadline = 0;
    state.cachedApplyReason = '';
  }

  async function restoreSortState() {
    ensurePanel();
    const playlistId = sorter.getPlaylistIdFromUrl(location.href);
    if (!playlistId || state.restoredPlaylistId === playlistId) return;
    const saved = await storageGet(storageKeyForPlaylist(playlistId));
    if (!saved || !Array.isArray(saved.sortedItems) || saved.sortedItems.length === 0) return;

    state.restoredPlaylistId = playlistId;
    state.order = sorter.normalizeSortOrder(saved.order);
    state.sortedItems = saved.sortedItems;
    state.dateByVideoId = Object.assign(Object.create(null), saved.dateByVideoId || {});
    state.viewsByVideoId = Object.assign(Object.create(null), saved.viewsByVideoId || {});
    state.badgesEnabled = true;
    const select = state.panel && state.panel.querySelector('[data-ytpds-order]');
    if (select) select.value = state.order;
    applyCachedSortVisualOrder('saved order');
    setSummaryStatus();
    ensurePanel();
  }

  function applySavedOrderWithoutBadges() {
    state.badgesEnabled = false;
    state.forceOrderWithoutBadges = true;
    try {
      state.visualMode = 'sorted';
      applyVisualOrder();
      clearDecorations();
    } finally {
      state.visualMode = 'badges';
      state.forceOrderWithoutBadges = false;
    }
    tryAutoEnableSavedBadges('saved order');
  }

  function scheduleSavedOrderApply(ms) {
    const timer = setTimeout(() => {
      state.savedOrderApplyTimers = state.savedOrderApplyTimers.filter((item) => item !== timer);
      if (state.sortedItems.length > 0 && !state.badgesEnabled) {
        applySavedOrderWithoutBadges();
      } else if (state.sortedItems.length > 0) {
        tryAutoEnableSavedBadges(`saved order ${ms}ms`);
      }
    }, ms);
    state.savedOrderApplyTimers.push(timer);
  }

  function scheduleSavedOrderRetries() {
    clearSavedOrderRetries();
    scheduleSavedOrderApply(250);
    scheduleSavedOrderApply(1000);
    scheduleSavedOrderApply(2500);
  }

  function clearSavedOrderRetries() {
    for (const timer of state.savedOrderApplyTimers) {
      clearTimeout(timer);
    }
    state.savedOrderApplyTimers = [];
  }

  function scheduleVisualOrderApply(ms) {
    setTimeout(() => {
      if (state.sortedItems.length > 0) {
        applyVisualOrder();
        highlightCurrentVideo();
      }
    }, ms);
  }

  async function goNextByPublishDate(fromVideoId) {
    if (state.sortedItems.length === 0) {
      await refreshSortedItems();
    }
    // fromVideoId captures the video id at event time, before YouTube's SPA
    // navigation can change location.href in the ended/timeupdate race.
    const currentVideoId = fromVideoId || sorter.getVideoIdFromUrl(location.href);
    const nextVideoId =
      currentVideoId && state.sortedItems.some((item) => item.videoId === currentVideoId)
        ? sorter.findNextVideoId(state.sortedItems, currentVideoId)
        : state.sortedItems[0] && state.sortedItems[0].videoId;
    if (!nextVideoId) {
      setStatusKey('noNext');
      return;
    }

    location.href = sorter.buildWatchUrl(nextVideoId, sorter.getPlaylistIdFromUrl(location.href));
  }

  function attachEndedHandler() {
    const video = document.querySelector('video');
    if (!video || video.dataset.ytpdsEndedBound === '1') return;
    video.dataset.ytpdsEndedBound = '1';
    // Pause 1.5 s before the end to suppress YouTube's native auto-advance.
    // YouTube's auto-advance is driven by the `ended` event; pausing before
    // currentTime reaches duration prevents it from firing.
    // When autoAdvance is ON and we have a custom sort, we pause AND navigate
    // ourselves — this prevents the double-skip caused by both YouTube's native
    // advance and ours racing on the same `ended` event.
    video.addEventListener('timeupdate', () => {
      if (video.paused || !(video.duration > 0) || video.duration - video.currentTime >= 1.5) return;
      if (isAdShowing()) return;
      if (isLiveNow()) return;
      if (!state.autoAdvance) {
        video.pause();
        return;
      }
      if (hasActiveSort() && isPlaylistWatchPage() && !state.navigatingNext) {
        const currentVideoId = sorter.getVideoIdFromUrl(location.href);
        const nextVideoId = currentVideoId
          ? sorter.findNextVideoId(state.sortedItems, currentVideoId)
          : '';
        if (nextVideoId) {
          state.navigatingNext = true;
          video.pause();
          debugLog('pre-end advance', { from: currentVideoId, to: nextVideoId, remaining: video.duration - video.currentTime });
          goNextByPublishDate(currentVideoId);
        }
      }
    });
    // Fallback: if ended fires (e.g. timeupdate didn't catch a very short video),
    // navigate ourselves. The navigatingNext guard prevents double navigation.
    video.addEventListener('ended', () => {
      if (!state.autoAdvance || !hasActiveSort() || !isPlaylistWatchPage() || state.navigatingNext) return;
      if (isAdShowing()) return;
      if (isLiveNow()) return;
      const fromVideoId = sorter.getVideoIdFromUrl(location.href);
      debugLog('ended advance', { from: fromVideoId });
      goNextByPublishDate(fromVideoId);
    });
  }

  function onNavigationMaybeChanged() {
    const urlChanged = state.lastUrl !== location.href;
    const pathChanged = state.lastPathname !== location.pathname;
    if (urlChanged) {
      state.navigatingNext = false;
      state.lastUrl = location.href;
      if (!state.embedActive) state.embedGraceUntil = Date.now() + EMBED_GRACE_MS;
    }
    if (pathChanged) {
      state.lastPathname = location.pathname;
    }
    const playlistId = sorter.getPlaylistIdFromUrl(location.href);
    if (playlistId !== state.playlistId) {
      clearLockupCssOrder();
      state.playlistId = playlistId;
      state.sortedItems = [];
      state.restoredPlaylistId = '';
      state.badgesEnabled = false;
      state.reorderGaveUp = false;
      state.reorderTimestamps = [];
      state.truncatedTo = 0;
      clearCachedSortApply();
      clearSavedOrderRetries();
      clearDecorations();
    }
    const panelMissingBeforeEnsure =
      isSupportedPlaylistPage() && (!state.panel || !document.contains(state.panel));
    ensurePanel();
    if (pathChanged && state.sortedItems.length > 0) {
      applyCachedSortVisualOrder('navigation');
    } else if (urlChanged || panelMissingBeforeEnsure) {
      restoreSortState();
    }
    if (state.sortedItems.length > 0) {
      ensureVisualObserver();
      if (state.badgesEnabled && (urlChanged || pathChanged || panelMissingBeforeEnsure)) {
        scheduleVisualOrderApply(250);
        scheduleVisualOrderApply(1000);
        scheduleVisualOrderApply(2500);
      }
    }
    highlightCurrentVideo();
    attachEndedHandler();
  }

  function highlightCurrentVideo() {
    if (!state.badgesEnabled || state.sortedItems.length === 0) return;
    const rowByVideoId = new Map();
    for (const row of getPlaylistRows()) {
      const videoId = getVideoIdFromRow(row);
      if (videoId) rowByVideoId.set(videoId, row);
    }
    safelyDecorateRows(rowByVideoId);
  }

  ensurePanel();
  ensurePanelObserver();
  attachPopoverDismissHandlers();
  restoreSettings();
  attachSettingsChangeHandler();
  restoreSortState();
  attachEndedHandler();
  document.addEventListener('DOMContentLoaded', ensurePanel);
  document.addEventListener('readystatechange', ensurePanel);
  document.addEventListener('yt-navigate-finish', onNavigationMaybeChanged);
  window.addEventListener('popstate', onNavigationMaybeChanged);
  setInterval(onNavigationMaybeChanged, 500);
  setInterval(() => {
    if (
      !state.loading &&
      state.badgesEnabled &&
      state.sortedItems.length > 0 &&
      !state.reorderGaveUp &&
      !hasDesiredDomOrder()
    ) {
      applyVisualOrder();
    }
  }, 1500);
})();
