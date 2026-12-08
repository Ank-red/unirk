<script lang="ts">
  import MoneyKeeperSummaryWidget from "../components/MoneyKeeperSummaryWidget.svelte";
  import { formatYen } from "../core/subscriptionCalc.ts";
  import { ITEM_KIND_ICONS, ITEM_KIND_LABELS } from "../core/types.ts";
  import { unirkState } from "../states/unirkState.svelte.ts";
</script>

<section class="unirk-dashboard">
  {#if unirkState.workModeEnabled}
    <article class="unirk-work-banner round small-margin-bottom">
      <div class="row middle-align wrap">
        <i aria-hidden="true">shield_lock</i>
        <div class="max unirk-minw0">
          <h6 class="small bold">仕事モード保護中（Privacy Filter 有効）</h6>
          <p class="small-text">
            公開範囲が「仕事」以外、または非仕事タグ・非仕事コンテキストに紐づくデータは一覧・件数・サブスク合計・検索・期限通知・連携サマリーから完全に除外されています（<kbd
              >Alt+W</kbd
            > で切替）。
          </p>
        </div>
      </div>
    </article>
  {/if}

  {#if unirkState.visibleItems.length === 0}
    <article class="border round center-align padding small-margin-bottom">
      <i aria-hidden="true">inbox</i>
      <h5 class="small">表示できるアイテムがまだありません</h5>
      <p class="small-text">
        {unirkState.workModeEnabled
          ? "仕事モード ON 中のため、業務可視のデータのみが表示されます。新規追加するか設定からデモサンプルをお試しください。"
          : "右上の「追加」ボタンから ToDo・買い物・サブスク・行きたい場所・アイデアを登録するか、デモデータを投入できます。"}
      </p>
      <div class="row center-align wrap small-gap">
        <button
          type="button"
          class="primary"
          onclick={() => unirkState.openCreateDialog("todo")}
        >
          <i aria-hidden="true">add</i>
          <span>最初のアイテムを作成</span>
        </button>
        <button
          type="button"
          class="border"
          disabled={unirkState.isSaving}
          onclick={() => void unirkState.loadDemoSampleData()}
        >
          <i aria-hidden="true">auto_awesome</i>
          <span>デモサンプル投入</span>
        </button>
      </div>
    </article>
  {/if}

  <div class="grid">
    <div class="s12 m6 l4">
      <button
        type="button"
        class="border round unirk-summary-card"
        onclick={() => unirkState.navigateTo("items", "todo")}
      >
        <div class="row middle-align max-width">
          <i aria-hidden="true" class="primary-text">{ITEM_KIND_ICONS.todo}</i>
          <div class="max unirk-minw0 left-align">
            <div class="small-text muted">{ITEM_KIND_LABELS.todo}</div>
            <h5 class="bold">
              {unirkState.dashboardSummary.todoActiveCount} 件
            </h5>
          </div>
          {#if unirkState.dashboardSummary.todoDueTodayOrOverdueCount > 0}
            <span class="badge error">
              本日・超過 {unirkState.dashboardSummary
                .todoDueTodayOrOverdueCount}
            </span>
          {/if}
        </div>
      </button>
    </div>

    <div class="s12 m6 l4">
      <button
        type="button"
        class="border round unirk-summary-card"
        onclick={() => unirkState.navigateTo("items", "shopping")}
      >
        <div class="row middle-align max-width">
          <i aria-hidden="true" class="secondary-text"
            >{ITEM_KIND_ICONS.shopping}</i
          >
          <div class="max unirk-minw0 left-align">
            <div class="small-text muted">未購入の買い物</div>
            <h5 class="bold">
              {unirkState.dashboardSummary.shoppingPendingCount} 件
            </h5>
          </div>
        </div>
      </button>
    </div>

    <div class="s12 m6 l4">
      <button
        type="button"
        class="border round unirk-summary-card"
        onclick={() => unirkState.navigateTo("items", "subscription")}
      >
        <div class="row middle-align max-width">
          <i aria-hidden="true" class="tertiary-text"
            >{ITEM_KIND_ICONS.subscription}</i
          >
          <div class="max unirk-minw0 left-align">
            <div class="small-text muted">
              有効サブスク（{unirkState.dashboardSummary
                .subscriptionActiveCount} 件）
            </div>
            <h5 class="bold">
              {formatYen(unirkState.dashboardSummary.subscriptionMonthlyYen)}
              <span class="small-text">/ 月</span>
            </h5>
            <div class="small-text muted">
              年額換算 {formatYen(
                unirkState.dashboardSummary.subscriptionYearlyYen,
              )}
            </div>
          </div>
        </div>
      </button>
    </div>

    <div class="s12 m6 l6">
      <button
        type="button"
        class="border round unirk-summary-card"
        onclick={() => unirkState.navigateTo("items", "place")}
      >
        <div class="row middle-align max-width">
          <i aria-hidden="true" class="primary-text">{ITEM_KIND_ICONS.place}</i>
          <div class="max unirk-minw0 left-align">
            <div class="small-text muted">行きたい場所（未訪問）</div>
            <h5 class="bold">
              {unirkState.dashboardSummary.placeUnvisitedCount} 件
            </h5>
          </div>
        </div>
      </button>
    </div>

    <div class="s12 m6 l6">
      <button
        type="button"
        class="border round unirk-summary-card"
        onclick={() => unirkState.navigateTo("items", "idea")}
      >
        <div class="row middle-align max-width">
          <i aria-hidden="true" class="secondary-text">{ITEM_KIND_ICONS.idea}</i
          >
          <div class="max unirk-minw0 left-align">
            <div class="small-text muted">育成中のアイデア</div>
            <h5 class="bold">
              {unirkState.dashboardSummary.ideaActiveCount} 件
            </h5>
          </div>
        </div>
      </button>
    </div>
  </div>

  {#if !unirkState.workMode}
    <MoneyKeeperSummaryWidget />
  {/if}

  <div class="grid section-gap">
    <div class="s12 l6">
      <article class="border round">
        <div class="row middle-align">
          <i aria-hidden="true">notifications_active</i>
          <h6 class="small bold max unirk-minw0">期限・請求予定（7日以内）</h6>
          <span class="small-text muted">{unirkState.dueAlerts.length} 件</span>
        </div>
        {#if unirkState.dueAlerts.length === 0}
          <p class="small-text muted small-space">
            直近の期限通知はありません。
          </p>
        {:else}
          <ul class="list border small-space">
            {#each unirkState.dueAlerts as alert (alert.itemId)}
              <li class="row middle-align">
                <i aria-hidden="true">{ITEM_KIND_ICONS[alert.kind]}</i>
                <div class="max unirk-minw0">
                  <div class="bold unirk-ellipsis">{alert.title}</div>
                  <div class="small-text muted">
                    {ITEM_KIND_LABELS[alert.kind]} ・ {alert.dueDate}
                  </div>
                </div>
                <span
                  class={`unirk-badge-pill ${
                    alert.overdue
                      ? "error"
                      : alert.daysRemaining === 0
                        ? "primary"
                        : "surface-variant"
                  }`}
                >
                  {#if alert.overdue}
                    {Math.abs(alert.daysRemaining)}日超過
                  {:else if alert.daysRemaining === 0}
                    本日
                  {:else}
                    あと{alert.daysRemaining}日
                  {/if}
                </span>
              </li>
            {/each}
          </ul>
        {/if}
      </article>
    </div>

    <div class="s12 l6">
      <article class="border round">
        <div class="row middle-align">
          <i aria-hidden="true">push_pin</i>
          <h6 class="small bold max unirk-minw0">ピン留めアイテム</h6>
          <span class="small-text muted"
            >{unirkState.pinnedItems.length} 件</span
          >
        </div>
        {#if unirkState.pinnedItems.length === 0}
          <p class="small-text muted small-space">
            重要なアイテムをピン留めするとここに固定表示されます。
          </p>
        {:else}
          <ul class="list border small-space">
            {#each unirkState.pinnedItems as item (item.id)}
              <li class="row middle-align">
                <i aria-hidden="true">{ITEM_KIND_ICONS[item.kind]}</i>
                <div class="max unirk-minw0">
                  <div class="bold unirk-ellipsis">{item.title}</div>
                  <div class="small-text muted unirk-ellipsis">
                    {item.note || ITEM_KIND_LABELS[item.kind]}
                  </div>
                </div>
                <button
                  type="button"
                  class="transparent circle"
                  title="編集"
                  aria-label="編集"
                  onclick={() => unirkState.openEditDialog(item)}
                >
                  <i aria-hidden="true">edit</i>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </article>
    </div>
  </div>
</section>

<style>
  .unirk-summary-card {
    width: 100%;
    height: auto;
    min-height: 5.5rem;
    padding: 1rem;
    margin: 0;
    justify-content: flex-start;
    background-color: var(--surface-container-low);
    color: var(--on-surface);
    cursor: pointer;
    transition: transform 0.15s ease;
  }

  .max-width {
    width: 100%;
  }

  .unirk-summary-card:hover {
    transform: translateY(-2px);
  }

  .section-gap {
    margin-top: 1rem;
  }

  .small-margin-bottom {
    margin-bottom: 1rem;
  }

  .small-gap {
    gap: 0.5rem;
  }

  .muted {
    color: var(--on-surface-variant);
  }
</style>
