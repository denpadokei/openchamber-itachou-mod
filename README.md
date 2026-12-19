# OpenChamber 痛PC MOD

OpenChamber（デスクトップ版）に痛PC の見た目を当てる非公式 MOD です。
**中央帯だけを調整する新モード**（`install.ps1`）と、**旧来のフル MOD**（`install-legacy.ps1`）の2つを選べます。
新モードは OpenChamber 2.9.0 のネイティブテーマ（`themes/`）と併用し、旧来モードは背景画像・半透明パネル・
ピンクのアクセントまで自分で描きます。

An unofficial Itachou MOD for the [OpenChamber](https://openchamber.dev) desktop app.
Use `install.ps1` for the adjustable message-stream band on top of the native theme, or
`install-legacy.ps1` for the original full MOD with its own background image and panels.

> 背景画像は同梱していません。テーマ用の画像を `bg.jpg` として置くか、`install-theme.ps1 -Image` で指定してください。
> 帯モードは画像を使いません。旧来モード（`install-legacy.ps1`）は背景画像を使います。

## 仕組み

OpenChamber 2.9.0 のネイティブテーマは、背景画像・パネル・配色・角丸・状態別の見た目を担当します。
ただしテーマは値しか持てず、`.chat-scroll` の中央だけを細い帯にする指定はできません
（`parts.chat.background` はチャット列全体、`background.pattern` は画面全体の grid / dots のみ）。

この MOD は、その帯だけを CSS 1 枚で足します。

1. `mod.css` を `<app>\resources\web-dist\assets\itachou.css` にコピー
   （`install.ps1 -BandWidth` の値で `--itachou-stream-width` を置換）
2. `web-dist\index.html` の `</head>` 直前に `<link rel="stylesheet">` を 1 行追加
   （`?v=<内容ハッシュ>` 付き。アプリは `/assets/*` を 1 年 `immutable` で
   キャッシュするため、内容が変われば URL も変えてキャッシュを避ける）
3. `.chat-scroll` に `background-image` の帯を敷く

```css
.chat-scroll {
  background-image: linear-gradient(var(--itachou-stream), var(--itachou-stream));
  background-size: var(--itachou-stream-width) 100%;
  background-repeat: no-repeat;
  background-position: center top;
}
```

テーマの CSS 変数（`--background` など）は上書きしないため、テーマの背景・パネル・配色と競合しません。
帯の色は `mod.css` の `--itachou-stream`、幅は `install.ps1 -BandWidth` で変えられます。

チャット開始画面は `.chat-scroll` の外に描画されるため（通常は `.oc-draft-center`、
コンパクト表示では `.chat-input-column` 内の見出し）、`:has(...)` でチャット列にも同じ帯を適用しています。

## 2つのモード

| スクリプト | 見た目 | テーマ |
| --- | --- | --- |
| `install.ps1` | 中央のメッセージ帯だけ。幅を調整できる | ネイティブテーマと併用（推奨） |
| `install-legacy.ps1` | 旧来のフル MOD。背景画像・半透明パネル・ピンクのアクセント | テーマ不要。背景付きテーマとは併用しない |

どちらも同じ `itachou.css` と `<link>` を使うため、後から実行した方が有効になります。
帯モードに切り替えると、旧来版がコピーした `itachou-bg.jpg` は削除されます。
拡張機能パネルは帯モード（`install.ps1`）だけを呼びます。

```powershell
# 新モード（帯だけ。テーマと併用）
.\install.ps1 -BandWidth 48rem

# 旧来モード（フル MOD。背景画像を指定）
.\install-legacy.ps1 -Image "E:\pictures\wallpaper.jpg"
```

旧来モードは `mod-legacy.css` を使います。背景・パネル・文字色・設定ダイアログまで含むため、
ネイティブテーマの背景や色と競合します。旧来モードを使うときは、テーマを標準のものに戻すか、
背景画像を設定していないテーマを選んでください。

## ネイティブテーマ（2.9.0 以降）

背景画像・半透明パネル・ピンクのアクセントは `themes/` のネイティブテーマで設定します。
`web-dist` を書き換えないため、アプリを更新しても残ります。

```powershell
# リポジトリ直下の bg.jpg を使う
.\install-theme.ps1

# 好きな画像を使う
.\install-theme.ps1 -Image "E:\pictures\wallpaper.jpg"

# 中央帯（幅を指定）
.\install.ps1 -BandWidth 48rem
```

**Settings → Appearance** のダーク／ライト一覧から **痛PC** を選びます。
テーマと MOD は併用できます。テーマを使わず、帯だけを通常の背景に重ねることもできます。
見た目の違いや手動インストールの方法は [`themes/README.md`](themes/README.md) にあります。

## 拡張機能として使う

このリポジトリは、そのまま OpenChamber の拡張機能パッケージになっています。
パネルの「適用」「解除」は、ローカルサービス経由で `install.ps1` / `uninstall.ps1` を実行するだけです。

1. OpenChamber の **Settings → Extensions** を開く
2. Git URL か、このリポジトリのフォルダ（絶対パス）を追加
   - Git URL: `https://github.com/denpadokei/openchamber-itachou-mod.git`
   - まだ push していない変更を試す場合は、Git URL ではなくフォルダを指定してください。
     Git URL は `package.json` / `panel/` / `service/` が origin に push された後で使えます。
3. 権限ダイアログのローカルサービス（PowerShell の実行）を承認する
   — ユーザー権限でプロセスを起動するため、フルアクセスの警告が出ます
4. 右レールの **痛PC 帯** を開く
5. 中央帯の幅をスライダーで決めて **適用**（「全幅（100%）」も選べます）
6. OpenChamber で `Ctrl+R`

背景と配色は、別途 **Settings → Appearance** でネイティブテーマ **痛PC** を選んでください。
拡張パネルは帯モード（`install.ps1`）だけを適用します。旧来のフル MOD を使う場合は、
PowerShell から `install-legacy.ps1` を実行してください。
最後に使った幅は拡張のデータフォルダに保存され、次に開いたときに復元されます。
ローカルサービスが書き込める `webDist` は、自動検出できたインストール先、`settings.json` に保存済みの `webDist`、
および設定ファイルがあるデータフォルダ配下だけです（任意のフォルダを指定して `index.html` を書き換えることはできません）。
既定と違う場所に入れている場合は `settings.json` に `webDist` を設定してください。
PowerShell から直接 `install.ps1` を実行する場合は、従来どおり `-WebDist` で任意の場所を指定できます。

アプリを更新すると `web-dist` が置き換わり、中央帯は消えます。更新後にパネルを開いてもう一度「適用」してください
（`apply-on-launch.ps1` をショートカットにしている場合は、そちらでも復元できます）。
ネイティブテーマは `~/.config/openchamber/themes/` に残るため、更新の影響を受けません。

> 拡張機能は OpenChamber のデスクトップ版 / Web サーバー版で動きます。VS Code とモバイルでは読み込まれません。

## 必要なもの

- Windows
- OpenChamber デスクトップ版（既定のインストール先を自動検出します）
- PowerShell 5.1 以降（7 推奨）
- ネイティブテーマを使う場合は OpenChamber 2.9.0 以降
- 旧来のフル MOD を使う場合は背景画像（jpg / jpeg / png / webp）

## PowerShell から使う

拡張機能を使わず、直接スクリプトを実行する場合です。

```powershell
git clone https://github.com/denpadokei/openchamber-itachou-mod.git
cd openchamber-itachou-mod

# 中央帯（既定 48rem）
.\install.ps1

# 幅を変える（48rem / 56rem / 760px / 90% / 100% など）
.\install.ps1 -BandWidth 56rem
.\install.ps1 -BandWidth 100%

# テーマ（背景・パネル・配色）
.\install-theme.ps1 -Image "E:\pictures\wallpaper.jpg"

# 旧来のフル MOD（背景画像 + パネル + アクセント）
.\install-legacy.ps1 -Image "E:\pictures\wallpaper.jpg"
```

適用後、起動中のアプリでは `Ctrl+R` でリロードしてください。

```powershell
# 解除
.\uninstall.ps1

# 適用してから起動（更新で消えた分を貼り直す）
.\apply-on-launch.ps1 -BandWidth 48rem

# 旧来モードで起動
.\apply-on-launch.ps1 -Legacy -Image "E:\pictures\wallpaper.jpg"
```

インストール先が既定と違う場合:

```powershell
.\install.ps1 -BandWidth 48rem -WebDist "D:\apps\@openchamberelectron\resources\web-dist"
```

## アプリ更新への対策

OpenChamber を更新すると `resources\web-dist` が置き換わり、中央帯は消えます。
ショートカットの向き先を次のように変えておくと、起動のたびに貼り直してから起動します。

```
pwsh -NoProfile -ExecutionPolicy Bypass -File "<path>\apply-on-launch.ps1" -BandWidth 48rem
```

旧来モードで起動する場合:

```
pwsh -NoProfile -ExecutionPolicy Bypass -File "<path>\apply-on-launch.ps1" -Legacy -Image "E:\pictures\wallpaper.jpg"
```

## 見た目の調整

`mod.css` 冒頭の変数を書き換えて、もう一度 `install.ps1` を実行します。

| 変数 / オプション | 効果 |
| --- | --- |
| `--itachou-stream` | 帯の色。既定はテーマの `--background` を 80% で使う `color-mix(...)`。数値を上げると濃くなる |
| `--itachou-stream-width` | 帯の幅の既定値。`install.ps1` が上書きする |
| `install.ps1 -BandWidth` | 帯の幅（`48rem`、`760px`、`90%`、`100%` など） |

背景・パネル・アクセント色は `themes/itachou-dark.json` / `itachou-light.json` の
`colors` / `parts` / `background` で調整します。詳しくは [`themes/README.md`](themes/README.md) を参照してください。
旧来モードは `mod-legacy.css` の `--itachou-veil` / `--itachou-panel` / `--itachou-dialog` などで調整します。

## 動作確認バージョン

OpenChamber **2.9.0** と **2.10.0**、**2.11.0** の実 `web-dist` で、次の点を確認済みです。

- テーマ注入は `:root`（ダークは `.dark`、ライトは `:root:not(.dark)`）のままで、`opencode-theme-variables` の仕組みも変わっていない
- ネイティブテーマの背景画像（`[data-theme-part="backdrop"]`）、サイドバーなどの `parts`、時間帯の `states` が適用される
- `.chat-scroll` がメッセージのスクロール領域として残り、中央帯と `-BandWidth` の変更が反映される
- チャット開始画面は `.chat-scroll` の外（`.oc-draft-center` またはコンパクト表示の `.chat-input-column h1`）に描画され、チャット列の `:has(...)` で同じ帯が表示される
- 2.11.0 でも右サイドバーの文字が読める（`mod.css` がテーマの `workStatus.background` の濃さを復元する）

2.10.0 では「Full chat width」（チャット幅を全幅にする設定）が戻りました。帯の幅は `-BandWidth` が優先されるため、
全幅にしたときに本文が帯の外へ出る場合は `-BandWidth 100%` を指定してください。

2.11.0 では、背景画像を描くテーマが有効なとき、右サイドバー（ワークステータス）の
`.oc-status-column[data-theme-part="work-status"]` が OpenChamber 側の `themeLookCss` によって
`--oc-status-fill` の 40% まで薄く描画されるようになりました。テーマの
`parts.workStatus.background`（ダーク `#140b1ab3` / ライト `#fdf6fccc`）がそのまま使われると
約 28% / 32% の不透明度になり文字が読みにくいため、`mod.css` の末尾のルールでテーマ本来の
濃さ（ダーク 70% / ライト 80%）に戻しています。

## 注意

- 非公式の改造です。OpenChamber 本体とは無関係です。
- 帯モードと旧来モードは同じ `itachou.css` を使うため、後から適用した方が有効になります。
- アプリの内部クラス `.chat-scroll` / `.oc-draft-center` / `.chat-input-column` に依存しているため、将来のバージョンで効かなくなる可能性があります。
- 右サイドバーの濃さの復元は OpenChamber 2.11.0 の `.oc-status-column` / `data-theme-part="work-status"` というマークアップに依存しています。将来のバージョンで構造や薄くするルールが変わると、効かなくなるか上書きが不要になる可能性があります。
- `web-dist\index.html` の初回バックアップは `index.html.itachou-backup` に残ります。
- アンインストールは `uninstall.ps1`。OS やユーザーデータには影響しません。
- 拡張機能のローカルサービスは、ユーザー権限のフルアクセスで動きます。個人利用を前提にしてください。
- 適用後の `Ctrl+R` はサービスから自動化できません。手動でリロードしてください。
- ネイティブテーマの背景画像の権利は、利用者自身で確認してください。

## 開発

拡張機能パッケージとしての構成と確認方法です。

```powershell
npm install
npm run build   # panel/main.src.js -> panel/main.js
npm run check   # service/main.js と panel/main.js の構文チェック
npm test        # 一時フォルダの web-dist に対して帯の適用/解除を実行
```

`npm test` は実際の OpenChamber には触れません。一時フォルダにダミーの `web-dist` を作り、
サービス経由で `install.ps1` / `uninstall.ps1` を実行して、マーカー・CSS・幅の変更・キャッシュ更新・
無効な幅の拒否・冪等性・解除を確認します。

パッケージ全体の検証（Bun が必要）:

```powershell
bun node_modules/@openchamber/sdk/scripts/check-guest.ts .
```

| パス | 役割 |
| --- | --- |
| `package.json` | 拡張のマニフェスト（`openchamber` ブロック） |
| `panel/` | 右レールの UI。`main.js` は esbuild のビルド成果物で、コミット対象 |
| `service/main.js` | PowerShell を呼ぶローカルサービス。固定の `/health` `/status` `/apply` `/uninstall` `/log` だけを公開 |
| `install.ps1` / `uninstall.ps1` | 中央帯の適用・解除。拡張はこれを呼ぶだけ |
| `mod.css` | 帯だけを描くスタイルシート |
| `install-legacy.ps1` / `mod-legacy.css` | 旧来のフル MOD（背景画像 + パネル + アクセント） |
| `themes/` | ネイティブテーマ（背景・パネル・配色） |
| `install-theme.ps1` | テーマと画像を OpenChamber のテーマフォルダへコピー |
| `scripts/selftest.mjs` | `npm test` の実体 |

## License

MIT（`LICENSE` 参照）。背景画像は含まれないため、ライセンス対象外です。
