<script lang="ts">
  import {
    ITEM_KINDS,
    ITEM_KIND_LABELS,
    VISIBILITY_LEVELS,
    VISIBILITY_LABELS,
  } from "../core/types.ts";
  import { sanitizeHexColor } from "../core/validation.ts";
  import {
    createItemDraft,
    unirkState,
    type ItemDraft,
  } from "../states/unirkState.svelte.ts";

  let dialogEl: HTMLDialogElement | undefined = $state();
  let draft = $state<ItemDraft>(
    createItemDraft(null, "todo", unirkState.workModeEnabled, null),
  );

  $effect(() => {
    if (unirkState.editorOpen) {
      const defaultCtx =
        unirkState.effectiveContextId ??
        unirkState.visibleContexts[0]?.id ??
        null;
      draft = createItemDraft(
        unirkState.editingItem,
        unirkState.defaultNewKind,
        unirkState.workModeEnabled,
        defaultCtx,
      );
      if (dialogEl && !dialogEl.open) {
        dialogEl.showModal();
      }
    } else {
      // 閉鎖・仕事モード ON 時は直前の私的入力値をメモリからも即座に完全破棄する
      draft = createItemDraft(null, "todo", true, null);
      if (dialogEl?.open) {
        dialogEl.close();
      }
    }
  });

  function toggleArrayId(list: string[], id: string): string[] {
    return list.includes(id)
      ? list.filter((item) => item !== id)
      : [...list, id];
  }

  async function handleSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    await unirkState.saveItemFromDraft(draft);
  }

  function handleDialogClose(): void {
    draft = createItemDraft(null, "todo", true, null);
    if (unirkState.editorOpen) {
      unirkState.closeEditor();
    }
  }
</script>

<dialog
  bind:this={dialogEl}
  class="modal unirk-editor-dialog"
  class:active={unirkState.editorOpen}
  onclose={handleDialogClose}
>
  {#if unirkState.editorOpen}
    <form onsubmit={(e) => void handleSubmit(e)}>
      <div class="row middle-align">
        <h5 class="max unirk-minw0">
          {unirkState.editingItem ? "アイテムを編集" : "新しいアイテムを追加"}
        </h5>
        <button
          type="button"
          class="transparent circle"
          aria-label="閉じる"
          onclick={() => unirkState.closeEditor()}
        >
          <i aria-hidden="true">close</i>
        </button>
      </div>

      {#if unirkState.editorErrorMessage}
        <article class="error round small-margin">
          <div class="row middle-align">
            <i aria-hidden="true">error</i>
            <span class="max unirk-minw0">{unirkState.editorErrorMessage}</span>
            <button
              type="button"
              class="transparent circle"
              aria-label="エラーを閉じる"
              onclick={() => unirkState.clearEditorError()}
            >
              <i aria-hidden="true">close</i>
            </button>
          </div>
        </article>
      {/if}

      {#if unirkState.workModeEnabled}
        <div class="small-padding round unirk-work-banner small-margin">
          <div class="row middle-align">
            <i aria-hidden="true">verified_user</i>
            <span class="max unirk-minw0">
              仕事モード ON
              中のため、公開範囲は「仕事」に固定され、業務安全なタグ・コンテキストのみ選択できます。
            </span>
          </div>
        </div>
      {/if}

      <div class="grid small-space">
        <div class="s12 m6">
          <div class="field label suffix border">
            <select
              id="editor-kind"
              bind:value={draft.kind}
              disabled={unirkState.editingItem !== null}
            >
              {#each ITEM_KINDS as kind (kind)}
                <option value={kind}>{ITEM_KIND_LABELS[kind]}</option>
              {/each}
            </select>
            <label for="editor-kind">種別</label>
            <i aria-hidden="true">arrow_drop_down</i>
          </div>
        </div>

        <div class="s12 m6">
          <div class="field label suffix border">
            <select
              id="editor-visibility"
              bind:value={draft.visibility}
              disabled={unirkState.workModeEnabled}
            >
              {#each VISIBILITY_LEVELS as level (level)}
                <option value={level}>{VISIBILITY_LABELS[level]}</option>
              {/each}
            </select>
            <label for="editor-visibility">公開範囲</label>
            <i aria-hidden="true">arrow_drop_down</i>
          </div>
        </div>

        <div class="s12">
          <div class="field label border">
            <input
              id="editor-title"
              type="text"
              required
              placeholder=" "
              bind:value={draft.title}
            />
            <label for="editor-title">タイトル（必須）</label>
          </div>
        </div>

        <div class="s12">
          <div class="field textarea label border">
            <textarea
              id="editor-note"
              rows="3"
              placeholder=" "
              bind:value={draft.note}></textarea>
            <label for="editor-note">メモ・詳細</label>
          </div>
        </div>
      </div>

      <div class="small-space">
        <p class="bold small-text">コンテキスト</p>
        <div class="row wrap small-gap">
          {#each unirkState.visibleContexts as ctx (ctx.id)}
            <button
              type="button"
              class={draft.contextIds.includes(ctx.id)
                ? "chip fill primary"
                : "chip border"}
              onclick={() => {
                draft.contextIds = toggleArrayId(draft.contextIds, ctx.id);
              }}
            >
              <i aria-hidden="true">{ctx.icon}</i>
              <span>{ctx.name}</span>
            </button>
          {/each}
        </div>
      </div>

      <div class="small-space">
        <p class="bold small-text">タグ</p>
        {#if unirkState.visibleTags.length === 0}
          <p class="small-text muted">
            選択可能なタグがありません（設定画面から追加できます）。
          </p>
        {:else}
          <div class="row wrap small-gap">
            {#each unirkState.visibleTags as tag (tag.id)}
              <button
                type="button"
                class={draft.tags.includes(tag.id)
                  ? "chip fill secondary"
                  : "chip border"}
                onclick={() => {
                  draft.tags = toggleArrayId(draft.tags, tag.id);
                }}
              >
                <span
                  class="unirk-color-dot"
                  style={`background-color: ${sanitizeHexColor(tag.colorHex)};`}
                ></span>
                <span>{tag.name}</span>
              </button>
            {/each}
          </div>
        {/if}
      </div>

      <div class="divider small-space"></div>

      {#if draft.kind === "todo"}
        <div class="grid small-space">
          <div class="s6 m4">
            <div class="field label suffix border">
              <select id="todo-status" bind:value={draft.todoStatus}>
                <option value="todo">未着手</option>
                <option value="doing">進行中</option>
                <option value="done">完了</option>
              </select>
              <label for="todo-status">ステータス</label>
              <i aria-hidden="true">arrow_drop_down</i>
            </div>
          </div>
          <div class="s6 m4">
            <div class="field label suffix border">
              <select id="todo-priority" bind:value={draft.todoPriority}>
                <option value="high">高</option>
                <option value="medium">中</option>
                <option value="low">低</option>
              </select>
              <label for="todo-priority">優先度</label>
              <i aria-hidden="true">arrow_drop_down</i>
            </div>
          </div>
          <div class="s6 m4">
            <div class="field label border">
              <input
                id="todo-due"
                type="date"
                placeholder=" "
                bind:value={draft.todoDueDate}
              />
              <label for="todo-due">期限日</label>
            </div>
          </div>
          <div class="s6 m4">
            <div class="field label border">
              <input
                id="todo-estimate"
                type="number"
                min="0"
                placeholder=" "
                bind:value={draft.todoEstimateMinutes}
              />
              <label for="todo-estimate">見積時間（分）</label>
            </div>
          </div>
        </div>
      {:else if draft.kind === "shopping"}
        <div class="grid small-space">
          <div class="s6 m3">
            <div class="field label border">
              <input
                id="shop-qty"
                type="number"
                min="0"
                step="any"
                placeholder=" "
                bind:value={draft.shoppingQuantity}
              />
              <label for="shop-qty">数量</label>
            </div>
          </div>
          <div class="s6 m3">
            <div class="field label border">
              <input
                id="shop-unit"
                type="text"
                placeholder=" "
                bind:value={draft.shoppingUnit}
              />
              <label for="shop-unit">単位（個・g 等）</label>
            </div>
          </div>
          <div class="s6 m3">
            <div class="field label border">
              <input
                id="shop-price"
                type="number"
                min="0"
                placeholder=" "
                bind:value={draft.shoppingEstimatedPriceYen}
              />
              <label for="shop-price">予想価格（円）</label>
            </div>
          </div>
          <div class="s6 m3">
            <div class="field label border">
              <input
                id="shop-store"
                type="text"
                placeholder=" "
                bind:value={draft.shoppingStoreName}
              />
              <label for="shop-store">購入予定店</label>
            </div>
          </div>
          <div class="s12">
            <label class="checkbox">
              <input type="checkbox" bind:checked={draft.shoppingPurchased} />
              <span>購入済み</span>
            </label>
          </div>
        </div>
      {:else if draft.kind === "subscription"}
        <div class="grid small-space">
          <div class="s6 m4">
            <div class="field label border">
              <input
                id="sub-amount"
                type="number"
                min="0"
                max="1000000000000"
                required
                placeholder=" "
                bind:value={draft.subAmountYen}
              />
              <label for="sub-amount">請求金額（円）</label>
            </div>
          </div>
          <div class="s6 m4">
            <div class="field label suffix border">
              <select id="sub-cycle" bind:value={draft.subBillingCycle}>
                <option value="monthly">月額</option>
                <option value="yearly">年額</option>
                <option value="weekly">週額</option>
              </select>
              <label for="sub-cycle">請求サイクル</label>
              <i aria-hidden="true">arrow_drop_down</i>
            </div>
          </div>
          <div class="s6 m4">
            <div class="field label border">
              <input
                id="sub-next-date"
                type="date"
                placeholder=" "
                bind:value={draft.subNextBillingDate}
              />
              <label for="sub-next-date">次回請求日</label>
            </div>
          </div>
          <div class="s6 m6">
            <div class="field label border">
              <input
                id="sub-payment"
                type="text"
                placeholder=" "
                bind:value={draft.subPaymentMethod}
              />
              <label for="sub-payment">支払方法</label>
            </div>
          </div>
          <div class="s12 m6">
            <div class="field label border">
              <input
                id="sub-cancel-url"
                type="url"
                placeholder=" "
                bind:value={draft.subCancelUrl}
              />
              <label for="sub-cancel-url">管理・解約 URL（https://...）</label>
            </div>
          </div>
          <div class="s12">
            <label class="checkbox">
              <input type="checkbox" bind:checked={draft.subActive} />
              <span>現在契約中（集計対象）</span>
            </label>
          </div>
        </div>
      {:else if draft.kind === "place"}
        <div class="grid small-space">
          <div class="s12 m4">
            <div class="field label border">
              <input
                id="place-area"
                type="text"
                placeholder=" "
                bind:value={draft.placeArea}
              />
              <label for="place-area">エリア</label>
            </div>
          </div>
          <div class="s6 m4">
            <div class="field label border">
              <input
                id="place-rating"
                type="number"
                min="0"
                max="5"
                step="0.5"
                placeholder=" "
                bind:value={draft.placeRating}
              />
              <label for="place-rating">期待度・評価 (0〜5)</label>
            </div>
          </div>
          <div class="s6 m4">
            <div class="field label border">
              <input
                id="place-budget"
                type="text"
                placeholder=" "
                bind:value={draft.placeBudgetNote}
              />
              <label for="place-budget">予算メモ</label>
            </div>
          </div>
          <div class="s12">
            <div class="field label border">
              <input
                id="place-url"
                type="text"
                placeholder=" "
                bind:value={draft.placeAddressOrUrl}
              />
              <label for="place-url">住所または地図・Web URL</label>
            </div>
          </div>
          <div class="s12">
            <label class="checkbox">
              <input type="checkbox" bind:checked={draft.placeVisited} />
              <span>訪問済み</span>
            </label>
          </div>
        </div>
      {:else if draft.kind === "idea"}
        <div class="grid small-space">
          <div class="s12 m6">
            <div class="field label border">
              <input
                id="idea-category"
                type="text"
                placeholder=" "
                bind:value={draft.ideaCategory}
              />
              <label for="idea-category">カテゴリ</label>
            </div>
          </div>
          <div class="s12 m6">
            <div class="field label suffix border">
              <select id="idea-status" bind:value={draft.ideaStatus}>
                <option value="seed">種（メモ段階）</option>
                <option value="drafting">下書き・具体化中</option>
                <option value="archived">保管済み</option>
              </select>
              <label for="idea-status">育成ステータス</label>
              <i aria-hidden="true">arrow_drop_down</i>
            </div>
          </div>
        </div>
      {/if}

      <div class="row wrap middle-align small-space">
        <label class="checkbox">
          <input type="checkbox" bind:checked={draft.pinned} />
          <span>ダッシュボードにピン留め</span>
        </label>
        {#if unirkState.editingItem}
          <label class="checkbox">
            <input type="checkbox" bind:checked={draft.archived} />
            <span>アーカイブ</span>
          </label>
        {/if}
      </div>

      <nav class="right-align space-top">
        <button
          type="button"
          class="transparent"
          disabled={unirkState.isSaving}
          onclick={() => unirkState.closeEditor()}
        >
          キャンセル
        </button>
        <button type="submit" class="primary" disabled={unirkState.isSaving}>
          <i aria-hidden="true">save</i>
          <span>{unirkState.isSaving ? "保存中..." : "保存"}</span>
        </button>
      </nav>
    </form>
  {/if}
</dialog>

<style>
  .unirk-editor-dialog {
    width: min(720px, calc(100vw - 1.5rem));
    max-height: 90dvh;
    overflow-y: auto;
  }

  .unirk-color-dot {
    width: 0.65rem;
    height: 0.65rem;
    border-radius: 999px;
    display: inline-block;
  }

  .small-gap {
    gap: 0.45rem;
  }

  .space-top {
    margin-top: 1rem;
  }

  .muted {
    color: var(--on-surface-variant);
  }
</style>
