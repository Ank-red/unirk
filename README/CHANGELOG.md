# 更新履歴

## [1.0.0] - 2026-12-26

### ✨ 追加

- アプリとしてインストールしたときのウィンドウ上部タイトルバーに対応 ([`504df0e`](https://github.com/Ank-red/unirk/commit/504df0e))

### 🛠️ 変更・改善

- CI/リリース/配備を単一 ci.yml へ統合し release スクリプトを 1 行化 ([`8d9aec4`](https://github.com/Ank-red/unirk/commit/8d9aec4))

### 🐛 修正

- モバイル画面下部の切り替えボタンが画面幅を超える不具合を修正 ([`3bb731b`](https://github.com/Ank-red/unirk/commit/3bb731b))

### 🗑️ 削除

- 家計サマリーのパスキー連携取り込み機能を廃止 ([`a1367eb`](https://github.com/Ank-red/unirk/commit/a1367eb))

## [1.0.0-pre.1] - 2026-12-11

### 🛠️ 変更・改善

- アプリとしてインストールしたときの見た目と画面の切り替えを改善 ([`05c8381`](https://github.com/Ank-red/unirk/commit/05c8381))

## [0.1.0-pre.5] - 2026-12-10

### 🐛 修正

- 各画面のカード同士が重なったり絞り込みボタンが見切れたりする表示崩れを修正 ([`a534d66`](https://github.com/Ank-red/unirk/commit/a534d66))

## [0.1.0-pre.4] - 2026-12-10

### ✨ 追加

- 仕事モード解除の暗証番号を5回連続で間違えた際に60秒間入力を制限する保護機能を追加 ([`85ce297`](https://github.com/Ank-red/unirk/commit/85ce297))

## [0.1.0-pre.3] - 2026-12-08

### ✨ 追加

- 仕事モード完全アンマウント・PINおよびパスキー解除保護・MoneyKeeper E2EE受信ウィジェット・内蔵ガイドを実装 ([`bf82c5f`](https://github.com/Ank-red/unirk/commit/bf82c5f))
- MoneyKeeper互換ANKRED PasskeyおよびE2EE財務サマリー受信コアを実装 ([`a729e19`](https://github.com/Ank-red/unirk/commit/a729e19))

### 🛠️ 変更・改善

- 厳格CSPヘッダとiOSアイコンを追加しtoolkit-dev v1.0.0-pre.7とREADME内蔵ビルドへ更新 ([`3e0dd87`](https://github.com/Ank-red/unirk/commit/3e0dd87))

### 🐛 修正

- 仕事モード防諜境界・HEX色およびURL検証・金額および日付上限・サブスク自動ロールオーバーを強化 ([`d68d7c1`](https://github.com/Ank-red/unirk/commit/d68d7c1))

## [0.1.0-pre.2] - 2026-12-08

### ✨ 追加

- Svelte 5とBeerCSS 5によるUNIRK MVP画面を実装 ([`a98ef55`](https://github.com/Ank-red/unirk/commit/a98ef55))
- ローカルファースト統一スキーマと仕事モードPrivacy Filterを実装 ([`9b2039e`](https://github.com/Ank-red/unirk/commit/9b2039e))

### 🐛 修正

- Svelte 5 Proxyに対するstructuredCloneのDataCloneErrorを解消 ([`2e0fc65`](https://github.com/Ank-red/unirk/commit/2e0fc65))
