<script lang="ts">
  import MoneyKeeperSummaryWidget from "../components/MoneyKeeperSummaryWidget.svelte";
  import { formatYen } from "../core/subscriptionCalc.ts";
  import { ITEM_KIND_ICONS, ITEM_KIND_LABELS } from "../core/types.ts";
  import { unirkState } from "../states/unirkState.svelte.ts";
</script>

<section>
  {#if unirkState.workModeEnabled}
    <article class="primary-container" role="status">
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
    <article class="border center-align padding">
      <i aria-hidden="true">inbox</i>
      <h5 class="small">表示できるアイテムがまだありません</h5>
      <p class="small-text">
        {unirkState.workModeEnabled
          ? "仕事モード ON 中のため、業務可視のデータのみが表示されます。新規追加するか設定からデモサンプルをお試しください。"
          : "右上の「追加」ボタンから ToDo・買い物・サブスク・行きたい場所・アイデアを登録するか、デモデータを投入できます。"}
      </p>
      <nav class="center-align wrap">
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
      </nav>
    </article>
  {/if}

  <div class="space"></div>

  <div class="grid">
    <div class="s12 m6 l4">
      <article class="border">
        <nav>
          <i aria-hidden="true" class="primary-text">{ITEM_KIND_ICONS.todo}</i>
          <div class="max unirk-minw0">
            <div class="small-text">{ITEM_KIND_LABELS.todo}</div>
            <h5 class="bold">
              {unirkState.dashboardSummary.todoActiveCount} 件
            </h5>
          </div>
          {#if unirkState.dashboardSummary.todoDueTodayOrOverdueCount > 0}
            <span class="chip fill error">
              本日・超過 {unirkState.dashboardSummary
                .todoDueTodayOrOverdueCount}
            </span>
          {/if}
          <button
            type="button"
            class="transparent circle"
            aria-label={`${ITEM_KIND_LABELS.todo}一覧を開く`}
            onclick={() => unirkState.navigateTo("items", "todo")}
          >
            <i aria-hidden="true">chevron_right</i>
          </button>
        </nav>
      </article>
    </div>

    <div class="s12 m6 l4">
      <article class="border">
        <nav>
          <i aria-hidden="true" class="secondary-text"
            >{ITEM_KIND_ICONS.shopping}</i
          >
          <div class="max unirk-minw0">
            <div class="small-text">未購入の買い物</div>
            <h5 class="bold">
              {unirkState.dashboardSummary.shoppingPendingCount} 件
            </h5>
          </div>
          <button
            type="button"
            class="transparent circle"
            aria-label="買い物一覧を開く"
            onclick={() => unirkState.navigateTo("items", "shopping")}
          >
            <i aria-hidden="true">chevron_right</i>
          </button>
        </nav>
      </article>
    </div>

    <div class="s12 m6 l4">
      <article class="border">
        <nav>
          <i aria-hidden="true" class="tertiary-text"
            >{ITEM_KIND_ICONS.subscription}</i
          >
          <div class="max unirk-minw0">
            <div class="small-text">
              有効サブスク（{unirkState.dashboardSummary
                .subscriptionActiveCount} 件）
            </div>
            <h5 class="bold">
              {formatYen(unirkState.dashboardSummary.subscriptionMonthlyYen)}
              <span class="small-text">/ 月</span>
            </h5>
            <div class="small-text">
              年額換算 {formatYen(
                unirkState.dashboardSummary.subscriptionYearlyYen,
              )}
            </div>
          </div>
          <button
            type="button"
            class="transparent circle"
            aria-label="サブスク一覧を開く"
            onclick={() => unirkState.navigateTo("items", "subscription")}
          >
            <i aria-hidden="true">chevron_right</i>
          </button>
        </nav>
      </article>
    </div>

    <div class="s12 m6 l6">
      <article class="border">
        <nav>
          <i aria-hidden="true" class="primary-text">{ITEM_KIND_ICONS.place}</i>
          <div class="max unirk-minw0">
            <div class="small-text">行きたい場所（未訪問）</div>
            <h5 class="bold">
              {unirkState.dashboardSummary.placeUnvisitedCount} 件
            </h5>
          </div>
          <button
            type="button"
            class="transparent circle"
            aria-label="行きたい場所一覧を開く"
            onclick={() => unirkState.navigateTo("items", "place")}
          >
            <i aria-hidden="true">chevron_right</i>
          </button>
        </nav>
      </article>
    </div>

    <div class="s12 m6 l6">
      <article class="border">
        <nav>
          <i aria-hidden="true" class="secondary-text">{ITEM_KIND_ICONS.idea}</i
          >
          <div class="max unirk-minw0">
            <div class="small-text">育成中のアイデア</div>
            <h5 class="bold">
              {unirkState.dashboardSummary.ideaActiveCount} 件
            </h5>
          </div>
          <button
            type="button"
            class="transparent circle"
            aria-label="アイデア一覧を開く"
            onclick={() => unirkState.navigateTo("items", "idea")}
          >
            <i aria-hidden="true">chevron_right</i>
          </button>
        </nav>
      </article>
    </div>
  </div>

  {#if !unirkState.workMode}
    <MoneyKeeperSummaryWidget />
  {/if}

  <div class="space"></div>

  <div class="grid">
    <div class="s12 l6">
      <article class="border">
        <nav>
          <i aria-hidden="true">notifications_active</i>
          <h6 class="small bold max unirk-minw0">期限・請求予定（7日以内）</h6>
          <span class="small-text">{unirkState.dueAlerts.length} 件</span>
        </nav>
        <div class="small-space"></div>
        {#if unirkState.dueAlerts.length === 0}
          <p class="small-text">直近の期限通知はありません。</p>
        {:else}
          <ul class="list border">
            {#each unirkState.dueAlerts as alert (alert.itemId)}
              <li class="row middle-align">
                <i aria-hidden="true">{ITEM_KIND_ICONS[alert.kind]}</i>
                <div class="max unirk-minw0">
                  <div class="bold unirk-ellipsis">{alert.title}</div>
                  <div class="small-text">
                    {ITEM_KIND_LABELS[alert.kind]} ・ {alert.dueDate}
                  </div>
                </div>
                <span
                  class={`chip ${
                    alert.overdue
                      ? "fill error"
                      : alert.daysRemaining === 0
                        ? "fill primary"
                        : ""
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
      <article class="border">
        <nav>
          <i aria-hidden="true">push_pin</i>
          <h6 class="small bold max unirk-minw0">ピン留めアイテム</h6>
          <span class="small-text">{unirkState.pinnedItems.length} 件</span>
        </nav>
        <div class="small-space"></div>
        {#if unirkState.pinnedItems.length === 0}
          <p class="small-text">
            重要なアイテムをピン留めするとここに固定表示されます。
          </p>
        {:else}
          <ul class="list border">
            {#each unirkState.pinnedItems as item (item.id)}
              <li class="row middle-align">
                <i aria-hidden="true">{ITEM_KIND_ICONS[item.kind]}</i>
                <div class="max unirk-minw0">
                  <div class="bold unirk-ellipsis">{item.title}</div>
                  <div class="small-text unirk-ellipsis">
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
