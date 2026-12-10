# UNIRK 開発ガイド（DEVELOPMENT）

本ドキュメントでは、UNIRK の開発環境前提、コマンド一覧、セキュリティ／防諜不変条件、外部連携契約、テスト・UI 検証ゲート、および PR・自動プレリリース運用手順を定めます。

---

## 1. 開発環境前提・技術スタック

| 項目              | 採用技術・前提                                                                                             |
| :---------------- | :--------------------------------------------------------------------------------------------------------- |
| ランタイム／管理  | **Bun**（フロントエンドコマンドは `bun --bun` により Bun ランタイムを明示固定）                            |
| フロントエンド    | Svelte 5（Runes）＋ TypeScript 6 / `@typescript/native`（`tsgo` 厳格設定）＋ Vite 8 ＋ `vite-plugin-pwa`   |
| UI フレームワーク | BeerCSS 5 ＋ `material-dynamic-colors`                                                                     |
| ローカル永続化    | Dexie 4（IndexedDB `"unirk-db"` v2）                                                                       |
| 共通開発基盤      | `@ankred/toolkit-dev`（`#prime` 直接追従・Vite メタデータ／CHANGELOG／README 安全 HTML 注入、SemVer 管理） |
| 本番ホスティング  | **Cloudflare Pages**（Git 自動ビルド非接続・GitHub Actions から `wrangler pages deploy` で直接配信）       |

- `wrangler.toml` には `pages_build_output_dir = "./dist"` を定義し、ビルド成果物 `dist/` を Direct Upload します。
- 外部 Linter / Formatter（ESLint / Biome / Prettier / Stylelint 等）は導入せず、Bun 内蔵の `bun check` / `bun fmt` / `bun test` と `svelte-check` のみを使用します。

---

## 2. コマンド一覧（`bun --bun` 運用）

Node.js が同居する CI 環境等で `vite` や `svelte-check` のシバンが Node.js を誤起動する事故を防ぐため、フロントエンド実行系は **`bun --bun`** を標準とします。

| コマンド                   | 実行内容（想定・標準構成）                                              | 用途                                            |
| :------------------------- | :---------------------------------------------------------------------- | :---------------------------------------------- |
| `bun install`              | 依存パッケージのインストール（CI では `bun install --frozen-lockfile`） | 環境構築                                        |
| `bun run dev`              | `bun --bun vite`                                                        | 開発サーバー起動（既定 `127.0.0.1:5173`）       |
| `bun run check`            | `bun run check:svelte && bun check --no-script && bun fmt`              | ローカル検証（型・構文・自動整形）              |
| `bun run check:ci`         | `bun run check:svelte && bun check --no-script && bun fmt --check`      | CI 同等検証（書き込みなし・差分検知失敗）       |
| `bun run check:svelte`     | `bun --bun svelte-check --tsconfig ./tsconfig.json --tsgo`              | Svelte / TypeScript 厳格型チェック              |
| `bun test`                 | Bun テストランナー                                                      | ユニットテスト実行                              |
| `bun run build`            | `bun --bun vite build`                                                  | 本番 PWA ビルド（`dist/` 出力）                 |
| `bun run preview`          | `bun --bun vite preview`                                                | 本番ビルド成果物のローカル確認                  |
| `bun run update`           | `ank-update`                                                            | `@ankred/toolkit-dev`（`#prime`）追従・依存更新 |
| `bun run context`          | `ank-context`                                                           | AI コンテキスト用 Markdown 出力                 |
| `bun run changelog`        | `ank-changelog`                                                         | `README/CHANGELOG.md` の生成・更新              |
| `bun run release:pre`      | `ank-release pre`（PR 同梱バンプ時は `--no-push`）                      | プレリリース版の SemVer バンプ                  |
| `bun run release:patch` 等 | `ank-release patch` / `minor` / `major` / `release`                     | 安定版 SemVer 更新・注釈付きタグ操作            |

> [!NOTE]
> ルート `README.md` はエンドユーザー向けガイドであり、`@ankred/toolkit-dev` 経由で安全 HTML 化してアプリ内の「使い方 / 概要」表示にも利用します。開発者向け仕様は本書および [`README/CODING_STANDARDS.md`](./CODING_STANDARDS.md) へ集約してください。

---

## 3. 仕事モード DOM 排除不変条件（Work-mode Privacy Filter）

UNIRK の最重要セキュリティ境界は **仕事モード（Work-mode Privacy Filter）** です。以下の不変条件を常に満たす必要があります。

1. **リロード時ゼロチラつき（同期初期判定）**:
   - `localStorage` キー `"unirk:work-mode"`（`"1"` / `"0"`）を初期描画前に同期読み出しし、リロード時に私的データを 1 フレームも描画しないこと。
2. **CSS 非表示の禁止・データ層＆DOM からの完全破棄**:
   - `display: none` 等の視覚隠蔽に依存してはならない。`src/core/privacyFilter.ts` のフェイルクローズフィルタと `UnirkState` の `$derived` 値を通過したデータのみを UI へ供給する。
   - 非 `"work"` アイテムに加え、非 `"work"` タグ・非 `isWorkSafe` コンテキスト・未解決の孤立 ID を 1 つでも含むアイテムを一覧・件数・サブスク合計金額・全文検索・期限通知のすべてから除外する。
3. **フォーム・検索語・生 JSON・連携ウィジェットの即時破棄**:
   - 仕事モード ON 切替時およびモーダル閉鎖時に、編集フォームの `draft` を初期化し `{#if ...}` によりフォーム DOM 自体をアンマウントする。
   - 入力中の `searchQuery` および設定画面のバックアップ生 JSON テキストを即時クリアする。
   - **MoneyKeeper 財務サマリーウィジェット**も、仕事モード ON 時は即座に DOM からアンマウントし、メモリ上の復号済み財務データを完全破棄する。
4. **状態操作ガード・秘匿降格保護・解除保護**:
   - 仕事モード ON 中の更新・削除系メソッドは、現在可視なアイテム ID のみを操作対象とする。
   - 非仕事タグ／非安全コンテキスト削除やデモデータ投入時に、既存アイテムが意図せず仕事モード可視へ昇格・露出しないようにする。
   - `Alt+W` は `event.repeat` を無視して長押しによる高速点滅露出を防ぐ。
   - 仕事モード OFF への解除時は、解除 PIN または `ank.red` 共通パスキーが設定されている場合に認証検証を必須とする。PIN 検証は 5 回連続失敗で 60 秒間ロックアウトし、ロックアウト状態は `localStorage` を使わず IndexedDB（Dexie）に永続化する。
   - 同一オリジンの他タブからの `storage` イベントを購読し、別タブで仕事モード ON に切り替わった際も即時連動させる。

---

## 4. MoneyKeeper 財務サマリー受信契約（`ankred-e2ee-summary-v1`）

MoneyKeeper PWA から受け取る財務サマリーは、以下のエンドツーエンド暗号化（E2EE）契約に従って取り扱います。

- **契約スキーマ識別子**: `ankred-e2ee-summary-v1`
- **暗号化・鍵導出方式**:
  - `ank.red` 共通パスキー（WebAuthn PRF 拡張）から端末内で導出した対称鍵による **AES-256-GCM**。
  - UNIRK は暗号化済みエンベロープのみを受領し、ブラウザ内のメモリ上でのみ復号する。平文の財務データを外部へ送信しない。
- **Fail-Closed 検証**:
  - バージョン識別子（`ankred-e2ee-summary-v1`）、ペイロードサイズ上限、Base64 / IV / 認証タグ構造、および復号後 JSON の型・数値範囲（`Number.isFinite` かつオーバーフローしない有限範囲）を厳格検証し、不正データは即座に拒否・破棄する。
- **仕事モード連動**:
  - 仕事モード ON 中は復号処理・ウィジェット描画を一切行わず、保持中の復号済みサマリーも即座にメモリと DOM から破棄する。

---

## 5. セキュリティヘッダ・CSP（`public/_headers`）

Cloudflare Pages 配信時の保護として `public/_headers` に厳格な HTTP レスポンスヘッダを配置します。

- **`Content-Security-Policy`（CSP）**:
  - `default-src 'self'`
  - `connect-src 'self'`（ローカル完結 PWA として外部サーバーへのデータ送信・ビーコン通信をブラウザレベルで強制遮断）
  - `object-src 'none'`、`base-uri 'self'`、`frame-ancestors 'none'`、`form-action 'self'` 等、アプリ動作に必要な最小権限のみ許可。
- **補助セキュリティヘッダ**:
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `X-Frame-Options: DENY`
  - `Permissions-Policy`（不要な端末権限を明示無効化）
- **アプリ内境界サニタイズ**:
  - `tag.colorHex` および `settings.themeColor` は `/^#[0-9a-fA-F]{6}$/` のみ許可（BeerCSS `ui("theme", ...)` への URL 注入・外部フェッチ防止）。
  - 外部リンク（`cancelUrl` / `addressOrUrl`）は `https:` / `http:` スキームのみ許可する。

---

## 6. テスト・品質検証・`chrome-devtools` UI 検証ゲート

変更の完了報告・PR 提出前に、以下すべてがエラー・警告ゼロで通過することを確認します。

### 静的チェック・ユニットテスト・ビルド

```bash
bun run check:ci
bun test
bun run build
```

- **Svelte 5 Proxy 境界ルール**: `$state` で管理するオブジェクトや配列を `structuredClone()` や IndexedDB（Dexie）へ渡す直前は、必ず **`$state.snapshot()`** でプレーンオブジェクトへ変換すること（単体テストで検知しにくい実ブラウザ `DataCloneError` の防止）。

### UI 変更時の `chrome-devtools` MCP 実測ゲート

Svelte コンポーネントや CSS を変更した場合は、ローカル開発／プレビューサーバー（例: `bun run preview -- --host 127.0.0.1 --port 4173`）を起動し、**`chrome-devtools` MCP（`bunx` 構成・他アプリとポート競合しないよう単体直列実行）** で以下を実測確認します。

1. **レスポンシブ表示確認**: PC 幅（`1280×800`）およびモバイル幅（`390×844`）で横溢れ・文字潰れ・ボタン重なりがないこと。
2. **コンソール健全性**: `list_console_messages` で JavaScript 例外・404・CSP 違反が **0 件** であること。
3. **主要インタラクション実測**: ライト／ダークテーマ切替、仕事モード ON/OFF（非公開要素・モーダルフォーム・検索語・財務ウィジェットの DOM 完全破棄確認）、解除保護ゲート、内蔵ガイド表示の正常動作。
4. **後処理**: 検証完了後、起動したローカルサーバープロセスを必ず終了させること。

---

## 7. PR 運用・CI・自動プレリリース手順

### ブランチ・Worktree・PR 運用

- **`prime` ブランチへの直コミット／直 push 禁止**: すべての変更は目的別ブランチ（`feat/*`, `fix/*`, `sec/*`, `dev/*`, `docs/*`）および独立 Worktree（`.worktrees/<branch>`、`.gitignore` 除外済み）で行い、`gh pr create --base prime` で Pull Request を発行します。
- **平易な日本語コミット規約**: リリースノート・CHANGELOG の自動集計のため、先頭を以下 5 プレフィックスに統一します。
  - `Add: ` / `Change: ` / `Fix: ` / `Remove: ` — 1 行目には関数名・ファイル名・技術専門用語（CSP / Proxy / IndexedDB / PBKDF2 等）を書かず、使う人から見た変化を平易な日本語で記述します。
  - `Dev: ` — 裏方実装・CI・規約整備・依存更新など、利用者向けの直接変更ではない作業に使用します。

### GitHub Actions ワークフロー

| ワークフロー                    | トリガー                                           | 主な役割と権限境界                                                                                    |
| :------------------------------ | :------------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci.yml`      | `pull_request` / `push`（`prime`）                 | `contents: read`・`persist-credentials: false` で `check:ci` → `bun test` → `bun run build` 検証      |
| `.github/workflows/deploy.yml`  | `push`（`prime` / `v*` タグ）・`workflow_dispatch` | 出荷配備原則に基づき、安定版タグ（`vX.Y.Z`）で本番（`prime`）、`prime` push で Preview 環境へ分離配備 |
| `.github/workflows/release.yml` | `push`（`prime` / `v*` タグ）・`workflow_dispatch` | `verify`（`contents: read`）通過後、`release`（`contents: write`）でタグ作成〜GitHub Release 化       |

### 自動プレリリースと安定版リリース手順

1. **自動プレリリース（PR 同梱バンプ方式）**:
   - PR 作業ブランチ内で `bun run release:pre -- --no-push` を実行し、`package.json`（例: `0.1.0-pre.3`）と `README/CHANGELOG.md` の更新を PR に同梱して `prime` へマージします。
   - `prime` マージ時に `release.yml` が `package.json` の未タグ `*-pre.*` を自動検知し、`verify` 全通過後に注釈付きタグ `v<version>` を自動作成・push し、`ank-release-notes` でリリースノートを生成して **GitHub Pre-release 公開まで自動完走** します。
2. **安定版リリース（明示承認必須）**:
   - 安定版（`vX.Y.Z`）は明示的な承認を得たうえで `bun run release:patch` / `minor` / `major` → `bun run release:r` で注釈付きタグを push します（`push: tags: ["v*"]` で GitHub Release が公開されます）。
   - `workflow_dispatch` からの手動再実行時は、`prerelease` 入力（選択肢: `auto` / `true` / `false`、既定 `auto`）によりプレリリースタグの誤った安定版昇格を防ぎます。

---

## 8. 関連ドキュメント

- [ユーザー向けガイド（README.md）](../README.md)
- [固有コーディング規約（CODING_STANDARDS.md）](./CODING_STANDARDS.md)
- [更新履歴（CHANGELOG.md）](./CHANGELOG.md)
- [エージェント運用ルール（AGENTS.md）](../AGENTS.md)
