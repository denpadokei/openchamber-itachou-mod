# 痛PC ネイティブテーマ

OpenChamber 2.9.0 で追加されたカスタムテーマの背景画像機能を使い、痛PC の背景・パネル・配色を
テーマで再現する版です。レンダラ（`web-dist`）を書き換えないため、アプリを更新しても消えません。
2.9.0、2.10.0、2.11.0 の実アプリで動作を確認しています。

- `itachou-dark.json` … 写真背景 + 半透明のプラムパネル + ピンクのアクセント（ダーク）
- `itachou-light.json` … 同じ写真を明るいパネルでまとめたライト版

中央のメッセージ帯はテーマだけでは幅を指定できないため、帯だけは `install.ps1`（MOD）と併用します。
テーマが背景・パネル・色を担当し、MOD が `.chat-scroll` の中央帯だけを描きます。

## インストール

```powershell
# テーマ（背景・パネル・配色）
.\install-theme.ps1

# 中央帯（任意。幅は 48rem / 56rem / 100% など）
.\install.ps1 -BandWidth 48rem
```

テーマ JSON と画像が `~/.config/openchamber/themes/` にコピーされます。
OpenChamber の **Settings → Appearance** を開き、ダーク／ライトそれぞれの一覧から
**痛PC** を選んでください。反映されない場合は `Ctrl+R` でリロードします。

```powershell
# 好きな画像を使う
.\install-theme.ps1 -Image "E:\pictures\wallpaper.jpg"
```

> 2.9.0 より前の OpenChamber ではこのテーマは使えません（`background` に対応していないため）。
> その場合はテーマを使わず、`install.ps1` の帯だけを適用してください。

## MOD（中央帯）との関係

テーマと MOD は競合しません。MOD はテーマの色変数を上書きせず、
`.chat-scroll` に中央の帯を足すだけだからです。併用が基本です。

| | テーマ | MOD（帯） |
| --- | --- | --- |
| 担当 | 背景画像・パネル・配色・角丸 | 中央のメッセージ帯 |
| 適用方法 | テーマ JSON + 画像 | `web-dist` に CSS を注入 |
| アプリ更新後 | そのまま残る | 再適用が必要 |
| 帯の幅 | 指定できない | `-BandWidth` で調整 |

旧来のフル MOD（`install-legacy.ps1`）は背景画像・パネル・色まで自分で描くため、
このテーマとは併用せず、標準テーマか背景画像のないテーマで使ってください。

## 手動で入れる場合

`itachou-dark.json` / `itachou-light.json` と画像を `~/.config/openchamber/themes/` に置きます。
JSON の `background.image` は**テーマ JSON と同じフォルダ**の画像ファイル名です。
同梱の JSON は `itachou-bg.jpg` を指しているので、画像をその名前で置くか、JSON 側を書き換えてください。

## 調整

色は `colors`、パネルは `parts`、時間帯やエージェントの状態は `states`、背景は `background` で変えます。
使える値は OpenChamber の公式ドキュメントを参照してください。

https://github.com/openchamber/openchamber/blob/main/docs/CUSTOM_THEMES.md

背景画像は 16MB まで、PNG / JPEG / WebP に対応しています。
