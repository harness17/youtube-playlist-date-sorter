# YouTube Playlist Date Sorter

YouTube のプレイリストページとプレイリスト再生ページで、表示中の動画を投稿日順・タイトル順・再生時間順・再生回数順に並び替え、その順序で次の動画へ移動するブラウザ拡張です。

## インストール

- [Chrome Web Store](https://chromewebstore.google.com/detail/youtube-playlist-date-sor/hobigboofokgcnjfobilijbknbmemlbd)
- [Firefox Add-ons](https://addons.mozilla.org/ja/firefox/addon/youtube-playlist-date-sorter/)

## 開発用の読み込み

1. `chrome://extensions/` を開く
2. デベロッパーモードをオン
3. `.\scripts\build-dev.ps1` を実行（拡張をビルド。コード変更のたびに実行）
4. 「パッケージ化されていない拡張機能を読み込む」で `dist/dev/chrome` を選択（パスは固定。以後は手順3の再実行 → 🔄 リロードで反映）
5. `https://www.youtube.com/playlist?list=...` または `https://www.youtube.com/watch?...&list=...` を開く
6. 右下の「並び替え」を押す
7. プレイリスト表示が選択した順序に並び替わる
8. 「次の動画へ」または「自動: ON」で選択した順序に移動する
9. 拡張アイコンを押して、日本語 / English と表示場所を切り替える
10. 右下パネルの「最小化」で拡張アイコンだけの表示にし、アイコンのクリックで展開する。パネルのヘッダーや最小化アイコンはドラッグで好きな位置へ動かせる
11. 表示場所を「プレイリスト内に埋め込む」にすると、プレイリストの操作ボタンの行にアイコンが入り、押すとその下にパネルが開く

Firefox は `.\scripts\build-dev.ps1 -Target all` を実行し、`about:debugging#/runtime/this-firefox` から `dist/dev/firefox/manifest.json` を一時的なアドオンとして読み込みます。

> 開発用ロードはバージョン名のない固定パス `dist/dev/<browser>/` を使うため、版を上げてもフォルダを選び直す必要はありません。出力先 `dist/` は Git 管理外です。ストア提出用の版番号付きパッケージは `scripts/package-release.ps1` で別途生成します（後述）。

## 方針

- YouTube Data API と API キーは使いません。
- プレイリストの所有者データは変更しません。
- ページ内 DOM と各動画ページ HTML から投稿日と再生回数を取得します。1回の取得で両方を読むため、投稿日順と再生回数順を切り替えても追加の通信は発生しません。
- 投稿日は変わらないため保存した値を再利用します。再生回数は増え続けるため、再生回数順で「並び替え」を押すたびに取り直します。
- YouTube 本体の内部キューは変更せず、表示DOMと拡張側の次動画制御で選択した順序を実現します。
- 並び替え結果は playlist ID 単位で保存し、同じプレイリストの再生画面へ移動したときに復元します。
- 表示言語は拡張全体の設定として保存します。
- パネルの最小化状態と位置は保存し、再読み込み後も維持します。位置は近い画面の角からの距離で保存し、ウィンドウを縮めても画面外に出ません。ポップアップの「浮動パネルの位置をリセット」で右下に戻せます。
- 表示場所の既定は「画面の隅に浮かべる」です。「プレイリスト内に埋め込む」で差し込み先が見つからないとき（YouTube の DOM 変更やプレイリストパネルを畳んだときなど）は、浮動アイコンに切り替えて操作手段を残します。
- 最小化アイコンは拡張アイコンを CSS に埋め込んで表示します。`web_accessible_resources` は追加しません。
- 自動移動は初期状態で ON になり、ON / OFF の選択は次の動画や再読み込み後も維持します。
- 自動移動は並び替えを適用しているときだけ動作します。未適用のときは YouTube 標準の順で再生します。広告の再生中と配信中のライブでは、自動移動も終了前の一時停止も行いません。

## 検証

```powershell
node .\verify-date-sorter.mjs
```

## リリースパッケージ

Chrome と Firefox のリリースは `manifests/chrome.json` と `manifests/firefox.json` で別々に管理します。配布時は `extension/` の中身と対象 manifest を組み合わせます。

```powershell
.\scripts\package-release.ps1 -Target chrome
.\scripts\package-release.ps1 -Target firefox
.\scripts\package-release.ps1 -Target all
```

生成物は `dist/<target>/` に出力され、Git には含めません。

## ライセンス

MIT
