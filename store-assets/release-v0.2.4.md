# v0.2.4 Store Release Text

## 日本語版の変更内容

再生回数順の並び替えを追加し、操作パネルを目立たなくしました。

- 並び順に「再生回数の多い順」「再生回数の少ない順」を追加
- パネルを最小化すると、拡張アイコンだけの小さな表示になるように変更
- パネルとアイコンをドラッグで好きな位置へ移動できるように変更（位置は保存され、拡張アイコンのメニューから右下に戻せます）
- 表示場所に「プレイリスト内に埋め込む」を追加。プレイリストの操作ボタンの並びにアイコンが入り、押すとパネルが開きます
- 並び替えを適用中は、アイコンに目印を表示

## English Version Notes

Added view-count sorting and made the control panel less intrusive.

- Added "Most viewed first" and "Least viewed first" sort orders
- Minimizing the panel now shrinks it to just the extension icon
- The panel and icon can be dragged anywhere; the position is saved and can be reset from the extension icon menu
- New "Embed in the playlist" placement puts an icon in the playlist's action buttons that opens the panel
- The icon shows a mark while a sort is applied

## Chrome Web Store Reviewer Notes

Version 0.2.4 adds a view-count sort and changes how the on-page control panel is displayed.

Changes:
- New sort orders "Most viewed first" / "Least viewed first". The view count is read from the same YouTube watch-page HTML (`https://www.youtube.com/watch?v=...`) that the extension already fetches for the publish date, so no new request type or endpoint is added.
- Minimizing the panel shows only the extension icon. The icon image is inlined in the content stylesheet as a data URI; no `web_accessible_resources` entry was added.
- The panel and icon can be dragged; the position is stored with the existing `storage` permission.
- Optional "Embed in the playlist" placement (chosen in the extension popup) inserts a single button into YouTube's playlist action row; the panel opens as a popover next to it. If the row is not found, the floating icon is shown instead.
- A new content-script file `shared/panel-layout.js` (layout calculations only) was added to the existing `content_scripts` entry.

No new permissions, host access, remote code, network endpoints, or data collection were added. The existing `storage` permission stores extension settings and playlist sort results locally.

Test steps:
1. Open a YouTube playlist watch URL containing both `v` and `list` parameters.
2. Select "Most viewed first" (再生回数の多い順) and click the sort button. Confirm the playlist is reordered by view count and each item shows a badge with its view count.
3. Click "Minimize" on the panel and confirm only the extension icon remains. Drag the icon to another position, reload the page, and confirm the position is kept.
4. Click the icon to expand the panel again.
5. Open the extension popup, set the placement to "Embed in the playlist", and confirm an icon appears in the playlist's loop/shuffle row. Click it and confirm the panel opens below it.
6. In the popup, click "Reset floating panel position" and confirm the floating panel returns to the bottom-right corner.

## Firefox Add-ons Reviewer Notes

Version 0.2.4 adds a view-count sort and changes how the on-page control panel is displayed.

- New "Most viewed first" / "Least viewed first" sort orders. The view count comes from the same watch-page HTML already fetched for the publish date; no new endpoint is used.
- Minimizing the panel shows only the extension icon (inlined as a data URI in the content stylesheet; no web_accessible_resources).
- The panel and icon can be dragged; the position is saved with the existing storage permission.
- Optional "Embed in the playlist" placement inserts one button into YouTube's playlist action row and opens the panel as a popover; it falls back to the floating icon when the row is missing.
- A new content-script file `shared/panel-layout.js` (layout calculations only) was added.
- No new permissions, host access, remote code, network endpoints, or data collection were added.

Test steps:
1. Open a playlist watch URL containing both `v` and `list`.
2. Select "Most viewed first" and run the sort; confirm the order and the view-count badges.
3. Minimize the panel, drag the icon, reload, and confirm the position is kept.
4. In the popup, choose "Embed in the playlist" and confirm the icon appears in the playlist action row and opens the panel.
5. In the popup, reset the floating panel position and confirm it returns to the bottom-right corner.
