(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    const api = factory();
    root.__YT_PDS_LAYOUT__ = api;
    if (typeof window !== 'undefined') {
      window.__YT_PDS_LAYOUT__ = api;
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  const CORNERS = ['tl', 'tr', 'bl', 'br'];
  const DEFAULT_POSITION = Object.freeze({ corner: 'br', x: 16, y: 16 });
  const VIEWPORT_MARGIN = 8;

  // Floating is the default; embedding in the playlist header is opt-in from
  // the popup because it depends on YouTube's header DOM.
  function normalizePlacement(value) {
    return value === 'embedded' ? 'embedded' : 'float';
  }

  function normalizePosition(value) {
    if (
      !value ||
      !CORNERS.includes(value.corner) ||
      !Number.isFinite(value.x) ||
      !Number.isFinite(value.y)
    ) {
      return null;
    }
    return { corner: value.corner, x: Math.max(0, value.x), y: Math.max(0, value.y) };
  }

  function samePosition(a, b) {
    const left = normalizePosition(a);
    const right = normalizePosition(b);
    if (!left || !right) return left === right;
    return left.corner === right.corner && left.x === right.x && left.y === right.y;
  }

  function clamp(value, min, max) {
    if (max < min) return min;
    return Math.min(Math.max(value, min), max);
  }

  // Positions are stored as an offset from the nearest viewport corner so the
  // panel stays put relative to that corner when the window is resized, and an
  // expanded panel grows away from the corner instead of off-screen.
  function positionFromRect(rect, viewportWidth, viewportHeight) {
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const horizontal = centerX < viewportWidth / 2 ? 'l' : 'r';
    const vertical = centerY < viewportHeight / 2 ? 't' : 'b';
    const x = horizontal === 'l' ? rect.left : viewportWidth - (rect.left + rect.width);
    const y = vertical === 't' ? rect.top : viewportHeight - (rect.top + rect.height);
    return {
      corner: `${vertical}${horizontal}`,
      x: Math.max(0, Math.round(x)),
      y: Math.max(0, Math.round(y)),
    };
  }

  // Returns fixed-position CSS values. Offsets are clamped so a position saved
  // on a large window never pushes the panel off a smaller one.
  function floatStyle(position, panelWidth, panelHeight, viewportWidth, viewportHeight) {
    const pos = normalizePosition(position) || DEFAULT_POSITION;
    const x = clamp(pos.x, VIEWPORT_MARGIN, viewportWidth - panelWidth - VIEWPORT_MARGIN);
    const y = clamp(pos.y, VIEWPORT_MARGIN, viewportHeight - panelHeight - VIEWPORT_MARGIN);
    const horizontalKey = pos.corner[1] === 'l' ? 'left' : 'right';
    const verticalKey = pos.corner[0] === 't' ? 'top' : 'bottom';
    return {
      // 'auto' (not '') so the stylesheet's default right/bottom cannot leak in
      // and stretch a width:auto panel between two edges.
      left: horizontalKey === 'left' ? `${x}px` : 'auto',
      right: horizontalKey === 'right' ? `${x}px` : 'auto',
      top: verticalKey === 'top' ? `${y}px` : 'auto',
      bottom: verticalKey === 'bottom' ? `${y}px` : 'auto',
    };
  }

  // Opens below the trigger, right-aligned with it; flips above when the space
  // below is too short, and stays inside the viewport either way.
  function popoverPosition(triggerRect, panelWidth, panelHeight, viewportWidth, viewportHeight, gap = 6) {
    const left = clamp(
      triggerRect.right - panelWidth,
      VIEWPORT_MARGIN,
      viewportWidth - panelWidth - VIEWPORT_MARGIN
    );
    const below = triggerRect.bottom + gap;
    const above = triggerRect.top - gap - panelHeight;
    let top = below;
    if (below + panelHeight > viewportHeight - VIEWPORT_MARGIN && above >= VIEWPORT_MARGIN) {
      top = above;
    }
    top = clamp(top, VIEWPORT_MARGIN, viewportHeight - panelHeight - VIEWPORT_MARGIN);
    return { left: Math.round(left), top: Math.round(top) };
  }

  // YouTube keeps hidden 0x0 copies of page headers around, so only a rendered
  // (visible) element can host the trigger. `isVisible` is injected to keep this
  // usable outside a browser.
  function findEmbedAnchor(doc, pathname, isVisible) {
    if (pathname === '/watch') {
      for (const panel of doc.querySelectorAll('ytd-playlist-panel-renderer')) {
        const actions = panel.querySelector('#playlist-actions');
        if (!actions || !isVisible(actions)) continue;
        // #end-actions holds the overflow menu; sitting just before it keeps the
        // trigger at the end of the loop/shuffle row.
        const endActions = Array.from(actions.children).find((child) => child.id === 'end-actions');
        return { parent: actions, before: endActions || null, kind: 'watch' };
      }
      return null;
    }
    if (pathname === '/playlist') {
      for (const actions of doc.querySelectorAll('yt-flexible-actions-view-model')) {
        if (!actions.closest('yt-page-header-view-model, yt-page-header-renderer')) continue;
        if (!isVisible(actions)) continue;
        return { parent: actions, before: null, kind: 'playlist' };
      }
      return null;
    }
    return null;
  }

  return {
    DEFAULT_POSITION,
    findEmbedAnchor,
    floatStyle,
    normalizePlacement,
    normalizePosition,
    popoverPosition,
    positionFromRect,
    samePosition,
  };
});
