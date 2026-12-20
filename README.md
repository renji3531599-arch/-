# MASS RUSH — 大膨張 —

左右のゲートをくぐり抜け、勢力を桁ごと膨張させるチェーン・エクスパンション・ランナー。
Count Masters / Mob Control 系の「選択ゲート × 指数成長」アドゲームを、本格的なメタ進行・プレステージ・実績・オフライン収益つきで一つの完成品として作り込んだものです。

> Choose your gates. Chain your multipliers. Explode into the millions.

![MASS RUSH gameplay](docs/hero.png)

## 遊び方

- **スワイプ（左右）** — 群れを移動してゲートを選ぶ。片手・縦横どちらでも操作可。
- **タップ** — ダッシュ（クールダウン5秒）。障害物を粉砕して前進。
- ゲート ×2 / ×3 / ×4 を連続で選ぶと**連鎖（チェーン）**が伸び、倍率にボーナスが乗る。
- 深度の最後に待ち受ける**壁**を、その場の力で破壊できればクリア。残った力が大きいほど報酬が増える。
- 失敗しても**残骸（シェード）**は手に入り、ショップの強化に変換される。

## 長期進行

| システム | 内容 |
| --- | --- |
| 強化ショップ | 8 種のアップグレード（初速・ゲート最適化・残骸濃縮・磁界・連鎖維持・衝撃吸収・超加速・破砕特化） |
| 昇華（プレステージ） | 深度10 以降でリセットして**輝石**を獲得 → 常時力ブースト |
| 実績 | 14 種の実績（ビットマスク保存）+ 全達成ボーナス |
| オフライン収益 | 離席中の積み上がり（最大8時間、深度に応じたレート） |
| 永続化 | `localStorage` 保存・破損データの自動修復・設定（BGM/SE/振動/画質） |
| PWA | マニフェスト + Service Worker でインストール＆オフラインシェル |

## 開発

```bash
npm install
npm test          # エコノミー/保存の不変条件 + 深度1ペーシングシミュレーション (16 tests)
npm run build     # アセット埋め込み (tools/embed.mjs) + esbuild バンドル → dist/
npm run preview   # dist/ を http://localhost:8080 で配信
```

- **ランタイムのネットワーク通信ゼロ** — 音・スプライト・フォント・BGM はすべて `src/generated/assets.ts` に base64 で埋め込み（`tools/embed.mjs` が生成）。
- ヘッドレス検証: `AWS_EXECUTION_ENV=AWS_Lambda_nodejs22.x node tools/shot.mjs`（puppeteer-core + @sparticuz/chromium でスクリーンショットとコンソール検査）。
- 主要構成: `src/main.ts`（オーケストレーション） / `src/game/`（進行・バランス） / `src/render/`（three.js レンダラ） / `src/ui/`（HUD・画面） / `src/core/`（入力・音・保存）。

## アセットとライセンス

コードは MIT（[LICENSE](LICENSE)）です。アセットは全てライセンスを確認済みのもののみを使用しています。

| アセット | 出典 | ライセンス |
| --- | --- | --- |
| サウンドエフェクト 45 種 | [mascari4615/cc0-game-sfx](https://github.com/mascari4615/cc0-game-sfx) | CC0-1.0 |
| パーティクルスプライト | Kenney — [particle pack](https://kenney.nl/assets/particle-pack) / [interface sounds](https://kenney.nl/assets/interface-sounds) ほか（[Calinou ミラー](https://github.com/Calinou) 経由で取得） | CC0 |
| メニュー BGM「Science Fiction」 | [effacestudios/Royalty-Free-Music-Pack](https://github.com/effacestudios/Royalty-Free-Music-Pack) | CC0-1.0 |
| フォント Poppins | [Google Fonts](https://github.com/google/fonts) | SIL OFL 1.1 |
| フォント M PLUS Rounded 1c | [Google Fonts](https://github.com/google/fonts) | SIL OFL 1.1 |
| ネビュラ背景・アプリアイコン | 本プロジェクト向けに新規生成 | 生成物（自由利用可） |
| three.js / esbuild / TypeScript | 各公式 | MIT / MIT / Apache-2.0 |

フォントは `assets/fonts/subset/` にサブセット化して取り込み（利用文字数 533）。未使用・プレースホルダのアセットはリポジトリに含めていません。

## ライセンス

MIT — 詳細は [LICENSE](LICENSE) を参照。
