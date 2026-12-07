<script lang="ts">
  import { unirkState, type AppView } from "../states/unirkState.svelte.ts";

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

<header class="fixed surface-container unirk-header">
  <nav class="unirk-header-nav">
    <div class="unirk-brand unirk-minw0">
      <button
        type="button"
        class="transparent circle"
        aria-label="ダッシュボードへ戻る"
        onclick={() => unirkState.navigateTo("dashboard")}
      >
        <i>{unirkState.workModeEnabled ? "shield_lock" : "layers"}</i>
      </button>
      <div class="unirk-minw0">
        <div class="row no-space middle-align">
          <h6 class="small bold unirk-ellipsis">UNIRK</h6>
          {#if unirkState.workModeEnabled}
            <span class="unirk-badge-pill primary small-margin">
              <i>verified_user</i>
              <span>仕事保護 ON</span>
            </span>
          {/if}
        </div>
      </div>
    </div>

    <div class="unirk-desktop-tabs l m">
      {#each navItems as item (item.id)}
        <button
          type="button"
          class={unirkState.activeView === item.id
            ? "fill small-round"
            : "transparent small-round"}
          onclick={() => unirkState.navigateTo(item.id)}
        >
          <i>{item.icon}</i>
          <span>{item.label}</span>
        </button>
      {/each}
    </div>

    <div class="unirk-actions">
      <button
        type="button"
        class={unirkState.workModeEnabled ? "primary" : "border"}
        title="仕事モードの切り替え (Alt+W)"
        aria-pressed={unirkState.workModeEnabled}
        onclick={() => void unirkState.toggleWorkMode()}
      >
        <i>{unirkState.workModeEnabled ? "lock" : "lock_open"}</i>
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
        onclick={() =>
          unirkState.openCreateDialog(
            unirkState.selectedKind === "all"
              ? "todo"
              : unirkState.selectedKind,
          )}
      >
        <i>add</i>
        <span class="l m">追加</span>
      </button>

      <button
        type="button"
        class="transparent circle"
        title={`テーマ切替（現在: ${themeLabel()}）`}
        aria-label={`テーマ切替（現在: ${themeLabel()}）`}
        onclick={() => void unirkState.cycleThemeMode()}
      >
        <i>{themeIcon()}</i>
      </button>
    </div>
  </nav>
</header>

<nav class="bottom s surface-container">
  {#each navItems as item (item.id)}
    <button
      type="button"
      class="transparent"
      class:active={unirkState.activeView === item.id}
      onclick={() => unirkState.navigateTo(item.id)}
    >
      <i>{item.icon}</i>
      <span>{item.label}</span>
    </button>
  {/each}
</nav>

<style>
  .unirk-header {
    border-bottom: 1px solid var(--outline-variant);
    z-index: 40;
  }

  .unirk-header-nav {
    max-width: var(--unirk-shell-max);
    margin: 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding-inline: 0.5rem;
  }

  .unirk-brand {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .unirk-desktop-tabs {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .unirk-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-shrink: 0;
  }
</style>
