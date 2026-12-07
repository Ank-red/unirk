# UNIRK

あらゆる個人情報を一元管理するローカルファースト・ライフ＆タスク管理 PWA

## 主な特徴

- **ローカルファースト＆オフライン対応 PWA**: すべてのデータをブラウザ内の IndexedDB（Dexie `"unirk-db"`）へ保存し、サーバー送信なしで完結します。
- **5 種別の一元管理**:
  - **ToDo (`todo`)**: ステータス（未着手 / 進行中 / 完了）、優先度、期限日、見積時間
  - **買い物 (`shopping`)**: 購入状態、数量・単位、予想価格、購入店舗
  - **サブスクリプション (`subscription`)**: 有効状態、金額、請求サイクル（月額 / 年額 / 週額）、次回請求日、支払方法、解約 URL、月額・年額自動換算
  - **行きたい場所 (`place`)**: 訪問状態、エリア、住所・URL、評価、予算メモ
  - **アイデア (`idea`)**: カテゴリ、ステータス（種 / 下書き / アーカイブ）
- **仕事モード（Work-mode Privacy Filter）**:
  - ヘッダーのトグルボタンまたはキーボードショートカット **`Alt+W`** で即座に ON/OFF。
  - `localStorage`（`"unirk:work-mode"`）同期キャッシュにより、リロード時も私的情報が一切チラつきません。
  - ON の間は `work` 以外のアイテム、非 `work` タグ、非 `isWorkSafe` コンテキストに紐づくデータおよび選択肢を、一覧・件数・サブスク合計金額・全文検索・期限通知のすべてから完全に除外します。
- **JSON バックアップ＆アトミック復元**: スキーマ検証を通過した場合のみ IndexedDB トランザクションで安全に復元します。

## ドキュメント

- [固有コーディング規約](./README/CODING_STANDARDS.md)
- [エージェント運用ルール](./AGENTS.md)

## 開発コマンド

```bash
bun install
bun run dev       # 開発サーバー起動
bun run check     # 型・構文・フォーマットチェック（自動整形含む）
bun run check:ci  # CI 用チェック（書き込みなし）
bun test          # ユニットテスト実行
bun run build     # 本番ビルド
bun run preview   # ビルド成果物のローカル確認
bun run context   # AI コンテキスト用 Markdown 出力
```

## 技術スタック

- Svelte 5（Runes）＋ TypeScript ＋ Vite
- BeerCSS 5 ＋ `material-dynamic-colors`
- Dexie（IndexedDB）＋ `vite-plugin-pwa`
- Bun ツールチェーン

## ライセンス

本プロジェクトは [GNU General Public License v3.0 (`GPL-3.0-only`)](./LICENSE) の下で公開されています。
