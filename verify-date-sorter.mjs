import assert from 'assert/strict';
import { readFileSync } from 'fs';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const sorter = require('./extension/shared/date-sorter.js');
const i18n = require('./extension/shared/i18n.js');
const layout = require('./extension/shared/panel-layout.js');

const html = readFileSync('fixtures/watch-page.html', 'utf8');
const contentScript = readFileSync('extension/content/content.js', 'utf8');
const popupScript = readFileSync('extension/popup/popup.js', 'utf8');
const contentCss = readFileSync('extension/content/content.css', 'utf8');
const chromeManifest = JSON.parse(readFileSync('manifests/chrome.json', 'utf8'));
const firefoxManifest = JSON.parse(readFileSync('manifests/firefox.json', 'utf8'));
const jaLocale = JSON.parse(readFileSync('extension/_locales/ja/messages.json', 'utf8'));
const enLocale = JSON.parse(readFileSync('extension/_locales/en/messages.json', 'utf8'));
assert.equal(sorter.extractPublishDateFromHtml(html), '2024-03-05');
assert.match(html, /<ytd-playlist-panel-video-renderer>/);
assert.match(html, /class="metadata-wrapper"/);
assert.match(contentScript, /\.metadata-wrapper/);
assert.match(contentScript, /ytpds-badge-overlay/);
assert.match(contentScript, /mixed parents, decorated/);
assert.match(contentScript, /localStorage\.getItem\('ytpds:debug'\)/);
assert.match(contentScript, /return sorter\.normalizePlaylistRow\(candidate\);/);
assert.match(contentCss, /yt-item-section-renderer \[data-ytpds-sorted='1'\]/);
assert.match(
  contentScript,
  /row\.matches\('yt-lockup-view-model'\)[\s\S]*?row\.querySelector\('yt-lockup-view-model'\)/
);
assert.match(contentScript, /function applyLockupCssOrder\(/);
assert.match(contentScript, /function clearLockupCssOrder\(/);
assert.match(contentScript, /function getCurrentVisualOrder\(/);
assert.match(
  contentScript,
  /if \(sortedRows\.every\(isLockupWrapperRow\)\) \{[\s\S]*?applyLockupCssOrder\(parent, desiredOrder, rowByVideoId\);/
);
assert.match(contentCss, /\.ytpds-lockup-list \{/);
assert.match(contentCss, /order: var\(--ytpds-order\) !important;/);
assert.match(contentScript, /\.ytLockupMetadataViewModelTextContainer/);
assert.match(contentCss, /align-self: flex-start;/);
assert.match(contentCss, /font-size: 10px;/);
assert.match(contentCss, /padding: 1px 4px;/);
assert.match(contentScript, /autoAdvance: true/);
assert.match(
  contentScript,
  /state\.autoAdvance =\s*!saved \|\| typeof saved\.autoAdvance !== 'boolean' \? true : saved\.autoAdvance;/
);
assert.match(
  contentScript,
  /state\.autoAdvance = !state\.autoAdvance;[\s\S]*?saveSettings\(\);[\s\S]*?attachEndedHandler\(\);/
);
// Settings writes merge into the stored object so the popup and content
// script never drop each other's keys (placement / position / collapse).
assert.match(
  contentScript,
  /\.\.\.\(saved \|\| \{\}\),\s*language: state\.language,\s*panelCollapsed: state\.panelCollapsed,\s*autoAdvance: state\.autoAdvance,\s*panelPlacement: state\.panelPlacement,\s*panelPosition: state\.panelPosition,/
);
assert.match(
  contentScript,
  /const autoAdvanceChanged = nextAutoAdvance !== state\.autoAdvance;[\s\S]*?!languageChanged &&\s*!collapsedChanged &&\s*!autoAdvanceChanged &&\s*!placementChanged &&\s*!positionChanged/
);
assert.match(
  popupScript,
  /autoAdvance:\s*!settings \|\| typeof settings\.autoAdvance !== 'boolean' \? true : settings\.autoAdvance/
);
assert.match(popupScript, /const settings = \{ \.\.\.saved, \.\.\.patch \};/);
assert.match(popupScript, /updateSettings\(\{ language: i18n\.normalizeLanguage\(event\.target\.value\) \}, 'saved'\)/);
assert.match(popupScript, /updateSettings\(\{ panelPosition: null \}, 'positionReset'\)/);
assert.match(contentScript, /mutations\.some\(shouldReapplyForMutation\)/);
assert.match(contentScript, /function shouldReapplyForMutation/);
assert.match(contentScript, /function scheduleSavedOrderRetries/);
assert.match(contentScript, /clearSavedOrderRetries\(\);\s*scheduleSavedOrderApply\(250\);/);
assert.match(contentScript, /state\.badgesEnabled && \(urlChanged \|\| pathChanged \|\| panelMissingBeforeEnsure\)/);
assert.match(contentScript, /const restoreLoadedScroll = await loadAllPlaylistRows\(MAX_ITEMS\);/);
assert.match(
  contentScript,
  /allItems = await waitForPlaylistItems\(\);\s*\} finally \{\s*restoreLoadedScroll\(\);/
);
assert.match(
  contentScript,
  /state\.sortedItems = sortWithCachedMetadata\(state\.sortedItems\);[\s\S]*?applyCachedSortVisualOrder\('selected order'\);/
);
assert.match(
  contentScript,
  /function applyCachedSortVisualOrder\(reason\)[\s\S]*?state\.cachedApplyDeadline = Date\.now\(\) \+ CACHED_APPLY_TIMEOUT_MS;[\s\S]*?runCachedSortApplyLoop\(reason\);/
);
assert.match(
  contentScript,
  /function runCachedSortApplyLoop\(reason\)[\s\S]*?state\.visualMode = 'sorted';\s*applyVisualOrder\(\);\s*state\.visualMode = 'badges';\s*ensureVisualObserver\(\);\s*highlightCurrentVideo\(\);/
);
assert.match(
  contentScript,
  /state\.cachedApplyTimer = setTimeout\(\s*\(\) => runCachedSortApplyLoop\(reason\),\s*CACHED_APPLY_STEP_MS\s*\);/
);
assert.match(
  contentScript,
  /function clearCachedSortApply\(\)[\s\S]*?clearTimeout\(state\.cachedApplyTimer\);[\s\S]*?state\.cachedApplyReason = '';/
);
assert.match(
  contentScript,
  /state\.badgesEnabled = true;\s*const select[\s\S]*?applyCachedSortVisualOrder\('saved order'\);\s*setSummaryStatus\(\);/
);
assert.match(
  contentScript,
  /if \(pathChanged && state\.sortedItems\.length > 0\) \{\s*applyCachedSortVisualOrder\('navigation'\);/
);
assert.doesNotMatch(contentScript, /pathChanged && state\.sortedItems\.length > 0[\s\S]{0,120}state\.badgesEnabled = false/);
assert.match(
  contentScript,
  /function highlightCurrentVideo\(\) \{\s*if \(!state\.badgesEnabled \|\| state\.sortedItems\.length === 0\) return;/
);
assert.doesNotMatch(contentScript, /attributeFilter: \['class'/);
// 101+ playlist fix: load all lazily-rendered rows before extracting,
// raise the item cap, and stop the reorder loop that flickers thumbnails.
assert.match(contentScript, /const MAX_ITEMS = 300;/);
assert.match(contentScript, /const CACHED_APPLY_TIMEOUT_MS = 30000;/);
assert.match(contentScript, /const CACHED_APPLY_STEP_MS = 500;/);
assert.match(contentScript, /const LOAD_ALL_STABLE_TICKS = 8;/);
assert.match(contentScript, /async function loadAllPlaylistRows\(maxItems\)/);
assert.match(contentScript, /function scrollPlaylistRowsTowardEnd\(lastRow, restoreElementScrollTops\)/);
assert.match(contentScript, /function getPlaylistScrollTargets\(lastRow\)/);
assert.match(contentScript, /function restoreScroll\(\)/);
assert.match(contentScript, /playlistRoot\.querySelector\(selector\)/);
assert.match(contentScript, /window\.scrollBy\(0, Math\.max\(window\.innerHeight \* 0\.8, 600\)\);/);
// Sort source must equal reorder source (getPlaylistRows) to avoid selector drift.
assert.match(contentScript, /function extractItemsFromRows\(\)/);
assert.match(contentScript, /lastItems = extractItemsFromRows\(\);/);
assert.match(contentScript, /await loadAllPlaylistRows\(MAX_ITEMS\);/);
assert.match(contentScript, /state\.reorderGaveUp = true;/);
assert.match(contentScript, /REORDER_THRASH_LIMIT/);
assert.match(contentScript, /!state\.reorderGaveUp &&\s*!hasDesiredDomOrder\(\)/);
// Flicker root cause: convergence must compare only the sorted videos' order,
// not all rows, otherwise a length mismatch loops the reorder forever.
assert.match(contentScript, /const desiredSet = new Set\(desiredOrder\);/);
assert.doesNotMatch(
  contentScript,
  /Array\.from\(parent\.children\)\s*\.filter\(\(node\) => rowByVideoId\.has\(getVideoIdFromRow\(node\)\)\)/
);
assert.match(contentCss, /ytd-playlist-panel-video-renderer\.ytpds-badge-overlay > \.ytpds-date-badge/);
assert.match(contentCss, /\.ytpds-debug/);
assert.equal(
  sorter.extractPublishDateFromHtml('window["ytInitialPlayerResponse"]="{\\u0022microformat\\u0022:{\\u0022playerMicroformatRenderer\\u0022:{\\u0022publishDate\\u0022:\\u00222023-07-09\\u0022}}}"'),
  '2023-07-09'
);
assert.equal(
  sorter.extractPublishDateFromHtml('{"dateText":{"simpleText":"2022年4月3日"}}'),
  '2022-04-03'
);
assert.equal(
  sorter.extractPublishDateFromHtml('{"publishDateText":{"simpleText":"2021/6/12"}}'),
  '2021-06-12'
);

const fakeTitle = {
  textContent: ' First Stream ',
  getAttribute(name) {
    return name === 'title' ? 'First Stream' : null;
  },
};
const fakeRow = {
  querySelector(selector) {
    return selector === '#video-title' ? fakeTitle : null;
  },
};
const fakeAnchor = {
  href: 'https://www.youtube.com/watch?v=first&list=PLtest&index=1',
  textContent: 'fallback',
  closest() {
    return fakeRow;
  },
  getAttribute(name) {
    return name === 'href' ? this.href : null;
  },
};
const fakeDocument = {
  querySelectorAll() {
    return [fakeAnchor, fakeAnchor];
  },
};
assert.deepEqual(sorter.extractPlaylistItemsFromDocument(fakeDocument), [
  { videoId: 'first', title: 'First Stream', originalIndex: 0 },
]);

// Current playlist DOM: yt-lockup-view-model nodes live inside sibling wrapper
// divs. The wrapper is the sortable row because all wrappers share one parent.
const modernTitle = {
  textContent: ' Modern Playlist Item ',
  getAttribute(name) {
    return name === 'title' ? 'Modern Playlist Item' : null;
  },
};
const modernWrapper = {
  querySelector(selector) {
    if (selector === 'h3[title]') return modernTitle;
    return null;
  },
};
const modernLockup = {
  parentElement: modernWrapper,
  matches(selector) {
    return selector === 'yt-lockup-view-model';
  },
};
const modernAnchor = {
  href: 'https://www.youtube.com/watch?v=modern&list=PLmodern&index=1',
  closest() {
    return modernLockup;
  },
  getAttribute(name) {
    return name === 'href' ? this.href : null;
  },
  matches(selector) {
    return selector === 'a[href*="/watch"][href*="v="]';
  },
};
const modernDocument = {
  location: { pathname: '/playlist' },
  querySelectorAll() {
    return [modernAnchor, modernAnchor];
  },
};
assert.equal(sorter.normalizePlaylistRow(modernAnchor), modernWrapper);
assert.deepEqual(sorter.extractPlaylistItemsFromDocument(modernDocument), [
  { videoId: 'modern', title: 'Modern Playlist Item', originalIndex: 0 },
]);

// Regression: extraction must not silently cap at ~100 rows. Given 150 unique
// anchors (mimicking a fully loaded 150-item playlist) it returns all 150.
const manyAnchors = Array.from({ length: 150 }, (_unused, index) => {
  const href = `https://www.youtube.com/watch?v=vid${index}&list=PLbig&index=${index + 1}`;
  return {
    href,
    textContent: `Video ${index}`,
    closest() {
      return null;
    },
    querySelector() {
      return null;
    },
    getAttribute(name) {
      return name === 'href' ? href : null;
    },
  };
});
const manyDocument = {
  querySelectorAll() {
    return manyAnchors;
  },
};
const manyItems = sorter.extractPlaylistItemsFromDocument(manyDocument);
assert.equal(manyItems.length, 150);
assert.equal(manyItems[149].videoId, 'vid149');

const items = [
  { videoId: 'newer', title: 'newer', originalIndex: 0 },
  { videoId: 'older', title: 'older', originalIndex: 1 },
  { videoId: 'unknown', title: 'unknown', originalIndex: 2 },
];
const dates = {
  newer: '2024-03-05',
  older: '2021-01-10',
};

const asc = sorter.sortItemsByPublishDate(items, dates, 'asc');
assert.deepEqual(
  asc.map((item) => item.videoId),
  ['older', 'newer', 'unknown']
);
assert.equal(sorter.findNextVideoId(asc, 'older'), 'newer');
assert.equal(
  sorter.buildWatchUrl('abc123', 'PLtest'),
  'https://www.youtube.com/watch?v=abc123&list=PLtest'
);

const desc = sorter.sortItemsByPublishDate(items, dates, 'desc');
assert.deepEqual(
  desc.map((item) => item.videoId),
  ['newer', 'older', 'unknown']
);
assert.equal(sorter.normalizeSortOrder('bad-value'), 'asc');
assert.equal(sorter.getSortKind('title-desc'), 'title');
assert.equal(sorter.getSortKind('duration-asc'), 'duration');
assert.equal(sorter.getSortKind('duration-desc'), 'duration');
assert.equal(sorter.parseDurationSeconds('5:32'), 332);
assert.equal(sorter.parseDurationSeconds('1:23:45'), 5025);
assert.equal(sorter.parseDurationSeconds(''), Infinity);
assert.equal(sorter.parseDurationSeconds('10:00'), 600);
assert.deepEqual(
  sorter.sortItems(
    [
      { videoId: 'b', title: 'Video 10', originalIndex: 0 },
      { videoId: 'a', title: 'Video 2', originalIndex: 1 },
    ],
    {},
    'title-asc'
  ).map((item) => item.videoId),
  ['a', 'b']
);
assert.deepEqual(
  sorter.sortItems(
    [
      { videoId: 'long', title: 'long', duration: '10:00', originalIndex: 0 },
      { videoId: 'short', title: 'short', duration: '2:30', originalIndex: 1 },
      { videoId: 'nodur', title: 'no duration', duration: '', originalIndex: 2 },
    ],
    {},
    'duration-asc'
  ).map((item) => item.videoId),
  ['short', 'long', 'nodur']
);
assert.deepEqual(
  sorter.sortItems(
    [
      { videoId: 'long', title: 'long', duration: '10:00', originalIndex: 0 },
      { videoId: 'short', title: 'short', duration: '2:30', originalIndex: 1 },
      { videoId: 'nodur', title: 'no duration', duration: '', originalIndex: 2 },
    ],
    {},
    'duration-desc'
  ).map((item) => item.videoId),
  ['long', 'short', 'nodur']
);

assert.equal(i18n.normalizeLanguage('en'), 'en');
assert.equal(i18n.normalizeLanguage('fr'), 'ja');
assert.equal(i18n.translate('en', 'sort'), 'Sort');
assert.equal(i18n.translate('en', 'minimize'), 'Minimize');
assert.equal(i18n.translate('en', 'normalOrder'), 'Default order');
assert.equal(i18n.translate('en', 'titleAsc'), 'Title A-Z');
assert.equal(i18n.translate('en', 'durationAsc'), 'Shortest first');
assert.equal(i18n.translate('ja', 'durationAsc'), '短い動画から');
assert.equal(i18n.translate('ja', 'expand'), '展開');
assert.equal(i18n.translate('ja', 'nativeRestored'), 'YouTubeの通常順に戻しました。');
assert.equal(i18n.translate('ja', 'badge', 2, '2024-03-05'), '投稿日順 #2 2024-03-05');
assert.equal(i18n.translate('en', 'badge', 3, 'Video 2', 'title-asc'), 'Title order #3 Video 2');
assert.equal(i18n.translate('en', 'badge', 1, '', 'duration-asc'), 'Duration order #1');
assert.equal(i18n.translate('ja', 'badge', 2, '', 'duration-desc'), '時間順 #2');
assert.equal(i18n.translate('ja', 'truncated', 300), ' 上限300件まで処理しました。');
assert.equal(i18n.translate('en', 'truncated', 300), ' Processed up to the 300-item limit.');
assert.equal(i18n.translate('ja', 'loadingStatus'), '全ての項目を読み込んでいます...');
assert.deepEqual(chromeManifest.content_scripts[0].matches, ['https://www.youtube.com/*']);
assert.deepEqual(firefoxManifest.content_scripts[0].matches, ['https://www.youtube.com/*']);
assert.equal(chromeManifest.version, '0.2.4');
assert.equal(firefoxManifest.version, '0.2.4');
assert.equal(chromeManifest.name, '__MSG_extName__');
assert.equal(chromeManifest.description, '__MSG_extDescription__');
assert.equal(chromeManifest.default_locale, 'ja');
assert.equal(chromeManifest.action.default_title, '__MSG_actionTitle__');
assert.equal(firefoxManifest.default_locale, 'ja');
assert.equal(jaLocale.extName.message, 'YouTube Playlist Date Sorter');
assert.match(jaLocale.extDescription.message, /投稿日順・タイトル順・再生時間順・再生回数順/);
assert.equal(enLocale.extName.message, 'YouTube Playlist Date Sorter');
assert.match(enLocale.extDescription.message, /publish date, title, duration, or view count/);
// Chrome Web Store rejects a summary (manifest description) over 132 characters.
for (const locale of [jaLocale, enLocale]) {
  assert.ok(locale.extDescription.message.length <= 132, `extDescription too long: ${locale.extDescription.message.length}`);
}
assert.equal(firefoxManifest.browser_specific_settings.gecko.id, 'youtube-playlist-date-sorter@harness');
assert.deepEqual(
  firefoxManifest.browser_specific_settings.gecko.data_collection_permissions.required,
  ['none']
);
assert.match(contentScript, /option value="native"/);
assert.match(contentScript, /option value="title-asc"/);
assert.match(contentScript, /option value="duration-asc"/);
assert.match(contentScript, /option value="duration-desc"/);
assert.doesNotMatch(contentScript, /option value="added-/);
assert.doesNotMatch(contentScript, /extractAddedDateFromRow/);
assert.match(contentScript, /function requiresVideoMetadata\(\)/);
assert.match(contentScript, /function needsVideoMetadataForCurrentItems\(\)/);
assert.match(contentScript, /if \(needsVideoMetadataForCurrentItems\(\)\) \{\s*refreshSortedItems\(\);\s*return;\s*\}/);
// View-count sort: exact counts come from the watch HTML (same fetch as the
// publish date); unknown counts sort last in both directions.
assert.equal(sorter.extractViewCountFromHtml('{"allowRatings":true,"viewCount":"11023","author":"x"}'), 11023);
assert.equal(sorter.extractViewCountFromHtml('var s = "{\\"viewCount\\":\\"42\\"}";'), 42);
assert.equal(sorter.extractViewCountFromHtml('"viewCountText":{"simpleText":"1.2M views"}'), null);
assert.equal(sorter.extractViewCountFromHtml('"viewCount":"99999999999999999999"'), null);
assert.equal(sorter.extractViewCountFromHtml(''), null);
assert.equal(sorter.normalizeSortOrder('views-desc'), 'views-desc');
assert.equal(sorter.normalizeSortOrder('views-asc'), 'views-asc');
assert.equal(sorter.getSortKind('views-desc'), 'views');
const viewItems = [
  { videoId: 'mid', title: 'mid', originalIndex: 0 },
  { videoId: 'none', title: 'none', originalIndex: 1 },
  { videoId: 'top', title: 'top', originalIndex: 2 },
  { videoId: 'low', title: 'low', originalIndex: 3 },
  { videoId: 'zero', title: 'zero', originalIndex: 4 },
  { videoId: 'tie', title: 'tie', originalIndex: 5 },
];
const viewCounts = { mid: 500, top: 90000, low: 12, zero: 0, tie: 500 };
assert.deepEqual(
  sorter.sortItems(viewItems, {}, 'views-desc', viewCounts).map((item) => item.videoId),
  ['top', 'mid', 'tie', 'low', 'zero', 'none']
);
assert.deepEqual(
  sorter.sortItems(viewItems, {}, 'views-asc', viewCounts).map((item) => item.videoId),
  ['zero', 'low', 'mid', 'tie', 'top', 'none']
);
assert.deepEqual(
  sorter.sortItems(viewItems, {}, 'views-desc').map((item) => item.videoId),
  ['mid', 'none', 'top', 'low', 'zero', 'tie']
);
assert.match(contentScript, /option value="views-desc"/);
assert.match(contentScript, /option value="views-asc"/);
assert.match(contentScript, /const views = sorter\.extractViewCountFromHtml\(html\);/);
// Counts go stale, so a Sort click in views order refetches; dates stay cached.
assert.match(contentScript, /await fetchVideoMetadata\(items, \{ refreshViews: viewsSort, phaseKey, statusKey \}\);/);
assert.match(contentScript, /if \(!hasDate \|\| refreshViews\) \{/);
assert.match(contentScript, /viewsByVideoId: Object\.assign\(\{\}, state\.viewsByVideoId\),/);
assert.match(contentScript, /state\.viewsByVideoId = Object\.assign\(Object\.create\(null\), saved\.viewsByVideoId \|\| \{\}\);/);
for (const language of ['ja', 'en']) {
  for (const key of ['viewsDesc', 'viewsAsc', 'fetchingViewsPhase', 'unknownViews']) {
    assert.ok(i18n.translate(language, key), `${language}.${key}`);
  }
}
assert.equal(i18n.translate('ja', 'viewCount', 12345), '12,345回');
assert.equal(i18n.translate('en', 'viewCount', 12345), '12,345 views');
assert.equal(i18n.translate('ja', 'badge', 3, '12,345回', 'views-desc'), '再生回数順 #3 12,345回');
assert.equal(i18n.translate('en', 'badge', 3, '12,345 views', 'views-asc'), 'Views order #3 12,345 views');
assert.match(
  i18n.translate('ja', 'summary', 10, 'views-desc', 'views', 9, 1, { httpError: 0, noDate: 0, noViews: 1, networkError: 0 }, ''),
  /再生回数の多い順に準備済み。再生回数取得 9\/10。 失敗: HTTP 0, 回数なし 1/
);
assert.doesNotMatch(readFileSync('extension/shared/date-sorter.js', 'utf8'), /extractAddedDateFromText/);
assert.doesNotMatch(readFileSync('extension/shared/i18n.js', 'utf8'), /visibleOrderFallback|addedAsc|addedDesc/);
// Ad guard: skip advance logic during pre-roll/mid-roll ads
assert.match(contentScript, /function isAdShowing\(\)/);
assert.match(contentScript, /ad-showing/);
assert.match(contentScript, /ad-interrupting/);
assert.match(contentScript, /if \(isAdShowing\(\)\) return;/);
// Live guard: a growing live duration keeps "near the end" true, so both the
// timeupdate (pause / pre-end advance) and ended handlers must skip live streams.
assert.match(contentScript, /function isLiveNow\(\) \{\s*return Boolean\(document\.querySelector\('#movie_player \.ytp-time-display\.ytp-live'\)\);/);
assert.match(contentScript, /addEventListener\('timeupdate'[\s\S]*?if \(isLiveNow\(\)\) return;\s*if \(!state\.autoAdvance\)/);
assert.match(contentScript, /addEventListener\('ended'[\s\S]*?if \(isLiveNow\(\)\) return;\s*const fromVideoId/);
// Captured video id: pass fromVideoId to avoid location.href race
assert.match(contentScript, /async function goNextByPublishDate\(fromVideoId\)/);
assert.match(contentScript, /const currentVideoId = fromVideoId \|\| sorter\.getVideoIdFromUrl\(location\.href\);/);
// navigatingNext guard prevents double navigation
assert.match(contentScript, /navigatingNext: false/);
assert.match(contentScript, /state\.navigatingNext = true;/);
assert.match(contentScript, /state\.navigatingNext = false;/);
// Unsorted playback must not sort-then-navigate on `ended` (reloads the video
// YouTube already advanced to). Auto-advance only runs with an applied sort.
assert.match(contentScript, /function hasActiveSort\(\) \{\s*return state\.sortedItems\.length > 0 && state\.order !== 'native';/);
assert.match(contentScript, /if \(hasActiveSort\(\) && isPlaylistWatchPage\(\) && !state\.navigatingNext\)/);
assert.match(contentScript, /if \(!state\.autoAdvance \|\| !hasActiveSort\(\) \|\| !isPlaylistWatchPage\(\) \|\| state\.navigatingNext\) return;/);
// Pre-end advance checks for next video before pausing
assert.match(contentScript, /const nextVideoId = currentVideoId[\s\S]*?sorter\.findNextVideoId/);
assert.match(contentScript, /if \(nextVideoId\) \{[\s\S]*?state\.navigatingNext = true;[\s\S]*?video\.pause\(\);/);
assert.match(contentScript, /clearSortState/);
assert.match(readFileSync('extension/shared/date-sorter.js', 'utf8'), /window\.__YT_PDS__ = api/);
assert.match(readFileSync('extension/shared/i18n.js', 'utf8'), /window\.__YT_PDS_I18N__ = api/);

// Panel layout: placement defaults to floating; embedding is opt-in.
assert.equal(layout.normalizePlacement(undefined), 'float');
assert.equal(layout.normalizePlacement('embedded'), 'embedded');
assert.equal(layout.normalizePlacement('bogus'), 'float');
assert.match(contentScript, /panelPlacement: 'float',/);
// The collapsed icon is the extension icon itself, inlined so no
// web_accessible_resources entry is needed.
assert.ok(
  contentCss.includes(`url('data:image/png;base64,${readFileSync('extension/icons/icon128.png').toString('base64')}')`),
  'collapsed icon must match extension/icons/icon128.png'
);
// One shared rule paints the icon on both the floating icon and the embedded
// trigger, and hover states must not use the `background` shorthand.
assert.equal((contentCss.match(/data:image\/png;base64,/g) || []).length, 1);
assert.match(contentCss, /\.ytpds-icon-button,\s*\.ytpds-trigger \{[^}]*background-image: url\('data:image\/png;base64,/);
assert.doesNotMatch(contentCss, /\.ytpds-trigger[^{]*\{[^}]*background:/);
assert.doesNotMatch(contentScript, /SORT_ICON_SVG/);
assert.match(contentCss, /\.ytpds-icon-button \{\s*width: 44px;\s*height: 44px;/);
assert.equal(layout.normalizePosition(null), null);
assert.equal(layout.normalizePosition({ corner: 'zz', x: 1, y: 1 }), null);
assert.equal(layout.normalizePosition({ corner: 'br', x: NaN, y: 1 }), null);
assert.deepEqual(layout.normalizePosition({ corner: 'tl', x: -5, y: 12 }), { corner: 'tl', x: 0, y: 12 });
assert.ok(layout.samePosition(null, undefined));
assert.ok(layout.samePosition({ corner: 'br', x: 1, y: 2 }, { corner: 'br', x: 1, y: 2 }));
assert.ok(!layout.samePosition({ corner: 'br', x: 1, y: 2 }, null));
// Nearest corner + offset from that corner.
assert.deepEqual(
  layout.positionFromRect({ left: 900, top: 650, width: 36, height: 36 }, 1000, 700),
  { corner: 'br', x: 64, y: 14 }
);
assert.deepEqual(
  layout.positionFromRect({ left: 20, top: 30, width: 36, height: 36 }, 1000, 700),
  { corner: 'tl', x: 20, y: 30 }
);
assert.deepEqual(
  layout.positionFromRect({ left: 20, top: 600, width: 260, height: 80 }, 1000, 700),
  { corner: 'bl', x: 20, y: 20 }
);
// No saved position -> bottom-right default; other sides are 'auto'.
assert.deepEqual(layout.floatStyle(null, 36, 36, 1000, 700), {
  left: 'auto',
  right: '16px',
  top: 'auto',
  bottom: '16px',
});
// A position saved on a large window is clamped onto a smaller one.
assert.deepEqual(layout.floatStyle({ corner: 'tl', x: 1500, y: 900 }, 260, 300, 800, 600), {
  left: '532px',
  right: 'auto',
  top: '292px',
  bottom: 'auto',
});
// Popover: below and right-aligned with the trigger, flipped above near the bottom.
assert.deepEqual(
  layout.popoverPosition({ left: 900, right: 940, top: 100, bottom: 140 }, 260, 300, 1000, 700),
  { left: 680, top: 146 }
);
assert.deepEqual(
  layout.popoverPosition({ left: 900, right: 940, top: 560, bottom: 600 }, 260, 300, 1000, 700),
  { left: 680, top: 254 }
);
assert.deepEqual(
  layout.popoverPosition({ left: 10, right: 50, top: 100, bottom: 140 }, 260, 300, 1000, 700),
  { left: 8, top: 146 }
);
// Embed anchor: skips YouTube's hidden header copies, picks the visible one,
// and on /watch lands just before the overflow menu (#end-actions).
function fakeEl(props) {
  const el = { id: '', children: [], visible: true, ...props };
  el.querySelector = (selector) => (props.query ? props.query[selector] || null : null);
  el.closest = (selector) => (props.closestMatch && selector.includes(props.closestMatch) ? {} : null);
  return el;
}
const endActions = fakeEl({ id: 'end-actions' });
const hiddenActions = fakeEl({ visible: false, children: [fakeEl({ id: 'end-actions' })] });
const visibleActions = fakeEl({ children: [fakeEl({ id: 'start-actions' }), endActions] });
const watchDoc = {
  querySelectorAll: (selector) =>
    selector === 'ytd-playlist-panel-renderer'
      ? [fakeEl({ query: { '#playlist-actions': hiddenActions } }), fakeEl({ query: { '#playlist-actions': visibleActions } })]
      : [],
};
const isVisible = (el) => el.visible;
const watchAnchor = layout.findEmbedAnchor(watchDoc, '/watch', isVisible);
assert.equal(watchAnchor.parent, visibleActions);
assert.equal(watchAnchor.before, endActions);
assert.equal(watchAnchor.kind, 'watch');
assert.equal(
  layout.findEmbedAnchor({ querySelectorAll: () => [fakeEl({ query: { '#playlist-actions': hiddenActions } })] }, '/watch', isVisible),
  null
);
const hiddenFlex = fakeEl({ visible: false, closestMatch: 'yt-page-header-view-model' });
const strayFlex = fakeEl({});
const headerFlex = fakeEl({ closestMatch: 'yt-page-header-view-model' });
const playlistDoc = {
  querySelectorAll: (selector) => (selector === 'yt-flexible-actions-view-model' ? [hiddenFlex, strayFlex, headerFlex] : []),
};
const playlistAnchor = layout.findEmbedAnchor(playlistDoc, '/playlist', isVisible);
assert.equal(playlistAnchor.parent, headerFlex);
assert.equal(playlistAnchor.before, null);
assert.equal(layout.findEmbedAnchor(playlistDoc, '/results', isVisible), null);
// Wiring: layout module is loaded before content.js in both manifests and the popup.
for (const manifest of [chromeManifest, firefoxManifest]) {
  assert.deepEqual(manifest.content_scripts[0].js, [
    'shared/date-sorter.js',
    'shared/i18n.js',
    'shared/panel-layout.js',
    'content/content.js',
  ]);
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.deepEqual(manifest.host_permissions, ['https://www.youtube.com/*']);
  assert.equal(manifest.web_accessible_resources, undefined);
}
assert.match(readFileSync('extension/popup/popup.html', 'utf8'), /shared\/panel-layout\.js/);
assert.match(readFileSync('extension/shared/panel-layout.js', 'utf8'), /window\.__YT_PDS_LAYOUT__ = api/);
assert.match(contentScript, /if \(!sorter \|\| !i18n \|\| !layout\) return;/);
// Clicks on the in-header trigger must not reach YouTube's playlist-panel toggle.
assert.match(contentScript, /trigger\.addEventListener\('click', \(event\) => \{[\s\S]*?event\.stopPropagation\(\);/);
// Pointer capture must sit on the grabbed icon/header: capturing on the panel
// retargets the click and the collapsed icon would never expand.
assert.match(contentScript, /captureTarget\.setPointerCapture\(event\.pointerId\);/);
assert.doesNotMatch(contentScript, /panel\.setPointerCapture\(/);
assert.match(contentScript, /event\.preventDefault\(\);\s*captureTarget\.setPointerCapture\(event\.pointerId\);/);
assert.match(contentScript, /if \(event\.type === 'pointerup'\) followPointer\(drag, event\);/);
for (const language of ['ja', 'en']) {
  for (const key of ['close', 'openPanel', 'dragHint']) {
    assert.ok(i18n.translate(language, key), `${language}.${key}`);
  }
}

console.log('date sorter verification passed');
