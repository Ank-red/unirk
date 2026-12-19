<!-- 設定画面：外観・バックアップ・データメンテナンス・アプリ内蔵使い方ガイド -->
<script lang="ts">
  import { formatLocalDateIso } from "../core/privacyFilter.ts";
  import { THEME_COLOR_PRESETS } from "../core/types.ts";
  import type { ThemeMode } from "../core/types.ts";
  import { MAX_BACKUP_BYTES, sanitizeHexColor } from "../core/validation.ts";
  import { unirkState } from "../states/unirkState.svelte.ts";
  import SettingsTaxonomyCard from "./SettingsTaxonomyCard.svelte";
  import SettingsWorkModeCard from "./SettingsWorkModeCard.svelte";

  let confirmRestoreSource = $state<string | null>(null);
  let confirmClearAll = $state(false);
  let showChangelog = $state(false);
  let backupFileInput: HTMLInputElement | undefined = $state();

  $effect(() => {
    if (unirkState.workModeEnabled) {
      confirmRestoreSource = null;
      confirmClearAll = false;
    }
  });

  function handleDownloadBackup(): void {
    const json = unirkState.exportBackupJson();
    if (!json) {
      return;
    }
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `unirk-backup-${formatLocalDateIso()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleFileSelect(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) {
      return;
    }
    if (file.size > MAX_BACKUP_BYTES) {
      unirkState.errorMessage =
        "バックアップファイルサイズが上限（16 MB）を超えています。";
      return;
    }
    const content = await file.text();
    unirkState.backupJsonText = content;
    confirmRestoreSource = `ファイル「${file.name}」`;
  }

  async function handleConfirmRestore(): Promise<void> {
    if (!unirkState.backupJsonText.trim()) {
      confirmRestoreSource = null;
      return;
    }
    const ok = await unirkState.importBackupJson(unirkState.backupJsonText);
    if (ok) {
      confirmRestoreSource = null;
    }
  }
</script>

<section>
  <SettingsWorkModeCard />
  <SettingsTaxonomyCard />

  <article class="border">
    <h6 class="small bold">外観・アクセシビリティ</h6>
    <div class="small-space"></div>
    <div class="grid middle-align">
      <div class="s12 m6">
        <div class="field label suffix border no-margin">
          <select
            id="setting-theme-mode"
            value={unirkState.settings.themeMode}
            onchange={(e) =>
              void unirkState.setThemeMode(
                (e.currentTarget as HTMLSelectElement).value as ThemeMode,
              )}
          >
            <option value="system">システム連動</option>
            <option value="light">ライト</option>
            <option value="dark">ダーク</option>
          </select>
          <label for="setting-theme-mode">テーマモード</label>
          <i aria-hidden="true">arrow_drop_down</i>
        </div>
      </div>
      <div class="s12 m6">
        <label class="switch">
          <input
            type="checkbox"
            checked={unirkState.settings.reducedMotion}
            onchange={(e) =>
              void unirkState.setReducedMotion(
                (e.currentTarget as HTMLInputElement).checked,
              )}
          />
          <span>アニメーションを減らす（Reduced Motion）</span>
        </label>
      </div>
    </div>

    <div class="space"></div>
    <nav class="wrap">
      <span class="small-text">アクセントカラー:</span>
      {#each THEME_COLOR_PRESETS as preset (preset.hex)}
        <button
          type="button"
          class={unirkState.settings.themeColor === preset.hex
            ? "chip fill primary"
            : "chip border"}
          onclick={() => void unirkState.setThemeColor(preset.hex)}
        >
          <span
            class="unirk-color-dot"
            style={`background-color: ${sanitizeHexColor(preset.hex)};`}
          ></span>
          <span>{preset.label}</span>
        </button>
      {/each}
    </nav>
  </article>

  <article class="border">
    <h6 class="small bold">JSON バックアップ＆アトミック復元</h6>
    {#if !unirkState.canExportBackup}
      <p class="small-text">
        仕事モード保護中のため、全データのバックアップ出力・復元は一時ロックされています。仕事モードを
        OFF にして実行してください。
      </p>
    {:else}
      <p class="small-text">
        スキーマ検証を通過した場合のみ、単一トランザクションで既存データを安全に置き換えます（上限
        16 MB）。
      </p>
      <div class="small-space"></div>
      <nav class="wrap">
        <button type="button" class="primary" onclick={handleDownloadBackup}>
          <i aria-hidden="true">download</i>
          <span>JSON を書き出す</span>
        </button>
        <button
          type="button"
          class="border"
          onclick={() => backupFileInput?.click()}
        >
          <i aria-hidden="true">upload_file</i>
          <span>JSON ファイルを選択</span>
        </button>
        <input
          bind:this={backupFileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onchange={(e) => void handleFileSelect(e)}
        />
      </nav>

      <div class="small-space"></div>
      <div class="field textarea label border">
        <textarea
          id="backup-json-text"
          rows="4"
          placeholder=" "
          bind:value={unirkState.backupJsonText}></textarea>
        <label for="backup-json-text"
          >JSON テキスト（確認・貼り付け復元用）</label
        >
      </div>

      {#if confirmRestoreSource}
        <article class="secondary-container">
          <nav class="wrap">
            <i aria-hidden="true">warning</i>
            <span class="max unirk-minw0 small-text">
              {confirmRestoreSource}
              からバックアップを復元します。現在のローカルデータはすべて上書きされます。よろしいですか？
            </span>
            <button
              type="button"
              class="error"
              disabled={unirkState.isSaving}
              onclick={() => void handleConfirmRestore()}
            >
              <span>復元を実行</span>
            </button>
            <button
              type="button"
              class="transparent"
              onclick={() => {
                confirmRestoreSource = null;
              }}
            >
              キャンセル
            </button>
          </nav>
        </article>
      {:else}
        <nav class="right-align">
          <button
            type="button"
            class="secondary"
            disabled={!unirkState.backupJsonText.trim() || unirkState.isSaving}
            onclick={() => {
              confirmRestoreSource = "入力された JSON テキスト";
            }}
          >
            <i aria-hidden="true">restore</i>
            <span>テキストから検証・復元</span>
          </button>
        </nav>
      {/if}
    {/if}
  </article>

  <article class="border">
    <h6 class="small bold">データメンテナンス</h6>
    <div class="small-space"></div>
    <nav class="wrap">
      <button
        type="button"
        class="border"
        disabled={unirkState.isSaving}
        onclick={() => void unirkState.loadDemoSampleData()}
      >
        <i aria-hidden="true">auto_awesome</i>
        <span>デモサンプルを投入</span>
      </button>

      {#if !unirkState.workModeEnabled}
        {#if !confirmClearAll}
          <button
            type="button"
            class="border error-text"
            onclick={() => {
              confirmClearAll = true;
            }}
          >
            <i aria-hidden="true">delete_forever</i>
            <span>全データ消去</span>
          </button>
        {:else}
          <button
            type="button"
            class="error"
            disabled={unirkState.isSaving}
            onclick={() => {
              confirmClearAll = false;
              void unirkState.clearAllData();
            }}
          >
            <i aria-hidden="true">warning</i>
            <span>本当に全消去する</span>
          </button>
          <button
            type="button"
            class="transparent"
            onclick={() => {
              confirmClearAll = false;
            }}
          >
            キャンセル
          </button>
        {/if}
      {/if}
    </nav>
  </article>

  <article class="border">
    <nav class="wrap">
      <i aria-hidden="true">menu_book</i>
      <div class="max unirk-minw0">
        <h6 class="small bold">使い方・概要ガイド</h6>
        <p class="small-text">
          {__APP_TITLE__} v{__APP_VERSION__} ・ {__APP_LICENSE__}
        </p>
      </div>
      {#if __APP_CHANGELOG__.length > 0}
        <button
          type="button"
          class="border small"
          onclick={() => {
            showChangelog = !showChangelog;
          }}
        >
          <i aria-hidden="true">history</i>
          <span>{showChangelog ? "変更履歴を閉じる" : "変更履歴を表示"}</span>
        </button>
      {/if}
    </nav>

    {#if showChangelog && __APP_CHANGELOG__.length > 0}
      <article class="border">
        <h6 class="small bold">更新履歴</h6>
        {#each __APP_CHANGELOG__ as rel (rel.version)}
          <div class="small-space"></div>
          <div class="bold small-text">{rel.version}（{rel.date}）</div>
          <ul class="unirk-changelog-list">
            {#each rel.commits as entry (entry.hash)}
              <li class="small-text">{entry.summary}</li>
            {/each}
          </ul>
        {/each}
      </article>
    {/if}

    {#if __APP_README_HTML__}
      <div class="small-space"></div>
      <div class="unirk-readme-content">
        {@html __APP_README_HTML__}
      </div>
    {/if}
  </article>
</section>

<style>
  .unirk-color-dot {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 999px;
    display: inline-block;
    flex-shrink: 0;
  }

  .unirk-changelog-list {
    margin: 0.25rem 0 0;
    padding-left: 1.25rem;
  }
</style>
