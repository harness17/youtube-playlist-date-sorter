(function () {
  const i18n = window.__YT_PDS_I18N__;
  const layout = window.__YT_PDS_LAYOUT__;
  if (!i18n || !layout) return;

  const SETTINGS_KEY = 'ytpds:settings';
  const UI_TEXT = {
    ja: {
      title: 'Playlist Date Sorter',
      languageLabel: '表示言語',
      placementLabel: '表示場所',
      placementEmbedded: 'プレイリスト内に埋め込む',
      placementFloat: '画面の隅に浮かべる',
      resetPosition: '浮動パネルの位置をリセット',
      positionReset: '位置を右下に戻しました。',
      saved: '保存しました。',
      error: '設定を保存できませんでした。',
    },
    en: {
      title: 'Playlist Date Sorter',
      languageLabel: 'Language',
      placementLabel: 'Placement',
      placementEmbedded: 'Embed in the playlist',
      placementFloat: 'Float in a corner',
      resetPosition: 'Reset floating panel position',
      positionReset: 'Moved back to the bottom-right corner.',
      saved: 'Saved.',
      error: 'Could not save settings.',
    },
  };

  const languageSelect = document.querySelector('[data-popup-language]');
  const placementSelect = document.querySelector('[data-popup-placement]');
  const resetPositionButton = document.querySelector('[data-popup-reset-position]');
  const status = document.querySelector('[data-popup-status]');

  function text(language, key) {
    const normalized = i18n.normalizeLanguage(language);
    return (UI_TEXT[normalized] && UI_TEXT[normalized][key]) || UI_TEXT.ja[key] || '';
  }

  function normalizeSettings(settings) {
    return {
      language: i18n.normalizeLanguage(settings && settings.language),
      panelCollapsed: Boolean(settings && settings.panelCollapsed),
      autoAdvance:
        !settings || typeof settings.autoAdvance !== 'boolean' ? true : settings.autoAdvance,
      panelPlacement: layout.normalizePlacement(settings && settings.panelPlacement),
      panelPosition: layout.normalizePosition(settings && settings.panelPosition),
    };
  }

  function render(settings, messageKey) {
    const normalizedSettings = normalizeSettings(settings);
    const normalized = normalizedSettings.language;
    document.documentElement.lang = normalized;
    document.querySelector('[data-popup-title]').textContent = text(normalized, 'title');
    document.querySelector('[data-popup-language-label]').textContent = text(normalized, 'languageLabel');
    languageSelect.value = normalized;
    document.querySelector('[data-popup-placement-label]').textContent = text(normalized, 'placementLabel');
    document.querySelector('[data-popup-placement-embedded]').textContent = text(normalized, 'placementEmbedded');
    document.querySelector('[data-popup-placement-float]').textContent = text(normalized, 'placementFloat');
    placementSelect.value = normalizedSettings.panelPlacement;
    resetPositionButton.textContent = text(normalized, 'resetPosition');
    status.textContent = messageKey ? text(normalized, messageKey) : '';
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
    return new Promise((resolve, reject) => {
      chrome.storage.local.set({ [key]: value }, () => {
        const error = chrome.runtime && chrome.runtime.lastError;
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });
  }

  async function restoreSettings() {
    const saved = await storageGet(SETTINGS_KEY);
    render(saved);
  }

  // Every change is merged into the stored object so one control never wipes
  // keys owned by another (the content script writes position/collapse state).
  async function updateSettings(patch, messageKey) {
    const saved = (await storageGet(SETTINGS_KEY)) || {};
    const settings = { ...saved, ...patch };
    render(settings);
    try {
      await storageSet(SETTINGS_KEY, settings);
      render(settings, messageKey);
    } catch (_) {
      render(settings, 'error');
    }
  }

  languageSelect.addEventListener('change', (event) => {
    updateSettings({ language: i18n.normalizeLanguage(event.target.value) }, 'saved');
  });

  placementSelect.addEventListener('change', (event) => {
    updateSettings({ panelPlacement: layout.normalizePlacement(event.target.value) }, 'saved');
  });

  resetPositionButton.addEventListener('click', () => {
    updateSettings({ panelPosition: null }, 'positionReset');
  });

  restoreSettings();
})();
