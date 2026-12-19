<!-- 仕事モード解除認証モーダル（PIN / 単体パスキー） -->
<script lang="ts">
  import { isWebAuthnAvailable } from "../core/workModePasskey.ts";
  import { unirkState } from "../states/unirkState.svelte.ts";

  let dialogEl: HTMLDialogElement | undefined = $state();
  const webAuthnSupported = isWebAuthnAvailable();

  $effect(() => {
    if (!dialogEl) {
      return;
    }
    if (unirkState.unlockDialogOpen) {
      if (!dialogEl.open) {
        dialogEl.showModal();
      }
    } else if (dialogEl.open) {
      dialogEl.close();
    }
  });

  async function handlePinSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    await unirkState.unlockWorkModeWithPin(unirkState.unlockPinInput);
  }

  function handleDialogClose(): void {
    if (unirkState.unlockDialogOpen) {
      unirkState.closeUnlockDialog();
    }
  }
</script>

<dialog
  bind:this={dialogEl}
  class="modal unirk-unlock-dialog"
  class:active={unirkState.unlockDialogOpen}
  onclose={handleDialogClose}
>
  {#if unirkState.unlockDialogOpen}
    <div class="row middle-align">
      <i aria-hidden="true">shield_lock</i>
      <h5 class="max unirk-minw0">仕事モードの解除確認</h5>
      <button
        type="button"
        class="transparent circle"
        aria-label="閉じる"
        onclick={() => unirkState.closeUnlockDialog()}
      >
        <i aria-hidden="true">close</i>
      </button>
    </div>

    <div class="small-space"></div>
    <p class="small-text">
      仕事モード解除保護が有効です。私的データの表示を再開するには認証を行ってください。
    </p>

    {#if unirkState.unlockErrorMessage}
      <article class="error-container" role="alert">
        <nav class="wrap">
          <i aria-hidden="true">error</i>
          <span class="max unirk-minw0">{unirkState.unlockErrorMessage}</span>
        </nav>
      </article>
    {/if}

    {#if unirkState.canUnlockWithPasskey}
      <div class="small-space"></div>
      <div>
        <button
          type="button"
          class="primary responsive"
          disabled={unirkState.unlockBusy || !webAuthnSupported}
          onclick={() => void unirkState.unlockWorkModeWithPasskey()}
        >
          <i aria-hidden="true">passkey</i>
          <span>
            {unirkState.unlockBusy
              ? "認証中..."
              : "登録済みパスキー（ank.red）で解除"}
          </span>
        </button>
        {#if !webAuthnSupported}
          <p class="small-text">
            このブラウザでは WebAuthn パスキーを利用できません。
          </p>
        {/if}
      </div>
    {/if}

    {#if unirkState.canUnlockWithPin}
      {#if unirkState.isPinLockedOut}
        <article class="secondary-container" role="status">
          <nav class="wrap">
            <i aria-hidden="true">timer</i>
            <span class="max unirk-minw0">
              連続失敗のため PIN 入力を一時停止中です（残り {unirkState.pinLockoutRemainingSeconds}
              秒）
            </span>
          </nav>
        </article>
      {/if}
      <div class="small-space"></div>
      <form onsubmit={(e) => void handlePinSubmit(e)}>
        <div class="field label border">
          <input
            id="workmode-unlock-pin"
            type="password"
            autocomplete="off"
            minlength="4"
            maxlength="32"
            required
            placeholder=" "
            disabled={unirkState.unlockBusy || unirkState.isPinLockedOut}
            bind:value={unirkState.unlockPinInput}
          />
          <label for="workmode-unlock-pin">解除用 PIN（4〜32 文字）</label>
        </div>
        <div class="small-space"></div>
        <nav class="right-align">
          <button
            type="button"
            class="transparent"
            disabled={unirkState.unlockBusy}
            onclick={() => unirkState.closeUnlockDialog()}
          >
            キャンセル
          </button>
          <button
            type="submit"
            class="primary"
            disabled={unirkState.unlockBusy ||
              unirkState.isPinLockedOut ||
              !unirkState.unlockPinInput}
          >
            <i aria-hidden="true">lock_open</i>
            <span>
              {unirkState.unlockBusy
                ? "検証中..."
                : unirkState.isPinLockedOut
                  ? `ロック中 (${unirkState.pinLockoutRemainingSeconds}秒)`
                  : "PIN で解除"}
            </span>
          </button>
        </nav>
      </form>
    {:else}
      <div class="small-space"></div>
      <nav class="right-align">
        <button
          type="button"
          class="transparent"
          onclick={() => unirkState.closeUnlockDialog()}
        >
          キャンセル
        </button>
      </nav>
    {/if}
  {/if}
</dialog>

<style>
  .unirk-unlock-dialog {
    width: min(460px, calc(100vw - 1.5rem));
  }
</style>
