<!-- 設定画面：コンテキスト管理・タグ管理カード -->
<script lang="ts">
  import { VISIBILITY_LEVELS, VISIBILITY_LABELS } from "../core/types.ts";
  import type { VisibilityLevel } from "../core/types.ts";
  import { sanitizeHexColor } from "../core/validation.ts";
  import { unirkState } from "../states/unirkState.svelte.ts";

  let newTagName = $state("");
  let newTagColor = $state("#3b5ba9");
  let newTagVisibility = $state<VisibilityLevel>("personal");

  let newCtxName = $state("");
  let newCtxIcon = $state("folder");
  let newCtxWorkSafe = $state(false);

  let confirmDeleteContextId = $state<string | null>(null);
  let confirmDeleteTagId = $state<string | null>(null);

  $effect(() => {
    if (unirkState.workModeEnabled) {
      confirmDeleteContextId = null;
      confirmDeleteTagId = null;
    }
  });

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
</script>

<article class="border">
  <h6 class="small bold">コンテキスト管理</h6>
  <p class="small-text">
    {unirkState.workModeEnabled
      ? "仕事モード ON 中のため、仕事安全なコンテキストのみ表示・追加できます。"
      : "生活領域やシーンを管理します。「仕事モード表示可」が OFF のコンテキストは仕事モード中に完全隠蔽されます。"}
  </p>

  <div class="small-space"></div>
  <ul class="list border">
    {#each unirkState.visibleContexts as ctx (ctx.id)}
      <li class="row middle-align wrap">
        <i aria-hidden="true">{ctx.icon}</i>
        <div class="max unirk-minw0">
          <div class="bold unirk-ellipsis">{ctx.name}</div>
          <div class="small-text">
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

  <div class="space"></div>
  <form class="grid middle-align" onsubmit={(e) => void handleAddContext(e)}>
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
        <span class="small-text">仕事安全（固定）</span>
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

<article class="border">
  <h6 class="small bold">タグ管理</h6>
  <p class="small-text">
    {unirkState.workModeEnabled
      ? "仕事モード ON 中のため、仕事用タグのみ表示・作成できます。"
      : "公開範囲ごとのタグを管理します。仕事以外のタグが付いたアイテムは仕事モード時に除外されます。"}
  </p>

  {#if unirkState.visibleTags.length > 0}
    <div class="small-space"></div>
    <nav class="wrap">
      {#each unirkState.visibleTags as tag (tag.id)}
        <div class="chip border unirk-tag-chip">
          <span
            class="unirk-color-dot"
            style={`background-color: ${sanitizeHexColor(tag.colorHex)};`}
          ></span>
          <span>{tag.name}</span>
          {#if !unirkState.workModeEnabled}
            <span class="small-text">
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
    </nav>
  {/if}

  <div class="space"></div>
  <form class="grid middle-align" onsubmit={(e) => void handleAddTag(e)}>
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

<style>
  .unirk-color-dot {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 999px;
    display: inline-block;
    flex-shrink: 0;
  }

  .unirk-tag-chip {
    height: auto;
    min-height: 2rem;
    flex-wrap: wrap;
    padding-block: 0.2rem;
  }
</style>
