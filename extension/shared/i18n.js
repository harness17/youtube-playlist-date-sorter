(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    const api = factory();
    root.__YT_PDS_I18N__ = api;
    if (typeof window !== 'undefined') {
      window.__YT_PDS_I18N__ = api;
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  const TEXT = {
    ja: {
      title: 'プレイリスト並び替え',
      minimize: '最小化',
      expand: '展開',
      close: '閉じる',
      openPanel: 'プレイリスト並び替えを開く',
      dragHint: 'ドラッグで移動できます',
      orderLabel: '並び順',
      languageLabel: '表示言語',
      normalOrder: '通常順',
      oldestFirst: '古い投稿日から',
      newestFirst: '新しい投稿日から',
      titleAsc: 'タイトル A-Z',
      titleDesc: 'タイトル Z-A',
      durationAsc: '短い動画から',
      durationDesc: '長い動画から',
      viewsDesc: '再生回数の多い順',
      viewsAsc: '再生回数の少ない順',
      sort: '並び替え',
      sorting: '並び替え中...',
      next: '次の動画へ',
      auto(value) {
        return `自動: ${value ? 'ON' : 'OFF'}`;
      },
      ready: 'プレイリスト表示後に並び替えてください。',
      defaultProgress: '処理中',
      waitingPhase: 'プレイリスト項目を待機中',
      waitingStatus: 'プレイリスト項目を待っています...',
      loadingPhase: '全ての項目を読み込み中',
      loadingStatus: '全ての項目を読み込んでいます...',
      noItems: 'プレイリスト項目を検出できません。右側リストの読み込み後に再実行してください。',
      fetchingPhase: '投稿日を取得中',
      fetchingStatus(total, completed) {
        return completed == null
          ? `${total}件の投稿日を取得中...`
          : `${total}件の投稿日を取得中... ${completed}/${total}`;
      },
      fetchingViewsPhase: '再生回数を取得中',
      fetchingViewsStatus(total, completed) {
        return completed == null
          ? `${total}件の再生回数を取得中...`
          : `${total}件の再生回数を取得中... ${completed}/${total}`;
      },
      sortingPhase: '表示を並び替え中',
      summary(count, order, sortKind, known, failed, stats, debug) {
        const detail = failed
          ? ` 失敗: HTTP ${stats.httpError}, 日付なし ${stats.noDate}, 通信 ${stats.networkError}。`
          : '';
        const last = debug ? ` 最後: ${debug}` : '';
        if (sortKind === 'title') {
          return `${count}件を${order === 'title-desc' ? 'タイトル降順' : 'タイトル昇順'}に準備済み。`;
        }
        if (sortKind === 'duration') {
          return `${count}件を${order === 'duration-desc' ? '長い動画から' : '短い動画から'}順に準備済み。`;
        }
        if (sortKind === 'views') {
          const viewsDetail = failed
            ? ` 失敗: HTTP ${stats.httpError}, 回数なし ${stats.noViews}, 通信 ${stats.networkError}。`
            : '';
          return `${count}件を再生回数の${order === 'views-desc' ? '多い' : '少ない'}順に準備済み。再生回数取得 ${known}/${count}。${viewsDetail}${last}`;
        }
        return `${count}件を${order === 'desc' ? '新しい' : '古い'}投稿日順に準備済み。投稿日取得 ${known}/${count}。${detail}${last}`;
      },
      unknownDate: '日付不明',
      unknownViews: '回数不明',
      viewCount(count) {
        return `${count.toLocaleString('ja-JP')}回`;
      },
      badge(index, detail, order) {
        const suffix = detail ? ` ${detail}` : '';
        if (order === 'title-asc' || order === 'title-desc') {
          return `タイトル順 #${index}${suffix}`;
        }
        if (order === 'duration-asc' || order === 'duration-desc') {
          return `時間順 #${index}${suffix}`;
        }
        if (order === 'views-asc' || order === 'views-desc') {
          return `再生回数順 #${index}${suffix}`;
        }
        return `投稿日順 #${index}${suffix}`;
      },
      saved(count) {
        return `${count}件の保存済み並び替えがあります。表示するには「並び替え」を押してください。`;
      },
      noNext: '並び替えリストの末尾、または現在動画がリスト外です。',
      nativeRestored: 'YouTubeの通常順に戻しました。',
      truncated(max) {
        return ` 上限${max}件まで処理しました。`;
      },
    },
    en: {
      title: 'Playlist sorter',
      minimize: 'Minimize',
      expand: 'Expand',
      close: 'Close',
      openPanel: 'Open playlist sorter',
      dragHint: 'Drag to move',
      orderLabel: 'Sort order',
      languageLabel: 'Language',
      normalOrder: 'Default order',
      oldestFirst: 'Oldest first',
      newestFirst: 'Newest first',
      titleAsc: 'Title A-Z',
      titleDesc: 'Title Z-A',
      durationAsc: 'Shortest first',
      durationDesc: 'Longest first',
      viewsDesc: 'Most viewed first',
      viewsAsc: 'Least viewed first',
      sort: 'Sort',
      sorting: 'Sorting...',
      next: 'Next video',
      auto(value) {
        return `Auto: ${value ? 'ON' : 'OFF'}`;
      },
      ready: 'Sort after the playlist is visible.',
      defaultProgress: 'Working',
      waitingPhase: 'Waiting for playlist items',
      waitingStatus: 'Waiting for playlist items...',
      loadingPhase: 'Loading all items',
      loadingStatus: 'Loading all playlist items...',
      noItems: 'No playlist items found. Try again after the side list loads.',
      fetchingPhase: 'Fetching publish dates',
      fetchingStatus(total, completed) {
        return completed == null
          ? `Fetching publish dates for ${total} videos...`
          : `Fetching publish dates for ${total} videos... ${completed}/${total}`;
      },
      fetchingViewsPhase: 'Fetching view counts',
      fetchingViewsStatus(total, completed) {
        return completed == null
          ? `Fetching view counts for ${total} videos...`
          : `Fetching view counts for ${total} videos... ${completed}/${total}`;
      },
      sortingPhase: 'Sorting the visible list',
      summary(count, order, sortKind, known, failed, stats, debug) {
        const detail = failed
          ? ` Failed: HTTP ${stats.httpError}, no date ${stats.noDate}, network ${stats.networkError}.`
          : '';
        const last = debug ? ` Last: ${debug}` : '';
        if (sortKind === 'title') {
          return `${count} videos ready in ${order === 'title-desc' ? 'title descending' : 'title ascending'} order.`;
        }
        if (sortKind === 'duration') {
          return `${count} videos ready in ${order === 'duration-desc' ? 'longest' : 'shortest'} first order.`;
        }
        if (sortKind === 'views') {
          const viewsDetail = failed
            ? ` Failed: HTTP ${stats.httpError}, no view count ${stats.noViews}, network ${stats.networkError}.`
            : '';
          return `${count} videos ready in ${order === 'views-desc' ? 'most' : 'least'} viewed first order. View counts fetched ${known}/${count}.${viewsDetail}${last}`;
        }
        return `${count} videos ready in ${order === 'desc' ? 'newest' : 'oldest'} publish-date order. Dates fetched ${known}/${count}.${detail}${last}`;
      },
      unknownDate: 'unknown date',
      unknownViews: 'unknown views',
      viewCount(count) {
        return `${count.toLocaleString('en-US')} views`;
      },
      badge(index, detail, order) {
        const suffix = detail ? ` ${detail}` : '';
        if (order === 'title-asc' || order === 'title-desc') {
          return `Title order #${index}${suffix}`;
        }
        if (order === 'duration-asc' || order === 'duration-desc') {
          return `Duration order #${index}${suffix}`;
        }
        if (order === 'views-asc' || order === 'views-desc') {
          return `Views order #${index}${suffix}`;
        }
        return `Publish order #${index}${suffix}`;
      },
      saved(count) {
        return `${count} saved sorted items found. Press "Sort" to show badges.`;
      },
      noNext: 'This is the end of the sorted list, or the current video is outside the list.',
      nativeRestored: 'Restored YouTube default order.',
      truncated(max) {
        return ` Processed up to the ${max}-item limit.`;
      },
    },
  };

  function normalizeLanguage(language) {
    return language === 'en' ? 'en' : 'ja';
  }

  function translate(language, key, ...args) {
    const table = TEXT[normalizeLanguage(language)] || TEXT.ja;
    const value = table[key] || TEXT.ja[key] || '';
    return typeof value === 'function' ? value(...args) : value;
  }

  return {
    normalizeLanguage,
    translate,
  };
});
