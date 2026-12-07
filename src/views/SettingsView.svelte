<script lang="ts">
  import { formatLocalDateIso } from "../core/privacyFilter.ts";
  import {
    THEME_COLOR_PRESETS,
    VISIBILITY_LEVELS,
    VISIBILITY_LABELS,
    type ThemeMode,
    type VisibilityLevel,
  } from "../core/types.ts";
  import { unirkState } from "../states/unirkState.svelte.ts";

  let newTagName = $state("");
  let newTagColor = $state("#3b5ba9");
  let newTagVisibility = $state<VisibilityLevel>("personal");

  let newCtxName = $state("");
  let newCtxIcon = $state("folder");
  let newCtxWorkSafe = $state(false);

  let backupJsonText = $state("");
  let confirmClearAll = $state(false);
  let backupFileInput: HTMLInputElement | undefined = $state();

  async function handleAddTag(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const ok = await unirkState.createTag({
      name: newTagName,
      colorHex: newTagColor,
      visibility: newTagVisibility,
    });
    if (ok) {
      newTagName = "";
    }
  }

  async function handleAddContext(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const ok = await unirkState.createContext({
      name: newCtxName,
      icon: newCtxIcon,
      isWorkSafe: newCtxWorkSafe,
    });
    if (ok) {
      newCtxName = "";
    }
  }

  function handleDownloadBackup(): void {
    const json = unirkState.exportBackupJson();
    if (!json) {
      return;
    }
    backupJsonText = json;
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
    if (!file) {
      return;
    }
    const content = await file.text();
    backupJsonText = content;
    await unirkState.importBackupJson(content);
    input.value = "";
  }

  async function handleRestoreFromText(): Promise<void> {
    if (!backupJsonText.trim()) {
      return;
    }
    await unirkState.importBackupJson(backupJsonText);
  }
</script>

<section class="unirk-settings">
  <article class="border round">
    <div class="row middle-align wrap">
      <i>shield_lock</i>
      <div class="max unirk-minw0">
        <h6 class="small bold">仕事モード（Work-mode Privacy Filter）</h6>
        <p class="small-text muted">
          ON
          にすると非「仕事」アイテム・非「仕事」タグ・非「仕事安全」コンテキストが一覧・検索・集計・通知から即座に除外されます（`Alt+W`）。
        </p>
      </div>
      <label class="switch">
        <input
          type="checkbox"
          checked={unirkState.workModeEnabled}
          onchange={(e) =>
            void unirkState.setWorkMode(
              (e.currentTarget as HTMLInputElement).checked,
            )}
        />
        <span>{unirkState.workModeEnabled ? "ON" : "OFF"}</span>
      </label>
    </div>
  </article>

  <article class="border round small-space">
    <h6 class="small bold">コンテキスト管理</h6>
    <p class="small-text muted">
      {unirkState.workModeEnabled
        ? "仕事モード ON 中のため、仕事安全なコンテキストのみ表示・追加できます。"
        : "生活領域やシーンを管理します。「仕事モード表示可」が OFF のコンテキストは仕事モード中に完全隠蔽されます。"}
    </p>

    <ul class="list border small-space">
      {#each unirkState.visibleContexts as ctx (ctx.id)}
        <li class="row middle-align wrap">
          <i>{ctx.icon}</i>
          <div class="max unirk-minw0">
            <div class="bold unirk-ellipsis">{ctx.name}</div>
            <div class="small-text muted">
              {ctx.isWorkSafe ? "仕事モード表示可" : "プライベート専用"}
            </div>
          </div>
          {#if !unirkState.workModeEnabled}
            <label class="switch" title="仕事モードでの表示許可">
              <input
                type="checkbox"
                checked={ctx.isWorkSafe}
                onchange={() => void unirkState.toggleContextWorkSafe(ctx)}
              />
              <span>仕事可</span>
            </label>
          {/if}
          <button
            type="button"
            class="transparent circle error-text"
            aria-label={`${ctx.name} を削除`}
            onclick={() => void unirkState.removeContext(ctx.id)}
          >
            <i>delete</i>
          </button>
        </li>
      {/each}
    </ul>

    <form
      class="grid small-space middle-align"
      onsubmit={(e) => void handleAddContext(e)}
    >
      <div class="s12 m4">
        <div class="field label border no-margin">
          <input
            id="new-ctx-name"
            type="text"
            placeholder=" "
            bind:value={newCtxName}
          />
          <label for="new-ctx-name">新しいコンテキスト名</label>
        </div>
      </div>
      <div class="s6 m3">
        <div class="field label border no-margin">
          <input
            id="new-ctx-icon"
            type="text"
            placeholder=" "
            bind:value={newCtxIcon}
          />
          <label for="new-ctx-icon">アイコン名</label>
        </div>
      </div>
      <div class="s6 m3">
        {#if unirkState.workModeEnabled}
          <span class="small-text muted">仕事安全（固定）</span>
        {:else}
          <label class="checkbox">
            <input type="checkbox" bind:checked={newCtxWorkSafe} />
            <span>仕事モード表示可</span>
          </label>
        {/if}
      </div>
      <div class="s12 m2 right-align">
        <button type="submit" class="primary">追加</button>
      </div>
    </form>
  </article>

  <article class="border round small-space">
    <h6 class="small bold">タグ管理</h6>
    <p class="small-text muted">
      {unirkState.workModeEnabled
        ? "仕事モード ON 中のため、仕事用タグのみ表示・作成できます。"
        : "公開範囲ごとのタグを管理します。仕事以外のタグが付いたアイテムは仕事モード時に除外されます。"}
    </p>

    {#if unirkState.visibleTags.length > 0}
      <div class="row wrap small-gap small-space">
        {#each unirkState.visibleTags as tag (tag.id)}
          <div class="chip border">
            <span
              class="unirk-color-dot"
              style={`background-color: ${tag.colorHex};`}
            ></span>
            <span>{tag.name}</span>
            {#if !unirkState.workModeEnabled}
              <span class="small-text muted">
                ({VISIBILITY_LABELS[tag.visibility]})
              </span>
            {/if}
            <button
              type="button"
              class="transparent circle small"
              aria-label={`${tag.name} を削除`}
              onclick={() => void unirkState.removeTag(tag.id)}
            >
              <i>close</i>
            </button>
          </div>
        {/each}
      </div>
    {/if}

    <form
      class="grid small-space middle-align"
      onsubmit={(e) => void handleAddTag(e)}
    >
      <div class="s12 m4">
        <div class="field label border no-margin">
          <input
            id="new-tag-name"
            type="text"
            placeholder=" "
            bind:value={newTagName}
          />
          <label for="new-tag-name">新しいタグ名</label>
        </div>
      </div>
      <div class="s6 m3">
        <div class="field label border no-margin">
          <select
            id="new-tag-visibility"
            value={unirkState.workModeEnabled ? "work" : newTagVisibility}
            disabled={unirkState.workModeEnabled}
            onchange={(e) => {
              newTagVisibility = (e.currentTarget as HTMLSelectElement)
                .value as VisibilityLevel;
            }}
          >
            {#each VISIBILITY_LEVELS as level (level)}
              <option value={level}>{VISIBILITY_LABELS[level]}</option>
            {/each}
          </select>
          <label for="new-tag-visibility">公開範囲</label>
        </div>
      </div>
      <div class="s6 m3 row middle-align">
        <label for="new-tag-color" class="small-text">色</label>
        <input id="new-tag-color" type="color" bind:value={newTagColor} />
      </div>
      <div class="s12 m2 right-align">
        <button type="submit" class="primary">追加</button>
      </div>
    </form>
  </article>

  <article class="border round small-space">
    <h6 class="small bold">外観・アクセシビリティ</h6>
    <div class="grid small-space middle-align">
      <div class="s12 m6">
        <div class="field label border no-margin">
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

    <div class="row wrap small-gap small-space middle-align">
      <span class="small-text muted">アクセントカラー:</span>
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
            style={`background-color: ${preset.hex};`}
          ></span>
          <span>{preset.label}</span>
        </button>
      {/each}
    </div>
  </article>

  <article class="border round small-space">
    <h6 class="small bold">JSON バックアップ＆アトミック復元</h6>
    {#if !unirkState.canExportBackup}
      <p class="small-text muted">
        仕事モード保護中のため、全データのバックアップ出力・復元は一時ロックされています。仕事モードを
        OFF にして実行してください。
      </p>
    {:else}
      <p class="small-text muted">
        スキーマ検証を通過した場合のみ、単一トランザクションで既存データを安全に置き換えます。
      </p>
      <div class="row wrap small-gap small-space">
        <button type="button" class="primary" onclick={handleDownloadBackup}>
          <i>download</i>
          <span>JSON を書き出す</span>
        </button>
        <button
          type="button"
          class="border"
          onclick={() => backupFileInput?.click()}
        >
          <i>upload_file</i>
          <span>JSON ファイルから復元</span>
        </button>
        <input
          bind:this={backupFileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onchange={(e) => void handleFileSelect(e)}
        />
      </div>

      <div class="field textarea label border small-space">
        <textarea
          id="backup-json-text"
          rows="4"
          placeholder=" "
          bind:value={backupJsonText}></textarea>
        <label for="backup-json-text"
          >JSON テキスト（確認・貼り付け復元用）</label
        >
      </div>
      <div class="right-align">
        <button
          type="button"
          class="secondary"
          disabled={!backupJsonText.trim()}
          onclick={() => void handleRestoreFromText()}
        >
          <i>restore</i>
          <span>テキストから検証・復元</span>
        </button>
      </div>
    {/if}
  </article>

  <article class="border round small-space">
    <h6 class="small bold">データメンテナンス</h6>
    <div class="row wrap small-gap small-space">
      <button
        type="button"
        class="border"
        onclick={() => void unirkState.loadDemoSampleData()}
      >
        <i>auto_awesome</i>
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
            <i>delete_forever</i>
            <span>全データ消去</span>
          </button>
        {:else}
          <button
            type="button"
            class="error"
            onclick={() => {
              confirmClearAll = false;
              void unirkState.clearAllData();
            }}
          >
            <i>warning</i>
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
    </div>
  </article>
</section>

<style>
  .small-gap {
    gap: 0.45rem;
  }

  .unirk-color-dot {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 999px;
    display: inline-block;
  }

  .muted {
    color: var(--on-surface-variant);
  }
</style>
