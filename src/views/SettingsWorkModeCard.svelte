<!-- 設定画面：仕事モード切替および解除保護（PIN / 単体パスキー）設定カード -->
<script lang="ts">
  import { isWebAuthnAvailable } from "../core/workModePasskey.ts";
  import { unirkState } from "../states/unirkState.svelte.ts";

  let pinInput = $state("");
  let pinConfirmInput = $state("");
  let pinFormError = $state<string | null>(null);

  const webAuthnSupported = isWebAuthnAvailable();

  $effect(() => {
    if (unirkState.workModeEnabled) {
      pinInput = "";
      pinConfirmInput = "";
      pinFormError = null;
    }
  });

  async function handleWorkModeSwitch(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const requested = input.checked;
    await unirkState.requestWorkModeChange(requested);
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
</script>

<article class="border">
  <nav class="wrap">
    <i aria-hidden="true">shield_lock</i>
    <div class="max unirk-minw0">
      <h6 class="small bold">仕事モード（Work-mode Privacy Filter）</h6>
      <p class="small-text">
        ON
        にすると非「仕事」アイテム・非「仕事」タグ・非「仕事安全」コンテキストが一覧・検索・集計・通知から即座に除外されます（<kbd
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
  </nav>

  <div class="small-space"></div>
  <div class="divider"></div>
  <div class="small-space"></div>

  <nav class="wrap">
    <i aria-hidden="true">enhanced_encryption</i>
    <div class="max unirk-minw0">
      <div class="bold small-text">
        仕事モード解除保護（任意 PIN / パスキー）
      </div>
      <p class="small-text">
        仕事モード ON（緊急秘匿）は常に認証なしで即座に発動します。解除保護を ON
        にすると、仕事モードを OFF へ戻すときのみ PIN または登録済み
        <code>ank.red</code> パスキー認証を求めます。
      </p>
    </div>
    {#if unirkState.workModeEnabled}
      <span class="chip">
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
  </nav>

  {#if !unirkState.workModeEnabled}
    <div class="space"></div>
    <div class="grid">
      <div class="s12 l6">
        <article class="border">
          <nav class="wrap">
            <i aria-hidden="true">pin</i>
            <span class="bold small-text max unirk-minw0"
              >PIN 解除保護（4〜32 文字）</span
            >
            {#if unirkState.canUnlockWithPin}
              <span class="chip fill primary">登録済</span>
            {/if}
          </nav>

          {#if pinFormError}
            <p class="small-text error-text">{pinFormError}</p>
          {/if}

          <div class="small-space"></div>
          <form onsubmit={(e) => void handleSavePin(e)}>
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
            <div class="small-space"></div>
            <nav class="wrap right-align">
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
            </nav>
          </form>
        </article>
      </div>

      <div class="s12 l6">
        <article class="border">
          <nav class="wrap">
            <i aria-hidden="true">passkey</i>
            <span class="bold small-text max unirk-minw0"
              >パスキー解除保護（ank.red 共通）</span
            >
            {#if unirkState.canUnlockWithPasskey}
              <span class="chip fill primary">登録済</span>
            {/if}
          </nav>
          <p class="small-text">
            端末の生体認証・セキュリティキーで仕事モードを解除できます。
            {#if unirkState.settings.workModeUnlock?.passkeyRpId}
              （RP ID: <code
                >{unirkState.settings.workModeUnlock.passkeyRpId}</code
              >）
            {/if}
          </p>
          <div class="small-space"></div>
          <nav class="wrap">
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
          </nav>
          {#if !webAuthnSupported}
            <p class="small-text">
              このブラウザは WebAuthn パスキーに対応していません。
            </p>
          {/if}
        </article>
      </div>
    </div>
  {/if}
</article>
