<!-- 共通ヘッダー／モバイル下部ナビゲーション：画面遷移・仕事モード切替・テーマ切替 -->
<script lang="ts">
  import { unirkState } from "../states/unirkState.svelte.ts";
  import type { AppView } from "../states/unirkState.svelte.ts";

  const navItems: readonly { id: AppView; label: string; icon: string }[] = [
    { id: "dashboard", label: "ダッシュボード", icon: "dashboard" },
    { id: "items", label: "アイテム", icon: "view_list" },
    { id: "settings", label: "設定", icon: "settings" },
  ];

  function themeIcon(): string {
    switch (unirkState.settings.themeMode) {
      case "light":
        return "light_mode";
      case "dark":
        return "dark_mode";
      case "system":
        return "brightness_auto";
    }
  }

  function themeLabel(): string {
    switch (unirkState.settings.themeMode) {
      case "light":
        return "ライト";
      case "dark":
        return "ダーク";
      case "system":
        return "システム連動";
    }
  }
</script>

<nav class="bottom s" aria-label="メインナビゲーション">
  {#each navItems as item (item.id)}
    <button
      type="button"
      class="transparent"
      class:active={unirkState.activeView === item.id}
      aria-current={unirkState.activeView === item.id ? "page" : undefined}
      onclick={() => unirkState.navigateTo(item.id)}
    >
      <i aria-hidden="true">{item.icon}</i>
      <span>{item.label}</span>
    </button>
  {/each}
</nav>

<header>
  <nav>
    <button
      type="button"
      class="transparent circle"
      aria-label="ダッシュボードへ戻る"
      onclick={() => unirkState.navigateTo("dashboard")}
    >
      <i aria-hidden="true"
        >{unirkState.workModeEnabled ? "shield_lock" : "layers"}</i
      >
    </button>
    <div class="max unirk-minw0">
      <h6 class="small unirk-ellipsis">UNIRK</h6>
    </div>

    {#if unirkState.workModeEnabled}
      <span class="chip fill primary l m">
        <i aria-hidden="true">verified_user</i>
        <span>仕事保護 ON</span>
      </span>
    {/if}

    {#each navItems as item (item.id)}
      <button
        type="button"
        class="m l"
        class:border={unirkState.activeView !== item.id}
        aria-current={unirkState.activeView === item.id ? "page" : undefined}
        onclick={() => unirkState.navigateTo(item.id)}
      >
        <i aria-hidden="true">{item.icon}</i>
        <span>{item.label}</span>
      </button>
    {/each}

    <button
      type="button"
      class={unirkState.workModeEnabled ? "primary" : "border"}
      title="仕事モードの切り替え (Alt+W)"
      aria-label={unirkState.workModeEnabled
        ? "仕事モードを OFF にする (Alt+W)"
        : "仕事モードを ON にする (Alt+W)"}
      aria-pressed={unirkState.workModeEnabled}
      onclick={() => void unirkState.requestToggleWorkMode()}
    >
      <i aria-hidden="true"
        >{unirkState.workModeEnabled ? "lock" : "lock_open"}</i
      >
      <span class="l m">
        {unirkState.workModeEnabled ? "仕事モード ON" : "仕事モード OFF"}
      </span>
      <span class="s">
        {unirkState.workModeEnabled ? "ON" : "OFF"}
      </span>
    </button>

    <button
      type="button"
      class="secondary"
      title="新しいアイテムを追加"
      aria-label="新しいアイテムを追加"
      onclick={() =>
        unirkState.openCreateDialog(
          unirkState.selectedKind === "all" ? "todo" : unirkState.selectedKind,
        )}
    >
      <i aria-hidden="true">add</i>
      <span class="l m">追加</span>
    </button>

    <button
      type="button"
      class="transparent circle"
      title={`テーマ切替（現在: ${themeLabel()}）`}
      aria-label={`テーマ切替（現在: ${themeLabel()}）`}
      onclick={() => void unirkState.cycleThemeMode()}
    >
      <i aria-hidden="true">{themeIcon()}</i>
    </button>
  </nav>
</header>

<style>
  nav.bottom {
    inline-size: 100%;
    max-inline-size: 100vw;
    gap: 0;
    padding-inline: 0.25rem;
    box-sizing: border-box;
    overflow: hidden;
  }

  nav.bottom > button {
    flex: 1 1 0;
    min-inline-size: 0;
    padding-inline: 0.25rem;
    margin-inline: 0;
  }

  nav.bottom > button > span {
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.72rem;
  }
</style>
