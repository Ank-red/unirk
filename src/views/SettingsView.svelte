<script lang="ts">
  import { isWebAuthnAvailable } from "../core/passkeySummaryReceiver.ts";
  import { formatLocalDateIso } from "../core/privacyFilter.ts";
  import {
    THEME_COLOR_PRESETS,
    VISIBILITY_LEVELS,
    VISIBILITY_LABELS,
    type ThemeMode,
    type VisibilityLevel,
  } from "../core/types.ts";
  import { MAX_BACKUP_BYTES, sanitizeHexColor } from "../core/validation.ts";
  import { unirkState } from "../states/unirkState.svelte.ts";

  let newTagName = $state("");
  let newTagColor = $state("#3b5ba9");
  let newTagVisibility = $state<VisibilityLevel>("personal");

  let newCtxName = $state("");
  let newCtxIcon = $state("folder");
  let newCtxWorkSafe = $state(false);

  let pinInput = $state("");
  let pinConfirmInput = $state("");
  let pinFormError = $state<string | null>(null);

  let confirmDeleteContextId = $state<string | null>(null);
  let confirmDeleteTagId = $state<string | null>(null);
  let confirmRestoreSource = $state<string | null>(null);
  let confirmClearAll = $state(false);
  let showChangelog = $state(false);
  let backupFileInput: HTMLInputElement | undefined = $state();

  const webAuthnSupported = isWebAuthnAvailable();

  $effect(() => {
    if (unirkState.workModeEnabled) {
      // 仕事モード ON 時は確認状態や PIN 入力欄も即座にゼロクリアする
      pinInput = "";
      pinConfirmInput = "";
      pinFormError = null;
      confirmDeleteContextId = null;
      confirmDeleteTagId = null;
      confirmRestoreSource = null;
      confirmClearAll = false;
    }
  });

  async function handleWorkModeSwitch(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const requested = input.checked;
    await unirkState.requestWorkModeChange(requested);
    // 解除保護モーダルで待機中の場合は実状態へチェック表示を同期させる
    input.checked = unirkState.workModeEnabled;
  }

  async function handleUnlockProtectionToggle(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const ok = await unirkState.setWorkModeUnlockEnabled(input.checked);
    if (!ok) {
      input.checked = unirkState.workModeUnlockProtected;
    }
  }

  async function handleSavePin(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    pinFormError = null;
    if (pinInput !== pinConfirmInput) {
      pinFormError = "確認用 PIN が一致しません。";
      return;
    }
    const ok = await unirkState.configureWorkModePin(pinInput);
    if (ok) {
      pinInput = "";
      pinConfirmInput = "";
    }
  }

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

<section class="unirk-settings">
  <article class="border round">
    <div class="row middle-align wrap">
      <i aria-hidden="true">shield_lock</i>
      <div class="max unirk-minw0">
        <h6 class="small bold">仕事モード（Work-mode Privacy Filter）</h6>
        <p class="small-text muted">
          ON
          にすると非「仕事」アイテム・非「仕事」タグ・非「仕事安全」コンテキスト・連携サマリーが一覧・検索・集計・通知から即座に除外されます（<kbd
            >Alt+W</kbd
          >）。
        </p>
      </div>
      <label class="switch">
        <input
          type="checkbox"
          checked={unirkState.workModeEnabled}
          onchange={(e) => void handleWorkModeSwitch(e)}
        />
        <span>{unirkState.workModeEnabled ? "ON" : "OFF"}</span>
      </label>
    </div>

    <div class="divider small-space"></div>

    <div class="row middle-align wrap small-gap">
      <i aria-hidden="true">enhanced_encryption</i>
      <div class="max unirk-minw0">
        <div class="bold small-text">
          仕事モード解除保護（任意 PIN / パスキー）
        </div>
        <p class="small-text muted">
          仕事モード ON（緊急秘匿）は常に認証なしで即座に発動します。解除保護を
          ON にすると、仕事モードを OFF へ戻すときのみ PIN または登録済み
          <code>ank.red</code> パスキー認証を求めます。
        </p>
      </div>
      {#if unirkState.workModeEnabled}
        <span class="unirk-badge-pill surface-variant">
          {unirkState.workModeUnlockProtected
            ? "解除保護: 有効"
            : "解除保護: 無効"}
        </span>
      {:else}
        <label class="switch">
          <input
            type="checkbox"
            checked={unirkState.workModeUnlockProtected}
            disabled={!unirkState.canUnlockWithPin &&
              !unirkState.canUnlockWithPasskey}
            onchange={(e) => void handleUnlockProtectionToggle(e)}
          />
          <span>{unirkState.workModeUnlockProtected ? "ON" : "OFF"}</span>
        </label>
      {/if}
    </div>

    {#if !unirkState.workModeEnabled}
      <div class="grid small-space">
        <div class="s12 l6">
          <div class="border round small-padding">
            <div class="row middle-align small-gap">
              <i aria-hidden="true">pin</i>
              <span class="bold small-text max unirk-minw0"
                >PIN 解除保護（4〜32 文字）</span
              >
              {#if unirkState.canUnlockWithPin}
                <span class="unirk-badge-pill primary">登録済</span>
              {/if}
            </div>

            {#if pinFormError}
              <p class="small-text error-text small-space">{pinFormError}</p>
            {/if}

            <form class="small-space" onsubmit={(e) => void handleSavePin(e)}>
              <div class="grid">
                <div class="s12 m6">
                  <div class="field label border no-margin">
                    <input
                      id="workmode-pin-new"
                      type="password"
                      autocomplete="new-password"
                      minlength="4"
                      maxlength="32"
                      required
                      placeholder=" "
                      bind:value={pinInput}
                    />
                    <label for="workmode-pin-new">新しい PIN</label>
                  </div>
                </div>
                <div class="s12 m6">
                  <div class="field label border no-margin">
                    <input
                      id="workmode-pin-confirm"
                      type="password"
                      autocomplete="new-password"
                      minlength="4"
                      maxlength="32"
                      required
                      placeholder=" "
                      bind:value={pinConfirmInput}
                    />
                    <label for="workmode-pin-confirm">PIN（確認）</label>
                  </div>
                </div>
              </div>
              <div class="row wrap right-align small-gap small-space">
                {#if unirkState.canUnlockWithPin}
                  <button
                    type="button"
                    class="transparent error-text"
                    disabled={unirkState.isSaving}
                    onclick={() => void unirkState.removeWorkModePin()}
                  >
                    PIN を削除
                  </button>
                {/if}
                <button
                  type="submit"
                  class="primary"
                  disabled={unirkState.isSaving ||
                    pinInput.length < 4 ||
                    pinConfirmInput.length < 4}
                >
                  <span
                    >{unirkState.canUnlockWithPin
                      ? "PIN を変更"
                      : "PIN を登録"}</span
                  >
                </button>
              </div>
            </form>
          </div>
        </div>

        <div class="s12 l6">
          <div class="border round small-padding">
            <div class="row middle-align small-gap">
              <i aria-hidden="true">passkey</i>
              <span class="bold small-text max unirk-minw0"
                >パスキー解除保護（ank.red 共通）</span
              >
              {#if unirkState.canUnlockWithPasskey}
                <span class="unirk-badge-pill primary">登録済</span>
              {/if}
            </div>
            <p class="small-text muted small-space">
              端末の生体認証・セキュリティキーで仕事モードを解除できます。
              {#if unirkState.settings.workModeUnlock?.passkeyRpId}
                （RP ID: <code
                  >{unirkState.settings.workModeUnlock.passkeyRpId}</code
                >）
              {/if}
            </p>
            <div class="row wrap small-gap small-space">
              <button
                type="button"
                class="border"
                disabled={unirkState.isSaving || !webAuthnSupported}
                onclick={() => void unirkState.registerAndEnablePasskeyUnlock()}
              >
                <i aria-hidden="true">fingerprint</i>
                <span>
                  {unirkState.canUnlockWithPasskey
                    ? "パスキーを再登録"
                    : "パスキーを登録して有効化"}
                </span>
              </button>
              {#if unirkState.canUnlockWithPasskey}
                <button
                  type="button"
                  class="transparent error-text"
                  disabled={unirkState.isSaving}
                  onclick={() => void unirkState.disablePasskeyUnlock()}
                >
                  パスキー保護を解除
                </button>
              {/if}
            </div>
            {#if !webAuthnSupported}
              <p class="small-text muted small-space">
                このブラウザは WebAuthn パスキーに対応していません。
              </p>
            {/if}
          </div>
        </div>
      </div>
    {/if}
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
        <li class="row middle-align wrap small-gap">
          <i aria-hidden="true">{ctx.icon}</i>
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

          {#if confirmDeleteContextId === ctx.id}
            <button
              type="button"
              class="small error"
              onclick={() => {
                confirmDeleteContextId = null;
                void unirkState.removeContext(ctx.id);
              }}
            >
              <span>削除確定</span>
            </button>
            <button
              type="button"
              class="small transparent"
              onclick={() => {
                confirmDeleteContextId = null;
              }}
            >
              <span>戻す</span>
            </button>
          {:else}
            <button
              type="button"
              class="transparent circle error-text"
              aria-label={`${ctx.name} を削除`}
              onclick={() => {
                confirmDeleteContextId = ctx.id;
              }}
            >
              <i aria-hidden="true">delete</i>
            </button>
          {/if}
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
        <button type="submit" class="primary" disabled={unirkState.isSaving}
          >追加</button
        >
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
          <div class="chip border unirk-tag-chip">
            <span
              class="unirk-color-dot"
              style={`background-color: ${sanitizeHexColor(tag.colorHex)};`}
            ></span>
            <span>{tag.name}</span>
            {#if !unirkState.workModeEnabled}
              <span class="small-text muted">
                ({VISIBILITY_LABELS[tag.visibility]})
              </span>
            {/if}
            {#if confirmDeleteTagId === tag.id}
              <button
                type="button"
                class="small error"
                onclick={() => {
                  confirmDeleteTagId = null;
                  void unirkState.removeTag(tag.id);
                }}
              >
                <span>削除</span>
              </button>
              <button
                type="button"
                class="small transparent"
                onclick={() => {
                  confirmDeleteTagId = null;
                }}
              >
                <span>戻す</span>
              </button>
            {:else}
              <button
                type="button"
                class="transparent circle small"
                aria-label={`${tag.name} を削除`}
                onclick={() => {
                  confirmDeleteTagId = tag.id;
                }}
              >
                <i aria-hidden="true">close</i>
              </button>
            {/if}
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
        <div class="field label suffix border no-margin">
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
          <i aria-hidden="true">arrow_drop_down</i>
        </div>
      </div>
      <div class="s6 m3 row middle-align">
        <label for="new-tag-color" class="small-text">色</label>
        <input id="new-tag-color" type="color" bind:value={newTagColor} />
      </div>
      <div class="s12 m2 right-align">
        <button type="submit" class="primary" disabled={unirkState.isSaving}
          >追加</button
        >
      </div>
    </form>
  </article>

  <article class="border round small-space">
    <h6 class="small bold">外観・アクセシビリティ</h6>
    <div class="grid small-space middle-align">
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
            style={`background-color: ${sanitizeHexColor(preset.hex)};`}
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
        スキーマ検証を通過した場合のみ、単一トランザクションで既存データを安全に置き換えます（上限
        16 MB）。
      </p>
      <div class="row wrap small-gap small-space">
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
      </div>

      <div class="field textarea label border small-space">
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
        <article class="secondary-container round small-space">
          <div class="row middle-align wrap small-gap">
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
          </div>
        </article>
      {:else}
        <div class="right-align">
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
        </div>
      {/if}
    {/if}
  </article>

  <article class="border round small-space">
    <h6 class="small bold">データメンテナンス</h6>
    <div class="row wrap small-gap small-space">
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
    </div>
  </article>

  <article class="border round small-space">
    <div class="row middle-align wrap small-gap">
      <i aria-hidden="true">menu_book</i>
      <div class="max unirk-minw0">
        <h6 class="small bold">使い方・概要ガイド</h6>
        <p class="small-text muted">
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
    </div>

    {#if showChangelog && __APP_CHANGELOG__.length > 0}
      <div class="border round small-padding small-space">
        <h6 class="small bold">更新履歴</h6>
        {#each __APP_CHANGELOG__ as rel (rel.version)}
          <div class="small-space">
            <div class="bold small-text">{rel.version}（{rel.date}）</div>
            <ul class="unirk-changelog-list">
              {#each rel.commits as entry (entry.hash)}
                <li class="small-text">{entry.summary}</li>
              {/each}
            </ul>
          </div>
        {/each}
      </div>
    {/if}

    {#if __APP_README_HTML__}
      <div class="unirk-readme-content small-space">
        {@html __APP_README_HTML__}
      </div>
    {/if}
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
    flex-shrink: 0;
  }

  .unirk-changelog-list {
    margin: 0.25rem 0 0;
    padding-left: 1.25rem;
  }

  .unirk-tag-chip {
    height: auto;
    min-height: 2rem;
    flex-wrap: wrap;
    padding-block: 0.2rem;
  }

  .muted {
    color: var(--on-surface-variant);
  }
</style>
