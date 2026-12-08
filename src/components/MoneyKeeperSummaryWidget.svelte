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
  <article class="border round section-gap unirk-mk-widget">
    <div class="row middle-align wrap small-gap">
      <i aria-hidden="true" class="primary-text">account_balance_wallet</i>
      <div class="max unirk-minw0">
        <h6 class="small bold">MoneyKeeper 財務サマリー（E2EE 受信）</h6>
        <p class="small-text muted">
          ゼロ知識暗号化封筒（<code>.mk-summary.json</code
          >）をブラウザ内のみで復号します。平文は一切永続化せず、仕事モード ON
          で即座に消去されます。
        </p>
      </div>
      {#if unirkState.moneyKeeperSummary}
        <span class="unirk-badge-pill primary">
          <i aria-hidden="true">lock_open</i>
          <span>{unirkState.moneyKeeperSummary.yearMonth}</span>
        </span>
      {:else if unirkState.moneyKeeperEnvelope}
        <span class="unirk-badge-pill surface-variant">
          <i aria-hidden="true">lock</i>
          <span>ロック中</span>
        </span>
      {/if}
    </div>

    {#if unirkState.moneyKeeperError}
      <article class="error round small-space">
        <div class="row middle-align">
          <i aria-hidden="true">error</i>
          <span class="max unirk-minw0">{unirkState.moneyKeeperError}</span>
        </div>
      </article>
    {/if}

    {#if !unirkState.moneyKeeperEnvelope}
      <div class="row wrap small-gap small-space">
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
      </div>
    {:else if !unirkState.moneyKeeperSummary}
      {@const env = unirkState.moneyKeeperEnvelope}
      <div class="small-space">
        <div class="row wrap middle-align small-gap">
          <span class="small-text muted">
            送信元: <strong>{env.producer}</strong> ・ 出力日時: {env.exportedAt}
          </span>
          {#if hasWebAuthnPrfKeyWrap(env)}
            <span class="unirk-meta-tag">パスキー対応</span>
          {/if}
          {#if hasPassphraseKeyWrap(env)}
            <span class="unirk-meta-tag">パスフレーズ対応</span>
          {/if}
        </div>

        <div class="row wrap small-gap small-space">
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
        </div>

        {#if hasPassphraseKeyWrap(env)}
          <form
            class="row wrap middle-align small-gap small-space"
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
      </div>
    {:else}
      {@const summary = unirkState.moneyKeeperSummary}
      <div class="grid small-space">
        <div class="s12 m6 l3">
          <div class="border round small-padding unirk-mk-kpi">
            <div class="small-text muted">
              総資産（有効 {summary.activeAccountCount} 口座）
            </div>
            <h6 class="bold">{formatYen(summary.totalAssetsYen)}</h6>
          </div>
        </div>
        <div class="s12 m6 l3">
          <div class="border round small-padding unirk-mk-kpi">
            <div class="small-text muted">当月収入（{summary.yearMonth}）</div>
            <h6 class="bold">{formatYen(summary.monthlyIncomeYen)}</h6>
          </div>
        </div>
        <div class="s12 m6 l3">
          <div class="border round small-padding unirk-mk-kpi">
            <div class="small-text muted">当月支出</div>
            <h6 class="bold">{formatYen(summary.monthlyExpenseYen)}</h6>
          </div>
        </div>
        <div class="s12 m6 l3">
          <div class="border round small-padding unirk-mk-kpi">
            <div class="small-text muted">当月収支差額</div>
            <h6
              class="bold"
              class:error-text={summary.monthlyNetYen < 0}
              class:primary-text={summary.monthlyNetYen >= 0}
            >
              {summary.monthlyNetYen >= 0 ? "+" : "-"}{formatYen(
                Math.abs(summary.monthlyNetYen),
              )}
            </h6>
          </div>
        </div>
      </div>

      <div class="grid small-space">
        <div class="s12 l6">
          <h6 class="small bold">主要予算残高</h6>
          {#if summary.budgets.length === 0}
            <p class="small-text muted">登録された予算はありません。</p>
          {:else}
            <ul class="list border small-space">
              {#each summary.budgets as budget (budget.id)}
                <li class="unirk-budget-row">
                  <div class="row middle-align small-gap max-width">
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
                  <div class="row middle-align small-gap max-width">
                    <progress
                      class="max"
                      value={budgetRatioPercent(
                        budget.spentYen,
                        budget.limitYen,
                      )}
                      max="100"
                    ></progress>
                    <span class="small-text muted">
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
          {#if summary.recurringItems.length === 0}
            <p class="small-text muted">検出された定期支出はありません。</p>
          {:else}
            <ul class="list border small-space">
              {#each summary.recurringItems as rec, idx (`${rec.label}-${rec.cycle}-${idx}`)}
                <li class="row middle-align small-gap">
                  <i aria-hidden="true">event_repeat</i>
                  <div class="max unirk-minw0">
                    <div class="bold unirk-ellipsis">{rec.label}</div>
                    <div class="small-text muted">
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

      <div class="row wrap middle-align small-gap small-space">
        <span class="small-text muted max unirk-minw0">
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
      </div>
    {/if}

    {#if showPasteForm}
      <form class="small-space" onsubmit={handlePasteImport}>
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
        <div class="right-align">
          <button type="submit" class="primary" disabled={!pasteInput.trim()}>
            <i aria-hidden="true">verified</i>
            <span>暗号化封筒を取り込む</span>
          </button>
        </div>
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
  .section-gap {
    margin-top: 1rem;
  }

  .small-gap {
    gap: 0.45rem;
  }

  .max-width {
    width: 100%;
  }

  .unirk-mk-kpi {
    background-color: var(--surface-container-low);
  }

  .unirk-budget-row {
    flex-direction: column;
    align-items: stretch;
    gap: 0.25rem;
  }

  .unirk-meta-tag {
    display: inline-flex;
    align-items: center;
    padding: 0.15rem 0.5rem;
    border-radius: 999px;
    font-size: 0.74rem;
    background-color: var(--surface-container-high);
    color: var(--on-surface-variant);
  }

  .muted {
    color: var(--on-surface-variant);
  }
</style>
