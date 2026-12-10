<script lang="ts">
  import {
    ANKRED_MAX_ENVELOPE_BYTES,
    hasPassphraseKeyWrap,
    hasWebAuthnPrfKeyWrap,
    isWebAuthnAvailable,
  } from "../core/passkeySummaryReceiver.ts";
  import { formatYen } from "../core/subscriptionCalc.ts";
  import { unirkState } from "../states/unirkState.svelte.ts";

  let envelopeFileInput: HTMLInputElement | undefined = $state();
  let pasteInput = $state("");
  let showPasteForm = $state(false);
  let confirmRemoveEnvelope = $state(false);

  const webAuthnSupported = isWebAuthnAvailable();

  async function handleFileChange(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) {
      return;
    }
    if (file.size > ANKRED_MAX_ENVELOPE_BYTES) {
      unirkState.moneyKeeperError =
        "封筒ファイルのサイズが上限（512 KB）を超えています。";
      return;
    }
    const text = await file.text();
    const ok = unirkState.importMoneyKeeperEnvelope(text);
    if (ok) {
      pasteInput = "";
      showPasteForm = false;
      confirmRemoveEnvelope = false;
    }
  }

  function handlePasteImport(event: SubmitEvent): void {
    event.preventDefault();
    if (!pasteInput.trim()) {
      return;
    }
    const ok = unirkState.importMoneyKeeperEnvelope(pasteInput);
    if (ok) {
      pasteInput = "";
      showPasteForm = false;
      confirmRemoveEnvelope = false;
    }
  }

  async function handlePassphraseSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!unirkState.moneyKeeperPassphraseInput) {
      return;
    }
    await unirkState.decryptMoneyKeeperWithPassphrase(
      unirkState.moneyKeeperPassphraseInput,
    );
  }

  function budgetRatioPercent(spentYen: number, limitYen: number): number {
    if (limitYen <= 0) {
      return 0;
    }
    return Math.min(100, Math.max(0, Math.round((spentYen / limitYen) * 100)));
  }
</script>

{#if !unirkState.workMode}
  <div class="space"></div>
  <article class="border">
    <nav class="wrap">
      <i aria-hidden="true" class="primary-text">account_balance_wallet</i>
      <div class="max unirk-minw0">
        <h6 class="small bold">MoneyKeeper 財務サマリー（E2EE 受信）</h6>
        <p class="small-text">
          ゼロ知識暗号化封筒（<code>.mk-summary.json</code
          >）をブラウザ内のみで復号します。平文は一切永続化せず、仕事モード ON
          で即座に消去されます。
        </p>
      </div>
      {#if unirkState.moneyKeeperSummary}
        <span class="chip fill primary">
          <i aria-hidden="true">lock_open</i>
          <span>{unirkState.moneyKeeperSummary.yearMonth}</span>
        </span>
      {:else if unirkState.moneyKeeperEnvelope}
        <span class="chip">
          <i aria-hidden="true">lock</i>
          <span>ロック中</span>
        </span>
      {/if}
    </nav>

    {#if unirkState.moneyKeeperError}
      <article class="error-container" role="alert">
        <nav class="wrap">
          <i aria-hidden="true">error</i>
          <span class="max unirk-minw0">{unirkState.moneyKeeperError}</span>
        </nav>
      </article>
    {/if}

    {#if !unirkState.moneyKeeperEnvelope}
      <div class="small-space"></div>
      <nav class="wrap">
        <button
          type="button"
          class="primary"
          onclick={() => envelopeFileInput?.click()}
        >
          <i aria-hidden="true">upload_file</i>
          <span>.mk-summary.json を読み込む</span>
        </button>
        <button
          type="button"
          class="border"
          onclick={() => {
            showPasteForm = !showPasteForm;
          }}
        >
          <i aria-hidden="true">content_paste</i>
          <span>{showPasteForm ? "貼り付け欄を閉じる" : "JSON を貼り付け"}</span
          >
        </button>
      </nav>
    {:else if !unirkState.moneyKeeperSummary}
      {@const env = unirkState.moneyKeeperEnvelope}
      <div class="small-space"></div>
      <nav class="wrap">
        <span class="small-text">
          送信元: <strong>{env.producer}</strong> ・ 出力日時: {env.exportedAt}
        </span>
        {#if hasWebAuthnPrfKeyWrap(env)}
          <span class="chip">パスキー対応</span>
        {/if}
        {#if hasPassphraseKeyWrap(env)}
          <span class="chip">パスフレーズ対応</span>
        {/if}
      </nav>

      <div class="small-space"></div>
      <nav class="wrap">
        {#if hasWebAuthnPrfKeyWrap(env)}
          <button
            type="button"
            class="primary"
            disabled={unirkState.moneyKeeperDecrypting || !webAuthnSupported}
            onclick={() => void unirkState.decryptMoneyKeeperWithPasskey()}
          >
            <i aria-hidden="true">passkey</i>
            <span>
              {unirkState.moneyKeeperDecrypting
                ? "復号中..."
                : "パスキーで復号"}
            </span>
          </button>
        {/if}

        <button
          type="button"
          class="border"
          onclick={() => envelopeFileInput?.click()}
        >
          <i aria-hidden="true">swap_horiz</i>
          <span>封筒を差し替え</span>
        </button>

        <button
          type="button"
          class="border"
          onclick={() => {
            showPasteForm = !showPasteForm;
          }}
        >
          <i aria-hidden="true">content_paste</i>
          <span>JSON 貼り付け</span>
        </button>

        {#if !confirmRemoveEnvelope}
          <button
            type="button"
            class="transparent error-text"
            onclick={() => {
              confirmRemoveEnvelope = true;
            }}
          >
            <i aria-hidden="true">delete</i>
            <span>封筒削除</span>
          </button>
        {:else}
          <button
            type="button"
            class="error"
            onclick={() => {
              confirmRemoveEnvelope = false;
              unirkState.removeMoneyKeeperEnvelope();
            }}
          >
            <span>本当に削除</span>
          </button>
          <button
            type="button"
            class="transparent"
            onclick={() => {
              confirmRemoveEnvelope = false;
            }}
          >
            キャンセル
          </button>
        {/if}
      </nav>

      {#if hasPassphraseKeyWrap(env)}
        <div class="small-space"></div>
        <form
          class="row wrap middle-align"
          onsubmit={(e) => void handlePassphraseSubmit(e)}
        >
          <div class="field label border no-margin max unirk-minw0">
            <input
              id="mk-summary-passphrase"
              type="password"
              autocomplete="off"
              placeholder=" "
              bind:value={unirkState.moneyKeeperPassphraseInput}
            />
            <label for="mk-summary-passphrase">リカバリパスフレーズ</label>
          </div>
          <button
            type="submit"
            class="secondary"
            disabled={unirkState.moneyKeeperDecrypting ||
              !unirkState.moneyKeeperPassphraseInput}
          >
            <i aria-hidden="true">key</i>
            <span>
              {unirkState.moneyKeeperDecrypting
                ? "復号中..."
                : "リカバリパスフレーズで復号"}
            </span>
          </button>
        </form>
      {/if}
    {:else}
      {@const summary = unirkState.moneyKeeperSummary}
      <div class="small-space"></div>
      <div class="grid">
        <div class="s12 m6 l3">
          <article class="border">
            <div class="small-text">
              総資産（有効 {summary.activeAccountCount} 口座）
            </div>
            <h6 class="bold">{formatYen(summary.totalAssetsYen)}</h6>
          </article>
        </div>
        <div class="s12 m6 l3">
          <article class="border">
            <div class="small-text">当月収入（{summary.yearMonth}）</div>
            <h6 class="bold">{formatYen(summary.monthlyIncomeYen)}</h6>
          </article>
        </div>
        <div class="s12 m6 l3">
          <article class="border">
            <div class="small-text">当月支出</div>
            <h6 class="bold">{formatYen(summary.monthlyExpenseYen)}</h6>
          </article>
        </div>
        <div class="s12 m6 l3">
          <article class="border">
            <div class="small-text">当月収支差額</div>
            <h6
              class="bold"
              class:error-text={summary.monthlyNetYen < 0}
              class:primary-text={summary.monthlyNetYen >= 0}
            >
              {summary.monthlyNetYen >= 0 ? "+" : "-"}{formatYen(
                Math.abs(summary.monthlyNetYen),
              )}
            </h6>
          </article>
        </div>
      </div>

      <div class="small-space"></div>
      <div class="grid">
        <div class="s12 l6">
          <h6 class="small bold">主要予算残高</h6>
          <div class="small-space"></div>
          {#if summary.budgets.length === 0}
            <p class="small-text">登録された予算はありません。</p>
          {:else}
            <ul class="list border">
              {#each summary.budgets as budget (budget.id)}
                <li class="unirk-budget-row">
                  <div class="row middle-align">
                    <span class="bold max unirk-minw0 unirk-ellipsis"
                      >{budget.label}</span
                    >
                    <span
                      class="small-text"
                      class:error-text={budget.remainingYen < 0}
                    >
                      残 {formatYen(budget.remainingYen)}
                    </span>
                  </div>
                  <div class="row middle-align">
                    <progress
                      class="max"
                      value={budgetRatioPercent(
                        budget.spentYen,
                        budget.limitYen,
                      )}
                      max="100"
                    ></progress>
                    <span class="small-text">
                      {formatYen(budget.spentYen)} / {formatYen(
                        budget.limitYen,
                      )}
                    </span>
                  </div>
                </li>
              {/each}
            </ul>
          {/if}
        </div>

        <div class="s12 l6">
          <h6 class="small bold">定期支出・固定費</h6>
          <div class="small-space"></div>
          {#if summary.recurringItems.length === 0}
            <p class="small-text">検出された定期支出はありません。</p>
          {:else}
            <ul class="list border">
              {#each summary.recurringItems as rec, idx (`${rec.label}-${rec.cycle}-${idx}`)}
                <li class="row middle-align">
                  <i aria-hidden="true">event_repeat</i>
                  <div class="max unirk-minw0">
                    <div class="bold unirk-ellipsis">{rec.label}</div>
                    <div class="small-text">
                      {rec.cycle === "monthly" ? "毎月" : "毎年"}
                      {#if rec.nextDate}
                        ・ 次回目安: {rec.nextDate}
                      {/if}
                    </div>
                  </div>
                  <span class="bold">{formatYen(rec.estimatedYen)}</span>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      </div>

      <div class="small-space"></div>
      <nav class="wrap">
        <span class="small-text max unirk-minw0">
          生成日時: {summary.generatedAt}（メモリ内のみ保持・再読込や仕事モード
          ON で自動ロック）
        </span>
        <button
          type="button"
          class="border"
          onclick={() => unirkState.lockMoneyKeeperSummary()}
        >
          <i aria-hidden="true">lock</i>
          <span>再ロック</span>
        </button>

        {#if !confirmRemoveEnvelope}
          <button
            type="button"
            class="transparent error-text"
            onclick={() => {
              confirmRemoveEnvelope = true;
            }}
          >
            <i aria-hidden="true">delete</i>
            <span>封筒削除</span>
          </button>
        {:else}
          <button
            type="button"
            class="error"
            onclick={() => {
              confirmRemoveEnvelope = false;
              unirkState.removeMoneyKeeperEnvelope();
            }}
          >
            <span>本当に削除</span>
          </button>
          <button
            type="button"
            class="transparent"
            onclick={() => {
              confirmRemoveEnvelope = false;
            }}
          >
            キャンセル
          </button>
        {/if}
      </nav>
    {/if}

    {#if showPasteForm}
      <div class="small-space"></div>
      <form onsubmit={handlePasteImport}>
        <div class="field textarea label border">
          <textarea
            id="mk-envelope-paste"
            rows="4"
            placeholder=" "
            bind:value={pasteInput}></textarea>
          <label for="mk-envelope-paste"
            >暗号化封筒 JSON（.mk-summary.json の内容）</label
          >
        </div>
        <nav class="right-align">
          <button type="submit" class="primary" disabled={!pasteInput.trim()}>
            <i aria-hidden="true">verified</i>
            <span>暗号化封筒を取り込む</span>
          </button>
        </nav>
      </form>
    {/if}

    <input
      bind:this={envelopeFileInput}
      type="file"
      accept=".json,.mk-summary.json,application/json"
      hidden
      onchange={(e) => void handleFileChange(e)}
    />
  </article>
{/if}

<style>
  .unirk-budget-row {
    flex-direction: column;
    align-items: stretch;
    gap: 0.25rem;
  }
</style>
