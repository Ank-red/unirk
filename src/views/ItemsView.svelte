<script lang="ts">
  import {
    getItemMetaBadges,
    getPrimaryActionLabel,
    isItemSettled,
  } from "../core/itemDisplay.ts";
  import {
    ITEM_KINDS,
    ITEM_KIND_ICONS,
    ITEM_KIND_LABELS,
    VISIBILITY_LABELS,
    type UnirkItem,
  } from "../core/types.ts";
  import {
    sanitizeExternalHttpUrl,
    sanitizeHexColor,
  } from "../core/validation.ts";
  import { unirkState } from "../states/unirkState.svelte.ts";

  let confirmDeleteItemId = $state<string | null>(null);

  $effect(() => {
    if (unirkState.workModeEnabled) {
      confirmDeleteItemId = null;
    }
  });

  function getSafeItemLink(item: UnirkItem): {
    url: string | null;
    label: string;
    plainAddress: string | null;
  } {
    if (item.kind === "subscription" && item.meta.cancelUrl) {
      const safe = sanitizeExternalHttpUrl(item.meta.cancelUrl);
      return {
        url: safe,
        label: "管理・解約リンク",
        plainAddress: null,
      };
    }
    if (item.kind === "place" && item.meta.addressOrUrl) {
      const safe = sanitizeExternalHttpUrl(item.meta.addressOrUrl);
      if (safe) {
        return {
          url: safe,
          label: "地図・Web を開く",
          plainAddress: null,
        };
      }
      return {
        url: null,
        label: "",
        plainAddress: item.meta.addressOrUrl,
      };
    }
    return { url: null, label: "", plainAddress: null };
  }
</script>

<section class="unirk-items-view">
  <div class="row wrap middle-align small-gap">
    <button
      type="button"
      class={unirkState.selectedKind === "all"
        ? "chip fill primary"
        : "chip border"}
      onclick={() => {
        unirkState.selectedKind = "all";
      }}
    >
      <i aria-hidden="true">apps</i>
      <span>すべて</span>
    </button>
    {#each ITEM_KINDS as kind (kind)}
      <button
        type="button"
        class={unirkState.selectedKind === kind
          ? "chip fill primary"
          : "chip border"}
        onclick={() => {
          unirkState.selectedKind = kind;
        }}
      >
        <i aria-hidden="true">{ITEM_KIND_ICONS[kind]}</i>
        <span>{ITEM_KIND_LABELS[kind]}</span>
      </button>
    {/each}
  </div>

  <article class="border round small-space">
    <div class="grid middle-align">
      <div class="s12 m8">
        <div class="field prefix border no-margin">
          <i aria-hidden="true">search</i>
          <input
            type="search"
            aria-label="アイテムを全文検索"
            placeholder="タイトル・メモ・タグ・店舗・エリアを検索..."
            bind:value={unirkState.searchQuery}
          />
        </div>
      </div>
      <div class="s12 m4 row right-align wrap middle-align">
        <label class="switch">
          <input type="checkbox" bind:checked={unirkState.includeArchived} />
          <span>アーカイブ表示</span>
        </label>
      </div>
    </div>

    {#if unirkState.visibleContexts.length > 0}
      <div class="row wrap middle-align small-gap small-space">
        <span class="small-text muted">コンテキスト:</span>
        <button
          type="button"
          class={unirkState.effectiveContextId === null
            ? "chip fill secondary"
            : "chip border"}
          onclick={() => {
            unirkState.selectedContextId = null;
          }}
        >
          すべて
        </button>
        {#each unirkState.visibleContexts as ctx (ctx.id)}
          <button
            type="button"
            class={unirkState.effectiveContextId === ctx.id
              ? "chip fill secondary"
              : "chip border"}
            onclick={() => {
              unirkState.selectedContextId =
                unirkState.effectiveContextId === ctx.id ? null : ctx.id;
            }}
          >
            <i aria-hidden="true">{ctx.icon}</i>
            <span>{ctx.name}</span>
          </button>
        {/each}
      </div>
    {/if}

    {#if unirkState.visibleTags.length > 0}
      <div class="row wrap middle-align small-gap small-space">
        <span class="small-text muted">タグ:</span>
        <button
          type="button"
          class={unirkState.effectiveTagId === null
            ? "chip fill tertiary"
            : "chip border"}
          onclick={() => {
            unirkState.selectedTagId = null;
          }}
        >
          すべて
        </button>
        {#each unirkState.visibleTags as tag (tag.id)}
          <button
            type="button"
            class={unirkState.effectiveTagId === tag.id
              ? "chip fill tertiary"
              : "chip border"}
            onclick={() => {
              unirkState.selectedTagId =
                unirkState.effectiveTagId === tag.id ? null : tag.id;
            }}
          >
            <span
              class="unirk-tag-dot"
              style={`background-color: ${sanitizeHexColor(tag.colorHex)};`}
            ></span>
            <span>{tag.name}</span>
          </button>
        {/each}
      </div>
    {/if}
  </article>

  <div class="row middle-align small-space">
    <span class="small-text muted max unirk-minw0">
      表示中: {unirkState.filteredItems.length} 件
      {#if unirkState.workModeEnabled}
        （仕事モード保護中）
      {/if}
    </span>
    <button
      type="button"
      class="primary small"
      onclick={() =>
        unirkState.openCreateDialog(
          unirkState.selectedKind === "all" ? "todo" : unirkState.selectedKind,
        )}
    >
      <i aria-hidden="true">add</i>
      <span>新規作成</span>
    </button>
  </div>

  {#if unirkState.filteredItems.length === 0}
    <article class="border round center-align padding small-space">
      <i aria-hidden="true">filter_list_off</i>
      <h6 class="small">一致するアイテムがありません</h6>
      <p class="small-text muted">
        検索条件やコンテキスト・タグ絞込を見直すか、新しいアイテムを追加してください。
      </p>
    </article>
  {:else}
    <div class="unirk-item-list small-space">
      {#each unirkState.filteredItems as item (item.id)}
        {@const settled = isItemSettled(item)}
        {@const externalInfo = getSafeItemLink(item)}
        <article class="border round unirk-item-card" class:settled>
          <div class="row middle-align wrap small-gap">
            <button
              type="button"
              class={settled ? "small fill secondary" : "small border primary"}
              onclick={() => void unirkState.togglePrimaryStatus(item)}
            >
              <i aria-hidden="true"
                >{settled ? "check_circle" : "radio_button_unchecked"}</i
              >
              <span>{getPrimaryActionLabel(item)}</span>
            </button>

            <div class="max unirk-minw0">
              <div class="row middle-align no-space small-gap unirk-minw0">
                <i aria-hidden="true">{ITEM_KIND_ICONS[item.kind]}</i>
                <h6
                  class="small bold unirk-ellipsis"
                  class:line-through={settled}
                >
                  {item.title}
                </h6>
              </div>
            </div>

            <div class="row no-space middle-align wrap">
              {#if !unirkState.workModeEnabled}
                <span class="unirk-visibility-badge">
                  {VISIBILITY_LABELS[item.visibility]}
                </span>
              {/if}
              <button
                type="button"
                class={item.pinned
                  ? "transparent circle primary-text"
                  : "transparent circle"}
                title={item.pinned ? "ピン解除" : "ピン留め"}
                aria-label={item.pinned ? "ピン解除" : "ピン留め"}
                onclick={() => void unirkState.togglePinned(item)}
              >
                <i aria-hidden="true">push_pin</i>
              </button>
              <button
                type="button"
                class="transparent circle"
                title={item.archived ? "アーカイブ解除" : "アーカイブ"}
                aria-label={item.archived ? "アーカイブ解除" : "アーカイブ"}
                onclick={() => void unirkState.toggleArchived(item)}
              >
                <i aria-hidden="true"
                  >{item.archived ? "unarchive" : "archive"}</i
                >
              </button>
              <button
                type="button"
                class="transparent circle"
                title="編集"
                aria-label="編集"
                onclick={() => unirkState.openEditDialog(item)}
              >
                <i aria-hidden="true">edit</i>
              </button>

              {#if confirmDeleteItemId === item.id}
                <button
                  type="button"
                  class="small error"
                  onclick={() => {
                    confirmDeleteItemId = null;
                    void unirkState.removeItem(item.id);
                  }}
                >
                  <span>削除確定</span>
                </button>
                <button
                  type="button"
                  class="small transparent"
                  onclick={() => {
                    confirmDeleteItemId = null;
                  }}
                >
                  <span>戻す</span>
                </button>
              {:else}
                <button
                  type="button"
                  class="transparent circle error-text"
                  title="削除"
                  aria-label="削除"
                  onclick={() => {
                    confirmDeleteItemId = item.id;
                  }}
                >
                  <i aria-hidden="true">delete</i>
                </button>
              {/if}
            </div>
          </div>

          {#if item.note}
            <p class="small-text unirk-item-note">{item.note}</p>
          {/if}

          <div class="row wrap small-gap small-space">
            {#each getItemMetaBadges(item, unirkState.todayIso) as badgeText (badgeText)}
              <span class="unirk-meta-pill">{badgeText}</span>
            {/each}

            {#if externalInfo.url}
              <a
                class="unirk-link-pill"
                href={externalInfo.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <i aria-hidden="true">open_in_new</i>
                <span>{externalInfo.label}</span>
              </a>
            {:else if externalInfo.plainAddress}
              <span class="unirk-meta-pill">
                <i aria-hidden="true">pin_drop</i>
                <span>{externalInfo.plainAddress}</span>
              </span>
            {/if}

            {#each item.contextIds as ctxId (ctxId)}
              {@const ctx = unirkState.getVisibleContext(ctxId)}
              {#if ctx}
                <span class="unirk-meta-pill">
                  <i aria-hidden="true">{ctx.icon}</i>
                  <span>{ctx.name}</span>
                </span>
              {/if}
            {/each}

            {#each item.tags as tagId (tagId)}
              {@const tag = unirkState.getVisibleTag(tagId)}
              {#if tag}
                <span class="unirk-meta-pill">
                  <span
                    class="unirk-tag-dot"
                    style={`background-color: ${sanitizeHexColor(tag.colorHex)};`}
                  ></span>
                  <span>{tag.name}</span>
                </span>
              {/if}
            {/each}
          </div>
        </article>
      {/each}
    </div>
  {/if}
</section>

<style>
  .small-gap {
    gap: 0.4rem;
  }

  .unirk-item-list {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .unirk-item-card.settled {
    opacity: 0.78;
  }

  .line-through {
    text-decoration: line-through;
  }

  .unirk-item-note {
    margin: 0.45rem 0 0;
    color: var(--on-surface-variant);
    white-space: pre-wrap;
    word-break: break-word;
  }

  .unirk-meta-pill,
  .unirk-link-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.15rem 0.5rem;
    border-radius: 6px;
    font-size: 0.75rem;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .unirk-meta-pill {
    background-color: var(--surface-container-high);
    color: var(--on-surface-variant);
  }

  .unirk-link-pill {
    background-color: var(--secondary-container);
    color: var(--on-secondary-container);
    text-decoration: none;
    font-weight: 600;
  }

  .unirk-link-pill:hover {
    text-decoration: underline;
  }

  .unirk-meta-pill i,
  .unirk-link-pill i {
    font-size: 0.9rem;
  }

  .unirk-visibility-badge {
    font-size: 0.72rem;
    padding: 0.15rem 0.5rem;
    border-radius: 999px;
    border: 1px solid var(--outline-variant);
    margin-right: 0.25rem;
    white-space: nowrap;
  }

  .unirk-tag-dot {
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 999px;
    display: inline-block;
    flex-shrink: 0;
  }

  .muted {
    color: var(--on-surface-variant);
  }
</style>
